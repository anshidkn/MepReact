import uuid

from django.db import models


class SubmissionIdentity(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    email = models.EmailField()
    phone = models.CharField(max_length=30)
    company = models.CharField(max_length=150, blank=True)
    message = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=[(x, x) for x in ("received", "reviewed", "closed")], default="received")
    created_at = models.DateTimeField(auto_now_add=True)
    retention_due_at = models.DateTimeField()

    class Meta:
        abstract = True


class ContactSubmission(SubmissionIdentity):
    pass


class CareerSubmission(SubmissionIdentity):
    expertise = models.CharField(max_length=255)
    experience = models.TextField()
    private_object_key = models.CharField(max_length=1024)
    original_filename = models.CharField(max_length=255)
    mime = models.CharField(max_length=100)
    byte_count = models.PositiveIntegerField()
    sha256 = models.CharField(max_length=64)
    scan_status = models.CharField(max_length=10, choices=[(x, x) for x in ("pending", "clean", "rejected")], default="pending")


class SubmissionIdempotency(models.Model):
    key_hash = models.CharField(max_length=64, unique=True)
    request_hash = models.CharField(max_length=64)
    endpoint = models.CharField(max_length=30)
    receipt_id = models.UUIDField()
    expires_at = models.DateTimeField(db_index=True)


class RateLimitBucket(models.Model):
    key_hash = models.CharField(max_length=64)
    window_start = models.DateTimeField()
    count = models.PositiveIntegerField(default=0)
    expires_at = models.DateTimeField(db_index=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["key_hash", "window_start"], name="unique_rate_window")]
