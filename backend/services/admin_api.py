import uuid

from django.core.exceptions import ObjectDoesNotExist, ValidationError
from django.db import transaction
from django.db.models import F, Max
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from accounts.models import AuditEvent
from accounts.views import parse_json, require_action
from config.http import failure, success
from content.admin_api import draft_response, list_etag, match, validation_response, CONFLICT
from content.lifecycle import publish
from content.domain_order import reorder, publish_order
from content.models import ContentRevision, PublishedContent, SeedLedger
from content.snapshots import detail_preview, service_data
from media_library.integrity import resolve_media
from services.models import Service, ServiceOffering


FIELDS = {"category": "category", "cardTitle": "card_title", "cardDescription": "card_description",
          "breadcrumb": "breadcrumb", "title": "detail_title", "titleHighlight": "title_highlight",
          "description": "detail_description", "servicesTitle": "services_title", "visible": "visible"}
MEDIA_FIELDS = {"cardImage": "card_image", "detailImage": "detail_image"}


def admin_data(item):
    return {**service_data(item), "order": item.position, "cardTitle": item.card_title,
            "cardDescription": item.card_description, "visible": item.visible}


def checked_media(value):
    return resolve_media(value)[0]


def validate_payload(payload, creating=False):
    allowed = set(FIELDS) | set(MEDIA_FIELDS) | {"offerings"}
    if creating:
        allowed.add("slug")
        required = {"slug", "cardTitle", "cardImage", "detailImage", "title"}
        if not required.issubset(payload):
            raise ValidationError({"service": ["Slug, title, and images are required."]})
        if payload.get("slug") in ("order", "publish-order"):
            raise ValidationError({"slug": ["This slug is reserved for collection operations."]})
    if not payload or not set(payload).issubset(allowed):
        raise ValidationError({"service": ["Unknown or empty fields."]})
    if "visible" in payload and not isinstance(payload["visible"], bool):
        raise ValidationError({"visible": ["Expected a boolean."]})
    for key in set(payload) & set(FIELDS) - {"visible"}:
        if not isinstance(payload[key], str):
            raise ValidationError({key: ["Expected text."]})
    if "offerings" in payload:
        rows = payload["offerings"]
        if not isinstance(rows, list) or len(rows) > 100 or any(not isinstance(row, dict) or not set(row).issubset({"id", "order", "text"}) or not isinstance(row.get("text"), str) or not row["text"].strip() or row.get("order") != i for i, row in enumerate(rows)):
            raise ValidationError({"offerings": ["Expected ordered text items."]})
        ids = [row["id"] for row in rows if "id" in row]
        if len(ids) != len(set(ids)):
            raise ValidationError({"offerings": ["Duplicate child ID."]})
        try:
            for child_id in ids:
                uuid.UUID(str(child_id))
        except (ValueError, TypeError):
            raise ValidationError({"offerings": ["Invalid child ID."]})


def apply_fields(item, payload):
    for key, field in FIELDS.items():
        if key in payload:
            setattr(item, field, payload[key])
    for key, field in MEDIA_FIELDS.items():
        if key in payload:
            setattr(item, field, checked_media(payload[key]))
    item.full_clean()


def update_offerings(item, rows, allow_missing=False):
    old = {str(child.id): child for child in item.offerings.all()}
    for row in rows:
        if "id" in row and row["id"] not in old and (not allow_missing or ServiceOffering.objects.filter(pk=row["id"]).exists()):
            raise ValidationError({"offerings": ["Child ID does not belong to this service."]})
    shift = (item.offerings.aggregate(Max("position"))["position__max"] or 0) + len(rows) + 1
    item.offerings.update(position=F("position") + shift)
    kept = set()
    for position, row in enumerate(rows):
        if "id" in row:
            if row["id"] in old:
                child = old[row["id"]]
                child.position = position
                child.text = row["text"]
                child.save(update_fields=["position", "text"])
            else:
                ServiceOffering.objects.create(id=uuid.UUID(row["id"]), service=item, position=position, text=row["text"])
            kept.add(row["id"])
        else:
            ServiceOffering.objects.create(service=item, position=position, text=row["text"])
    for child_id, child in old.items():
        if child_id not in kept:
            child.delete()


@never_cache
@require_http_methods(["GET", "POST"])
def collection(request):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if request.method == "GET":
        rows = Service.objects.filter(archived=False).select_related("card_image", "detail_image").order_by("position")
        response = success([admin_data(item) for item in rows], total=rows.count())
        response["ETag"] = list_etag(Service, "services")
        return response
    payload = parse_json(request)
    if payload is None:
        return failure("validation_error", 400, "Check the highlighted fields.", {"service": ["Expected JSON object."]})
    try:
        validate_payload(payload, creating=True)
        with transaction.atomic():
            list(Service.objects.select_for_update().filter(archived=False))
            if request.headers.get("If-Match") != list_etag(Service, "services"):
                return failure("conflict", 409, CONFLICT)
            max_position = Service.objects.aggregate(Max("position"))["position__max"]
            item = Service(slug=payload["slug"], source_key="service:authored:" + uuid.uuid4().hex,
                           position=(max_position + 1 if max_position is not None else 0),
                           card_title=payload["cardTitle"])
            apply_fields(item, payload)
            item.updated_by = request.user
            item.save()
            if "offerings" in payload:
                update_offerings(item, payload["offerings"])
            AuditEvent.objects.create(actor=request.user, action="service_create", target_type="service", target_key=item.slug)
    except (ValidationError, ValueError) as exc:
        return validation_response(exc if isinstance(exc, ValidationError) else ValidationError(str(exc)))
    return draft_response(admin_data(item), item, status=201)


def order(request):
    return reorder(request, "services", Service, admin_data)


def publish_list_order(request):
    return publish_order(request, "services", Service)


@never_cache
@require_http_methods(["GET", "PATCH", "DELETE"])
def detail(request, slug):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if request.method == "GET":
        item = Service.objects.filter(slug=slug, archived=False).first()
        return draft_response(admin_data(item), item) if item else failure("not_found", 404, "Service not found.")
    payload = parse_json(request) if request.method == "PATCH" else None
    try:
        if request.method == "PATCH":
            if payload is None:
                raise ValidationError({"service": ["Expected JSON object."]})
            validate_payload(payload)
        with transaction.atomic():
            item = Service.objects.select_for_update().filter(slug=slug, archived=False).first()
            if item is None:
                return failure("not_found", 404, "Service not found.")
            stale = match(request, item)
            if stale:
                return stale
            if request.method == "DELETE":
                if PublishedContent.objects.filter(content_type="services", content_key=slug).exists():
                    return failure("conflict", 409, "Published service cannot be archived.")
                item.archived = True
                item.draft_version += 1
                item.save()
                SeedLedger.objects.filter(source_key=item.source_key).update(tombstone=True)
                AuditEvent.objects.create(actor=request.user, action="service_archive", target_type="service", target_key=slug)
                response = success({"archived": True})
                response["ETag"] = list_etag(Service, "services")
                return response
            apply_fields(item, payload)
            item.draft_version += 1
            item.updated_by = request.user
            item.save()
            if "offerings" in payload:
                update_offerings(item, payload["offerings"])
            AuditEvent.objects.create(actor=request.user, action="service_edit", target_type="service", target_key=slug)
    except ValidationError as exc:
        return validation_response(exc)
    return draft_response(admin_data(item), item)


@never_cache
@require_http_methods(["GET"])
def preview(request, slug):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    item = Service.objects.filter(slug=slug, archived=False).first()
    return draft_response(detail_preview("services", slug, service_data(item)), item) if item else failure("not_found", 404, "Service not found.")


@never_cache
@require_http_methods(["POST"])
def publish_service(request, slug):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    try:
        with transaction.atomic():
            item = Service.objects.select_for_update().filter(slug=slug, archived=False).first()
            if item is None:
                return failure("not_found", 404, "Service not found.")
            stale = match(request, item)
            if stale:
                return stale
            release = publish("services:" + slug, request.user)
    except (ValidationError, ValueError, ObjectDoesNotExist) as exc:
        return validation_response(exc if isinstance(exc, ValidationError) else ValidationError(str(exc)))
    return success({"revisionId": release.revision_map.get("services:" + slug), "releaseId": str(release.id),
                    "unpublished": "services:" + slug not in release.revision_map,
                    "publishedAt": release.created_at.isoformat()})


@never_cache
@require_http_methods(["GET"])
def revisions(request, slug):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if not Service.objects.filter(slug=slug, archived=False).exists():
        return failure("not_found", 404, "Service not found.")
    rows = ContentRevision.objects.filter(content_type="services", content_key=slug).order_by("-revision_number")
    return success([{"id": str(row.id), "revisionNumber": row.revision_number,
                     "createdAt": row.created_at.isoformat(), "checksum": row.checksum} for row in rows])


@never_cache
@require_http_methods(["POST"])
def restore(request, slug, revision_id):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    revision = ContentRevision.objects.filter(pk=revision_id, content_type="services", content_key=slug).first()
    if revision is None or "_draft" not in revision.snapshot:
        return failure("not_found", 404, "Service revision not found.")
    state = revision.snapshot["_draft"]
    try:
        with transaction.atomic():
            item = Service.objects.select_for_update().filter(slug=slug, archived=False).first()
            if item is None:
                return failure("not_found", 404, "Service not found.")
            stale = match(request, item)
            if stale:
                return stale
            payload = {key: state[key] for key in FIELDS}
            payload.update({"cardImage": state["cardImageId"], "detailImage": state["detailImageId"], "offerings": state["offerings"]})
            validate_payload(payload)
            apply_fields(item, payload)
            item.draft_version += 1
            item.updated_by = request.user
            item.save()
            update_offerings(item, payload["offerings"], allow_missing=True)
            AuditEvent.objects.create(actor=request.user, action="service_restore", target_type="service", target_key=slug,
                                      metadata={"revisionId": str(revision.id)})
    except ValidationError as exc:
        return validation_response(exc)
    return draft_response(admin_data(item), item)
