"""Protected fixed-page draft, preview, publication and revision endpoints."""

from django.core.exceptions import ValidationError
import hashlib
import json
import uuid
from django.db import transaction
from django.db.models import F
from django.http import HttpResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from accounts.models import AuditEvent
from accounts.views import parse_json, require_action
from config.http import failure, success
from content.lifecycle import publish, restore_page
from content.models import ContentRevision, HeroSlide, Industry, Page, PageSection, Partner, SectionMedia, Testimonial
from content.schema import REGISTRY, validate_section
from content.snapshots import page_data, section_data
from media_library.models import MediaAsset
from media_library.storage import MediaDeliveryError, delivery_url
from services.models import Service
from projects.models import Project


CONFLICT = "This draft changed since you opened it. Refresh before saving."


def etag(obj):
    return f'"draft-{obj.id}-{obj.draft_version}"'


def list_etag(model, kind):
    values = list(model.objects.filter(archived=False).order_by("position", "id").values_list("id", "draft_version", "position"))
    state = [(str(item_id), version, position) for item_id, version, position in values]
    return f'"draft-{kind}-{hashlib.sha256(json.dumps(state, separators=(",", ":")).encode()).hexdigest()}"'


def match(request, obj):
    if request.headers.get("If-Match") != etag(obj):
        return failure("conflict", 409, CONFLICT)
    return None


def get_page(key):
    return Page.objects.filter(key=key, archived=False).first() if key in REGISTRY else None


def draft_response(data, obj, status=200, **meta):
    response = success(data, status=status, draftVersion=obj.draft_version, **meta)
    response["ETag"] = etag(obj)
    return response


def validation_response(exc):
    fields = exc.message_dict if hasattr(exc, "message_dict") else {"nonFieldErrors": exc.messages}
    return failure("validation_error", 400, "Check the highlighted fields.", fields)


def validate_references(content, refs):
    def inspect(value):
        if isinstance(value, dict):
            if {"id", "url", "alt", "width", "height", "focalPoint"}.issubset(value):
                media = MediaAsset.objects.filter(pk=value["id"], state="ready").first()
                if media is None:
                    raise ValidationError({"media": ["Referenced media is not ready."]})
                try:
                    delivery_url(media)
                except MediaDeliveryError as exc:
                    raise ValidationError({"media": [str(exc)]}) from exc
            for item in value.values():
                inspect(item)
        elif isinstance(value, list):
            for item in value:
                inspect(item)
    inspect(content)
    models = {"slideIds": HeroSlide, "partnerDisplayIds": Partner, "industryIds": Industry, "testimonialIds": Testimonial}
    for name, model in models.items():
        if name in refs and any(not model.objects.filter(pk=item, archived=False).exists() for item in refs[name]):
            raise ValidationError({"recordRefs": [f"Unknown active {name} item."]})
    for name, model in (("serviceSlugs", Service), ("projectSlugs", Project)):
        if name in refs and any(not model.objects.filter(slug=item, archived=False).exists() for item in refs[name]):
            raise ValidationError({"recordRefs": [f"Unknown {name} record."]})
    for name, model in (("serviceSlug", Service), ("projectSlug", Project)):
        if name in refs and refs[name] != "{slug}" and not model.objects.filter(slug=refs[name], archived=False).exists():
            raise ValidationError({"recordRefs": [f"Unknown {name} record."]})


def validate_destinations(old, new):
    def visit(before, after):
        if isinstance(after, dict):
            if "target" in after and isinstance(before, dict) and after["target"] != before.get("target"):
                target = after["target"]
                if not isinstance(target, str) or not (target.startswith("https://") or target.startswith("/") and not target.startswith("//")):
                    raise ValidationError({"content": ["Changed destination must be an internal path or HTTPS URL."]})
            for key, value in after.items():
                visit(before.get(key) if isinstance(before, dict) else None, value)
        elif isinstance(after, list):
            for index, value in enumerate(after):
                visit(before[index] if isinstance(before, list) and index < len(before) else None, value)
    visit(old, new)


@never_cache
@require_http_methods(["GET", "PATCH"])
def page_detail(request, key):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if request.method == "GET":
        page = get_page(key)
        if page is None:
            return failure("not_found", 404, "Page not found.")
        return draft_response({"key": page.key, "title": page.title, "metaDescription": page.meta_description}, page)
    with transaction.atomic():
        page = Page.objects.select_for_update().filter(key=key, archived=False).first() if key in REGISTRY else None
        if page is None:
            return failure("not_found", 404, "Page not found.")
        stale = match(request, page)
        if stale:
            return stale
        payload = parse_json(request)
        if payload is None or not payload or not set(payload).issubset({"title", "metaDescription"}):
            return failure("validation_error", 400, "Check the highlighted fields.", {"page": ["Unknown or empty patch."]})
        if "title" in payload:
            page.title = payload["title"]
        if "metaDescription" in payload:
            page.meta_description = payload["metaDescription"]
        page.draft_version += 1
        page.updated_by = request.user
        try:
            page.full_clean()
        except ValidationError as exc:
            return validation_response(exc)
        page.save()
        AuditEvent.objects.create(actor=request.user, action="page_edit", target_type="page", target_key=key)
    return draft_response({"key": page.key, "title": page.title, "metaDescription": page.meta_description}, page)


@never_cache
@require_http_methods(["GET"])
def sections(request, key):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    page = get_page(key)
    if page is None:
        return failure("not_found", 404, "Page not found.")
    return draft_response([section_data(item) for item in page.sections.order_by("position")], page)


@never_cache
@require_http_methods(["GET", "PATCH"])
def section_detail(request, key, section_key):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if request.method == "GET":
        section = PageSection.objects.select_related("page").filter(page__key=key, key=section_key).first() if key in REGISTRY else None
        if section is None:
            return failure("not_found", 404, "Section not found.")
        return draft_response(section_data(section), section, parentETag=etag(section.page))
    with transaction.atomic():
        page = Page.objects.select_for_update().filter(key=key, archived=False).first() if key in REGISTRY else None
        section = PageSection.objects.select_for_update().filter(page=page, key=section_key).first() if page else None
        if section is None:
            return failure("not_found", 404, "Section not found.")
        stale = match(request, section)
        if stale:
            return stale
        payload = parse_json(request)
        if payload is None or not payload or not set(payload).issubset({"content", "media", "recordRefs", "enabled"}):
            return failure("validation_error", 400, "Check the highlighted fields.", {"section": ["Unknown or empty patch."]})
        content = payload.get("content", section.content_json)
        refs = payload.get("recordRefs", section.record_refs)
        enabled = payload.get("enabled", section.enabled)
        if not isinstance(enabled, bool):
            return failure("validation_error", 400, "Check the highlighted fields.", {"enabled": ["Expected a boolean."]})
        current_slots = {item.slot: item.media for item in section.media_slots.select_related("media")}
        if "media" in payload:
            if not isinstance(payload["media"], dict):
                return failure("validation_error", 400, "Check the highlighted fields.", {"media": ["Expected media slots."]})
            new_slots = {}
            for slot, value in payload["media"].items():
                media_id = value.get("id") if isinstance(value, dict) else value
                try:
                    media = MediaAsset.objects.filter(pk=uuid.UUID(media_id), state="ready").first() if isinstance(media_id, str) else None
                except ValueError:
                    media = None
                if media is None:
                    return failure("validation_error", 400, "Check the highlighted fields.", {"media": [f"Unknown ready media for {slot}."]})
                try:
                    delivery_url(media)
                except MediaDeliveryError as exc:
                    return failure("validation_error", 400, "Check the highlighted fields.", {"media": [str(exc)]})
                new_slots[slot] = media
            current_slots = new_slots
        try:
            validate_section(key, section_key, section.type, content,
                             {slot: str(media.id) for slot, media in current_slots.items()}, refs)
            validate_references(content, refs)
            validate_destinations(section.content_json, content)
        except ValidationError as exc:
            return validation_response(exc)
        section.content_json = content
        section.record_refs = refs
        section.enabled = enabled
        section.draft_version += 1
        section.save()
        if "media" in payload:
            section.media_slots.all().delete()
            for slot, media in current_slots.items():
                SectionMedia.objects.create(section=section, slot=slot, media=media)
        page.draft_version += 1
        page.updated_by = request.user
        page.save()
        AuditEvent.objects.create(actor=request.user, action="section_edit", target_type="section", target_key=f"{key}.{section_key}")
    return draft_response(section_data(section), section, parentETag=etag(page))


@never_cache
@require_http_methods(["PATCH"])
def section_order(request, key):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    with transaction.atomic():
        page = Page.objects.select_for_update().filter(key=key, archived=False).first() if key in REGISTRY else None
        if page is None:
            return failure("not_found", 404, "Page not found.")
        stale = match(request, page)
        if stale:
            return stale
        payload = parse_json(request)
        keys = payload.get("sectionKeys") if payload else None
        if not isinstance(keys, list) or len(keys) != len(REGISTRY[key]) or len(set(keys)) != len(keys) or set(keys) != set(REGISTRY[key]):
            return failure("validation_error", 400, "Check the highlighted fields.", {"sectionKeys": ["Provide each fixed section once."]})
        page.sections.update(position=F("position") + 1000)
        for position, section_key in enumerate(keys):
            section = page.sections.get(key=section_key)
            section.position = position
            section.draft_version += 1
            section.save()
        page.draft_version += 1
        page.updated_by = request.user
        page.save()
        AuditEvent.objects.create(actor=request.user, action="section_reorder", target_type="page", target_key=key)
    return draft_response([section_data(item) for item in page.sections.order_by("position")], page)


@never_cache
@require_http_methods(["GET"])
def preview(request, key):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    page = get_page(key)
    if page is None:
        return failure("not_found", 404, "Page not found.")
    try:
        data = page_data(page)
    except (ValueError, ValidationError) as exc:
        return validation_response(exc if isinstance(exc, ValidationError) else ValidationError(str(exc)))
    return draft_response(data, page)


@never_cache
@require_http_methods(["POST"])
def publish_page(request, key):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    try:
        with transaction.atomic():
            page = Page.objects.select_for_update().filter(key=key, archived=False).first() if key in REGISTRY else None
            if page is None:
                return failure("not_found", 404, "Page not found.")
            stale = match(request, page)
            if stale:
                return stale
            release = publish("pages:" + key, request.user)
    except (ValueError, ValidationError) as exc:
        return validation_response(exc if isinstance(exc, ValidationError) else ValidationError(str(exc)))
    revision_id = release.revision_map["pages:" + key]
    return success({"revisionId": revision_id, "releaseId": str(release.id), "publishedAt": release.created_at.isoformat()})


@never_cache
@require_http_methods(["GET"])
def revisions(request, key):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if get_page(key) is None:
        return failure("not_found", 404, "Page not found.")
    rows = ContentRevision.objects.filter(content_type="pages", content_key=key).order_by("-revision_number")
    return success([{"id": str(item.id), "revisionNumber": item.revision_number,
                     "createdAt": item.created_at.isoformat(), "checksum": item.checksum}
                    for item in rows])


@never_cache
@require_http_methods(["POST"])
def restore(request, key, revision_id):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    try:
        with transaction.atomic():
            page = Page.objects.select_for_update().filter(key=key, archived=False).first() if key in REGISTRY else None
            if page is None:
                return failure("not_found", 404, "Page not found.")
            stale = match(request, page)
            if stale:
                return stale
            page = restore_page(key, revision_id, request.user)
    except ValidationError as exc:
        return validation_response(exc)
    return draft_response(page_data(page), page)
