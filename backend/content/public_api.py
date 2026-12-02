"""Release-pinned published reads. Draft tables are never queried for payloads."""

import hashlib
import json
import uuid
from copy import deepcopy

from django.core.exceptions import ValidationError
from django.db.models import Exists, Q
from django.http import HttpResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from config.http import failure, success
from content.models import ActiveRelease, ContentRelease, ContentRevision
from media_library.integrity import canonicalize_media


PUBLIC_PAGES = {"home", "about", "services", "projects", "careers", "contact"}
COLLECTIONS = {"hero-slides", "partners", "industries", "testimonials"}


@require_GET
def version(request):
    """Small uncached active-release probe for already-open public pages."""
    pointer = ActiveRelease.objects.select_related("release").filter(pk="active").first()
    if pointer is None:
        return failure("temporarily_unavailable", 503, "Published content is not available yet.")
    release = pointer.release
    return success({"releaseId": str(release.id), "publishedAt": release.created_at.isoformat()},
                   releaseId=str(release.id))


def resolve_release(request):
    explicit = request.GET.get("release")
    if explicit:
        try:
            release_id = uuid.UUID(explicit)
        except (ValueError, AttributeError):
            return None, failure("validation_error", 400, "Check the highlighted fields.", {"release": ["Expected a UUID."]})
        # An active release can still start a new render regardless of its age.
        active_pin = Exists(ActiveRelease.objects.filter(pk="active", release_id=release_id))
        eligible = Q(expires_at__gt=timezone.now()) | Q(active_pin)
        release = ContentRelease.objects.filter(eligible, pk=release_id).first()
        if release is None:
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
    try:
        data = canonicalize_media(data, historical=True)
    except ValidationError:
        return failure("temporarily_unavailable", 503, "Published media delivery is incomplete.")
    def absolute_media(value):
        if isinstance(value, dict):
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
    response["Cache-Control"] = "no-store"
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
