import json

from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from accounts.models import AuditEvent
from accounts.views import ROLE_PERMISSIONS, parse_json, require_action
from config.http import failure, success
from content.models import PublishedContent
from media_library.models import MediaAsset
from projects.models import Project
from services.models import Service
from submissions.models import CareerSubmission, ContactSubmission


def page_args(request):
    try:
        limit = int(request.GET.get("limit", "20"))
        offset = int(request.GET.get("offset", "0"))
        if not 1 <= limit <= 50 or offset < 0:
            raise ValueError
        return limit, offset
    except ValueError:
        return None


@never_cache
@require_http_methods(["GET"])
def overview(request):
    if not request.user.is_authenticated:
        return failure("unauthenticated", 401, "Staff session required.")
    if not any(request.user.groups.filter(name=role).exists() for role in ROLE_PERMISSIONS):
        return failure("forbidden", 403, "Insufficient permission.")
    data = {}
    if require_action(request, "content.edit") is None:
        data["content"] = {
            "services": {"draft": Service.objects.filter(archived=False).count(), "published": PublishedContent.objects.filter(content_type="service").count()},
            "projects": {"draft": Project.objects.filter(archived=False).count(), "published": PublishedContent.objects.filter(content_type="project").count()},
            "pendingMedia": MediaAsset.objects.filter(state="pending").count(),
        }
    if require_action(request, "submissions.review") is None:
        data["submissions"] = {
            "unreadContact": ContactSubmission.objects.filter(status="received").count(),
            "unreadCareers": CareerSubmission.objects.filter(status="received").count(),
        }
    if require_action(request, "audit.read") is None:
        data["recentAuditEvents"] = [
            {"id": str(event.id), "action": event.action, "targetType": event.target_type,
             "targetKey": event.target_key, "createdAt": event.created_at.isoformat()}
            for event in AuditEvent.objects.order_by("-created_at")[:10]
        ]
    return success(data)


def submission_data(record, kind):
    data = {
        "id": str(record.id), "firstName": record.first_name, "lastName": record.last_name,
        "email": record.email, "phone": record.phone, "company": record.company,
        "message": record.message, "status": record.status,
        "createdAt": record.created_at.isoformat(), "retentionDueAt": record.retention_due_at.isoformat(),
    }
    if kind == "careers":
        data.update({"expertise": record.expertise, "experience": record.experience,
                     "originalFilename": record.original_filename, "mime": record.mime,
                     "byteCount": record.byte_count, "scanStatus": record.scan_status})
    return data


@never_cache
@require_http_methods(["GET"])
def submission_list(request, kind):
    denied = require_action(request, "submissions.review")
    if denied:
        return denied
    if kind not in ("contact", "careers"):
        return failure("not_found", 404, "Not found.")
    args = page_args(request)
    if args is None:
        return failure("validation_error", 400, "Check the highlighted fields.", {"limit": ["Limit must be 1 to 50 and offset nonnegative."]})
    limit, offset = args
    model = ContactSubmission if kind == "contact" else CareerSubmission
    rows = model.objects.order_by("-created_at", "id")
    total = rows.count()
    return success([submission_data(item, kind) for item in rows[offset:offset + limit]], total=total, limit=limit, offset=offset)


@never_cache
@require_http_methods(["GET", "PATCH"])
def submission_detail(request, kind, record_id):
    denied = require_action(request, "submissions.review")
    if denied:
        return denied
    model = ContactSubmission if kind == "contact" else CareerSubmission if kind == "careers" else None
    if model is None:
        return failure("not_found", 404, "Not found.")
    with transaction.atomic():
        record = model.objects.select_for_update().filter(pk=record_id).first()
        if record is None:
            return failure("not_found", 404, "Not found.")
        if request.method == "PATCH":
            payload = parse_json(request)
            if payload is None or set(payload) != {"status"} or payload["status"] not in ("received", "reviewed", "closed"):
                return failure("validation_error", 400, "Check the highlighted fields.", {"status": ["Choose a valid status."]})
            record.status = payload["status"]
            record.save(update_fields=["status"])
            AuditEvent.objects.create(actor=request.user, action="submission_status", target_type=kind, target_key=str(record.id), metadata={"status": record.status})
    return success(submission_data(record, kind))


@never_cache
@require_http_methods(["POST"])
def career_download(request, record_id):
    denied = require_action(request, "submissions.review")
    if denied:
        return denied
    record = CareerSubmission.objects.filter(pk=record_id).first()
    if record is None:
        return failure("not_found", 404, "Not found.")
    if record.scan_status != "clean":
        return failure("forbidden", 403, "Resume is not cleared for access.")
    return failure("temporarily_unavailable", 503, "Private download service is unavailable.")


@never_cache
@require_http_methods(["GET"])
def audit_events(request):
    denied = require_action(request, "audit.read")
    if denied:
        return denied
    args = page_args(request)
    if args is None:
        return failure("validation_error", 400, "Check the highlighted fields.", {"limit": ["Invalid pagination."]})
    limit, offset = args
    rows = AuditEvent.objects.order_by("-created_at", "id")
    return success([{"id": str(event.id), "actorId": str(event.actor_id) if event.actor_id else None,
                     "action": event.action, "targetType": event.target_type, "targetKey": event.target_key,
                     "createdAt": event.created_at.isoformat(), "metadata": event.metadata}
                    for event in rows[offset:offset + limit]], total=rows.count(), limit=limit, offset=offset)


@never_cache
@require_http_methods(["GET"])
def roles(request):
    denied = require_action(request, "staff.manage")
    if denied:
        return denied
    return success([{"name": role, "permissions": permissions} for role, permissions in ROLE_PERMISSIONS.items()])
