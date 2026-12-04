from uuid import UUID

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import AuditEvent
from submissions import contact_qa
from submissions.models import ContactSubmission, RateLimitBucket, SubmissionIdempotency


class Command(BaseCommand):
    help = "Inspect one synthetic contact run. --apply closes the run and removes its verified data."

    def add_arguments(self, parser):
        parser.add_argument("--run-id", required=True, type=UUID)
        parser.add_argument("--apply", action="store_true")

    @transaction.atomic
    def handle(self, *args, **options):
        if settings.ENVIRONMENT != "staging" or settings.CONTACT_SUBMISSIONS_ENABLED:
            raise CommandError("Contact verification cleanup requires staging with public intake closed.")
        run_id = UUID(str(options["run_id"]))
        contact_qa.lock_run(run_id)
        ledger = contact_qa.ledger(run_id)
        if ledger.filter(action="contact_qa_purged").exists():
            self.stdout.write("Verification run already closed.")
            return
        entries = list(ledger.filter(action="contact_qa_received").values_list("metadata", flat=True))
        if not entries:
            raise CommandError("No synthetic receipt ledger for this run.")
        receipt_ids = [entry["receiptId"] for entry in entries]
        contacts = ContactSubmission.objects.select_for_update().filter(pk__in=receipt_ids)
        fixtures = [contact_qa.fixture(run_id, variant) for variant in contact_qa.VARIANTS]
        for item in contacts:
            actual = {"firstName": item.first_name, "lastName": item.last_name, "email": item.email,
                      "phone": item.phone, "company": item.company, "message": item.message}
            if actual not in fixtures:
                raise CommandError("Receipt marker mismatch. Cleanup stopped.")
        keys = SubmissionIdempotency.objects.filter(endpoint="contact_qa", receipt_id__in=receipt_ids)
        buckets = RateLimitBucket.objects.filter(pk__in=[entry["rateBucketId"] for entry in entries])
        counts = {"contacts": len(contacts), "idempotency": keys.count(), "rateBuckets": buckets.count()}
        if options["apply"]:
            contacts.delete()
            keys.delete()
            buckets.delete()
            AuditEvent.objects.create(action="contact_qa_purged", target_type="contact_qa_run",
                                      target_key=str(run_id), metadata=counts)
        self.stdout.write(str(counts))
