import uuid

from django.core.exceptions import ObjectDoesNotExist, ValidationError
from django.db import transaction
from django.db.models import Max
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from accounts.models import AuditEvent
from accounts.views import parse_json, require_action
from config.http import failure, success
from content.admin_api import draft_response, list_etag, match, validation_response, CONFLICT
from content.lifecycle import publish
from content.domain_order import reorder, publish_order
from content.models import ContentRevision, PublishedContent, SeedLedger
from content.snapshots import detail_preview, project_data
from projects.models import Project, ProjectGalleryItem, ProjectHighlight, ProjectScopeGroup, ProjectScopeItem
from services.admin_api import checked_media


FIELDS = {"tag": "tag", "cardTitle": "card_title", "cardDescription": "card_description",
          "title": "detail_title", "subtitle": "subtitle", "description": "description",
          "detailedDescription": "detailed_description", "visible": "visible"}
MEDIA_FIELDS = {"cardImage": "card_image", "mainImage": "main_image"}
CHILD_FIELDS = {"scopeOfWork", "highlights", "gallery"}


def admin_data(item):
    data = {**project_data(item), "order": item.position, "cardTitle": item.card_title,
            "cardDescription": item.card_description, "visible": item.visible}
    overrides = {str(row.id): row.alt_override for row in item.gallery.all()}
    for row in data["gallery"]:
        row["altOverride"] = overrides[row["id"]]
    return data


def check_rows(rows, kind):
    if not isinstance(rows, list) or len(rows) > 100:
        raise ValidationError({kind: ["Expected an ordered list."]})
    ids = []
    for position, row in enumerate(rows):
        if not isinstance(row, dict) or row.get("order") != position:
            raise ValidationError({kind: ["Orders must be contiguous from zero."]})
        if "id" in row:
            try:
                uuid.UUID(str(row["id"]))
            except (ValueError, TypeError):
                raise ValidationError({kind: ["Invalid child ID."]})
            ids.append(row["id"])
        if kind == "scopeOfWork":
            if not isinstance(row.get("title"), str) or not row["title"].strip() or not set(row).issubset({"id", "order", "title", "items"}):
                raise ValidationError({kind: ["Invalid scope group."]})
            check_rows(row.get("items"), "scopeItems")
        elif kind == "gallery":
            if not set(row).issubset({"id", "order", "media", "altOverride"}) or "media" not in row or not isinstance(row.get("altOverride", ""), str):
                raise ValidationError({kind: ["Invalid gallery item."]})
            checked_media(row["media"])
        else:
            if not isinstance(row.get("text"), str) or not row["text"].strip() or not set(row).issubset({"id", "order", "text"}):
                raise ValidationError({kind: ["Invalid text item."]})
    if len(ids) != len(set(ids)):
        raise ValidationError({kind: ["Duplicate child ID."]})


def validate_payload(payload, creating=False):
    allowed = set(FIELDS) | set(MEDIA_FIELDS) | CHILD_FIELDS | ({"slug"} if creating else set())
    if creating and not {"slug", "cardTitle", "cardImage", "mainImage", "title"}.issubset(payload):
        raise ValidationError({"project": ["Slug, title, and images are required."]})
    if creating and payload.get("slug") in ("order", "publish-order"):
        raise ValidationError({"slug": ["This slug is reserved for collection operations."]})
    if not payload or not set(payload).issubset(allowed):
        raise ValidationError({"project": ["Unknown or empty fields."]})
    if "visible" in payload and not isinstance(payload["visible"], bool):
        raise ValidationError({"visible": ["Expected a boolean."]})
    for key in set(payload) & (set(FIELDS) - {"visible"}):
        if not isinstance(payload[key], str):
            raise ValidationError({key: ["Expected text."]})
    for kind in CHILD_FIELDS & set(payload):
        check_rows(payload[kind], kind)


def apply_fields(item, payload):
    for key, field in FIELDS.items():
        if key in payload:
            setattr(item, field, payload[key])
    for key, field in MEDIA_FIELDS.items():
        if key in payload:
            setattr(item, field, checked_media(payload[key]))
    item.full_clean()


def replace_children(item, payload):
    for row in payload.get("scopeOfWork", []):
        if row.get("id") and ProjectScopeGroup.objects.filter(pk=row["id"]).exclude(project=item).exists():
            raise ValidationError({"scopeOfWork": ["Scope ID belongs to another project."]})
        for child in row["items"]:
            if child.get("id") and ProjectScopeItem.objects.filter(pk=child["id"]).exclude(group__project=item).exists():
                raise ValidationError({"scopeOfWork": ["Scope item ID belongs to another project."]})
    for kind, model in (("highlights", ProjectHighlight), ("gallery", ProjectGalleryItem)):
        for row in payload.get(kind, []):
            if row.get("id") and model.objects.filter(pk=row["id"]).exclude(project=item).exists():
                raise ValidationError({kind: ["Child ID belongs to another project."]})
    if "scopeOfWork" in payload:
        groups = payload["scopeOfWork"]
        item.scope_groups.all().delete()
        for group_data in groups:
            group = ProjectScopeGroup.objects.create(id=uuid.UUID(group_data["id"]) if "id" in group_data else uuid.uuid4(),
                                                     project=item, position=group_data["order"], title=group_data["title"])
            for child in group_data["items"]:
                ProjectScopeItem.objects.create(id=uuid.UUID(child["id"]) if "id" in child else uuid.uuid4(),
                                                group=group, position=child["order"], text=child["text"])
    if "highlights" in payload:
        item.highlights.all().delete()
        for row in payload["highlights"]:
            ProjectHighlight.objects.create(id=uuid.UUID(row["id"]) if "id" in row else uuid.uuid4(),
                                            project=item, position=row["order"], text=row["text"])
    if "gallery" in payload:
        prepared = [(row, checked_media(row["media"])) for row in payload["gallery"]]
        item.gallery.all().delete()
        for row, media in prepared:
            ProjectGalleryItem.objects.create(id=uuid.UUID(row["id"]) if "id" in row else uuid.uuid4(),
                                              project=item, position=row["order"], media=media,
                                              alt_override=row.get("altOverride", ""))


@never_cache
@require_http_methods(["GET", "POST"])
def collection(request):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if request.method == "GET":
        rows = Project.objects.filter(archived=False).order_by("position")
        response = success([admin_data(item) for item in rows], total=rows.count())
        response["ETag"] = list_etag(Project, "projects")
        return response
    payload = parse_json(request)
    if payload is None:
        return failure("validation_error", 400, "Check the highlighted fields.", {"project": ["Expected JSON object."]})
    try:
        validate_payload(payload, creating=True)
        with transaction.atomic():
            list(Project.objects.select_for_update().filter(archived=False))
            if request.headers.get("If-Match") != list_etag(Project, "projects"):
                return failure("conflict", 409, CONFLICT)
            max_position = Project.objects.aggregate(Max("position"))["position__max"]
            item = Project(slug=payload["slug"], source_key="project:authored:" + uuid.uuid4().hex,
                           position=max_position + 1 if max_position is not None else 0,
                           card_title=payload["cardTitle"])
            apply_fields(item, payload)
            item.updated_by = request.user
            item.save()
            replace_children(item, payload)
            AuditEvent.objects.create(actor=request.user, action="project_create", target_type="project", target_key=item.slug)
    except ValidationError as exc:
        return validation_response(exc)
    return draft_response(admin_data(item), item, status=201)


def order(request):
    return reorder(request, "projects", Project, admin_data)


def publish_list_order(request):
    return publish_order(request, "projects", Project)


@never_cache
@require_http_methods(["GET", "PATCH", "DELETE"])
def detail(request, slug):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if request.method == "GET":
        item = Project.objects.filter(slug=slug, archived=False).first()
        return draft_response(admin_data(item), item) if item else failure("not_found", 404, "Project not found.")
    payload = parse_json(request) if request.method == "PATCH" else None
    try:
        if request.method == "PATCH":
            if payload is None:
                raise ValidationError({"project": ["Expected JSON object."]})
            validate_payload(payload)
        with transaction.atomic():
            item = Project.objects.select_for_update().filter(slug=slug, archived=False).first()
            if item is None:
                return failure("not_found", 404, "Project not found.")
            stale = match(request, item)
            if stale:
                return stale
            if request.method == "DELETE":
                if PublishedContent.objects.filter(content_type="projects", content_key=slug).exists():
                    return failure("conflict", 409, "Published project cannot be archived.")
                item.archived = True
                item.draft_version += 1
                item.save()
                SeedLedger.objects.filter(source_key=item.source_key).update(tombstone=True)
                AuditEvent.objects.create(actor=request.user, action="project_archive", target_type="project", target_key=slug)
                response = success({"archived": True})
                response["ETag"] = list_etag(Project, "projects")
                return response
            apply_fields(item, payload)
            item.draft_version += 1
            item.updated_by = request.user
            item.save()
            replace_children(item, payload)
            AuditEvent.objects.create(actor=request.user, action="project_edit", target_type="project", target_key=slug)
    except ValidationError as exc:
        return validation_response(exc)
    return draft_response(admin_data(item), item)


@never_cache
@require_http_methods(["GET"])
def preview(request, slug):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    item = Project.objects.filter(slug=slug, archived=False).first()
    return draft_response(detail_preview("projects", slug, project_data(item)), item) if item else failure("not_found", 404, "Project not found.")


@never_cache
@require_http_methods(["POST"])
def publish_project(request, slug):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    try:
        with transaction.atomic():
            item = Project.objects.select_for_update().filter(slug=slug, archived=False).first()
            if item is None:
                return failure("not_found", 404, "Project not found.")
            stale = match(request, item)
            if stale:
                return stale
            release = publish("projects:" + slug, request.user)
    except (ValidationError, ValueError, ObjectDoesNotExist) as exc:
        return validation_response(exc if isinstance(exc, ValidationError) else ValidationError(str(exc)))
    return success({"revisionId": release.revision_map.get("projects:" + slug), "releaseId": str(release.id),
                    "unpublished": "projects:" + slug not in release.revision_map,
                    "publishedAt": release.created_at.isoformat()})


@never_cache
@require_http_methods(["GET"])
def revisions(request, slug):
    denied = require_action(request, "content.edit")
    if denied:
        return denied
    if not Project.objects.filter(slug=slug, archived=False).exists():
        return failure("not_found", 404, "Project not found.")
    rows = ContentRevision.objects.filter(content_type="projects", content_key=slug).order_by("-revision_number")
    return success([{"id": str(row.id), "revisionNumber": row.revision_number,
                     "createdAt": row.created_at.isoformat(), "checksum": row.checksum} for row in rows])


@never_cache
@require_http_methods(["POST"])
def restore(request, slug, revision_id):
    denied = require_action(request, "content.publish")
    if denied:
        return denied
    revision = ContentRevision.objects.filter(pk=revision_id, content_type="projects", content_key=slug).first()
    if revision is None or "_draft" not in revision.snapshot:
        return failure("not_found", 404, "Project revision not found.")
    state = revision.snapshot["_draft"]
    try:
        with transaction.atomic():
            item = Project.objects.select_for_update().filter(slug=slug, archived=False).first()
            if item is None:
                return failure("not_found", 404, "Project not found.")
            stale = match(request, item)
            if stale:
                return stale
            payload = {key: state[key] for key in FIELDS}
            payload.update({"cardImage": state["cardImageId"], "mainImage": state["mainImageId"],
                            "scopeOfWork": state["scopeOfWork"], "highlights": state["highlights"],
                            "gallery": [{"id": row["id"], "order": row["order"], "media": row["mediaId"],
                                         "altOverride": row["altOverride"]} for row in state["gallery"]]})
            validate_payload(payload)
            apply_fields(item, payload)
            item.draft_version += 1
            item.updated_by = request.user
            item.save()
            replace_children(item, payload)
            AuditEvent.objects.create(actor=request.user, action="project_restore", target_type="project", target_key=slug,
                                      metadata={"revisionId": str(revision.id)})
    except ValidationError as exc:
        return validation_response(exc)
    return draft_response(admin_data(item), item)
