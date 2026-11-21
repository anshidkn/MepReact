import uuid
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.db.models.deletion import ProtectedError
from django.http import FileResponse, HttpResponseRedirect
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_http_methods

from accounts.models import AuditEvent
from accounts.views import parse_json, require_action
from config.http import failure, success
from media_library.models import MediaAsset
from media_library.storage import (CloudinaryAdapter, MediaDeliveryError, MAX_IMAGE_BYTES,
                                   baseline_mimes, bundled_source, cloudinary_url, inspect_image)


def local_media_allowed():
    return settings.ENVIRONMENT in ("local", "test") and settings.PUBLIC_MEDIA_DRIVER == "local"


def media_data(request, media):
    url = None
    if media.provider == "local" and local_media_allowed():
        url = request.build_absolute_uri(f"/media/{media.id}")
    elif media.provider == "bundled" and settings.ENVIRONMENT in ("local", "test"):
        try:
            bundled_source(media)
            url = request.build_absolute_uri(f"/media/bundled/{media.id}")
        except MediaDeliveryError:
            pass
    elif media.provider == "external_url":
        url = media.external_url
    elif media.provider == "cloudinary":
        try:
            url = cloudinary_url(media)
        except MediaDeliveryError:
            pass
    return {
        "id": str(media.id), "kind": media.kind, "url": url, "alt": media.alt,
        "width": media.width, "height": media.height,
        "focalPoint": {"x": media.focal_x, "y": media.focal_y} if media.focal_x is not None and media.focal_y is not None else None,
        "state": media.state, "originalFilename": media.original_filename,
    }


@never_cache
@require_http_methods(["GET", "POST"])
def media_collection(request):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if request.method == "GET":
        try:
            limit = int(request.GET.get("limit", "20"))
            offset = int(request.GET.get("offset", "0"))
            if not 1 <= limit <= 50 or offset < 0:
                raise ValueError
        except ValueError:
            return failure("validation_error", 400, "Check the highlighted fields.", {"limit": ["Invalid pagination."]})
        rows = MediaAsset.objects.order_by("-uploaded_at", "id")
        return success([media_data(request, item) for item in rows[offset:offset + limit]], total=rows.count(), limit=limit, offset=offset)
    if settings.PUBLIC_MEDIA_DRIVER not in ("local", "cloudinary") or (settings.PUBLIC_MEDIA_DRIVER == "local" and not local_media_allowed()):
        return failure("temporarily_unavailable", 503, "Public image upload is unavailable.")
    uploaded = request.FILES.get("file")
    if uploaded is None:
        return failure("validation_error", 400, "Check the highlighted fields.", {"file": ["Choose an image."]})
    if uploaded.size > MAX_IMAGE_BYTES:
        return failure("payload_too_large", 413, "Image exceeds the 10 MiB limit.")
    raw = uploaded.read(MAX_IMAGE_BYTES + 1)
    if len(raw) > MAX_IMAGE_BYTES:
        return failure("payload_too_large", 413, "Image exceeds the 10 MiB limit.")
    try:
        inspected = inspect_image(raw, uploaded.content_type)
    except MediaDeliveryError:
        return failure("unsupported_media_type", 415, "Image data or MIME type is invalid.")
    alt = request.POST.get("alt", "")
    if len(alt) > 500:
        return failure("validation_error", 400, "Check the highlighted fields.", {"alt": ["Use at most 500 characters."]})
    object_key = uuid.uuid4().hex + inspected.suffix
    target = None
    provider = settings.PUBLIC_MEDIA_DRIVER
    if provider == "cloudinary":
        try:
            result = CloudinaryAdapter().upload(raw, uploaded.name, "mep/editorial/" + object_key.removesuffix(inspected.suffix), inspected)
        except MediaDeliveryError:
            return failure("temporarily_unavailable", 503, "Public image delivery is unavailable.")
        object_key = result["public_id"]
        delivery_url = result["secure_url"]
    else:
        root = Path(settings.PUBLIC_MEDIA_ROOT).resolve()
        target = root / object_key
        try:
            root.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as output:
                output.write(raw)
        except OSError:
            try:
                target.unlink(missing_ok=True)
            except OSError:
                pass
            return failure("temporarily_unavailable", 503, "Public image delivery is unavailable.")
        delivery_url = ""
    try:
        with transaction.atomic():
            media = MediaAsset.objects.create(
                kind="public_image", provider=provider, provider_key=object_key, external_url=delivery_url,
                original_filename=Path(uploaded.name).name[:255], mime=inspected.mime, bytes=inspected.size,
                sha256=inspected.sha256, width=inspected.width, height=inspected.height,
                alt=alt, uploaded_by=request.user, state="ready",
            )
            AuditEvent.objects.create(actor=request.user, action="media_upload", target_type="media", target_key=str(media.id))
    except Exception:
        if target is not None:
            target.unlink(missing_ok=True)
        raise
    return success(media_data(request, media), status=201)


@never_cache
@require_http_methods(["GET", "PATCH", "DELETE"])
def media_detail(request, media_id):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    media = MediaAsset.objects.filter(pk=media_id).first()
    if media is None:
        return failure("not_found", 404, "Media not found.")
    if request.method == "GET":
        return success(media_data(request, media))
    if request.method == "PATCH":
        payload = parse_json(request)
        if payload is None or not set(payload).issubset({"alt", "focalPoint"}):
            return failure("validation_error", 400, "Check the highlighted fields.", {"media": ["Unknown field."]})
        if "alt" in payload:
            if not isinstance(payload["alt"], str) or len(payload["alt"]) > 500:
                return failure("validation_error", 400, "Check the highlighted fields.", {"alt": ["Use at most 500 characters."]})
            media.alt = payload["alt"]
        if "focalPoint" in payload:
            point = payload["focalPoint"]
            if point is not None and (not isinstance(point, dict) or set(point) != {"x", "y"} or any(not isinstance(point[key], (int, float)) or isinstance(point[key], bool) or not 0 <= point[key] <= 1 for key in ("x", "y"))):
                return failure("validation_error", 400, "Check the highlighted fields.", {"focalPoint": ["Expected x and y between 0 and 1."]})
            media.focal_x = point["x"] if point else None
            media.focal_y = point["y"] if point else None
        media.full_clean()
        media.save()
        AuditEvent.objects.create(actor=request.user, action="media_edit", target_type="media", target_key=str(media.id))
        return success(media_data(request, media))
    denied = require_action(request, "staff.manage")
    if denied:
        return denied
    if media.provider != "local":
        return failure("forbidden", 403, "Seeded and external media cannot be deleted here.")
    try:
        with transaction.atomic():
            media.delete()
            AuditEvent.objects.create(actor=request.user, action="media_delete", target_type="media", target_key=str(media_id))
    except ProtectedError:
        return failure("conflict", 409, "Media is referenced by content.")
    if local_media_allowed():
        try:
            (Path(settings.PUBLIC_MEDIA_ROOT).resolve() / media.provider_key).unlink(missing_ok=True)
        except OSError:
            AuditEvent.objects.create(actor=request.user, action="media_orphan_cleanup_pending", target_type="media", target_key=str(media_id))
    return success({"deleted": True})


@require_GET
def public_media(request, media_id):
    if not local_media_allowed():
        return failure("not_found", 404, "Media not found.")
    media = MediaAsset.objects.filter(pk=media_id, provider="local", state="ready").first()
    if media is None:
        return failure("not_found", 404, "Media not found.")
    root = Path(settings.PUBLIC_MEDIA_ROOT).resolve()
    target = (root / media.provider_key).resolve()
    if target.parent != root or not target.is_file():
        return failure("not_found", 404, "Media not found.")
    response = FileResponse(target.open("rb"), content_type=media.mime)
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "public,max-age=60"
    return response


@require_GET
def bundled_media(request, media_id):
    media = MediaAsset.objects.filter(pk=media_id, state="ready", source_path__startswith="src/assets/").first()
    if media is None:
        return failure("not_found", 404, "Media not found.")
    if media.provider == "cloudinary":
        try:
            return HttpResponseRedirect(cloudinary_url(media))
        except MediaDeliveryError:
            return failure("temporarily_unavailable", 503, "Media delivery is incomplete.")
    if media.provider != "bundled" or settings.ENVIRONMENT not in ("local", "test"):
        return failure("not_found", 404, "Media not found.")
    try:
        target = bundled_source(media)
    except MediaDeliveryError:
        return failure("temporarily_unavailable", 503, "Bundled original is unavailable.")
    response = FileResponse(target.open("rb"), content_type=baseline_mimes().get(media.source_path, media.mime))
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "public,max-age=60"
    return response
