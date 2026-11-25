"""Atomic draft ordering and explicit list publication for domain records."""

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import F, Max
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from accounts.models import AuditEvent
from accounts.views import parse_json, require_action
from config.http import failure, success
from content.admin_api import CONFLICT, list_etag, validation_response
from content.lifecycle import publish


@never_cache
@require_http_methods(["PATCH"])
def reorder(request, kind, model, serialize):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    payload = parse_json(request)
    slugs = payload.get("slugs") if payload else None
    try:
        with transaction.atomic():
            all_items = list(model.objects.select_for_update().all())
            active = [item for item in all_items if not item.archived]
            if request.headers.get("If-Match") != list_etag(model, kind):
                return failure("conflict", 409, CONFLICT)
            if (not isinstance(slugs, list) or len(slugs) != len(active)
                    or any(not isinstance(slug, str) for slug in slugs)
                    or set(slugs) != {item.slug for item in active}):
                raise ValidationError({"slugs": ["Provide every active slug exactly once."]})
            maximum = max((item.position for item in all_items), default=0)
            model.objects.filter(pk__in=[item.pk for item in all_items]).update(position=F("position") + maximum + len(all_items) + 1)
            by_slug = {item.slug: item for item in active}
            for position, slug in enumerate(slugs):
                item = by_slug[slug]
                item.position = position
                item.draft_version += 1
                item.updated_by = request.user
                item.save(update_fields=["position", "draft_version", "updated_by", "updated_at"])
            AuditEvent.objects.create(actor=request.user, action=f"{kind}_reorder", target_type=kind, target_key="all")
    except ValidationError as exc:
        return validation_response(exc)
    response = success([serialize(item) for item in model.objects.filter(archived=False).order_by("position")],
                       total=len(active))
    response["ETag"] = list_etag(model, kind)
    return response


@never_cache
@require_http_methods(["POST"])
def publish_order(request, kind, model):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    try:
        with transaction.atomic():
            list(model.objects.select_for_update().all())
            if request.headers.get("If-Match") != list_etag(model, kind):
                return failure("conflict", 409, CONFLICT)
            release = publish(f"{kind}:all", request.user)
    except ValidationError as exc:
        return validation_response(exc)
    return success({"revisionId": release.revision_map[f"{kind}:all"], "releaseId": str(release.id),
                    "publishedAt": release.created_at.isoformat()})
