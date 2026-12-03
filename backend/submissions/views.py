import hashlib
import json
import re
from datetime import timedelta

from django.conf import settings
from django.core.validators import validate_email
from django.core.exceptions import RequestDataTooBig, ValidationError
from django.db import connection, transaction
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from accounts.views import limit, parse_json
from config.http import failure, success
from submissions.models import ContactSubmission, SubmissionIdempotency


INVALID_DATABASE_TEXT = re.compile(r"[\x00\ud800-\udfff]")


@csrf_exempt
@require_POST
def contact(request):
    if not settings.CONTACT_SUBMISSIONS_ENABLED:
        return failure("temporarily_unavailable", 503, "Contact submissions are unavailable.")
    if request.content_type != "application/json":
        return failure("unsupported_media_type", 415, "JSON is required.")
    try:
        payload = parse_json(request)
    except RequestDataTooBig:
        return failure("payload_too_large", 413, "Contact request is too large.")
    except RecursionError:
        payload = None
    if payload is None:
        return failure("validation_error", 400, "Check the highlighted fields.", {"nonFieldErrors": ["Expected a JSON object."]})
    allowed = {"firstName", "lastName", "email", "phone", "company", "message", "websiteTrap", "challengeToken"}
    fields = {}
    for key, max_length, minimum in (("firstName", 100, 1), ("lastName", 100, 1), ("email", 254, 3), ("phone", 30, 1), ("company", 150, 0), ("message", 5000, 5)):
        value = payload.get(key, "")
        if not isinstance(value, str) or len(value.strip()) < minimum or len(value) > max_length:
            fields[key] = [f"Enter {minimum} to {max_length} characters."]
        elif INVALID_DATABASE_TEXT.search(value):
            fields[key] = ["Enter valid text."]
    for key in payload.keys() - allowed:
        fields[key] = ["Unknown field."]
    if payload.get("websiteTrap", "") != "":
        fields["websiteTrap"] = ["Invalid submission."]
    if not isinstance(payload.get("challengeToken", ""), str):
        fields["challengeToken"] = ["Expected text."]
    if "email" not in fields:
        try:
            validate_email(payload["email"])
        except ValidationError:
            fields["email"] = ["Enter a valid email address."]
    if fields:
        return failure("validation_error", 400, "Check the highlighted fields.", fields)
    idem = request.headers.get("Idempotency-Key", "")
    if idem and (len(idem) > 128 or len(idem) < 8):
        return failure("validation_error", 400, "Check the highlighted fields.", {"idempotencyKey": ["Expected 8 to 128 characters."]})
    idem_hash = hashlib.sha256((settings.SECRET_KEY + ":contact:" + idem).encode()).hexdigest() if idem else None
    request_hash = hashlib.sha256(json.dumps({key: payload.get(key) for key in sorted(allowed - {"challengeToken", "websiteTrap"})}, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    if idem_hash:
        old = SubmissionIdempotency.objects.filter(key_hash=idem_hash, expires_at__gt=timezone.now()).first()
        if old:
            if old.request_hash != request_hash:
                return failure("conflict", 409, "Idempotency key was used for a different request.")
            return success({"receiptId": str(old.receipt_id), "status": "received"}, status=201)
    with transaction.atomic():
        if idem_hash:
            if connection.vendor == "postgresql":
                with connection.cursor() as cursor:
                    cursor.execute("SELECT pg_advisory_xact_lock(%s)", [int(idem_hash[:15], 16)])
            old = SubmissionIdempotency.objects.select_for_update().filter(key_hash=idem_hash).first()
            if old and old.expires_at > timezone.now():
                if old.request_hash != request_hash:
                    return failure("conflict", 409, "Idempotency key was used for a different request.")
                return success({"receiptId": str(old.receipt_id), "status": "received"}, status=201)
            if old:
                old.delete()
        limited = limit(request, "contact", 5, 3600)
        if limited:
            return limited
        record = ContactSubmission.objects.create(
            first_name=payload["firstName"].strip(), last_name=payload["lastName"].strip(),
            email=payload["email"].strip(), phone=payload["phone"].strip(),
            company=payload.get("company", "").strip(), message=payload["message"].strip(),
            retention_due_at=timezone.now() + timedelta(days=30),
        )
        if idem_hash:
            SubmissionIdempotency.objects.create(key_hash=idem_hash, request_hash=request_hash, endpoint="contact", receipt_id=record.id, expires_at=timezone.now() + timedelta(hours=24))
    return success({"receiptId": str(record.id), "status": "received"}, status=201)


@csrf_exempt
@require_POST
def careers(request):
    # Private durable storage, scanning and retention policy are not approved.
    return failure("temporarily_unavailable", 503, "Career submissions are unavailable.")
