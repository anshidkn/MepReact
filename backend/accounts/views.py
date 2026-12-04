import hashlib
import json
from datetime import timedelta, timezone as dt_timezone

from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.middleware.csrf import get_token, rotate_token
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_GET, require_POST
from django.db import transaction
from django.utils import timezone

from accounts.models import AuditEvent
from config.http import failure, success
from submissions.models import RateLimitBucket


ROLE_PERMISSIONS = {
    "content_editor": ["content.edit"],
    "publisher": ["content.edit", "content.publish", "audit.content.read"],
    "submission_reviewer": ["submissions.review"],
    "site_admin": ["content.edit", "content.publish", "submissions.review", "staff.manage", "audit.read"],
}


def user_data(user):
    if not user.is_authenticated or not user.is_active:
        return None
    return {"id": str(user.pk), "displayName": user.get_full_name() or user.get_username(),
            "roles": sorted(user.groups.filter(name__in=ROLE_PERMISSIONS).values_list("name", flat=True))}


def has_action(user, action):
    if not user.is_authenticated or not user.is_active:
        return False
    return any(action in ROLE_PERMISSIONS.get(role, []) for role in user.groups.values_list("name", flat=True))


def require_action(request, action):
    if not request.user.is_authenticated or not request.user.is_active:
        return failure("unauthenticated", 401, "Staff session required.")
    if not has_action(request.user, action):
        return failure("forbidden", 403, "Insufficient permission.")
    return None


def parse_json(request):
    try:
        value = json.loads(request.body)
        return value if isinstance(value, dict) else None
    except (ValueError, UnicodeDecodeError):
        return None


def limit(request, endpoint, maximum, seconds):
    _, denied = consume_rate_limit(request, endpoint, maximum, seconds)
    return denied


def consume_rate_limit(request, endpoint, maximum, seconds):
    client = request.META.get("REMOTE_ADDR", "unknown")
    key_hash = hashlib.sha256((settings.SECRET_KEY + ":" + endpoint + ":" + client).encode()).hexdigest()
    now = timezone.now()
    window_start = timezone.datetime.fromtimestamp(int(now.timestamp()) // seconds * seconds, tz=dt_timezone.utc)
    with transaction.atomic():
        bucket, _ = RateLimitBucket.objects.select_for_update().get_or_create(
            key_hash=key_hash, window_start=window_start,
            defaults={"count": 0, "expires_at": window_start + timedelta(seconds=seconds)},
        )
        if bucket.count >= maximum:
            return None, failure("rate_limited", 429, "Too many requests. Try again later.", retry_after=max(1, int((bucket.expires_at - now).total_seconds())))
        bucket.count += 1
        bucket.save(update_fields=["count"])
    return bucket, None


@never_cache
@require_GET
def session(request):
    return success({"authenticated": bool(user_data(request.user)), "user": user_data(request.user), "csrfToken": get_token(request)})


@never_cache
@csrf_protect
@require_POST
def login_view(request):
    limited = limit(request, "staff_login", 10, 900)
    if limited:
        return limited
    payload = parse_json(request)
    if payload is None or not isinstance(payload.get("login"), str) or not isinstance(payload.get("password"), str):
        return failure("validation_error", 400, "Check the highlighted fields.", {"login": ["Login and password are required."]})
    user = authenticate(request, username=payload["login"], password=payload["password"])
    if user is None or not user.is_active or not user.groups.filter(name__in=ROLE_PERMISSIONS).exists():
        AuditEvent.objects.create(action="login_failed", target_type="session", target_key="staff")
        return failure("unauthenticated", 401, "Invalid credentials.")
    login(request, user)
    rotate_token(request)
    AuditEvent.objects.create(actor=user, action="login", target_type="session", target_key=str(user.pk))
    return success({"authenticated": True, "user": user_data(user), "csrfToken": get_token(request)})


@never_cache
@csrf_protect
@require_POST
def logout_view(request):
    if request.user.is_authenticated:
        AuditEvent.objects.create(actor=request.user, action="logout", target_type="session", target_key=str(request.user.pk))
    logout(request)
    rotate_token(request)
    return success({"authenticated": False, "user": None, "csrfToken": get_token(request)})


@never_cache
@require_GET
def me(request):
    denied = require_action(request, "content.edit") if not has_action(request.user, "submissions.review") else None
    if denied:
        return denied
    data = user_data(request.user)
    if data is None:
        return failure("unauthenticated", 401, "Staff session required.")
    data["permissions"] = sorted({p for role in data["roles"] for p in ROLE_PERMISSIONS[role]})
    return success(data)
