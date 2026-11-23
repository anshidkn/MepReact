from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from submissions.models import CareerSubmission, ContactSubmission, RateLimitBucket, SubmissionIdempotency


class Command(BaseCommand):
    help = "Purge expired contact receipts and short-lived abuse/idempotency state. Career files require approved private deletion workflow."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, *args, **options):
        now = timezone.now()
        if CareerSubmission.objects.filter(retention_due_at__lte=now).exists():
            raise CommandError("Expired career files require the approved private-object deletion workflow.")
        counts = {
            "contact": ContactSubmission.objects.filter(retention_due_at__lte=now).count(),
            "idempotency": SubmissionIdempotency.objects.filter(expires_at__lte=now).count(),
            "rateLimit": RateLimitBucket.objects.filter(expires_at__lte=now).count(),
        }
        if not options["dry_run"]:
            with transaction.atomic():
                ContactSubmission.objects.filter(retention_due_at__lte=now).delete()
                SubmissionIdempotency.objects.filter(expires_at__lte=now).delete()
                RateLimitBucket.objects.filter(expires_at__lte=now).delete()
        self.stdout.write(str(counts))
