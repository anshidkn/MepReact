from io import StringIO
from pathlib import Path
from datetime import timedelta
import uuid
from unittest.mock import patch
import json
from copy import deepcopy

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from content.models import ActiveRelease, ContentRelease, ContentRevision, HeroSlide, Industry, OrderedSiteLink, Page, PageSection, Partner, SectionMedia, SeedLedger, Testimonial
from content.schema import REGISTRY, validate_section
from django.core.exceptions import ValidationError
from django.utils import timezone
from django.contrib.auth.models import Group, User
from django.test import Client
from content.lifecycle import promote_baseline
from content.baseline_mapper import mapping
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
        self.assertIn("Created 185", self.seed())
        self.assertEqual(MediaAsset.objects.count(), 77)
        self.assertEqual(Page.objects.count(), 8)
        self.assertEqual(PageSection.objects.count(), 44)
        self.assertEqual(OrderedSiteLink.objects.count(), 27)
        self.assertEqual(SectionMedia.objects.count(), 48)
        self.assertEqual(HeroSlide.objects.count(), 3)
        self.assertEqual(Partner.objects.count(), 3)
        self.assertEqual(Industry.objects.count(), 6)
        self.assertEqual(Testimonial.objects.count(), 4)
        self.assertEqual(Service.objects.count(), 6)
        self.assertEqual(Project.objects.count(), 6)
        self.assertEqual(ProjectGalleryItem.objects.count(), 54)
        self.assertTrue(all(item.width and item.height for item in MediaAsset.objects.filter(provider="bundled")))
        hero = PageSection.objects.get(page__key="home", key="hero")
        self.assertEqual(hero.content_json["heading"]["segments"][0]["text"], "Transforming Spaces with Reliable,")
        self.assertTrue(hero.content_json["heading"]["segments"][0]["breakAfter"])
        self.assertEqual(hero.content_json["action"], {"label": "Explore Our Services", "target": None})
        self.assertEqual(len(hero.record_refs["slideIds"]), 3)
        partner_refs = PageSection.objects.get(page__key="home", key="partners").record_refs["partnerDisplayIds"]
        self.assertEqual(partner_refs[:3], partner_refs[3:])
        contact_form = PageSection.objects.get(page__key="contact", key="send_message")
        self.assertEqual(contact_form.content_json["formCopy"]["fields"]["message"]["placeholder"], "Write your message")
        self.assertEqual(contact_form.media_slots.get(slot="primary").media.source_path, "src/assets/send_us.jpg")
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
        self.assertEqual(PageSection.objects.count(), 44)

    def test_edit_and_archive_are_not_overwritten(self):
        self.seed()
        section = PageSection.objects.get(page__key="home", key="hero")
        section.content_json["body"] = "Administrator body"
        section.save()
        from content.models import SiteSettings
        site = SiteSettings.objects.get(key="site")
        site.footer_description = "Administrator footer"
        site.save()
        project = Project.objects.get(slug="luxury-residential-villa-dubai")
        project.card_title = "Edited by administrator"
        project.position = 12
        project.archived = True
        project.save()
        original = project.gallery.order_by("position").first()
        original.alt_override = "Approved alternate description"
        original.save()
        self.seed()
        section.refresh_from_db()
        site.refresh_from_db()
        self.assertEqual(section.content_json["body"], "Administrator body")
        self.assertEqual(site.footer_description, "Administrator footer")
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

    def test_all_44_draft_sections_match_frozen_source_mapping(self):
        self.seed()
        report_output = StringIO()
        call_command("verify_baseline", fixture=str(FIXTURE), stdout=report_output)
        self.assertIn("PASS: 44", report_output.getvalue())
        fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
        examples = Path(__file__).resolve().parents[2] / "docs" / "architecture" / "examples"
        forms = {"contact": json.loads((examples / "contact-form.section.json").read_text(encoding="utf-8")),
                 "careers": json.loads((examples / "career-form.section.json").read_text(encoding="utf-8"))}
        compared = 0
        for page in fixture["pages"]:
            for source in page["sections"]:
                section = PageSection.objects.get(page__key=page["key"], key=source["key"])
                content, slots, refs = mapping(page["key"], source, forms)
                self.assertEqual(section.position, source["order"])
                self.assertEqual(section.content_json, content)
                self.assertEqual(section.record_refs, refs)
                self.assertEqual({item.slot: item.media.source_path for item in section.media_slots.select_related("media")}, slots)
                compared += 1
        self.assertEqual(compared, 44)

    def test_navigation_footer_and_social_match_frozen_source(self):
        self.seed()
        fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
        # Compare the draft projection directly; no staff session is needed here.
        from content.snapshots import site_data
        from content.models import SiteSettings
        data = site_data(SiteSettings.objects.get(key="site"))
        source_nav = fixture["shared"]["navbar"]["links"]
        desktop = [item for item in source_nav if 57 <= item["line"] <= 92]
        root = [item for item in desktop if item["line"] in (57, 61, 84, 88, 92)]
        self.assertEqual([(item["label"], item["path"]) for item in data["navigation"] if item["label"] != "Services"],
                         [(item["label"], item["target"]) for item in root])
        self.assertEqual([(item["label"], item["path"]) for item in data["navigation"][2]["children"]],
                         [(item["label"], item["target"]) for item in desktop if 73 <= item["line"] <= 78])
        footer = fixture["shared"]["footer"]
        # Owner-approved footer configuration (final review): six quick links
        # and six canonical service links, all clickable. The quote link and
        # the two undestinationed services are removed from the footer only.
        approved_quick = [item for item in footer["quickLinks"] if item["path"] != "/quote"]
        self.assertEqual([(item["label"], item["path"]) for item in data["footer"]["quickLinks"]],
                         [(item["name"], item["path"]) for item in approved_quick])
        self.assertEqual([(item["label"], item["path"]) for item in data["footer"]["serviceLinks"]], [
            ("Electrical Engineering", "/services/electrical"),
            ("HVAC / Mechanical", "/services/mechanical"),
            ("Plumbing & Drainage", "/services/plumbing"),
            ("Fire Fighting Systems", "/services/fire-fighting"),
            ("Low-Current Systems (ELV)", "/services/low-current"),
            ("Annual Maintenance", "/services/amc"),
        ])
        source_social = [(item["value"], footer["text"][i + 1]["value"]) for i, item in enumerate(footer["text"][:-1])
                         if item.get("kind") == "jsxAttribute" and item.get("name") == "href" and item.get("value", "").startswith("https://") and footer["text"][i + 1].get("name") == "alt"]
        self.assertEqual([(item["url"], item["label"]) for item in data["social"]], source_social)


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
        self.assertEqual(first["Cache-Control"], "no-store")
        self.assertEqual(first.json()["meta"]["releaseId"], str(old.id))
        self.assertEqual(first.json()["meta"]["contentRevision"], str(old_revision.id))
        not_modified = self.client.get("/api/v1/public/services", HTTP_IF_NONE_MATCH=first["ETag"])
        self.assertEqual(not_modified.status_code, 304)
        self.assertEqual(not_modified["ETag"], first["ETag"])
        self.assertEqual(not_modified["Cache-Control"], "no-store")
        new_revision = self.revision("all", 2, [{"id": str(uuid.uuid4()), "slug": "second", "order": 0}])
        new = ContentRelease.objects.create(revision_map={"services:all": str(new_revision.id)}, expires_at=timezone.now() + timedelta(days=1))
        ActiveRelease.objects.filter(key="active").update(release=new)
        latest = self.client.get("/api/v1/public/services", HTTP_IF_NONE_MATCH=first["ETag"])
        self.assertEqual(latest.status_code, 200)
        self.assertEqual(latest["Cache-Control"], "no-store")
        self.assertEqual(latest.json()["data"][0]["slug"], "second")
        pinned = self.client.get("/api/v1/public/services", {"release": str(old.id)})
        self.assertEqual(pinned["Cache-Control"], "no-store")
        self.assertEqual(pinned.json()["data"][0]["slug"], "first")
        self.assertNotEqual(pinned["ETag"], latest["ETag"])
        pinned_unchanged = self.client.get("/api/v1/public/services", {"release": str(old.id)}, HTTP_IF_NONE_MATCH=pinned["ETag"])
        self.assertEqual(pinned_unchanged.status_code, 304)
        self.assertEqual(pinned_unchanged["Cache-Control"], "no-store")

    def test_expired_and_missing_active_release(self):
        unavailable = self.client.get("/api/v1/public/site")
        self.assertEqual(unavailable.status_code, 503)
        self.assertEqual(unavailable["Cache-Control"], "no-store")
        expired = ContentRelease.objects.create(revision_map={}, expires_at=timezone.now() - timedelta(seconds=1))
        response = self.client.get("/api/v1/public/site", {"release": str(expired.id)})
        self.assertEqual(response.status_code, 410)
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertEqual(response.json()["error"]["code"], "release_expired")
        for path, status in (("/api/v1/public/site?release=not-a-uuid", 400),
                             ("/api/v1/public/pages/unknown", 404),
                             ("/api/v1/public/unknown/route", 404)):
            public_error = self.client.get(path)
            self.assertEqual(public_error.status_code, status)
            self.assertEqual(public_error["Cache-Control"], "no-store")
        not_allowed = self.client.post("/api/v1/public/site")
        self.assertEqual(not_allowed.status_code, 405)
        self.assertEqual(not_allowed["Cache-Control"], "no-store")

    def test_active_release_remains_pinnable_after_original_expiry(self):
        revision = self.revision("all", 1, [{"slug": "first", "order": 0}])
        release = ContentRelease.objects.create(
            revision_map={"services:all": str(revision.id)},
            expires_at=timezone.now() - timedelta(seconds=1),
        )
        ActiveRelease.objects.create(key="active", release=release)
        release_id = str(release.id)
        version = self.client.get("/api/v1/public/version")
        self.assertEqual(version.json()["meta"]["releaseId"], release_id)
        primary = self.client.get("/api/v1/public/services")
        self.assertEqual(primary.json()["meta"]["releaseId"], release_id)
        pinned = self.client.get("/api/v1/public/services", {"release": release_id})
        self.assertEqual(pinned.status_code, 200)
        self.assertEqual(pinned.json(), primary.json())
        self.assertEqual(pinned["ETag"], primary["ETag"])
        self.assertEqual(pinned["Cache-Control"], "no-store")

    def test_revision_and_release_are_immutable(self):
        revision = self.revision("all", 1, [])
        release = ContentRelease.objects.create(revision_map={}, expires_at=timezone.now() + timedelta(days=1))
        with self.assertRaises(ValidationError):
            revision.save()
        with self.assertRaises(ValidationError):
            release.save()


class EditorialFlowTests(TestCase):
    def setUp(self):
        call_command("seed_defaults", fixture=str(FIXTURE), stdout=StringIO())
        self.publisher = User.objects.create_user("publisher_test", password="StrongPass-12345")
        self.publisher.groups.add(Group.objects.get(name="publisher"))
        self.client = Client(enforce_csrf_checks=True)
        self.client.force_login(self.publisher)
        self.token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]

    def test_home_heading_draft_preview_publish_and_restore(self):
        initial = promote_baseline(self.publisher)
        initial_expiry = initial.expires_at
        old_public = self.client.get("/api/v1/public/pages/home").json()
        original = old_public["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"]
        old_service_revision = initial.revision_map["services:mechanical"]
        section_url = "/api/v1/admin/pages/home/sections/hero"
        draft = self.client.get(section_url)
        child_etag = draft["ETag"]
        content = deepcopy(draft.json()["data"]["content"])
        content["heading"]["segments"][0]["text"] = "Synthetic revised heading"
        changed = self.client.patch(section_url, json.dumps({"content": content}), content_type="application/json",
                                    HTTP_IF_MATCH=child_etag, HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(changed.status_code, 200)
        self.assertNotEqual(changed["ETag"], child_etag)
        self.assertEqual(self.client.patch(section_url, json.dumps({"content": content}), content_type="application/json",
                                           HTTP_IF_MATCH=child_etag, HTTP_X_CSRFTOKEN=self.token).status_code, 409)
        self.assertEqual(self.client.get("/api/v1/public/pages/home").json()["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"], original)
        preview = self.client.get("/api/v1/admin/pages/home/preview")
        self.assertEqual(preview.json()["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"], "Synthetic revised heading")
        first_publish = self.client.post("/api/v1/admin/pages/home/publish", HTTP_IF_MATCH=changed.json()["meta"]["parentETag"], HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(first_publish.status_code, 200)
        new_release_id = first_publish.json()["data"]["releaseId"]
        self.assertEqual(self.client.get("/api/v1/public/pages/home").json()["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"], "Synthetic revised heading")
        self.assertEqual(self.client.get("/api/v1/public/pages/home", {"release": str(initial.id)}).json()["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"], original)
        initial.refresh_from_db()
        self.assertEqual(initial.expires_at, initial_expiry)
        self.assertEqual(ContentRelease.objects.get(pk=new_release_id).revision_map["services:mechanical"], old_service_revision)
        page_etag = self.client.get("/api/v1/admin/pages/home")["ETag"]
        restored = self.client.post(f"/api/v1/admin/pages/home/restore/{initial.revision_map['pages:home']}",
                                    HTTP_IF_MATCH=page_etag, HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(restored.status_code, 200)
        self.assertEqual(restored.json()["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"], original)
        self.assertEqual(self.client.get("/api/v1/public/pages/home").json()["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"], "Synthetic revised heading")
        second = self.client.post("/api/v1/admin/pages/home/publish", HTTP_IF_MATCH=restored["ETag"], HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(self.client.get("/api/v1/public/pages/home").json()["data"]["sections"][0]["content"]["heading"]["segments"][0]["text"], original)
        self.assertEqual(ContentRelease.objects.get(pk=second.json()["data"]["releaseId"]).revision_map["services:mechanical"], old_service_revision)

    def test_aged_release_remains_pinnable_across_publication_for_one_day(self):
        initial = promote_baseline(self.publisher)
        release_id = str(initial.id)
        revision_map = deepcopy(initial.revision_map)
        page_url = "/api/v1/admin/pages/home"
        page_etag = self.client.get(page_url)["ETag"]
        before = self.client.get("/api/v1/public/site", {"release": release_id})
        retirement = initial.expires_at + timedelta(seconds=1)

        with patch("django.utils.timezone.now", return_value=retirement):
            primary = self.client.get("/api/v1/public/pages/home")
            self.assertEqual(primary.json()["meta"]["releaseId"], release_id)
            publication = self.client.post(f"{page_url}/publish", HTTP_IF_MATCH=page_etag, HTTP_X_CSRFTOKEN=self.token)
            self.assertEqual(publication.status_code, 200)
            active = self.client.get("/api/v1/public/version")
            self.assertEqual(active.json()["meta"]["releaseId"], publication.json()["data"]["releaseId"])
            self.assertNotEqual(active.json()["meta"]["releaseId"], release_id)
            pinned = self.client.get("/api/v1/public/site", {"release": release_id})
            self.assertEqual(pinned.status_code, 200)
            self.assertEqual(pinned.content, before.content)
            self.assertEqual(pinned["ETag"], before["ETag"])

        initial.refresh_from_db()
        self.assertEqual(initial.revision_map, revision_map)
        self.assertEqual(initial.expires_at, retirement + timedelta(days=1))
        with patch("django.utils.timezone.now", return_value=initial.expires_at - timedelta(seconds=1)):
            self.assertEqual(self.client.get("/api/v1/public/site", {"release": release_id}).status_code, 200)
        with patch("django.utils.timezone.now", return_value=initial.expires_at):
            expired = self.client.get("/api/v1/public/site", {"release": release_id})
            self.assertEqual(expired.status_code, 410)
            self.assertEqual(expired.json()["error"]["code"], "release_expired")

    def test_overview_counts_published_items_without_collection_snapshots(self):
        before = self.client.get("/api/v1/admin/overview")
        self.assertEqual(before.status_code, 200)
        self.assertEqual(before.json()["data"]["content"]["services"], {"draft": 6, "published": 0})
        self.assertEqual(before.json()["data"]["content"]["projects"], {"draft": 6, "published": 0})

        promote_baseline(self.publisher)
        overview = self.client.get("/api/v1/admin/overview")
        self.assertEqual(overview.status_code, 200)
        counts = overview.json()["data"]["content"]
        self.assertEqual(counts["services"], {"draft": 6, "published": 6})
        self.assertEqual(counts["projects"], {"draft": 6, "published": 6})
        self.assertEqual(counts["services"]["published"], self.client.get("/api/v1/public/services").json()["meta"]["total"])
        self.assertEqual(counts["projects"]["published"], self.client.get("/api/v1/public/projects").json()["meta"]["total"])
        published_hero = self.client.get("/api/v1/public/pages/home").json()["data"]["sections"][0]
        self.assertEqual(published_hero["key"], "hero")
        self.assertEqual(published_hero["content"]["action"], {"label": "Explore Our Services", "target": None})

    def test_editor_cannot_publish(self):
        editor = User.objects.create_user("editor_test", password="StrongPass-12345")
        editor.groups.add(Group.objects.get(name="content_editor"))
        self.client.force_login(editor)
        token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        etag_value = self.client.get("/api/v1/admin/pages/home")["ETag"]
        response = self.client.post("/api/v1/admin/pages/home/publish", HTTP_IF_MATCH=etag_value, HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 403)


class CmsSurfaceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_defaults", fixture=str(FIXTURE), stdout=StringIO())
        cls.publisher = User.objects.create_user("cms_publisher", password="StrongPass-12345")
        cls.publisher.groups.add(Group.objects.get(name="publisher"))
        cls.baseline = promote_baseline(cls.publisher)

    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)
        self.client.force_login(self.publisher)
        self.token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]

    def patch_json(self, url, value, etag):
        return self.client.patch(url, json.dumps(value), content_type="application/json",
                                 HTTP_IF_MATCH=etag, HTTP_X_CSRFTOKEN=self.token)

    def post(self, url, etag):
        return self.client.post(url, HTTP_IF_MATCH=etag, HTTP_X_CSRFTOKEN=self.token)

    def test_site_draft_publish_restore(self):
        url = "/api/v1/admin/site"
        first = self.client.get(url)
        old = first.json()["data"]["footer"]["description"]
        changed = self.patch_json(url, {"footer": {"description": "Edited footer"}}, first["ETag"])
        self.assertEqual(changed.status_code, 200, changed.content)
        self.assertEqual(self.client.get(url + "/preview").json()["data"]["footer"]["description"], "Edited footer")
        self.assertEqual(self.post(url + "/publish", first["ETag"]).status_code, 409)
        self.assertEqual(self.post(url + "/publish", changed["ETag"]).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/public/site").json()["data"]["footer"]["description"], "Edited footer")
        restored = self.post(url + "/restore/" + self.baseline.revision_map["site:site"], changed["ETag"])
        self.assertEqual(restored.status_code, 200, restored.content)
        self.assertEqual(restored.json()["data"]["footer"]["description"], old)

    def test_contact_rebrand_drafts_can_clear_map_without_changing_public_release(self):
        site_url = "/api/v1/admin/site"
        section_url = "/api/v1/admin/pages/contact/sections/here_to_help"
        public_urls = ("/api/v1/public/site", "/api/v1/public/pages/contact")
        published = [self.client.get(url).json() for url in public_urls]
        site = self.client.get(site_url)
        contact = {
            "address": "Office address awaiting coordinate verification",
            "phone": "+971 55 000 0000",
            "email": "contact@example.com",
            "website": "www.example.com",
        }
        site_patch = {"brand": {"displayName": "Draft company"}, "contact": {**contact, "mapEmbedUrl": None}}
        self.assertEqual(self.patch_json(site_url, site_patch, site["ETag"]).status_code, 200)

        section = self.client.get(section_url)
        original = section.json()["data"]
        content = {**original["content"], "contact": contact, "map": {"lat": None, "lng": None}}
        incomplete = {**content, "map": {"lat": None, "lng": 55.0}}
        self.assertEqual(self.patch_json(section_url, {"content": incomplete}, section["ETag"]).status_code, 400)
        updated = self.patch_json(section_url, {"content": content}, section["ETag"])
        self.assertEqual(updated.status_code, 200, updated.content)
        self.assertEqual(updated.json()["data"]["content"], content)
        self.assertEqual(updated.json()["data"]["media"], original["media"])
        self.assertEqual([self.client.get(url).json() for url in public_urls], published)

    def test_stage_brand_preserves_published_release_and_original_media(self):
        self.publisher.groups.add(Group.objects.get(name="site_admin"))
        visible_before = self.client.get("/api/v1/public/site").json()
        original_media = set(MediaAsset.objects.filter(provider="bundled").values_list("id", flat=True))
        original_quotes = dict(Testimonial.objects.values_list("id", "quote"))
        command = "stage_al_masaya_brand"
        call_command(command, actor=self.publisher.username, stdout=StringIO())
        draft = self.client.get("/api/v1/admin/site")
        brand = draft.json()["data"]["brand"]
        self.assertEqual(brand["displayName"], "AL MASAYA")
        address = "Office 205, CEO Building\nDubai Investment Park 1\nDubai, United Arab Emirates\nP.O. Box 2898"
        self.assertEqual(draft.json()["data"]["contact"]["address"], address)
        section = self.client.get("/api/v1/admin/pages/contact/sections/here_to_help").json()["data"]
        self.assertEqual(section["content"]["contact"]["address"], address)
        self.assertNotEqual(brand["logoLight"]["id"], brand["logoDark"]["id"])
        for variant in ("logoLight", "logoDark"):
            logo = self.client.get(brand[variant]["url"])
            self.assertEqual(logo.status_code, 200)
            self.assertEqual(logo["Content-Type"], "image/webp")
            logo.close()
        call_command(command, actor=self.publisher.username, stdout=StringIO())
        self.assertEqual(self.client.get("/api/v1/admin/site")["ETag"], draft["ETag"])
        self.assertEqual(self.client.get("/api/v1/public/site").json(), visible_before)
        self.assertEqual(set(MediaAsset.objects.filter(provider="bundled").values_list("id", flat=True)) - original_media,
                         {uuid.UUID(brand[variant]["id"]) for variant in ("logoLight", "logoDark")})
        self.assertEqual(dict(Testimonial.objects.values_list("id", "quote")), original_quotes)

    def test_baseline_release_map_and_bundled_media(self):
        self.assertEqual(len(self.baseline.revision_map), 27)
        for key in ("site:site", "pages:home", "pages:project_detail", "services:mechanical", "projects:all", "testimonials:all"):
            self.assertIn(key, self.baseline.revision_map)
        home = self.client.get("/api/v1/public/pages/home")
        self.assertEqual(home.status_code, 200)
        media = home.json()["data"]["sections"][2]["media"]["primary"]
        self.assertIn("/media/bundled/", media["url"])
        self.assertGreater(media["width"], 0)
        self.assertGreater(media["height"], 0)
        asset = self.client.get("/media/bundled/" + media["id"])
        self.assertEqual(asset.status_code, 200)
        self.assertGreater(len(b"".join(asset.streaming_content)), 0)
        for key in ("home", "about", "services", "projects", "careers", "contact"):
            self.assertEqual(self.client.get("/api/v1/public/pages/" + key).status_code, 200)
        for slug in Service.objects.values_list("slug", flat=True):
            response = self.client.get("/api/v1/public/services/" + slug)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.json()["data"]["sections"]), 3)
        for slug in Project.objects.values_list("slug", flat=True):
            response = self.client.get("/api/v1/public/projects/" + slug)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.json()["data"]["sections"]), 6)

    def test_collection_item_order_publish_restore(self):
        url = "/api/v1/admin/hero-slides"
        first = self.client.get(url)
        ids = [item["id"] for item in first.json()["data"]]
        self.assertEqual(len(ids), 3)
        reversed_ids = list(reversed(ids))
        changed = self.patch_json(url + "/order", {"ids": reversed_ids}, first["ETag"])
        self.assertEqual(changed.status_code, 200, changed.content)
        self.assertEqual([item["id"] for item in changed.json()["data"]], reversed_ids)
        self.assertEqual(self.post(url + "/publish", first["ETag"]).status_code, 409)
        self.assertEqual(self.post(url + "/publish", changed["ETag"]).status_code, 200)
        self.assertEqual([item["id"] for item in self.client.get("/api/v1/public/hero-slides").json()["data"]], reversed_ids)
        restored = self.post(url + "/restore/" + self.baseline.revision_map["hero-slides:all"], changed["ETag"])
        self.assertEqual(restored.status_code, 200, restored.content)
        self.assertEqual([item["id"] for item in restored.json()["data"]], ids)

    def test_hero_collection_grows_beyond_seed_and_version_changes_only_on_publish(self):
        url = "/api/v1/admin/hero-slides"
        original = self.client.get(url)
        image = original.json()["data"][0]["image"]
        original_release = self.client.get("/api/v1/public/version").json()["data"]["releaseId"]
        baseline_release = original_release
        self.assertEqual(self.client.get("/api/v1/public/version")["Cache-Control"], "no-store")
        for target in (4, 6, 10):
            while len(self.client.get(url).json()["data"]) < target:
                collection = self.client.get(url)
                created = self.client.post(url, json.dumps({"image": image}), content_type="application/json",
                                           HTTP_IF_MATCH=collection["ETag"], HTTP_X_CSRFTOKEN=self.token)
                self.assertEqual(created.status_code, 201, created.content)
                self.assertEqual(self.client.get("/api/v1/public/version").json()["data"]["releaseId"], original_release)
            collection = self.client.get(url)
            published = self.post(url + "/publish", collection["ETag"])
            self.assertEqual(published.status_code, 200, published.content)
            current_release = self.client.get("/api/v1/public/version").json()["data"]["releaseId"]
            self.assertNotEqual(current_release, original_release)
            current = self.client.get("/api/v1/public/hero-slides?limit=50")
            self.assertEqual(current.json()["meta"]["total"], target)
            self.assertEqual([item["id"] for item in current.json()["data"]],
                             [item["id"] for item in collection.json()["data"]])
            self.assertEqual(self.client.get("/api/v1/public/hero-slides", {"release": baseline_release}).json()["meta"]["total"], 3)
            original_release = current_release
        fourth = self.client.get(url).json()["data"][3]
        detail = self.client.get(url + "/" + fourth["id"])
        self.assertEqual(self.client.delete(url + "/" + fourth["id"], HTTP_IF_MATCH=detail["ETag"],
                                            HTTP_X_CSRFTOKEN=self.token).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/public/hero-slides").json()["meta"]["total"], 10)
        current = self.client.get(url)
        self.assertEqual(self.post(url + "/publish", current["ETag"]).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/public/hero-slides").json()["meta"]["total"], 9)

    def test_service_children_and_project_gallery_restore(self):
        service_url = "/api/v1/admin/services/mechanical"
        first = self.client.get(service_url)
        offerings = deepcopy(first.json()["data"]["offerings"])
        offerings[0]["text"] = "Edited offering"
        changed = self.patch_json(service_url, {"offerings": offerings}, first["ETag"])
        self.assertEqual(changed.status_code, 200, changed.content)
        self.assertEqual(self.post(service_url + "/publish", changed["ETag"]).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/public/services/mechanical").json()["data"]["offerings"][0]["text"], "Edited offering")
        restored = self.post(service_url + "/restore/" + self.baseline.revision_map["services:mechanical"], changed["ETag"])
        self.assertEqual(restored.status_code, 200, restored.content)
        self.assertEqual(restored.json()["data"]["offerings"][0]["text"], first.json()["data"]["offerings"][0]["text"])
        project = Project.objects.order_by("position").first()
        project_url = "/api/v1/admin/projects/" + project.slug
        original = self.client.get(project_url)
        gallery = deepcopy(original.json()["data"]["gallery"])
        gallery[0]["altOverride"] = "Edited gallery alt"
        edited = self.patch_json(project_url, {"gallery": gallery}, original["ETag"])
        self.assertEqual(edited.status_code, 200, edited.content)
        self.assertEqual(self.post(project_url + "/publish", edited["ETag"]).status_code, 200)
        reset = self.post(project_url + "/restore/" + self.baseline.revision_map["projects:" + project.slug], edited["ETag"])
        self.assertEqual(reset.status_code, 200, reset.content)
        self.assertEqual(reset.json()["data"]["gallery"][0]["media"]["alt"], original.json()["data"]["gallery"][0]["media"]["alt"])

    def test_openapi_covers_frozen_sections_and_routes(self):
        schema = self.client.get("/api/v1/openapi.json").json()
        self.assertEqual(schema["info"]["version"], "1.0.3")
        self.assertEqual(schema["x-wireApiVersion"], "1.0.0")
        self.assertEqual(sum(len(value) for value in schema["x-pageSections"].values()), 44)
        for path in ("/api/v1/admin/site", "/api/v1/admin/pages/{key}/sections/{sectionKey}",
                     "/api/v1/admin/hero-slides/order", "/api/v1/admin/services/{slug}/publish",
                     "/api/v1/admin/projects/{slug}/restore/{revisionId}",
                     "/api/v1/admin/services/order", "/api/v1/admin/projects/publish-order",
                     "/api/v1/admin/media/{id}/usage", "/api/v1/admin/media/{id}/restore",
                     "/api/v1/public/version"):
            self.assertIn(path, schema["paths"])
        operations = [operation for methods in schema["paths"].values() for operation in methods.values()]
        self.assertEqual(len({operation["operationId"] for operation in operations}), len(operations))
        self.assertIn("If-Match", [entry["name"] for entry in schema["paths"]["/api/v1/admin/pages/{key}/publish"]["post"]["parameters"]])
        media_list = schema["paths"]["/api/v1/admin/media"]["get"]
        filters = {entry["name"]: entry["schema"] for entry in media_list["parameters"]}
        self.assertTrue({"origin", "purpose", "usage", "limit", "offset"}.issubset(filters))
        self.assertIn("in_use", filters["usage"]["enum"])
        self.assertEqual(media_list["responses"]["200"]["content"]["application/json"]["schema"]["$ref"],
                         "#/components/schemas/AdminMediaListResponse")
        fields = set(schema["components"]["schemas"]["AdminMedia"]["required"])
        self.assertTrue({"mime", "bytes", "origin", "purposes", "usageSummary"}.issubset(fields))

    def test_new_service_and_project_remain_unpublished_until_publish(self):
        image_id = str(MediaAsset.objects.filter(state="ready").first().id)
        service = {"slug": "authored-service", "cardTitle": "Authored service", "title": "Authored detail",
                   "cardImage": image_id, "detailImage": image_id,
                   "offerings": [{"order": 0, "text": "First offering"}]}
        created = self.client.post("/api/v1/admin/services", json.dumps(service), content_type="application/json", HTTP_X_CSRFTOKEN=self.token,
                                   HTTP_IF_MATCH=self.client.get("/api/v1/admin/services")["ETag"])
        self.assertEqual(created.status_code, 201, created.content)
        self.assertEqual(self.client.get("/api/v1/public/services/authored-service").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/public/services").json()["meta"]["total"], 6)
        self.assertEqual(self.post("/api/v1/admin/services/authored-service/publish", created["ETag"]).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/public/services").json()["meta"]["total"], 7)
        project = {"slug": "authored-project", "cardTitle": "Authored project", "title": "Authored project detail",
                   "cardImage": image_id, "mainImage": image_id, "gallery": [{"order": 0, "media": image_id}]}
        made = self.client.post("/api/v1/admin/projects", json.dumps(project), content_type="application/json", HTTP_X_CSRFTOKEN=self.token,
                                HTTP_IF_MATCH=self.client.get("/api/v1/admin/projects")["ETag"])
        self.assertEqual(made.status_code, 201, made.content)
        self.assertEqual(self.client.get("/api/v1/public/projects").json()["meta"]["total"], 6)
        self.assertEqual(self.post("/api/v1/admin/projects/authored-project/publish", made["ETag"]).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/public/projects").json()["meta"]["total"], 7)

    def test_published_service_and_project_can_be_hidden_and_republished(self):
        for kind, slug in (("services", "mechanical"), ("projects", Project.objects.order_by("position").first().slug)):
            url = f"/api/v1/admin/{kind}/{slug}"
            public = f"/api/v1/public/{kind}/{slug}"
            old_release = str(ActiveRelease.objects.get(pk="active").release_id)
            original_count = self.client.get(f"/api/v1/public/{kind}").json()["meta"]["total"]
            draft = self.client.get(url)
            hidden = self.patch_json(url, {"visible": False}, draft["ETag"])
            self.assertEqual(hidden.status_code, 200, hidden.content)
            self.assertEqual(self.client.get(public).status_code, 200)
            published = self.post(url + "/publish", hidden["ETag"])
            self.assertEqual(published.status_code, 200, published.content)
            self.assertTrue(published.json()["data"]["unpublished"])
            self.assertIsNone(published.json()["data"]["revisionId"])
            self.assertEqual(self.client.get(public).status_code, 404)
            self.assertEqual(self.client.get(f"/api/v1/public/{kind}").json()["meta"]["total"], original_count - 1)
            self.assertEqual(self.client.get(public, {"release": old_release}).status_code, 200)
            shown = self.patch_json(url, {"visible": True}, hidden["ETag"])
            self.assertEqual(shown.status_code, 200, shown.content)
            restored = self.post(url + "/publish", shown["ETag"])
            self.assertEqual(restored.status_code, 200, restored.content)
            self.assertFalse(restored.json()["data"]["unpublished"])
            self.assertEqual(self.client.get(public).status_code, 200)
            self.assertEqual(self.client.get(f"/api/v1/public/{kind}").json()["meta"]["total"], original_count)

    def test_service_and_project_order_is_draft_until_explicit_list_publish(self):
        for kind in ("services", "projects"):
            base = f"/api/v1/admin/{kind}"
            public = f"/api/v1/public/{kind}"
            before = self.client.get(base)
            slugs = [row["slug"] for row in before.json()["data"]]
            original_card = self.client.get(public).json()["data"][1]
            other = self.client.get(base + "/" + slugs[1])
            edited_other = self.patch_json(base + "/" + slugs[1], {"cardTitle": "UNPUBLISHED QA CARD"}, other["ETag"])
            self.assertEqual(edited_other.status_code, 200, edited_other.content)
            before = self.client.get(base)
            old_release = str(ActiveRelease.objects.get(pk="active").release_id)
            reverse = list(reversed(slugs))
            changed = self.patch_json(base + "/order", {"slugs": reverse}, before["ETag"])
            self.assertEqual(changed.status_code, 200, changed.content)
            self.assertEqual([row["slug"] for row in changed.json()["data"]], reverse)
            self.assertEqual(self.patch_json(base + "/order", {"slugs": slugs}, before["ETag"]).status_code, 409)
            self.assertEqual([row["slug"] for row in self.client.get(public).json()["data"]], slugs)
            self.assertEqual(self.post(base + "/publish-order", before["ETag"]).status_code, 409)
            published = self.post(base + "/publish-order", changed["ETag"])
            self.assertEqual(published.status_code, 200, published.content)
            self.assertEqual([row["slug"] for row in self.client.get(public).json()["data"]], reverse)
            self.assertEqual([row["slug"] for row in self.client.get(public, {"release": old_release}).json()["data"]], slugs)
            republished_other = next(row for row in self.client.get(public).json()["data"] if row["slug"] == slugs[1])
            self.assertEqual(republished_other["cardTitle"] if kind == "services" else republished_other["title"],
                             original_card["cardTitle"] if kind == "services" else original_card["title"])
            first = self.client.get(base + "/" + slugs[0])
            self.assertEqual(self.post(base + "/" + slugs[0] + "/publish", first["ETag"]).status_code, 200)
            still_private = next(row for row in self.client.get(public).json()["data"] if row["slug"] == slugs[1])
            self.assertEqual(still_private["cardTitle"] if kind == "services" else still_private["title"],
                             original_card["cardTitle"] if kind == "services" else original_card["title"])

    def test_collection_draft_addition_and_archive_do_not_change_public_until_publish(self):
        for kind, media_field in (("partners", "logo"), ("industries", "image"), ("testimonials", "portrait")):
            url = f"/api/v1/admin/{kind}"
            before = self.client.get(url)
            old_release = str(ActiveRelease.objects.get(pk="active").release_id)
            original_count = self.client.get(f"/api/v1/public/{kind}").json()["meta"]["total"]
            item = before.json()["data"][0]
            if kind == "partners":
                payload = {"displayName": "QA Partner", "target": None, media_field: item[media_field]}
            elif kind == "industries":
                payload = {"titleLines": ["QA Industry"], media_field: item[media_field]}
            else:
                payload = {"quote": "QA quote", "displayName": "QA Person", "attribution": "QA Role", media_field: item[media_field]}
            created = self.client.post(url, json.dumps(payload), content_type="application/json",
                                       HTTP_IF_MATCH=before["ETag"], HTTP_X_CSRFTOKEN=self.token)
            self.assertEqual(created.status_code, 201, created.content)
            self.assertEqual(self.client.get(f"/api/v1/public/{kind}").json()["meta"]["total"], original_count)
            collection = self.client.get(url)
            self.assertEqual(self.post(url + "/publish", collection["ETag"]).status_code, 200)
            self.assertEqual(self.client.get(f"/api/v1/public/{kind}").json()["meta"]["total"], original_count + 1)
            self.assertEqual(self.client.get(f"/api/v1/public/{kind}", {"release": old_release}).json()["meta"]["total"], original_count)
            detail = self.client.get(url + "/" + created.json()["data"]["id"])
            removed = self.client.delete(url + "/" + created.json()["data"]["id"], HTTP_IF_MATCH=detail["ETag"], HTTP_X_CSRFTOKEN=self.token)
            self.assertEqual(removed.status_code, 200, removed.content)
            self.assertEqual(self.client.get(f"/api/v1/public/{kind}").json()["meta"]["total"], original_count + 1)
            self.assertEqual(self.post(url + "/publish", self.client.get(url)["ETag"]).status_code, 200)
            self.assertEqual(self.client.get(f"/api/v1/public/{kind}").json()["meta"]["total"], original_count)

    def test_draft_validation_and_collection_reference_repair(self):
        section_url = "/api/v1/admin/pages/home/sections/core_services"
        draft = self.client.get(section_url)
        invalid = deepcopy(draft.json()["data"]["content"])
        invalid["cards"][0]["image"]["id"] = str(uuid.uuid4())
        rejected = self.patch_json(section_url, {"content": invalid}, draft["ETag"])
        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(rejected.json()["error"]["code"], "validation_error")
        partner = Partner.objects.order_by("position").first()
        item_url = "/api/v1/admin/partners/" + str(partner.id)
        before = self.client.get(item_url)
        page_before = self.client.get("/api/v1/admin/pages/home")
        removed = self.client.delete(item_url, HTTP_IF_MATCH=before["ETag"], HTTP_X_CSRFTOKEN=self.token)
        self.assertEqual(removed.status_code, 200, removed.content)
        refs = PageSection.objects.get(page__key="home", key="partners").record_refs["partnerDisplayIds"]
        self.assertNotIn(str(partner.id), refs)
        self.assertNotEqual(self.client.get("/api/v1/admin/pages/home")["ETag"], page_before["ETag"])
        self.assertEqual(self.client.get("/api/v1/public/partners").json()["meta"]["total"], 3)
        self.assertEqual(self.client.get("/api/v1/admin/partners").json()["meta"]["total"], 2)

    def test_nested_media_url_must_match_selected_media(self):
        url = "/api/v1/admin/pages/home/sections/core_services"
        draft = self.client.get(url)
        original = draft.json()["data"]["content"]["cards"][0]["image"]
        self.assertTrue(original["url"].startswith("/media/bundled/"))
        valid = deepcopy(draft.json()["data"]["content"])
        valid["cards"][0]["description"] = "Synthetic edited card copy"
        saved = self.patch_json(url, {"content": valid}, draft["ETag"])
        self.assertEqual(saved.status_code, 200, saved.content)
        self.assertEqual(saved.json()["data"]["content"]["cards"][0]["image"]["url"], original["url"])
        self.assertEqual(self.client.get("/api/v1/admin/pages/home/preview").json()["data"]["sections"][4]["content"]["cards"][0]["image"]["url"], original["url"])
        content = deepcopy(draft.json()["data"]["content"])
        content["cards"][0]["image"]["url"] = "https://unrelated.example.invalid/other-image.png"
        release_id = ActiveRelease.objects.get(pk="active").release_id
        revision_count = ContentRevision.objects.count()
        rejected = self.patch_json(url, {"content": content}, saved["ETag"])
        self.assertEqual(rejected.status_code, 400, rejected.content)
        self.assertEqual(rejected.json()["error"]["code"], "validation_error")
        content["cards"][0]["image"]["id"] = str(uuid.uuid4())
        self.assertEqual(self.patch_json(url, {"content": content}, saved["ETag"]).status_code, 400)
        self.assertEqual(self.client.get(url)["ETag"], saved["ETag"])
        self.assertEqual(ActiveRelease.objects.get(pk="active").release_id, release_id)
        self.assertEqual(ContentRevision.objects.count(), revision_count)
        self.assertNotIn("unrelated.example.invalid", self.client.get("/api/v1/public/pages/home").content.decode())
        published = self.post("/api/v1/admin/pages/home/publish", saved.json()["meta"]["parentETag"])
        self.assertEqual(published.status_code, 200, published.content)
        public = self.client.get("/api/v1/public/pages/home").json()["data"]["sections"][4]["content"]["cards"][0]
        self.assertEqual(public["description"], "Synthetic edited card copy")
        self.assertTrue(public["image"]["url"].endswith(original["url"]))
        revision = ContentRevision.objects.get(pk=published.json()["data"]["revisionId"])
        self.assertEqual(revision.snapshot["sections"][4]["content"]["cards"][0]["image"]["url"], original["url"])

    def test_historical_media_url_is_canonicalized_on_read_and_restore(self):
        revision_id = self.baseline.revision_map["pages:home"]
        original = ContentRevision.objects.get(pk=revision_id)
        poisoned = deepcopy(original.snapshot)
        image = poisoned["sections"][4]["content"]["cards"][0]["image"]
        canonical = image["url"]
        image["url"] = "https://unrelated.example.invalid/historical.png"
        # Simulate a revision created before this guard; revisions remain immutable in application code.
        ContentRevision.objects.filter(pk=revision_id).update(snapshot=poisoned)
        public = self.client.get("/api/v1/public/pages/home", {"release": str(self.baseline.id)})
        self.assertEqual(public.status_code, 200)
        self.assertTrue(public.json()["data"]["sections"][4]["content"]["cards"][0]["image"]["url"].endswith(canonical))
        page_etag = self.client.get("/api/v1/admin/pages/home")["ETag"]
        restored = self.post("/api/v1/admin/pages/home/restore/" + revision_id, page_etag)
        self.assertEqual(restored.status_code, 200, restored.content)
        self.assertEqual(restored.json()["data"]["sections"][4]["content"]["cards"][0]["image"]["url"], canonical)
        self.assertEqual(PageSection.objects.get(page__key="home", key="core_services").content_json["cards"][0]["image"]["url"], canonical)
        republished = self.post("/api/v1/admin/pages/home/publish", restored["ETag"])
        self.assertEqual(republished.status_code, 200, republished.content)
        self.assertEqual(ContentRevision.objects.get(pk=republished.json()["data"]["revisionId"]).snapshot["sections"][4]["content"]["cards"][0]["image"]["url"], canonical)

    def test_media_library_absolute_preview_url_is_normalized_for_nested_card(self):
        url = "/api/v1/admin/pages/home/sections/core_services"
        draft = self.client.get(url)
        content = deepcopy(draft.json()["data"]["content"])
        image_id = content["cards"][0]["image"]["id"]
        library = self.client.get("/api/v1/admin/media/" + image_id).json()["data"]
        self.assertTrue(library["url"].startswith("http://testserver/media/bundled/"))
        content["cards"][0]["image"] = {key: library[key] for key in ("id", "url", "alt", "width", "height", "focalPoint")}
        saved = self.patch_json(url, {"content": content}, draft["ETag"])
        self.assertEqual(saved.status_code, 200, saved.content)
        self.assertEqual(saved.json()["data"]["content"]["cards"][0]["image"]["url"], f"/media/bundled/{image_id}")

    def test_preexisting_poisoned_draft_cannot_publish_unrelated_url(self):
        section = PageSection.objects.get(page__key="home", key="core_services")
        content = deepcopy(section.content_json)
        canonical = content["cards"][0]["image"]["url"]
        content["cards"][0]["image"]["url"] = "https://unrelated.example.invalid/draft.png"
        PageSection.objects.filter(pk=section.pk).update(content_json=content)
        preview = self.client.get("/api/v1/admin/pages/home/preview")
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview.json()["data"]["sections"][4]["content"]["cards"][0]["image"]["url"], canonical)
        published = self.post("/api/v1/admin/pages/home/publish", self.client.get("/api/v1/admin/pages/home")["ETag"])
        self.assertEqual(published.status_code, 200, published.content)
        revision = ContentRevision.objects.get(pk=published.json()["data"]["revisionId"])
        self.assertEqual(revision.snapshot["sections"][4]["content"]["cards"][0]["image"]["url"], canonical)
        self.assertNotIn("unrelated.example.invalid", self.client.get("/api/v1/public/pages/home").content.decode())

    def test_media_objects_in_gallery_hero_slots_site_and_services_are_checked(self):
        project = Project.objects.order_by("position").first()
        project_url = "/api/v1/admin/projects/" + project.slug
        project_draft = self.client.get(project_url)
        gallery = deepcopy(project_draft.json()["data"]["gallery"])
        gallery[0]["media"]["url"] = "https://unrelated.example.invalid/gallery.png"
        self.assertEqual(self.patch_json(project_url, {"gallery": gallery}, project_draft["ETag"]).status_code, 400)
        self.assertEqual(self.client.get(project_url)["ETag"], project_draft["ETag"])
        matching_gallery = self.patch_json(project_url, {"gallery": project_draft.json()["data"]["gallery"]}, project_draft["ETag"])
        self.assertEqual(matching_gallery.status_code, 200, matching_gallery.content)
        self.assertEqual([row["media"]["id"] for row in matching_gallery.json()["data"]["gallery"]],
                         [row["media"]["id"] for row in project_draft.json()["data"]["gallery"]])

        slide = HeroSlide.objects.order_by("position").first()
        slide_url = "/api/v1/admin/hero-slides/" + str(slide.id)
        slide_draft = self.client.get(slide_url)
        image = deepcopy(slide_draft.json()["data"]["image"])
        image["url"] = "https://unrelated.example.invalid/hero.png"
        self.assertEqual(self.patch_json(slide_url, {"image": image}, slide_draft["ETag"]).status_code, 400)
        self.assertEqual(self.patch_json(slide_url, {"image": slide_draft.json()["data"]["image"]}, slide_draft["ETag"]).status_code, 200)

        section_url = "/api/v1/admin/pages/home/sections/trusted_mep"
        section = self.client.get(section_url)
        slots = deepcopy(section.json()["data"]["media"])
        slots["primary"]["url"] = "https://unrelated.example.invalid/slot.png"
        self.assertEqual(self.patch_json(section_url, {"media": slots}, section["ETag"]).status_code, 400)

        site = self.client.get("/api/v1/admin/site")
        logo = deepcopy(site.json()["data"]["brand"]["logoLight"])
        logo["url"] = "https://unrelated.example.invalid/logo.png"
        self.assertEqual(self.patch_json("/api/v1/admin/site", {"brand": {"logoLight": logo}}, site["ETag"]).status_code, 400)

        service_url = "/api/v1/admin/services/mechanical"
        service = self.client.get(service_url)
        card = deepcopy(service.json()["data"]["cardImage"])
        card["url"] = "https://unrelated.example.invalid/service.png"
        self.assertEqual(self.patch_json(service_url, {"cardImage": card}, service["ETag"]).status_code, 400)

        reviewer = User.objects.create_user("media_reference_reviewer", password="StrongPass-12345")
        reviewer.groups.add(Group.objects.get(name="submission_reviewer"))
        self.client.force_login(reviewer)
        token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        denied = self.client.patch(service_url, json.dumps({"cardImage": service.json()["data"]["cardImage"]}),
                                   content_type="application/json", HTTP_IF_MATCH=service["ETag"], HTTP_X_CSRFTOKEN=token)
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(denied.json()["error"]["code"], "forbidden")

    def test_legacy_bundled_reference_remaps_after_durable_migration(self):
        from django.test import override_settings
        url = "/api/v1/admin/pages/home/sections/core_services"
        first = self.client.get(url)
        legacy = first.json()["data"]["content"]["cards"][0]["image"]
        media = MediaAsset.objects.get(pk=legacy["id"])
        media.provider = "cloudinary"
        media.provider_key = "mep/editorial/synthetic"
        media.external_url = "https://res.cloudinary.com/synthetic-cloud/image/upload/v123/mep/editorial/synthetic.png"
        media.mime = "image/png"
        media.save(update_fields=["provider", "provider_key", "external_url", "mime"])
        with override_settings(CLOUDINARY_CLOUD_NAME="synthetic-cloud"):
            preview = self.client.get("/api/v1/admin/pages/home/preview")
            self.assertEqual(preview.status_code, 200)
            self.assertEqual(preview.json()["data"]["sections"][4]["content"]["cards"][0]["image"]["url"], media.external_url)
            saved = self.patch_json(url, {"content": first.json()["data"]["content"]}, first["ETag"])
            self.assertEqual(saved.status_code, 200, saved.content)
            self.assertEqual(PageSection.objects.get(page__key="home", key="core_services").content_json["cards"][0]["image"]["url"], media.external_url)
            published = self.post("/api/v1/admin/pages/home/publish", saved.json()["meta"]["parentETag"])
            self.assertEqual(published.status_code, 200, published.content)
            self.assertEqual(self.client.get("/api/v1/public/pages/home").json()["data"]["sections"][4]["content"]["cards"][0]["image"]["url"], media.external_url)
