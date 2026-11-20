from io import StringIO
from pathlib import Path
from datetime import timedelta
import uuid
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from content.models import ActiveRelease, ContentRelease, ContentRevision, HeroSlide, Industry, Page, PageSection, Partner, SeedLedger, Testimonial
from content.schema import REGISTRY, validate_section
from django.core.exceptions import ValidationError
from django.utils import timezone
from media_library.models import MediaAsset
from projects.models import Project, ProjectGalleryItem
from services.models import Service


FIXTURE = Path(__file__).resolve().parents[2] / "docs" / "content" / "fixtures" / "baseline-content.v1.json"


class SeedDefaultsTests(TestCase):
    def seed(self):
        out = StringIO()
        call_command("seed_defaults", fixture=str(FIXTURE), stdout=out)
        return out.getvalue()

    def test_draft_counts_associations_and_repeat(self):
        self.assertIn("Created 114", self.seed())
        self.assertEqual(MediaAsset.objects.count(), 77)
        self.assertEqual(Page.objects.count(), 8)
        self.assertEqual(PageSection.objects.count(), 0)  # semantic mapping is not complete
        self.assertEqual(HeroSlide.objects.count(), 3)
        self.assertEqual(Partner.objects.count(), 3)
        self.assertEqual(Industry.objects.count(), 6)
        self.assertEqual(Testimonial.objects.count(), 4)
        self.assertEqual(Service.objects.count(), 6)
        self.assertEqual(Project.objects.count(), 6)
        self.assertEqual(ProjectGalleryItem.objects.count(), 54)
        self.assertEqual(list(Project.objects.order_by("position").values_list("slug", flat=True)), [
            "luxury-residential-villa-dubai", "commercial-office-building-sharjah",
            "warehouse-facility-jebel-ali", "retail-showroom-dubai",
            "corporate-office-fit-out-abu-dhabi", "residential-apartment",
        ])
        first_gallery = Project.objects.get(slug="luxury-residential-villa-dubai").gallery.order_by("position")
        self.assertEqual([item.media.source_path for item in first_gallery], [f"src/assets/project_gallery{i}.png" for i in range(1, 10)])
        ledger_count = SeedLedger.objects.count()
        self.assertIn("Created 0", self.seed())
        self.assertEqual(SeedLedger.objects.count(), ledger_count)
        self.assertEqual(ProjectGalleryItem.objects.count(), 54)

    def test_edit_and_archive_are_not_overwritten(self):
        self.seed()
        project = Project.objects.get(slug="luxury-residential-villa-dubai")
        project.card_title = "Edited by administrator"
        project.position = 12
        project.archived = True
        project.save()
        original = project.gallery.order_by("position").first()
        original.alt_override = "Approved alternate description"
        original.save()
        self.seed()
        project.refresh_from_db()
        original.refresh_from_db()
        self.assertEqual(project.card_title, "Edited by administrator")
        self.assertEqual(project.position, 12)
        self.assertTrue(project.archived)
        self.assertEqual(original.alt_override, "Approved alternate description")

    def test_missing_fixture_fails_without_writes(self):
        with self.assertRaises(CommandError):
            call_command("seed_defaults", fixture="missing.json", stdout=StringIO())
        self.assertFalse(SeedLedger.objects.exists())

    def test_seeded_slugs_cannot_change(self):
        self.seed()
        service = Service.objects.get(slug="mechanical")
        service.slug = "different"
        with self.assertRaises(ValidationError):
            service.save()
        project = Project.objects.get(slug="luxury-residential-villa-dubai")
        project.slug = "different"
        with self.assertRaises(ValidationError):
            project.save()

    def test_partial_failure_rolls_back_all_seeded_rows(self):
        with patch("content.management.commands.seed_defaults.ServiceOffering.objects.create", side_effect=RuntimeError("synthetic failure")):
            with self.assertRaises(RuntimeError):
                self.seed()
        self.assertFalse(SeedLedger.objects.exists())
        self.assertFalse(MediaAsset.objects.exists())

    def test_tombstone_prevents_recreating_missing_record(self):
        self.seed()
        partner = Partner.objects.order_by("position").first()
        source_key = partner.source_key
        partner.delete()
        SeedLedger.objects.filter(source_key=source_key).update(tombstone=True)
        self.seed()
        self.assertFalse(Partner.objects.filter(source_key=source_key).exists())


class SectionSchemaTests(TestCase):
    def test_frozen_registry_has_all_44_sections(self):
        self.assertEqual(sum(len(sections) for sections in REGISTRY.values()), 44)
        self.assertEqual(len(REGISTRY), 8)

    def test_unknown_fields_and_renderer_are_rejected(self):
        heading = {"segments": [{"text": "Original", "emphasis": False, "breakAfter": False}]}
        content = {"heading": heading, "body": "Original body", "action": {"label": "Explore", "target": None}}
        validate_section("home", "hero", "home_hero", content, {}, {"slideIds": []})
        with self.assertRaises(ValidationError):
            validate_section("home", "hero", "unapproved_renderer", content, {}, {"slideIds": []})
        with self.assertRaises(ValidationError):
            validate_section("home", "hero", "home_hero", {**content, "html": "<script>"}, {}, {"slideIds": []})


class PublicReleaseTests(TestCase):
    def revision(self, key, number, data):
        return ContentRevision.objects.create(content_type="services", content_key=key, revision_number=number, snapshot=data, checksum="0" * 64)

    def test_reads_pin_old_release_and_etag(self):
        old_revision = self.revision("all", 1, [{"id": str(uuid.uuid4()), "slug": "first", "order": 0}])
        old = ContentRelease.objects.create(revision_map={"services:all": str(old_revision.id)}, expires_at=timezone.now() + timedelta(days=1))
        ActiveRelease.objects.create(key="active", release=old)
        first = self.client.get("/api/v1/public/services")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json()["meta"]["releaseId"], str(old.id))
        self.assertEqual(first.json()["meta"]["contentRevision"], str(old_revision.id))
        self.assertEqual(self.client.get("/api/v1/public/services", HTTP_IF_NONE_MATCH=first["ETag"]).status_code, 304)
        new_revision = self.revision("all", 2, [{"id": str(uuid.uuid4()), "slug": "second", "order": 0}])
        new = ContentRelease.objects.create(revision_map={"services:all": str(new_revision.id)}, expires_at=timezone.now() + timedelta(days=1))
        ActiveRelease.objects.filter(key="active").update(release=new)
        self.assertEqual(self.client.get("/api/v1/public/services").json()["data"][0]["slug"], "second")
        pinned = self.client.get("/api/v1/public/services", {"release": str(old.id)})
        self.assertEqual(pinned.json()["data"][0]["slug"], "first")
        self.assertNotEqual(pinned["ETag"], self.client.get("/api/v1/public/services")["ETag"])

    def test_expired_and_missing_active_release(self):
        self.assertEqual(self.client.get("/api/v1/public/site").status_code, 503)
        expired = ContentRelease.objects.create(revision_map={}, expires_at=timezone.now() - timedelta(seconds=1))
        response = self.client.get("/api/v1/public/site", {"release": str(expired.id)})
        self.assertEqual(response.status_code, 410)
        self.assertEqual(response.json()["error"]["code"], "release_expired")

    def test_revision_and_release_are_immutable(self):
        revision = self.revision("all", 1, [])
        release = ContentRelease.objects.create(revision_map={}, expires_at=timezone.now() + timedelta(days=1))
        with self.assertRaises(ValidationError):
            revision.save()
        with self.assertRaises(ValidationError):
            release.save()
