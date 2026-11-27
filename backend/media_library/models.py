import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class MediaAsset(models.Model):
    KIND = [(x, x) for x in ("public_image", "public_logo", "decorative")]
    PROVIDER = [(x, x) for x in ("bundled", "local", "cloudinary", "external_url")]
    STATE = [(x, x) for x in ("pending", "ready", "failed")]
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    kind = models.CharField(max_length=20, choices=KIND)
    source_path = models.CharField(max_length=1024, null=True, blank=True)
    sha256 = models.CharField(max_length=64, null=True, blank=True)
    provider = models.CharField(max_length=20, choices=PROVIDER)
    provider_key = models.CharField(max_length=1024, blank=True)
    external_url = models.URLField(max_length=2048, blank=True)
    original_filename = models.CharField(max_length=255)
    mime = models.CharField(max_length=100)
    bytes = models.PositiveBigIntegerField(null=True, blank=True)
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    alt = models.CharField(max_length=500, blank=True)
    focal_x = models.FloatField(null=True, blank=True, validators=[MinValueValidator(0), MaxValueValidator(1)])
    focal_y = models.FloatField(null=True, blank=True, validators=[MinValueValidator(0), MaxValueValidator(1)])
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    uploaded_at = models.DateTimeField(auto_now_add=True)
    state = models.CharField(max_length=10, choices=STATE, default="pending")
    draft_version = models.PositiveIntegerField(default=1)
    archived_at = models.DateTimeField(null=True, blank=True)
    archived_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                    on_delete=models.SET_NULL, related_name="archived_public_media")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["source_path", "sha256"], name="unique_seed_media_path_digest"),
            models.UniqueConstraint(fields=["external_url"], condition=models.Q(provider="external_url"), name="unique_external_media_url"),
            models.CheckConstraint(condition=(models.Q(focal_x__gte=0, focal_x__lte=1) | models.Q(focal_x__isnull=True)), name="valid_focal_x"),
            models.CheckConstraint(condition=(models.Q(focal_y__gte=0, focal_y__lte=1) | models.Q(focal_y__isnull=True)), name="valid_focal_y"),
        ]

    def clean(self):
        if self.provider == "external_url" and not self.external_url.startswith("https://"):
            raise ValidationError({"external_url": "An HTTPS URL is required."})
        if self.sha256 and (len(self.sha256) != 64 or any(c not in "0123456789abcdef" for c in self.sha256)):
            raise ValidationError({"sha256": "Expected lowercase SHA-256."})
