"""Synthetic contact fixtures and the protected receipt ledger for one staging run."""
from django.db import connection

from accounts.models import AuditEvent


VARIANTS = ("initial", "edited")


def fixture(run_id, variant):
    return {
        "firstName": "Synthetic", "lastName": "Verification",
        "email": f"contact-qa-{run_id}@example.invalid", "phone": "0000000000",
        "company": "MEP staging QA", "message": f"Synthetic contact verification {run_id} ({variant}).",
    }


def lock_run(run_id):
    # Serialize cleanup and writes, independently of the positive idempotency-key locks.
    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(%s)", [-1 - (run_id.int % (1 << 63))])


def ledger(run_id):
    return AuditEvent.objects.filter(target_type="contact_qa_run", target_key=str(run_id))
