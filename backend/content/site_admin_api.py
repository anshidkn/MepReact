"""Site singleton editing with atomic navigation/footer/social updates."""

import uuid

from django.core.exceptions import ValidationError
from django.db import transaction
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from accounts.models import AuditEvent
from accounts.views import parse_json, require_action
from config.http import failure, success
from content.admin_api import draft_response, match, validation_response
from content.lifecycle import publish
from content.models import ContentRevision, OrderedSiteLink, SeedLedger, SiteSettings
from content.snapshots import site_data
from services.admin_api import checked_media


def site():
    return SiteSettings.objects.filter(key="site", archived=False).first()


def check_links(rows, group, nested=False):
    if not isinstance(rows, list) or len(rows) > 100:
        raise ValidationError({group: ["Expected an ordered link list."]})
    seen = set()
    for index, row in enumerate(rows):
        keys = {"label", "path", "enabled", "order", "id"}
        if group == "navigation" and not nested:
            keys.add("children")
        if group == "social":
            keys |= {"url", "icon"}
        if not isinstance(row, dict) or not set(row).issubset(keys) or row.get("order") != index or not isinstance(row.get("label"), str) or not isinstance(row.get("enabled", True), bool):
            raise ValidationError({group: ["Invalid link or order."]})
        if row.get("path") is not None and not isinstance(row["path"], str):
            raise ValidationError({group: ["Invalid path."]})
        if row.get("id"):
            try:
                key = str(uuid.UUID(str(row["id"])))
            except (ValueError, TypeError):
                raise ValidationError({group: ["Invalid link ID."]})
            if key in seen:
                raise ValidationError({group: ["Duplicate link ID."]})
            seen.add(key)
        if group == "social":
            if not isinstance(row.get("url"), str) or not row["url"].startswith("https://") or row.get("icon") is None:
                raise ValidationError({group: ["HTTPS URL and icon are required."]})
            checked_media(row["icon"])
        if group == "navigation" and not nested:
            check_links(row.get("children", []), group, nested=True)


def replace_links(obj, group, rows):
    # Keep the submitted IDs when present, including after restoring an older revision.
    existing = {str(link.id): link for link in obj.links.filter(group=group)}
    submitted = set()
    def collect(items):
        for row in items:
            if row.get("id"):
                submitted.add(str(row["id"]))
            collect(row.get("children", []))
    collect(rows)
    SeedLedger.objects.filter(source_key__in=[link.source_key for key, link in existing.items() if key not in submitted]).update(tombstone=True)
    obj.links.filter(group=group).delete()

    def insert(row, position, parent=None):
        source_key = existing[str(row["id"])].source_key if row.get("id") and str(row["id"]) in existing else f"site:authored:{group}:{uuid.uuid4().hex}"
        data = {"site": obj, "source_key": source_key, "group": group, "parent": parent,
                "label": row["label"], "path": row.get("path"), "position": position,
                "enabled": row.get("enabled", True)}
        if row.get("id"):
            data["id"] = row["id"]
        if group == "social":
            data["url"] = row["url"]
            data["icon"] = checked_media(row["icon"]) if row.get("icon") else None
        return OrderedSiteLink.objects.create(**data)

    for position, row in enumerate(rows):
        parent = insert(row, position)
        if group == "navigation":
            for child_position, child in enumerate(row.get("children", [])):
                insert(child, child_position, parent)


def apply(obj, payload):
    allowed = {"brand", "navigation", "contact", "social", "footer"}
    if not isinstance(payload, dict) or not payload or not set(payload).issubset(allowed):
        raise ValidationError({"site": ["Unknown or empty site patch."]})
    if "brand" in payload:
        brand = payload["brand"]
        if not isinstance(brand, dict) or not set(brand).issubset({"displayName", "logoLight", "logoDark"}):
            raise ValidationError({"brand": ["Invalid brand."]})
        if "displayName" in brand:
            obj.display_name = brand["displayName"]
        for key, attr in (("logoLight", "logo_light"), ("logoDark", "logo_dark")):
            if key in brand:
                setattr(obj, attr, checked_media(brand[key]))
    if "contact" in payload:
        fields = {"address": "address", "phone": "phone", "email": "email", "website": "website", "mapEmbedUrl": "map_embed_url"}
        data = payload["contact"]
        if not isinstance(data, dict) or not set(data).issubset(fields):
            raise ValidationError({"contact": ["Invalid contact fields."]})
        for key, value in data.items():
            setattr(obj, fields[key], value)
    if "footer" in payload:
        fields = {"displayNameLines": "display_name_lines", "description": "footer_description", "copyrightTemplate": "copyright_template"}
        headings = {"quickLinksHeading", "serviceLinksHeading", "companyHeading", "socialHeading"}
        data = payload["footer"]
        if not isinstance(data, dict) or not set(data).issubset(set(fields) | headings | {"quickLinks", "serviceLinks"}):
            raise ValidationError({"footer": ["Invalid footer fields."]})
        for key in set(data) & set(fields):
            setattr(obj, fields[key], data[key])
        for key in set(data) & headings:
            obj.footer_headings[key] = data[key]
    for key, group in (("navigation", "navigation"), ("social", "social")):
        if key in payload:
            check_links(payload[key], group)
    if "footer" in payload:
        for key, group in (("quickLinks", "footer_quick"), ("serviceLinks", "footer_service")):
            if key in payload["footer"]:
                check_links(payload["footer"][key], group)
    obj.full_clean()
    obj.save()
    for key in ("navigation", "social"):
        if key in payload:
            for row in payload[key]:
                if row.get("id") and OrderedSiteLink.objects.filter(pk=row["id"]).exclude(site=obj, group=key).exists():
                    raise ValidationError({key: ["Link ID belongs to another group."]})
            replace_links(obj, key, payload[key])
    if "footer" in payload:
        for key, group in (("quickLinks", "footer_quick"), ("serviceLinks", "footer_service")):
            if key in payload["footer"]:
                replace_links(obj, group, payload["footer"][key])


@never_cache
@require_http_methods(["GET", "PATCH"])
def detail(request):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if request.method == "GET":
        obj = site()
        return draft_response(site_data(obj), obj) if obj else failure("not_found", 404, "Site not found.")
    payload = parse_json(request)
    if payload is None:
        return failure("validation_error", 400, "Check the highlighted fields.", {"site": ["Expected JSON object."]})
    try:
        with transaction.atomic():
            obj = SiteSettings.objects.select_for_update().filter(key="site", archived=False).first()
            if obj is None:
                return failure("not_found", 404, "Site not found.")
            stale = match(request, obj)
            if stale:
                return stale
            obj.draft_version += 1
            obj.updated_by = request.user
            apply(obj, payload)
            AuditEvent.objects.create(actor=request.user, action="site_edit", target_type="site", target_key="site")
    except (ValidationError, ValueError) as exc:
        return validation_response(exc if isinstance(exc, ValidationError) else ValidationError(str(exc)))
    return draft_response(site_data(obj), obj)


@never_cache
@require_http_methods(["GET"])
def preview(request):
    return detail(request)


@never_cache
@require_http_methods(["POST"])
def publish_site(request):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    try:
        with transaction.atomic():
            obj = SiteSettings.objects.select_for_update().filter(key="site", archived=False).first()
            if obj is None:
                return failure("not_found", 404, "Site not found.")
            stale = match(request, obj)
            if stale:
                return stale
            release = publish("site:site", request.user)
    except (ValidationError, ValueError) as exc:
        return validation_response(exc if isinstance(exc, ValidationError) else ValidationError(str(exc)))
    return success({"revisionId": release.revision_map["site:site"], "releaseId": str(release.id), "publishedAt": release.created_at.isoformat()})


@never_cache
@require_http_methods(["GET"])
def revisions(request):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    rows = ContentRevision.objects.filter(content_type="site", content_key="site").order_by("-revision_number")
    return success([{"id": str(row.id), "revisionNumber": row.revision_number, "createdAt": row.created_at.isoformat(), "checksum": row.checksum} for row in rows])


@never_cache
@require_http_methods(["POST"])
def restore(request, revision_id):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    revision = ContentRevision.objects.filter(pk=revision_id, content_type="site", content_key="site").first()
    if revision is None:
        return failure("not_found", 404, "Site revision not found.")
    try:
        with transaction.atomic():
            obj = SiteSettings.objects.select_for_update().get(key="site")
            stale = match(request, obj)
            if stale:
                return stale
            obj.draft_version += 1
            obj.updated_by = request.user
            apply(obj, revision.snapshot)
            AuditEvent.objects.create(actor=request.user, action="site_restore", target_type="site", target_key="site", metadata={"revisionId": str(revision.id)})
    except ValidationError as exc:
        return validation_response(exc)
    return draft_response(site_data(obj), obj)
