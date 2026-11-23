import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q


class Editable(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    source_key = models.CharField(max_length=255, unique=True)
    draft_version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    archived = models.BooleanField(default=False)

    class Meta:
        abstract = True


class SiteSettings(Editable):
    key = models.CharField(max_length=10, unique=True, default="site")
    display_name = models.CharField(max_length=255, blank=True)
    logo_light = models.ForeignKey("media_library.MediaAsset", null=True, blank=True, related_name="site_logo_light", on_delete=models.PROTECT)
    logo_dark = models.ForeignKey("media_library.MediaAsset", null=True, blank=True, related_name="site_logo_dark", on_delete=models.PROTECT)
    display_name_lines = models.JSONField(default=list)
    address = models.TextField(blank=True)
    phone = models.CharField(max_length=50, blank=True)
    email = models.EmailField(blank=True)
    website = models.CharField(max_length=255, blank=True)
    map_embed_url = models.URLField(blank=True, null=True)
    footer_description = models.TextField(blank=True)
    copyright_template = models.CharField(max_length=500, blank=True)
    footer_headings = models.JSONField(default=dict)

    def clean(self):
        if self.key != "site":
            raise ValidationError({"key": "Only the site singleton is allowed."})


class OrderedSiteLink(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    site = models.ForeignKey(SiteSettings, related_name="links", on_delete=models.CASCADE)
    source_key = models.CharField(max_length=255, unique=True)
    group = models.CharField(max_length=30, choices=[(x, x) for x in ("navigation", "footer_quick", "footer_service", "social")])
    parent = models.ForeignKey("self", null=True, blank=True, related_name="children", on_delete=models.CASCADE)
    label = models.CharField(max_length=255)
    path = models.CharField(max_length=1024, null=True, blank=True)
    url = models.URLField(max_length=2048, blank=True)
    icon = models.ForeignKey("media_library.MediaAsset", null=True, blank=True, on_delete=models.PROTECT)
    position = models.PositiveIntegerField()
    enabled = models.BooleanField(default=True)
    legacy_destination_review = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["site", "group", "position"], condition=Q(parent__isnull=True), name="unique_root_site_link_order"),
            models.UniqueConstraint(fields=["parent", "position"], condition=Q(parent__isnull=False), name="unique_child_site_link_order"),
        ]


class Page(Editable):
    KEY_CHOICES = [(x, x) for x in ("home", "about", "services", "projects", "careers", "contact", "service_detail", "project_detail")]
    key = models.CharField(max_length=30, unique=True, choices=KEY_CHOICES)
    title = models.CharField(max_length=255)
    meta_description = models.TextField(null=True, blank=True)


class PageSection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    source_key = models.CharField(max_length=255, unique=True)
    page = models.ForeignKey(Page, related_name="sections", on_delete=models.CASCADE)
    key = models.CharField(max_length=80)
    type = models.CharField(max_length=80)
    position = models.PositiveIntegerField()
    enabled = models.BooleanField(default=True)
    content_json = models.JSONField(default=dict, blank=True)
    record_refs = models.JSONField(default=dict, blank=True)
    draft_version = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["page", "key"], name="unique_page_section_key"), models.UniqueConstraint(fields=["page", "position"], name="unique_page_section_order")]
        ordering = ["position"]

    def clean(self):
        from content.schema import validate_section
        validate_section(self.page.key, self.key, self.type, self.content_json, None, self.record_refs)

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)


class SectionMedia(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    section = models.ForeignKey(PageSection, related_name="media_slots", on_delete=models.CASCADE)
    slot = models.CharField(max_length=80)
    media = models.ForeignKey("media_library.MediaAsset", on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["section", "slot"], name="unique_section_media_slot")]


class OrderedCollectionItem(Editable):
    position = models.PositiveIntegerField()

    class Meta:
        abstract = True


class HeroSlide(OrderedCollectionItem):
    image = models.ForeignKey("media_library.MediaAsset", on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["position"], condition=Q(archived=False), name="unique_active_hero_order")]


class Partner(OrderedCollectionItem):
    display_name = models.CharField(max_length=255, null=True, blank=True)
    logo = models.ForeignKey("media_library.MediaAsset", on_delete=models.PROTECT)
    target = models.CharField(max_length=1024, null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["position"], condition=Q(archived=False), name="unique_active_partner_order")]


class Industry(OrderedCollectionItem):
    title_lines = models.JSONField(default=list)
    image = models.ForeignKey("media_library.MediaAsset", on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["position"], condition=Q(archived=False), name="unique_active_industry_order")]


class Testimonial(OrderedCollectionItem):
    quote = models.TextField()
    display_name = models.CharField(max_length=255)
    attribution = models.CharField(max_length=255)
    portrait = models.ForeignKey("media_library.MediaAsset", null=True, blank=True, on_delete=models.PROTECT)
    claim_review = models.BooleanField(default=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["position"], condition=Q(archived=False), name="unique_active_testimonial_order")]


class ContentRevision(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    content_type = models.CharField(max_length=40)
    content_key = models.CharField(max_length=255)
    revision_number = models.PositiveIntegerField()
    snapshot = models.JSONField()
    schema_version = models.CharField(max_length=20, default="1.0.0")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    checksum = models.CharField(max_length=64)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["content_type", "content_key", "revision_number"], name="unique_content_revision")]

    def save(self, *args, **kwargs):
        if self.pk and type(self).objects.filter(pk=self.pk).exists():
            raise ValidationError("Content revisions are immutable.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Content revisions are immutable.")


class PublishedContent(models.Model):
    content_type = models.CharField(max_length=40)
    content_key = models.CharField(max_length=255)
    revision = models.ForeignKey(ContentRevision, on_delete=models.PROTECT)
    published_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    published_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["content_type", "content_key"], name="unique_published_content")]


class ContentRelease(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    revision_map = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    def save(self, *args, **kwargs):
        if self.pk and type(self).objects.filter(pk=self.pk).exists():
            raise ValidationError("Content releases are immutable.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Content releases are immutable.")


class ActiveRelease(models.Model):
    key = models.CharField(max_length=10, primary_key=True, default="active")
    release = models.ForeignKey(ContentRelease, on_delete=models.PROTECT)


class SeedLedger(models.Model):
    fixture_version = models.CharField(max_length=40)
    source_key = models.CharField(max_length=255, unique=True)
    baseline_commit = models.CharField(max_length=40)
    source_hash = models.CharField(max_length=64)
    seeded_at = models.DateTimeField(auto_now_add=True)
    tombstone = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["fixture_version", "source_key"], name="unique_seed_version_key")]
