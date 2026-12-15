import io
import hashlib
import json
import tempfile
from unittest.mock import patch
from pathlib import Path

from django.contrib.auth.models import Group, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import Client, TestCase, override_settings
from PIL import Image, PngImagePlugin, WebPImagePlugin

from media_library.models import MediaAsset
from content.models import ActiveRelease, ContentRevision, HeroSlide, SectionMedia
from content.lifecycle import promote_baseline
from django.core.management.base import CommandError
from media_library.storage import CloudinaryAdapter, MediaDeliveryError, inspect_image
from projects.models import Project
from accounts.models import AuditEvent

FIXTURE = Path(__file__).resolve().parents[2] / "docs" / "content" / "fixtures" / "baseline-content.v1.json"


def synthetic_png():
    output = io.BytesIO()
    Image.new("RGB", (8, 8), "red").save(output, format="PNG")
    return output.getvalue()

def corrupted_png():
    raw = bytearray(synthetic_png())
    chunk_index = raw.index(b"IDAT")
    chunk_length = int.from_bytes(
        raw[chunk_index - 4:chunk_index], "big"
    )
    crc_index = chunk_index + 4 + chunk_length
    raw[crc_index] ^= 1
    return bytes(raw)


class MediaUploadTests(TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.override = override_settings(PUBLIC_MEDIA_ROOT=self.tmp.name)
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.editor = User.objects.create_user("media_editor", password="StrongPass-12345")
        self.editor.groups.add(Group.objects.get(name="content_editor"))

    def upload(self, content, mime="image/png"):
        return self.client.post("/api/v1/admin/media", {"file": SimpleUploadedFile("synthetic.png", content, content_type=mime), "alt": "Synthetic test image"})

    @override_settings(
        ENVIRONMENT="local",
        PUBLIC_MEDIA_DRIVER="local",
    )
    def test_corrupted_png_is_rejected_without_writes(self):
        self.client.force_login(self.editor)
        self.client.raise_request_exception = False

        media_count = MediaAsset.objects.count()
        audit_count = AuditEvent.objects.count()
        files_before = list(Path(self.tmp.name).iterdir())

        response = self.upload(corrupted_png())

        self.assertEqual(MediaAsset.objects.count(), media_count)
        self.assertEqual(AuditEvent.objects.count(), audit_count)
        self.assertEqual(
            list(Path(self.tmp.name).iterdir()),
            files_before,
        )
        self.assertEqual(response.status_code, 415)

    @override_settings(
        ENVIRONMENT="local",
        PUBLIC_MEDIA_DRIVER="local",
    )
    def test_webp_decoder_eof_is_rejected_without_writes(self):
        self.client.force_login(self.editor)
        self.client.raise_request_exception = False

        output = io.BytesIO()
        Image.new("RGB", (8, 8)).save(
            output, format="WEBP"
        )

        media_count = MediaAsset.objects.count()
        audit_count = AuditEvent.objects.count()
        files_before = list(Path(self.tmp.name).iterdir())

        with patch.object(
            WebPImagePlugin.WebPImageFile,
            "load",
            side_effect=EOFError("Synthetic decoding failure"),
        ):
            response = self.upload(
                output.getvalue(), "image/webp"
            )

        self.assertEqual(response.status_code, 415)
        self.assertEqual(
            MediaAsset.objects.count(), media_count
        )
        self.assertEqual(
            AuditEvent.objects.count(), audit_count
        )
        self.assertEqual(
            list(Path(self.tmp.name).iterdir()),
            files_before,
        )


    def test_bytes_are_validated_and_local_file_is_served(self):
        self.assertEqual(self.upload(synthetic_png()).status_code, 401)
        self.client.force_login(self.editor)
        self.assertEqual(self.upload(b"not an image").status_code, 415)
        self.assertEqual(self.upload(synthetic_png(), "image/jpeg").status_code, 415)
        created = self.upload(synthetic_png())
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["data"]["alt"], "Synthetic test image")
        media = MediaAsset.objects.get(pk=created.json()["data"]["id"])
        self.assertEqual(media.width, 8)
        self.assertEqual(media.height, 8)
        served = self.client.get(f"/media/{media.id}")
        self.assertEqual(served.status_code, 200)
        b"".join(served.streaming_content)
        self.assertEqual(self.client.delete(f"/api/v1/admin/media/{media.id}").status_code, 403)
        self.editor.groups.add(Group.objects.get(name="site_admin"))
        detail = self.client.get(f"/api/v1/admin/media/{media.id}")
        self.assertEqual(self.client.delete(f"/api/v1/admin/media/{media.id}").status_code, 409)
        archived = self.client.delete(f"/api/v1/admin/media/{media.id}", HTTP_IF_MATCH=detail["ETag"])
        self.assertEqual(archived.status_code, 200, archived.content)
        self.assertTrue(archived.json()["data"]["storageRetained"])
        self.assertIsNotNone(MediaAsset.objects.get(pk=media.id).archived_at)
        self.assertEqual(self.client.get("/api/v1/admin/media").json()["meta"]["total"], 0)
        self.assertEqual(self.client.get("/api/v1/admin/media?status=archived").json()["meta"]["total"], 1)
        retained = self.client.get(f"/media/{media.id}")
        self.assertEqual(retained.status_code, 200)
        b"".join(retained.streaming_content)
        restored = self.client.post(f"/api/v1/admin/media/{media.id}/restore", HTTP_IF_MATCH=archived["ETag"])
        self.assertEqual(restored.status_code, 200, restored.content)
        self.assertFalse(restored.json()["data"]["archived"])

    def test_reviewer_cannot_upload(self):
        reviewer = User.objects.create_user("media_reviewer", password="StrongPass-12345")
        reviewer.groups.add(Group.objects.get(name="submission_reviewer"))
        self.client.force_login(reviewer)
        self.assertEqual(self.upload(synthetic_png()).status_code, 403)

    @override_settings(ENVIRONMENT="staging", PUBLIC_MEDIA_DRIVER="bundled")
    def test_hosted_bundle_refuses_upload_without_writing(self):
        self.client.force_login(self.editor)
        self.assertEqual(self.upload(synthetic_png()).status_code, 503)
        self.assertFalse(MediaAsset.objects.exists())
        self.assertEqual(list(Path(self.tmp.name).iterdir()), [])

    def test_upload_requires_csrf_even_with_editor_session(self):
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.editor)
        response = client.post("/api/v1/admin/media", {"file": SimpleUploadedFile("synthetic.png", synthetic_png(), content_type="image/png")})
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["error"]["code"], "forbidden")

    def test_referenced_media_is_protected(self):
        self.client.force_login(self.editor)
        created = self.upload(synthetic_png())
        media = MediaAsset.objects.get(pk=created.json()["data"]["id"])
        HeroSlide.objects.create(source_key="synthetic-slide", position=0, image=media)
        self.editor.groups.add(Group.objects.get(name="site_admin"))
        detail = self.client.get(f"/api/v1/admin/media/{media.id}")
        usage = self.client.get(f"/api/v1/admin/media/{media.id}/usage").json()["data"]
        self.assertFalse(usage["canArchive"])
        self.assertTrue(any("heroslide" in row["location"] for row in usage["references"]))
        response = self.client.delete(f"/api/v1/admin/media/{media.id}", HTTP_IF_MATCH=detail["ETag"])
        self.assertEqual(response.status_code, 409)
        self.assertTrue(MediaAsset.objects.filter(pk=media.id).exists())

    def test_computed_upload_facets_and_filters_follow_current_usage(self):
        self.client.force_login(self.editor)
        first = self.upload(synthetic_png()).json()["data"]
        second = self.upload(synthetic_png()).json()["data"]
        self.assertEqual(first["origin"], "uploaded")
        self.assertEqual(first["mime"], "image/png")
        self.assertEqual(first["bytes"], len(synthetic_png()))
        self.assertEqual(first["purposes"], ["content"])
        self.assertTrue(first["usageSummary"]["canArchive"])
        base = "/api/v1/admin/media?origin=uploaded"
        self.assertEqual(self.client.get(base).json()["meta"]["total"], 2)
        page = self.client.get(base + "&limit=1&offset=1").json()
        self.assertEqual(page["meta"]["total"], 2)
        self.assertEqual(len(page["data"]), 1)
        self.assertEqual(self.client.get(base + "&usage=unused").json()["meta"]["total"], 2)
        self.assertEqual(self.client.get(base + "&usage=in_use").json()["meta"]["total"], 0)
        HeroSlide.objects.create(source_key="facet-slide", position=0, image_id=first["id"])
        used = self.client.get(base + "&usage=in_use&purpose=hero").json()
        self.assertEqual(used["meta"]["total"], 1)
        self.assertEqual(used["data"][0]["id"], first["id"])
        self.assertFalse(used["data"][0]["usageSummary"]["canArchive"])
        self.assertGreater(used["data"][0]["usageSummary"]["currentCount"], 0)
        self.assertEqual(self.client.get(base + "&usage=unused").json()["data"][0]["id"], second["id"])
        for query in ("origin=unknown", "purpose=unknown", "usage=unknown"):
            self.assertEqual(self.client.get("/api/v1/admin/media?" + query).status_code, 400)

    def test_historical_revision_blocks_archive_even_without_current_fk(self):
        self.client.force_login(self.editor)
        created = self.upload(synthetic_png())
        media_id = created.json()["data"]["id"]
        ContentRevision.objects.create(content_type="pages", content_key="synthetic", revision_number=1,
                                       snapshot={"image": {"id": media_id, "url": created.json()["data"]["url"]}},
                                       actor=self.editor, checksum="0" * 64)
        self.editor.groups.add(Group.objects.get(name="site_admin"))
        usage = self.client.get(f"/api/v1/admin/media/{media_id}/usage").json()["data"]
        self.assertTrue(any(row["scope"] == "revision" for row in usage["references"]))
        detail = self.client.get(f"/api/v1/admin/media/{media_id}").json()["data"]
        self.assertEqual(detail["usageSummary"]["currentCount"], 0)
        self.assertEqual(detail["usageSummary"]["retainedCount"], 1)
        self.assertFalse(detail["usageSummary"]["canArchive"])
        self.assertEqual(self.client.get("/api/v1/admin/media?usage=in_use").json()["meta"]["total"], 0)
        self.assertEqual(self.client.get("/api/v1/admin/media?usage=unused").json()["meta"]["total"], 0)
        self.assertEqual(self.client.delete(f"/api/v1/admin/media/{media_id}", HTTP_IF_MATCH=created["ETag"]).status_code, 409)

    def test_server_search_unused_and_stale_media_etag(self):
        self.client.force_login(self.editor)
        created = self.upload(synthetic_png())
        media_id = created.json()["data"]["id"]
        self.assertEqual(self.client.get("/api/v1/admin/media?usage=unused&q=synthetic").json()["meta"]["total"], 1)
        changed = self.client.patch(f"/api/v1/admin/media/{media_id}", json.dumps({"alt": "Updated alt"}),
                                    content_type="application/json", HTTP_IF_MATCH=created["ETag"])
        self.assertEqual(changed.status_code, 200, changed.content)
        self.assertEqual(self.client.patch(f"/api/v1/admin/media/{media_id}", json.dumps({"alt": "Stale"}),
                                           content_type="application/json", HTTP_IF_MATCH=created["ETag"]).status_code, 409)
        self.assertEqual(self.client.get("/api/v1/admin/media?q=Updated%20alt").json()["meta"]["total"], 1)

    def test_archive_and_restore_enforce_csrf_and_site_admin_role(self):
        self.client.force_login(self.editor)
        uploaded = self.upload(synthetic_png())
        media_id = uploaded.json()["data"]["id"]
        editor_client = Client(enforce_csrf_checks=True)
        editor_client.force_login(self.editor)
        editor_token = editor_client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        self.assertEqual(editor_client.delete(f"/api/v1/admin/media/{media_id}",
                                              HTTP_IF_MATCH=uploaded["ETag"], HTTP_X_CSRFTOKEN=editor_token).status_code, 403)
        admin = User.objects.create_user("media_site_admin", password="StrongPass-12345")
        admin.groups.add(Group.objects.get(name="site_admin"))
        admin_client = Client(enforce_csrf_checks=True)
        admin_client.force_login(admin)
        token = admin_client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        path = f"/api/v1/admin/media/{media_id}"
        self.assertEqual(admin_client.delete(path, HTTP_IF_MATCH=uploaded["ETag"]).status_code, 403)
        archived = admin_client.delete(path, HTTP_IF_MATCH=uploaded["ETag"], HTTP_X_CSRFTOKEN=token)
        self.assertEqual(archived.status_code, 200, archived.content)
        self.assertEqual(admin_client.post(path + "/restore", HTTP_IF_MATCH=uploaded["ETag"],
                                           HTTP_X_CSRFTOKEN=token).status_code, 409)
        self.assertEqual(admin_client.post(path + "/restore", HTTP_IF_MATCH=archived["ETag"]).status_code, 403)
        restored = admin_client.post(path + "/restore", HTTP_IF_MATCH=archived["ETag"], HTTP_X_CSRFTOKEN=token)
        self.assertEqual(restored.status_code, 200, restored.content)
        self.assertIsNone(MediaAsset.objects.get(pk=media_id).archived_at)

    def test_local_orphan_cleanup_only_removes_known_upload_names(self):
        orphan = Path(self.tmp.name) / ("a" * 32 + ".png")
        unrelated = Path(self.tmp.name) / "do-not-touch.txt"
        orphan.write_bytes(synthetic_png())
        unrelated.write_text("keep", encoding="utf-8")
        call_command("purge_orphan_media", dry_run=True, verbosity=0)
        self.assertTrue(orphan.exists())
        call_command("purge_orphan_media", verbosity=0)
        self.assertTrue(orphan.exists())
        self.assertTrue(unrelated.exists())

    def test_oversized_image_is_rejected_before_decode(self):
        for dimensions in [(8001, 1), (1, 8001)]:
            with self.subTest(dimensions=dimensions):
                output = io.BytesIO()
                Image.new("RGB", dimensions).save(
                    output, format="PNG"
                )

                with patch.object(
                    PngImagePlugin.PngImageFile,
                    "load",
                    side_effect=AssertionError(
                        "Oversized image must not be decoded"
                    ),
                ) as mocked_load:
                    with self.assertRaisesMessage(
                        MediaDeliveryError,
                        "Image dimensions are unsupported.",
                    ):
                        inspect_image(
                            output.getvalue(), "image/png"
                        )

                    mocked_load.assert_not_called()

    def test_pixel_limit_is_checked_before_decode(self):
        with patch("media_library.storage.Image.open") as mocked_open:
            image = mocked_open.return_value.__enter__.return_value

            image.format = "PNG"
            image.width = 8000
            image.height = 7000

            with self.assertRaisesMessage(
                MediaDeliveryError,
                "Image dimensions are unsupported.",
            ):
                inspect_image(synthetic_png(), "image/png")

            image.verify.assert_not_called()
            image.load.assert_not_called()

    def test_supported_image_formats(self):
        formats = [
            ("PNG", "image/png", ".png"),
            ("JPEG", "image/jpeg", ".jpg"),
            ("WEBP", "image/webp", ".webp"),
        ]

        for fmt, mime, suffix in formats:
            with self.subTest(format=fmt):
                output = io.BytesIO()
                Image.new("RGB", (8, 8)).save(
                    output, format=fmt
                )

                result = inspect_image(
                    output.getvalue(), mime
                )

                self.assertEqual(result.mime, mime)
                self.assertEqual(result.suffix, suffix)
                self.assertEqual(result.width, 8)
                self.assertEqual(result.height, 8)

    @override_settings(
        ENVIRONMENT="local",
        PUBLIC_MEDIA_DRIVER="local",
    )
    def test_invalid_images_leave_no_writes(self):
        self.client.force_login(self.editor)

        gif = io.BytesIO()
        Image.new("RGB", (8, 8)).save(gif, format="GIF")

        invalid_images = [
            (synthetic_png()[:33], "image/png"),
            (b"not an image", "image/png"),
            (synthetic_png(), "image/jpeg"),
            (gif.getvalue(), "image/gif"),
        ]

        media_count = MediaAsset.objects.count()
        audit_count = AuditEvent.objects.count()
        files_before = list(Path(self.tmp.name).iterdir())

        for raw, mime in invalid_images:
            with self.subTest(mime=mime):
                response = self.upload(raw, mime)

                self.assertEqual(response.status_code, 415)
                self.assertEqual(
                    MediaAsset.objects.count(), media_count
                )
                self.assertEqual(
                    AuditEvent.objects.count(), audit_count
                )
                self.assertEqual(
                    list(Path(self.tmp.name).iterdir()),
                    files_before,
                )

    @override_settings(
        ENVIRONMENT="local",
        PUBLIC_MEDIA_DRIVER="cloudinary",
        CLOUDINARY_CLOUD_NAME="test-cloud",
        CLOUDINARY_API_KEY="test-key",
        CLOUDINARY_API_SECRET="test-secret",
    )
    def test_corrupted_image_never_reaches_provider(self):
        self.client.force_login(self.editor)

        media_count = MediaAsset.objects.count()
        audit_count = AuditEvent.objects.count()

        with patch.object(
            CloudinaryAdapter, "upload"
        ) as mocked_upload:
            response = self.upload(corrupted_png())

            self.assertEqual(response.status_code, 415)
            mocked_upload.assert_not_called()

        self.assertEqual(
            MediaAsset.objects.count(), media_count
        )
        self.assertEqual(
            AuditEvent.objects.count(), audit_count
        )


class DurableMediaTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_defaults", fixture=str(FIXTURE), verbosity=0)
        cls.actor = User.objects.create_user("media_admin", password="StrongPass-12345")
        cls.actor.groups.add(Group.objects.get(name="site_admin"))
        cls.release = promote_baseline(cls.actor)

    def setUp(self):
        self.override = override_settings(PUBLIC_MEDIA_DRIVER="cloudinary", CLOUDINARY_CLOUD_NAME="test-cloud",
                                          CLOUDINARY_API_KEY="test-key", CLOUDINARY_API_SECRET="test-secret")
        self.override.enable()
        self.addCleanup(self.override.disable)

    def fake_post(self, raw, filename, public_id):
        inspected = inspect_image(raw, allow_svg=True)
        version = 17
        signature = hashlib.sha1(f"public_id={public_id}&version={version}test-secret".encode()).hexdigest()
        return {"public_id": public_id, "version": version, "signature": signature,
                "resource_type": "image", "type": "upload", "bytes": inspected.size,
                "width": inspected.width, "height": inspected.height,
                "format": inspected.suffix.lstrip("."),
                "etag": hashlib.md5(raw, usedforsecurity=False).hexdigest(),
                "secure_url": f"https://res.cloudinary.com/test-cloud/image/upload/v{version}/{public_id}{inspected.suffix}"}

    def migrate(self, apply=False):
        args = {"fixture": str(FIXTURE), "actor": self.actor.username}
        if apply:
            args.update({"apply": True, "approved_nonproduction": True})
        return call_command("migrate_public_media", **args, verbosity=0)

    def test_baseline_css_background_is_discoverable_without_reclassifying_seed(self):
        self.client.force_login(self.actor)
        shade = MediaAsset.objects.get(source_path="src/assets/silver_shade.png")
        self.assertEqual(shade.kind, "public_image")
        response = self.client.get("/api/v1/admin/media?origin=bundled&purpose=background&q=silver_shade")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["meta"]["total"], 1)
        item = response.json()["data"][0]
        self.assertEqual(item["id"], str(shade.id))
        self.assertEqual(item["origin"], "bundled")
        self.assertEqual(item["kind"], "public_image")
        self.assertIn("background", item["purposes"])
        self.assertIn("system", item["purposes"])
        self.assertNotIn("content", item["purposes"])
        self.assertGreater(item["usageSummary"]["currentCount"], 0)
        self.assertEqual(self.client.get("/api/v1/admin/media?purpose=content&q=silver_shade").json()["meta"]["total"], 0)
        self.assertEqual(self.client.get("/api/v1/admin/media?purpose=system&q=silver_shade").json()["meta"]["total"], 1)
        self.assertEqual(self.client.get("/api/v1/admin/media?usage=in_use&q=silver_shade").json()["meta"]["total"], 1)
        self.assertEqual(self.client.get("/api/v1/admin/media?purpose=hero&origin=bundled").json()["meta"]["total"], 3)
        gallery = self.client.get("/api/v1/admin/media?purpose=project_gallery&q=project_gallery1").json()
        self.assertEqual(gallery["meta"]["total"], 1)
        self.assertEqual(gallery["data"][0]["originalFilename"], "project_gallery1.png")
        brand = self.client.get("/api/v1/admin/media?purpose=branding&q=amemco").json()
        self.assertGreaterEqual(brand["meta"]["total"], 1)

    def test_inventory_migration_idempotency_and_pinned_urls(self):
        before = {str(item.id): (item.source_path, item.sha256, item.original_filename, item.width, item.height)
                  for item in MediaAsset.objects.filter(provider="bundled")}
        self.assertEqual(len(before), 71)
        self.assertEqual(MediaAsset.objects.count(), 77)
        slots = {(item.section_id, item.slot): item.media_id for item in SectionMedia.objects.all()}
        self.assertEqual(len(slots), 48)
        gallery = list(Project.objects.order_by("position").first().gallery.order_by("position").values_list("id", "media_id", "position"))
        self.client.force_login(self.actor)
        old = self.client.get("/api/v1/public/pages/home", {"release": str(self.release.id)})
        self.assertIn("/media/bundled/", old.content.decode())
        with patch.object(CloudinaryAdapter, "_post", autospec=True, side_effect=lambda adapter, raw, name, public_id: self.fake_post(raw, name, public_id)):
            self.migrate(apply=True)
            self.migrate(apply=True)
        self.assertEqual(MediaAsset.objects.filter(provider="cloudinary", source_path__isnull=False).count(), 71)
        self.client.force_login(self.actor)
        self.assertEqual(self.client.get("/api/v1/admin/media?origin=bundled&q=silver_shade").json()["meta"]["total"], 1)
        mislabeled = MediaAsset.objects.get(source_path="src/assets/industry_slide_image2.jpg")
        self.assertEqual(mislabeled.original_filename, "industry_slide_image2.jpg")
        self.assertEqual(mislabeled.mime, "image/png")
        self.assertEqual({str(item.id): (item.source_path, item.sha256, item.original_filename, item.width, item.height)
                          for item in MediaAsset.objects.filter(source_path__isnull=False)}, before)
        self.assertEqual({(item.section_id, item.slot): item.media_id for item in SectionMedia.objects.all()}, slots)
        self.assertEqual(list(Project.objects.order_by("position").first().gallery.order_by("position").values_list("id", "media_id", "position")), gallery)
        after = self.client.get("/api/v1/public/pages/home", {"release": str(self.release.id)})
        self.assertIn("https://res.cloudinary.com/test-cloud/image/upload/", after.content.decode())
        self.assertEqual(after.json()["meta"]["contentRevision"], old.json()["meta"]["contentRevision"])
        self.assertEqual(after.json()["data"]["sections"][2]["media"]["primary"]["id"], old.json()["data"]["sections"][2]["media"]["primary"]["id"])
        media_id = next(iter(before))
        redirect = self.client.get("/media/bundled/" + media_id)
        self.assertEqual(redirect.status_code, 302)
        self.assertTrue(redirect["Location"].startswith("https://res.cloudinary.com/"))

    def test_missing_original_and_upload_failure_leave_database_unchanged(self):
        output = io.StringIO()
        call_command("migrate_public_media", fixture=str(FIXTURE), actor=self.actor.username, stdout=output, verbosity=0)
        self.assertIn("DRY RUN: 71", output.getvalue())
        self.assertEqual(MediaAsset.objects.filter(provider="bundled").count(), 71)
        with override_settings(ENVIRONMENT="production"):
            with self.assertRaises(CommandError):
                self.migrate(apply=True)
        reviewer = User.objects.create_user("migration_reviewer")
        reviewer.groups.add(Group.objects.get(name="submission_reviewer"))
        with self.assertRaises(CommandError):
            call_command("migrate_public_media", fixture=str(FIXTURE), actor=reviewer.username,
                         apply=True, approved_nonproduction=True, verbosity=0)
        with tempfile.TemporaryDirectory() as empty:
            with override_settings(BUNDLED_ASSET_ROOT=empty):
                with self.assertRaises(CommandError):
                    self.migrate(apply=True)
        self.assertEqual(MediaAsset.objects.filter(provider="bundled").count(), 71)
        calls = 0
        def fail_second(adapter, raw, name, public_id):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise MediaDeliveryError("synthetic failure")
            return self.fake_post(raw, name, public_id)
        with patch.object(CloudinaryAdapter, "_post", autospec=True, side_effect=fail_second):
            with self.assertRaises(CommandError):
                self.migrate(apply=True)
        self.assertEqual(MediaAsset.objects.filter(provider="bundled").count(), 71)
        self.assertEqual(MediaAsset.objects.filter(provider="cloudinary").count(), 0)

    def test_cloudinary_editor_upload_permissions_and_invalid_response(self):
        editor = User.objects.create_user("cloud_editor", password="StrongPass-12345")
        editor.groups.add(Group.objects.get(name="content_editor"))
        upload = lambda: {"file": SimpleUploadedFile("synthetic.png", synthetic_png(), content_type="image/png"), "alt": "Replacement"}
        self.assertEqual(self.client.post("/api/v1/admin/media", upload()).status_code, 401)
        self.client.force_login(editor)
        self.assertEqual(self.client.post("/api/v1/admin/media", {"file": SimpleUploadedFile("bad.png", b"not an image", content_type="image/png")}).status_code, 415)
        self.assertEqual(self.client.post("/api/v1/admin/media", {"file": SimpleUploadedFile("large.png", b"x" * (10 * 1024 * 1024 + 1), content_type="image/png")}).status_code, 413)
        with patch.object(CloudinaryAdapter, "_post", autospec=True, side_effect=lambda adapter, raw, name, public_id: self.fake_post(raw, name, public_id)):
            response = self.client.post("/api/v1/admin/media", upload())
        self.assertEqual(response.status_code, 201, response.content)
        media = MediaAsset.objects.get(pk=response.json()["data"]["id"])
        self.assertEqual(media.provider, "cloudinary")
        self.assertEqual(media.sha256, hashlib.sha256(synthetic_png()).hexdigest())
        with patch.object(CloudinaryAdapter, "_post", autospec=True, return_value={}):
            failed = self.client.post("/api/v1/admin/media", upload())
        self.assertEqual(failed.status_code, 503)
        with patch.object(CloudinaryAdapter, "_post", autospec=True, side_effect=lambda adapter, raw, name, public_id: {**self.fake_post(raw, name, public_id), "etag": "0" * 32}):
            self.assertEqual(self.client.post("/api/v1/admin/media", upload()).status_code, 503)
        self.assertEqual(MediaAsset.objects.filter(provider="cloudinary").count(), 1)

    def test_replacement_preview_publish_restore_and_gallery_order(self):
        self.client.force_login(self.actor)
        with patch.object(CloudinaryAdapter, "_post", autospec=True, side_effect=lambda adapter, raw, name, public_id: self.fake_post(raw, name, public_id)):
            uploaded = self.client.post("/api/v1/admin/media", {"file": SimpleUploadedFile("replacement.png", synthetic_png(), content_type="image/png"), "alt": "Replacement image"})
        self.assertEqual(uploaded.status_code, 201)
        replacement_id = uploaded.json()["data"]["id"]
        section_url = "/api/v1/admin/pages/home/sections/trusted_mep"
        draft = self.client.get(section_url)
        old_id = draft.json()["data"]["media"]["primary"]["id"]
        slots = {key: value["id"] for key, value in draft.json()["data"]["media"].items()}
        slots["primary"] = replacement_id
        replacement = MediaAsset.objects.get(pk=replacement_id)
        valid_url = replacement.external_url
        replacement.external_url = "https://example.invalid/replacement.png"
        replacement.save(update_fields=["external_url"])
        self.assertEqual(self.client.patch(section_url, json.dumps({"media": slots}), content_type="application/json", HTTP_IF_MATCH=draft["ETag"]).status_code, 400)
        replacement.external_url = valid_url
        replacement.save(update_fields=["external_url"])
        changed = self.client.patch(section_url, json.dumps({"media": slots}), content_type="application/json", HTTP_IF_MATCH=draft["ETag"])
        self.assertEqual(changed.status_code, 200, changed.content)
        self.assertEqual(self.client.get("/api/v1/admin/pages/home/preview").json()["data"]["sections"][2]["media"]["primary"]["id"], replacement_id)
        self.assertEqual(self.client.get("/api/v1/public/pages/home").json()["data"]["sections"][2]["media"]["primary"]["id"], old_id)
        published = self.client.post("/api/v1/admin/pages/home/publish", HTTP_IF_MATCH=changed.json()["meta"]["parentETag"])
        self.assertEqual(published.status_code, 200, published.content)
        self.assertEqual(self.client.get("/api/v1/public/pages/home").json()["data"]["sections"][2]["media"]["primary"]["id"], replacement_id)
        restored = self.client.post("/api/v1/admin/pages/home/restore/" + self.release.revision_map["pages:home"],
                                    HTTP_IF_MATCH=self.client.get("/api/v1/admin/pages/home")["ETag"])
        self.assertEqual(restored.status_code, 200, restored.content)
        self.assertEqual(restored.json()["data"]["sections"][2]["media"]["primary"]["id"], old_id)
        project = Project.objects.order_by("position").first()
        url = "/api/v1/admin/projects/" + project.slug
        project_draft = self.client.get(url)
        gallery = project_draft.json()["data"]["gallery"]
        original_ids = [row["id"] for row in gallery]
        associations = {row["id"]: row["media"]["id"] for row in gallery}
        reordered = list(reversed(gallery))
        for position, row in enumerate(reordered):
            row["order"] = position
        response = self.client.patch(url, json.dumps({"gallery": reordered}), content_type="application/json", HTTP_IF_MATCH=project_draft["ETag"])
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual([row["id"] for row in response.json()["data"]["gallery"]], list(reversed(original_ids)))
        self.assertEqual({row["id"]: row["media"]["id"] for row in response.json()["data"]["gallery"]}, associations)
        self.assertEqual(self.client.post(url + "/publish", HTTP_IF_MATCH=response["ETag"]).status_code, 200)
        self.assertEqual([row["id"] for row in self.client.get("/api/v1/public/projects/" + project.slug).json()["data"]["gallery"]], list(reversed(original_ids)))

    def test_missing_media_blocks_publication_without_new_release(self):
        self.client.force_login(self.actor)
        before = self.release.id
        before_revisions = ContentRevision.objects.count()
        with tempfile.TemporaryDirectory() as empty:
            with override_settings(BUNDLED_ASSET_ROOT=empty):
                response = self.client.post("/api/v1/admin/pages/home/publish", HTTP_IF_MATCH=self.client.get("/api/v1/admin/pages/home")["ETag"])
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(ActiveRelease.objects.get(pk="active").release_id, before)
        self.assertEqual(ContentRevision.objects.count(), before_revisions)

    def test_read_only_asset_root_serves_bundled_preview(self):
        media = MediaAsset.objects.get(source_path="src/assets/CaretDown.png")
        source = Path(__file__).resolve().parents[2] / "frontend" / media.source_path
        with tempfile.TemporaryDirectory() as mounted:
            original = source.read_bytes()
            (Path(mounted) / "CaretDown.png").write_bytes(original)
            with override_settings(BUNDLED_ASSET_ROOT=mounted):
                response = self.client.get("/media/bundled/" + str(media.id))
                self.assertEqual(response.status_code, 200)
                self.assertEqual(b"".join(response.streaming_content), original)

    @override_settings(ENVIRONMENT="staging", PUBLIC_MEDIA_DRIVER="bundled")
    def test_hosted_bundle_preserves_ids_and_public_and_editor_delivery(self):
        self.client.force_login(self.actor)
        public = self.client.get("/api/v1/public/pages/home", secure=True)
        self.assertEqual(public.status_code, 200, public.content)
        slot = public.json()["data"]["sections"][2]["media"]["primary"]
        path = "/media/bundled/" + slot["id"]
        self.assertEqual(slot["url"], "https://testserver" + path)
        admin = self.client.get("/api/v1/admin/media/" + slot["id"], secure=True)
        self.assertEqual(admin.json()["data"]["url"], slot["url"])
        media = MediaAsset.objects.get(pk=slot["id"])
        served = self.client.get(path, secure=True)
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served["Content-Type"], media.mime)
        self.assertEqual(hashlib.sha256(b"".join(served.streaming_content)).hexdigest(), media.sha256)
