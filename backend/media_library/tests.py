import io
import tempfile
from pathlib import Path

from django.contrib.auth.models import Group, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import Client, TestCase, override_settings
from PIL import Image

from media_library.models import MediaAsset
from content.models import HeroSlide


def synthetic_png():
    output = io.BytesIO()
    Image.new("RGB", (8, 8), "red").save(output, format="PNG")
    return output.getvalue()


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
        served.close()
        self.assertEqual(self.client.delete(f"/api/v1/admin/media/{media.id}").status_code, 403)
        self.editor.groups.add(Group.objects.get(name="site_admin"))
        self.assertEqual(self.client.delete(f"/api/v1/admin/media/{media.id}").status_code, 200)
        self.assertEqual(self.client.get(f"/media/{media.id}").status_code, 404)

    def test_reviewer_cannot_upload(self):
        reviewer = User.objects.create_user("media_reviewer", password="StrongPass-12345")
        reviewer.groups.add(Group.objects.get(name="submission_reviewer"))
        self.client.force_login(reviewer)
        self.assertEqual(self.upload(synthetic_png()).status_code, 403)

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
        response = self.client.delete(f"/api/v1/admin/media/{media.id}")
        self.assertEqual(response.status_code, 409)
        self.assertTrue(MediaAsset.objects.filter(pk=media.id).exists())

    def test_local_orphan_cleanup_only_removes_known_upload_names(self):
        orphan = Path(self.tmp.name) / ("a" * 32 + ".png")
        unrelated = Path(self.tmp.name) / "do-not-touch.txt"
        orphan.write_bytes(synthetic_png())
        unrelated.write_text("keep", encoding="utf-8")
        call_command("purge_orphan_media", dry_run=True, verbosity=0)
        self.assertTrue(orphan.exists())
        call_command("purge_orphan_media", verbosity=0)
        self.assertFalse(orphan.exists())
        self.assertTrue(unrelated.exists())
