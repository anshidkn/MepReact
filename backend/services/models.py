import uuid

from django.core.exceptions import ValidationError
from django.db import models

from content.models import Editable


class Service(Editable):
    slug = models.SlugField(max_length=100, unique=True)
    position = models.PositiveIntegerField()
    category = models.CharField(max_length=255, blank=True)
    card_title = models.CharField(max_length=255)
    card_description = models.TextField(blank=True)
    card_image = models.ForeignKey("media_library.MediaAsset", null=True, on_delete=models.PROTECT, related_name="service_cards")
    breadcrumb = models.CharField(max_length=255, blank=True)
    detail_title = models.CharField(max_length=255, blank=True)
    title_highlight = models.CharField(max_length=255, blank=True)
    detail_description = models.TextField(blank=True)
    services_title = models.CharField(max_length=255, blank=True)
    detail_image = models.ForeignKey("media_library.MediaAsset", null=True, on_delete=models.PROTECT, related_name="service_details")
    visible = models.BooleanField(default=True)

    class Meta:
        ordering = ["position", "id"]
        constraints = [models.UniqueConstraint(fields=["position"], name="unique_service_order")]

    def save(self, *args, **kwargs):
        if self.pk and type(self).objects.filter(pk=self.pk).exclude(slug=self.slug).exists():
            raise ValidationError({"slug": "Existing public slugs are immutable."})
        return super().save(*args, **kwargs)


class ServiceOffering(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    service = models.ForeignKey(Service, related_name="offerings", on_delete=models.CASCADE)
    text = models.TextField()
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["service", "position"], name="unique_service_offering_order")]
