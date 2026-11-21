"""Release-pinned published reads. Draft tables are never queried for payloads."""

import hashlib
import json
import uuid
from copy import deepcopy

from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from config.http import failure
from content.models import ActiveRelease, ContentRelease, ContentRevision
from media_library.models import MediaAsset
from media_library.storage import MediaDeliveryError, cloudinary_url


PUBLIC_PAGES = {"home", "about", "services", "projects", "careers", "contact"}
COLLECTIONS = {"hero-slides", "partners", "industries", "testimonials"}


def resolve_release(request):
    explicit = request.GET.get("release")
    if explicit:
        try:
            release_id = uuid.UUID(explicit)
        except (ValueError, AttributeError):
            return None, failure("validation_error", 400, "Check the highlighted fields.", {"release": ["Expected a UUID."]})
        release = ContentRelease.objects.filter(pk=release_id).first()
        if release is None or release.expires_at <= timezone.now():
            return None, failure("release_expired", 410, "Release pin expired. Restart the page load.")
        return release, None
    pointer = ActiveRelease.objects.select_related("release").filter(pk="active").first()
    if pointer is None:
        return None, failure("temporarily_unavailable", 503, "Published content is not available yet.")
    return pointer.release, None


def published(request, content_key, collection=False):
    release, error = resolve_release(request)
    if error:
        return error
    revision_id = release.revision_map.get(content_key)
    if revision_id is None:
        return failure("not_found", 404, "Published content was not found.")
    revision = ContentRevision.objects.filter(pk=revision_id).first()
    if revision is None:
        return failure("temporarily_unavailable", 503, "Published release is incomplete.")
    data = deepcopy(revision.snapshot.get("_public", revision.snapshot) if isinstance(revision.snapshot, dict) else revision.snapshot)
    if content_key.startswith(("services:", "projects:")) and not content_key.endswith(":all"):
        domain, slug = content_key.split(":", 1)
        template_key = "service_detail" if domain == "services" else "project_detail"
        template_revision_id = release.revision_map.get("pages:" + template_key)
        template_revision = ContentRevision.objects.filter(pk=template_revision_id).first() if template_revision_id else None
        if template_revision is None:
            return failure("temporarily_unavailable", 503, "Published template is missing.")
        template_snapshot = template_revision.snapshot.get("_public", template_revision.snapshot)
        sections = deepcopy(template_snapshot["sections"])
        for section in sections:
            for ref_key in ("serviceSlug", "projectSlug"):
                if section["recordRefs"].get(ref_key) == "{slug}":
                    section["recordRefs"][ref_key] = slug
        data["sections"] = sections
    def media_ids(value):
        if isinstance(value, dict):
            found = {value["id"]} if {"id", "url", "alt", "width", "height", "focalPoint"}.issubset(value) else set()
            for child in value.values():
                found.update(media_ids(child))
            return found
        if isinstance(value, list):
            found = set()
            for child in value:
                found.update(media_ids(child))
            return found
        return set()
    durable = {}
    for media in MediaAsset.objects.filter(pk__in=media_ids(data), provider="cloudinary"):
        try:
            durable[str(media.id)] = cloudinary_url(media)
        except MediaDeliveryError:
            return failure("temporarily_unavailable", 503, "Published media delivery is incomplete.")
    def absolute_media(value):
        if isinstance(value, dict):
            if {"id", "url", "alt", "width", "height", "focalPoint"}.issubset(value) and value["id"] in durable:
                value["url"] = durable[value["id"]]
            return {key: request.build_absolute_uri(item) if key == "url" and isinstance(item, str) and item.startswith("/media/") else absolute_media(item) for key, item in value.items()}
        if isinstance(value, list):
            return [absolute_media(item) for item in value]
        return value
    data = absolute_media(data)
    meta = {"apiVersion": "1.0.0", "releaseId": str(release.id), "contentRevision": str(revision.id)}
    if collection:
        if not isinstance(data, list):
            return failure("temporarily_unavailable", 503, "Published release is invalid.")
        try:
            limit = int(request.GET.get("limit", "20"))
            offset = int(request.GET.get("offset", "0"))
            if not 1 <= limit <= 50 or offset < 0:
                raise ValueError
        except ValueError:
            return failure("validation_error", 400, "Check the highlighted fields.", {"limit": ["Limit must be 1 to 50 and offset nonnegative."]})
        meta.update({"total": len(data), "limit": limit, "offset": offset})
        data = data[offset:offset + limit]
    else:
        meta["publishedAt"] = revision.created_at.isoformat()
    payload = {"data": data, "meta": meta}
    body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    etag = '"' + hashlib.sha256(body).hexdigest() + '"'
    if request.headers.get("If-None-Match") == etag:
        response = HttpResponse(status=304)
    else:
        response = HttpResponse(body, content_type="application/json")
    response["ETag"] = etag
    response["Cache-Control"] = "public,max-age=60"
    return response


@require_GET
def site(request):
    return published(request, "site:site")


@require_GET
def page(request, key):
    if key not in PUBLIC_PAGES:
        return failure("not_found", 404, "Page not found.")
    return published(request, "pages:" + key)


@require_GET
def services(request):
    return published(request, "services:all", collection=True)


@require_GET
def service(request, slug):
    return published(request, "services:" + slug)


@require_GET
def projects(request):
    return published(request, "projects:all", collection=True)


@require_GET
def project(request, slug):
    return published(request, "projects:" + slug)


@require_GET
def collection(request, kind):
    if kind not in COLLECTIONS:
        return failure("not_found", 404, "Collection not found.")
    return published(request, kind + ":all", collection=True)
