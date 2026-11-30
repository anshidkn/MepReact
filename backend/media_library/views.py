import uuid
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, HttpResponseRedirect
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_http_methods

from accounts.models import AuditEvent
from accounts.views import parse_json, require_action
from config.http import failure, success
from media_library.discovery import media_origin, media_purposes, media_usage_summary
from media_library.models import MediaAsset
from media_library.usage import media_usages, media_usage_index
from media_library.storage import (CloudinaryAdapter, MediaDeliveryError, MAX_IMAGE_BYTES,
                                   baseline_mimes, bundled_source, cloudinary_url, inspect_image)


def local_media_allowed():
    return settings.ENVIRONMENT in ("local", "test") and settings.PUBLIC_MEDIA_DRIVER == "local"


def media_data(request, media, references=None):
    if references is None:
        references = media_usages(media)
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
        "provider": media.provider, "archived": media.archived_at is not None,
        "archivedAt": media.archived_at.isoformat() if media.archived_at else None,
        "mime": media.mime, "bytes": media.bytes, "origin": media_origin(media),
        "purposes": media_purposes(media, references),
        "usageSummary": media_usage_summary(media, references),
    }


def media_etag(media):
    return f'"media-{media.id}-{media.draft_version}"'


def media_response(request, media, status=200):
    response = success(media_data(request, media), status=status)
    response["ETag"] = media_etag(media)
    return response


def media_match(request, media):
    if request.headers.get("If-Match") != media_etag(media):
        return failure("conflict", 409, "This media record changed. Reload before saving.")
    return None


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
        status = request.GET.get("status", "active")
        kind = request.GET.get("kind", "all")
        usage = request.GET.get("usage", "all")
        origin = request.GET.get("origin", "all")
        purpose = request.GET.get("purpose", "all")
        query = request.GET.get("q", "").strip()
        if (status not in ("active", "archived", "all")
                or kind not in ("all", *[item[0] for item in MediaAsset.KIND])
                or usage not in ("all", "unused", "in_use")
                or origin not in ("all", "uploaded", "bundled", "external")
                or purpose not in ("all", "content", "hero", "project_gallery", "background", "branding", "system")
                or len(query) > 100):
            return failure("validation_error", 400, "Check the highlighted fields.", {"filters": ["Invalid media filter."]})
        rows = MediaAsset.objects.order_by("-uploaded_at", "id")
        if status == "active":
            rows = rows.filter(archived_at__isnull=True)
        elif status == "archived":
            rows = rows.filter(archived_at__isnull=False)
        if kind != "all":
            rows = rows.filter(kind=kind)
        if query:
            rows = rows.filter(Q(original_filename__icontains=query) | Q(alt__icontains=query))
        candidates = list(rows)
        references = media_usage_index([item.id for item in candidates])
        matched = []
        for item in candidates:
            item_references = references[str(item.id)]
            item_origin = media_origin(item)
            if origin != "all" and item_origin != origin:
                continue
            if purpose != "all" and purpose not in media_purposes(item, item_references):
                continue
            summary = media_usage_summary(item, item_references)
            if usage == "unused" and not summary["canArchive"]:
                continue
            if usage == "in_use" and not summary["currentCount"]:
                continue
            matched.append(item)
        return success([media_data(request, item, references[str(item.id)]) for item in matched[offset:offset + limit]],
                       total=len(matched), limit=limit, offset=offset)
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
    return media_response(request, media, status=201)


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
        return media_response(request, media)
    if request.method == "PATCH":
        payload = parse_json(request)
        if payload is None or not payload or not set(payload).issubset({"alt", "focalPoint"}):
            return failure("validation_error", 400, "Check the highlighted fields.", {"media": ["Unknown field."]})
        with transaction.atomic():
            media = MediaAsset.objects.select_for_update().get(pk=media_id)
            stale = media_match(request, media)
            if stale:
                return stale
            if media.archived_at:
                return failure("conflict", 409, "Restore this media before editing it.")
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
            media.draft_version += 1
            media.full_clean()
            media.save()
            AuditEvent.objects.create(actor=request.user, action="media_edit", target_type="media", target_key=str(media.id))
        return media_response(request, media)
    denied = require_action(request, "staff.manage")
    if denied:
        return denied
    with transaction.atomic():
        media = MediaAsset.objects.select_for_update().get(pk=media_id)
        stale = media_match(request, media)
        if stale:
            return stale
        if media.provider not in ("local", "cloudinary") or media.source_path or not media.uploaded_by_id:
            return failure("forbidden", 403, "Original and external media cannot be archived.")
        if media.archived_at:
            return failure("conflict", 409, "Media is already archived.")
        if media.state != "ready":
            return failure("conflict", 409, "Media must be ready before it can be archived.")
        if media_usages(media):
            return failure("conflict", 409, "Media is used by a draft or retained publication/revision. Remove references before archiving.")
        media.archived_at = timezone.now()
        media.archived_by = request.user
        media.draft_version += 1
        media.save(update_fields=["archived_at", "archived_by", "draft_version"])
        AuditEvent.objects.create(actor=request.user, action="media_archive", target_type="media", target_key=str(media_id))
    response = success({"archived": True, "storageRetained": True})
    response["ETag"] = media_etag(media)
    return response


@never_cache
@require_GET
def media_usage(request, media_id):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    media = MediaAsset.objects.filter(pk=media_id).first()
    if media is None:
        return failure("not_found", 404, "Media not found.")
    usages = media_usages(media)
    return success({"references": usages, "count": len(usages),
                    "canArchive": media_usage_summary(media, usages)["canArchive"],
                    "storagePolicy": "Archive retains the original bytes and all historical media IDs."})


@never_cache
@require_http_methods(["POST"])
def media_restore(request, media_id):
    denied = require_action(request, "staff.manage")
    if denied:
        return denied
    with transaction.atomic():
        media = MediaAsset.objects.select_for_update().filter(pk=media_id).first()
        if media is None:
            return failure("not_found", 404, "Media not found.")
        stale = media_match(request, media)
        if stale:
            return stale
        if not media.archived_at:
            return failure("conflict", 409, "Media is already active.")
        media.archived_at = None
        media.archived_by = None
        media.draft_version += 1
        media.save(update_fields=["archived_at", "archived_by", "draft_version"])
        AuditEvent.objects.create(actor=request.user, action="media_restore", target_type="media", target_key=str(media_id))
    return media_response(request, media)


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
