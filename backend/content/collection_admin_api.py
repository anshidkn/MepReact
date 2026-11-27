"""Fixed ordered collections with item and aggregate concurrency boundaries."""

import hashlib
import json
import uuid

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import F, Max
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from accounts.models import AuditEvent
from accounts.views import parse_json, require_action
from config.http import failure, success
from content.admin_api import CONFLICT, draft_response, etag, match, validation_response
from content.lifecycle import publish
from content.models import ContentRevision, HeroSlide, Industry, PageSection, Partner, SeedLedger, Testimonial
from content.snapshots import collection_data
from services.admin_api import checked_media


SPECS = {
    "hero-slides": (HeroSlide, {"image": "image"}, "slideIds"),
    "partners": (Partner, {"displayName": "display_name", "logo": "logo", "target": "target"}, "partnerDisplayIds"),
    "industries": (Industry, {"titleLines": "title_lines", "image": "image"}, "industryIds"),
    "testimonials": (Testimonial, {"quote": "quote", "displayName": "display_name", "attribution": "attribution", "portrait": "portrait", "claimReview": "claim_review"}, "testimonialIds"),
}
MEDIA = {"image", "logo", "portrait"}


def spec(kind):
    return SPECS.get(kind)


def rows(kind):
    return spec(kind)[0].objects.filter(archived=False).order_by("position", "id")


def aggregate_etag(kind):
    state = [(str(item.id), item.draft_version, item.position) for item in rows(kind)]
    digest = hashlib.sha256(json.dumps(state, separators=(",", ":")).encode()).hexdigest()
    return f'"draft-{kind}-{digest}"'


def collection_response(kind):
    response = success(admin_collection_data(kind), total=rows(kind).count())
    response["ETag"] = aggregate_etag(kind)
    return response


def match_collection(request, kind):
    if request.headers.get("If-Match") != aggregate_etag(kind):
        return failure("conflict", 409, CONFLICT)
    return None


def item_data(kind, obj):
    return next(item for item in admin_collection_data(kind) if item["id"] == str(obj.id))


def admin_collection_data(kind):
    data = collection_data(kind)
    if kind == "testimonials":
        reviews = {str(item.id): item.claim_review for item in rows(kind)}
        for item in data:
            item["claimReview"] = reviews[item["id"]]
    return data


def validate_payload(kind, payload, creating=False):
    fields = spec(kind)[1]
    if not isinstance(payload, dict) or not payload or not set(payload).issubset(fields):
        raise ValidationError({kind: ["Unknown or empty item fields."]})
    if creating and not ({"image"} if kind in ("hero-slides", "industries") else {"logo"} if kind == "partners" else {"quote", "displayName", "attribution"}).issubset(payload):
        raise ValidationError({kind: ["Required item fields are missing."]})
    for key, value in payload.items():
        if key in MEDIA:
            if value is None and key == "portrait":
                continue
            checked_media(value)
        elif key == "titleLines":
            if not isinstance(value, list) or not value or any(not isinstance(line, str) for line in value):
                raise ValidationError({key: ["Expected nonempty lines of text."]})
        elif key == "claimReview":
            if not isinstance(value, bool):
                raise ValidationError({key: ["Expected a boolean."]})
        elif value is not None and not isinstance(value, str):
            raise ValidationError({key: ["Expected text."]})


def apply(obj, kind, payload):
    for key, field in spec(kind)[1].items():
        if key in payload:
            value = payload[key]
            setattr(obj, field, checked_media(value) if key in MEDIA and value is not None else value)
    obj.full_clean()
    obj.save()


@never_cache
@require_http_methods(["GET", "POST"])
def collection(request, kind):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if spec(kind) is None:
        return failure("not_found", 404, "Collection not found.")
    if request.method == "GET":
        return collection_response(kind)
    payload = parse_json(request)
    try:
        validate_payload(kind, payload, creating=True)
        with transaction.atomic():
            list(rows(kind).select_for_update())
            stale = match_collection(request, kind)
            if stale:
                return stale
            model = spec(kind)[0]
            maximum = rows(kind).aggregate(Max("position"))["position__max"]
            obj = model(source_key=f"{kind}:authored:{uuid.uuid4().hex}", position=maximum + 1 if maximum is not None else 0)
            obj.updated_by = request.user
            apply(obj, kind, payload)
            AuditEvent.objects.create(actor=request.user, action="collection_item_create", target_type=kind, target_key=str(obj.id))
    except ValidationError as exc:
        return validation_response(exc)
    response = draft_response(item_data(kind, obj), obj, status=201, parentETag=aggregate_etag(kind))
    return response


@never_cache
@require_http_methods(["GET", "PATCH", "DELETE"])
def detail(request, kind, item_id):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if spec(kind) is None:
        return failure("not_found", 404, "Collection not found.")
    model, _, ref_name = spec(kind)
    if request.method == "GET":
        obj = model.objects.filter(pk=item_id, archived=False).first()
        return draft_response(item_data(kind, obj), obj, parentETag=aggregate_etag(kind)) if obj else failure("not_found", 404, "Item not found.")
    payload = parse_json(request) if request.method == "PATCH" else None
    try:
        if request.method == "PATCH":
            validate_payload(kind, payload)
        with transaction.atomic():
            obj = model.objects.select_for_update().filter(pk=item_id, archived=False).first()
            if obj is None:
                return failure("not_found", 404, "Item not found.")
            stale = match(request, obj)
            if stale:
                return stale
            if request.method == "DELETE":
                # Draft page refs must remain valid after archive. Published snapshots keep old IDs.
                for section in PageSection.objects.select_for_update().select_related("page"):
                    refs = section.record_refs
                    if str(obj.id) in refs.get(ref_name, []):
                        refs[ref_name] = [value for value in refs[ref_name] if value != str(obj.id)]
                        section.record_refs = refs
                        section.draft_version += 1
                        section.save()
                        section.page.draft_version += 1
                        section.page.updated_by = request.user
                        section.page.save()
                obj.archived = True
                obj.draft_version += 1
                obj.updated_by = request.user
                obj.save()
                SeedLedger.objects.filter(source_key=obj.source_key).update(tombstone=True)
                AuditEvent.objects.create(actor=request.user, action="collection_item_archive", target_type=kind, target_key=str(obj.id))
                response = success({"archived": True})
                response["ETag"] = aggregate_etag(kind)
                return response
            obj.draft_version += 1
            obj.updated_by = request.user
            apply(obj, kind, payload)
            AuditEvent.objects.create(actor=request.user, action="collection_item_edit", target_type=kind, target_key=str(obj.id))
    except ValidationError as exc:
        return validation_response(exc)
    return draft_response(item_data(kind, obj), obj, parentETag=aggregate_etag(kind))


@never_cache
@require_http_methods(["PATCH"])
def order(request, kind):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if spec(kind) is None:
        return failure("not_found", 404, "Collection not found.")
    payload = parse_json(request)
    ids = payload.get("ids") if payload else None
    try:
        with transaction.atomic():
            items = list(rows(kind).select_for_update())
            stale = match_collection(request, kind)
            if stale:
                return stale
            if not isinstance(ids, list) or len(ids) != len(items) or len(set(ids)) != len(ids) or set(ids) != {str(item.id) for item in items}:
                raise ValidationError({"ids": ["Provide every active item ID exactly once."]})
            model = spec(kind)[0]
            model.objects.filter(pk__in=[item.id for item in items]).update(position=F("position") + 1000 + len(items))
            by_id = {str(item.id): item for item in items}
            for position, item_id in enumerate(ids):
                item = by_id[item_id]
                item.position = position
                item.draft_version += 1
                item.updated_by = request.user
                item.save()
            AuditEvent.objects.create(actor=request.user, action="collection_reorder", target_type=kind, target_key="all")
    except ValidationError as exc:
        return validation_response(exc)
    return collection_response(kind)


@never_cache
@require_http_methods(["GET"])
def preview(request, kind):
    return collection(request, kind)


@never_cache
@require_http_methods(["POST"])
def publish_collection(request, kind):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    if spec(kind) is None:
        return failure("not_found", 404, "Collection not found.")
    try:
        with transaction.atomic():
            list(rows(kind).select_for_update())
            stale = match_collection(request, kind)
            if stale:
                return stale
            if kind == "hero-slides" and not rows(kind).exists():
                return failure("validation_error", 400, "Check the highlighted fields.", {"heroSlides": ["Keep at least one active slide."]})
            release = publish(kind + ":all", request.user)
    except (ValidationError, ValueError) as exc:
        return validation_response(exc if isinstance(exc, ValidationError) else ValidationError(str(exc)))
    return success({"revisionId": release.revision_map[kind + ":all"], "releaseId": str(release.id), "publishedAt": release.created_at.isoformat()})


@never_cache
@require_http_methods(["GET"])
def revisions(request, kind):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if spec(kind) is None:
        return failure("not_found", 404, "Collection not found.")
    entries = ContentRevision.objects.filter(content_type=kind, content_key="all").order_by("-revision_number")
    return success([{"id": str(item.id), "revisionNumber": item.revision_number, "createdAt": item.created_at.isoformat(), "checksum": item.checksum} for item in entries])


@never_cache
@require_http_methods(["POST"])
def restore(request, kind, revision_id):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    if spec(kind) is None:
        return failure("not_found", 404, "Collection not found.")
    revision = ContentRevision.objects.filter(pk=revision_id, content_type=kind, content_key="all").first()
    if revision is None:
        return failure("not_found", 404, "Collection revision not found.")
    try:
        with transaction.atomic():
            model = spec(kind)[0]
            current = list(model.objects.select_for_update().all())
            stale = match_collection(request, kind)
            if stale:
                return stale
            saved = {str(item.id): item for item in current}
            target_ids = {item["id"] for item in revision.snapshot}
            for item in current:
                if str(item.id) not in target_ids:
                    item.archived = True
                    item.draft_version += 1
                    item.save()
            model.objects.filter(pk__in=[item.id for item in current]).update(position=F("position") + 1000 + len(current))
            for position, row in enumerate(revision.snapshot):
                item = saved.get(row["id"])
                new_item = item is None
                if item is None:
                    item = model(id=uuid.UUID(row["id"]), source_key=f"{kind}:restored:{row['id']}")
                item.archived = False
                item.position = position
                item.draft_version += 1
                item.updated_by = request.user
                payload = {key: row[key] for key in spec(kind)[1] if key in row}
                if kind == "testimonials" and "claimReview" not in payload and new_item:
                    payload["claimReview"] = True
                validate_payload(kind, payload)
                apply(item, kind, payload)
            AuditEvent.objects.create(actor=request.user, action="collection_restore", target_type=kind, target_key="all", metadata={"revisionId": str(revision.id)})
    except ValidationError as exc:
        return validation_response(exc)
    return collection_response(kind)
