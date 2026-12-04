from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Exists, OuterRef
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


User = get_user_model()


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
            "services": {"draft": Service.objects.filter(archived=False).count(), "published": PublishedContent.objects.filter(content_type="services").exclude(content_key="all").count()},
            "projects": {"draft": Project.objects.filter(archived=False).count(), "published": PublishedContent.objects.filter(content_type="projects").exclude(content_key="all").count()},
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
    full_access = require_action(request, "audit.read") is None
    if not full_access:
        denied = require_action(request, "audit.content.read")
        if denied:
            return denied
    args = page_args(request)
    if args is None:
        return failure("validation_error", 400, "Check the highlighted fields.", {"limit": ["Invalid pagination."]})
    limit, offset = args
    rows = AuditEvent.objects.order_by("-created_at", "id")
    if not full_access:
        rows = rows.filter(target_type__in=("site", "page", "section", "service", "project", "hero-slides", "partners", "industries", "testimonials", "media"))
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


def staff_data(user):
    return {"id": str(user.pk), "login": user.get_username(), "displayName": user.get_full_name() or user.get_username(),
            "email": user.email, "roles": sorted(user.groups.filter(name__in=ROLE_PERMISSIONS).values_list("name", flat=True)),
            "isActive": user.is_active}


def valid_roles(value):
    return isinstance(value, list) and len(value) == len(set(value)) and all(isinstance(role, str) and role in ROLE_PERMISSIONS for role in value)


def locked_staff_user(user_id):
    membership = User.groups.through.objects.filter(user_id=OuterRef("pk"), group__name__in=ROLE_PERMISSIONS)
    return User.objects.select_for_update().filter(Exists(membership), pk=user_id).first()


def authorize_staff_mutation(request):
    # The group row serializes admin changes even when the requests target different users.
    Group.objects.select_for_update().get(name="site_admin")
    request.user.refresh_from_db(fields=["is_active"])
    return require_action(request, "staff.manage")


@never_cache
@require_http_methods(["GET", "POST"])
def staff_collection(request):
    denied = require_action(request, "staff.manage")
    if denied:
        return denied
    if request.method == "GET":
        args = page_args(request)
        if args is None:
            return failure("validation_error", 400, "Check the highlighted fields.", {"limit": ["Invalid pagination."]})
        limit, offset = args
        rows = User.objects.filter(groups__name__in=ROLE_PERMISSIONS).distinct().order_by("id")
        return success([staff_data(user) for user in rows[offset:offset + limit]], total=rows.count(), limit=limit, offset=offset)
    payload = parse_json(request)
    if payload is None or set(payload) != {"login", "displayName", "email", "roles"}:
        return failure("validation_error", 400, "Check the highlighted fields.", {"staff": ["Expected login, displayName, email and roles."]})
    login_name, display_name, email, assigned_roles = (payload[key] for key in ("login", "displayName", "email", "roles"))
    if not isinstance(login_name, str) or not login_name or len(login_name) > 150 or not isinstance(display_name, str) or not display_name or len(display_name) > 150 or not isinstance(email, str) or len(email) > 254 or not valid_roles(assigned_roles) or not assigned_roles:
        return failure("validation_error", 400, "Check the highlighted fields.", {"staff": ["Invalid staff fields."]})
    if User.objects.filter(username=login_name).exists():
        return failure("conflict", 409, "Login is already in use.")
    with transaction.atomic():
        user = User(username=login_name, first_name=display_name, email=email, is_active=False, is_staff=False, is_superuser=False)
        user.set_unusable_password()
        try:
            user.full_clean(exclude=["password"])
        except ValidationError as exc:
            return failure("validation_error", 400, "Check the highlighted fields.", exc.message_dict)
        user.save()
        user.groups.set(Group.objects.filter(name__in=assigned_roles))
        AuditEvent.objects.create(actor=request.user, action="staff_create", target_type="staff", target_key=str(user.pk), metadata={"roles": sorted(assigned_roles)})
    return success(staff_data(user), status=201)


@never_cache
@require_http_methods(["GET", "PATCH"])
def staff_detail(request, user_id):
    denied = require_action(request, "staff.manage")
    if denied:
        return denied
    with transaction.atomic():
        if request.method == "PATCH":
            denied = authorize_staff_mutation(request)
            if denied:
                return denied
        user = locked_staff_user(user_id)
        if user is None:
            return failure("not_found", 404, "Staff account not found.")
        if request.method == "PATCH":
            payload = parse_json(request)
            if payload is None or not set(payload).issubset({"displayName", "email", "isActive"}) or not payload:
                return failure("validation_error", 400, "Check the highlighted fields.", {"staff": ["Unknown or empty patch."]})
            if "isActive" in payload:
                if not isinstance(payload["isActive"], bool):
                    return failure("validation_error", 400, "Check the highlighted fields.", {"isActive": ["Expected a boolean."]})
                if user.pk == request.user.pk and not payload["isActive"]:
                    return failure("forbidden", 403, "Cannot deactivate your own session.")
                if user.is_active and not payload["isActive"] and user.groups.filter(name="site_admin").exists() and not User.objects.filter(is_active=True, groups__name="site_admin").exclude(pk=user.pk).exists():
                    return failure("conflict", 409, "Cannot deactivate the last site admin.")
                user.is_active = payload["isActive"]
            if "displayName" in payload:
                if not isinstance(payload["displayName"], str) or not payload["displayName"] or len(payload["displayName"]) > 150:
                    return failure("validation_error", 400, "Check the highlighted fields.", {"displayName": ["Invalid display name."]})
                user.first_name = payload["displayName"]
                user.last_name = ""
            if "email" in payload:
                if not isinstance(payload["email"], str) or len(payload["email"]) > 254:
                    return failure("validation_error", 400, "Check the highlighted fields.", {"email": ["Invalid email."]})
                user.email = payload["email"]
            try:
                user.full_clean(exclude=["password"])
            except ValidationError as exc:
                return failure("validation_error", 400, "Check the highlighted fields.", exc.message_dict)
            user.save(update_fields=["first_name", "last_name", "email", "is_active"])
            AuditEvent.objects.create(actor=request.user, action="staff_edit", target_type="staff", target_key=str(user.pk))
    return success(staff_data(user))


@never_cache
@require_http_methods(["PUT"])
def staff_roles(request, user_id):
    denied = require_action(request, "staff.manage")
    if denied:
        return denied
    payload = parse_json(request)
    if payload is None or set(payload) != {"roles"} or not valid_roles(payload["roles"]) or not payload["roles"]:
        return failure("validation_error", 400, "Check the highlighted fields.", {"roles": ["Choose valid roles."]})
    with transaction.atomic():
        denied = authorize_staff_mutation(request)
        if denied:
            return denied
        user = locked_staff_user(user_id)
        if user is None:
            return failure("not_found", 404, "Staff account not found.")
        if user.pk == request.user.pk and "site_admin" not in payload["roles"]:
            return failure("forbidden", 403, "Cannot remove your own site-admin role.")
        if user.is_active and user.groups.filter(name="site_admin").exists() and "site_admin" not in payload["roles"] and not User.objects.filter(is_active=True, groups__name="site_admin").exclude(pk=user.pk).exists():
            return failure("conflict", 409, "Cannot remove the last site admin.")
        user.groups.set(Group.objects.filter(name__in=payload["roles"]))
        AuditEvent.objects.create(actor=request.user, action="staff_roles", target_type="staff", target_key=str(user.pk), metadata={"roles": sorted(payload["roles"])})
    return success(staff_data(user))


@never_cache
@require_http_methods(["POST"])
def staff_invite(request, user_id):
    denied = require_action(request, "staff.manage")
    if denied:
        return denied
    if not User.objects.filter(pk=user_id, groups__name__in=ROLE_PERMISSIONS).exists():
        return failure("not_found", 404, "Staff account not found.")
    return failure("temporarily_unavailable", 503, "Invitation delivery is unavailable.")
