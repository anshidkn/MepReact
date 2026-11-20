import uuid

from django.core.exceptions import ValidationError
from django.db import models

from content.models import Editable


class Project(Editable):
    slug = models.SlugField(max_length=120, unique=True)
    position = models.PositiveIntegerField()
    tag = models.CharField(max_length=255, blank=True)
    card_title = models.CharField(max_length=255)
    card_description = models.TextField(blank=True)
    card_image = models.ForeignKey("media_library.MediaAsset", null=True, on_delete=models.PROTECT, related_name="project_cards")
    detail_title = models.CharField(max_length=255, blank=True)
    subtitle = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    detailed_description = models.TextField(blank=True)
    main_image = models.ForeignKey("media_library.MediaAsset", null=True, on_delete=models.PROTECT, related_name="project_details")
    visible = models.BooleanField(default=True)
    content_review = models.BooleanField(default=True)

    class Meta:
        ordering = ["position", "id"]
        constraints = [models.UniqueConstraint(fields=["position"], name="unique_project_order")]

    def save(self, *args, **kwargs):
        if self.pk and type(self).objects.filter(pk=self.pk).exclude(slug=self.slug).exists():
            raise ValidationError({"slug": "Existing public slugs are immutable."})
        return super().save(*args, **kwargs)


class ProjectScopeGroup(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, related_name="scope_groups", on_delete=models.CASCADE)
    title = models.CharField(max_length=255)
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["project", "position"], name="unique_scope_group_order")]


class ProjectScopeItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(ProjectScopeGroup, related_name="items", on_delete=models.CASCADE)
    text = models.TextField()
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["group", "position"], name="unique_scope_item_order")]


class ProjectHighlight(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, related_name="highlights", on_delete=models.CASCADE)
    text = models.TextField()
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["project", "position"], name="unique_highlight_order")]


class ProjectGalleryItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, related_name="gallery", on_delete=models.CASCADE)
    media = models.ForeignKey("media_library.MediaAsset", on_delete=models.PROTECT)
    alt_override = models.CharField(max_length=500, blank=True)
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["project", "position"], name="unique_gallery_order")]
