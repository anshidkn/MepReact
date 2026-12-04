import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
import tempfile
from threading import Barrier
from unittest import skipUnless
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth.models import Group, User
from django.db import connection, connections
from django.test import Client, TestCase, TransactionTestCase, override_settings
from django.utils import timezone

from submissions.models import CareerSubmission, ContactSubmission
from accounts.models import AuditEvent
from accounts.views import require_action


class SessionTests(TestCase):
    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)
        self.user = User.objects.create_user(username="editor", password="StrongPass-12345")
        self.user.groups.add(Group.objects.get(name="content_editor"))

    def test_csrf_login_rotation_and_logout(self):
        bootstrap = self.client.get("/api/v1/admin/session")
        self.assertEqual(bootstrap.status_code, 200)
        self.assertFalse(bootstrap.json()["data"]["authenticated"])
        self.assertTrue(bootstrap.cookies["csrftoken"]["httponly"])
        payload = json.dumps({"login": "editor", "password": "StrongPass-12345"})
        missing_csrf = self.client.post("/api/v1/admin/login", payload, content_type="application/json")
        self.assertEqual(missing_csrf.status_code, 403)
        self.assertEqual(missing_csrf.json()["error"]["code"], "forbidden")
        token = bootstrap.json()["data"]["csrfToken"]
        logged = self.client.post("/api/v1/admin/login", payload, content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(logged.status_code, 200)
        self.assertTrue(logged.json()["data"]["authenticated"])
        self.assertTrue(logged.cookies["sessionid"]["httponly"])
        self.assertIn("no-store", logged["Cache-Control"])
        self.assertEqual(self.client.get("/api/v1/admin/me").json()["data"]["permissions"], ["content.edit"])
        logged_token = logged.json()["data"]["csrfToken"]
        out = self.client.post("/api/v1/admin/logout", HTTP_X_CSRFTOKEN=logged_token)
        self.assertEqual(out.status_code, 200)
        self.assertFalse(out.json()["data"]["authenticated"])
        self.assertEqual(self.client.get("/api/v1/admin/me").status_code, 401)

    def test_non_role_user_cannot_login(self):
        User.objects.create_user(username="plain", password="StrongPass-12345")
        token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        response = self.client.post("/api/v1/admin/login", json.dumps({"login": "plain", "password": "StrongPass-12345"}), content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 401)

    def test_manage_bundle_absence_is_explicit(self):
        with tempfile.TemporaryDirectory() as folder:
            templates = [dict(item, DIRS=[folder], APP_DIRS=False) for item in settings.TEMPLATES]
            with override_settings(TEMPLATES=templates):
                response = self.client.get("/manage/projects/any")
                self.assertEqual(response.status_code, 503)
                self.assertIn("no-store", response["Cache-Control"])

    def test_manage_shell_nested_refresh_with_synthetic_bundle(self):
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "admin_spa.html").write_text('<html><script src="/static/admin/assets/admin-testhash12345.js"></script></html>', encoding="utf-8")
            templates = [dict(item, DIRS=[folder]) for item in settings.TEMPLATES]
            with override_settings(TEMPLATES=templates):
                root = self.client.get("/manage/")
                nested = self.client.get("/manage/projects/synthetic")
                self.assertEqual(root.status_code, 200)
                self.assertEqual(nested.status_code, 200)
                self.assertEqual(root.content, nested.content)
                self.assertIn("no-store", root["Cache-Control"])
                self.assertNotIn("admin-testhash12345", self.client.get("/api/v1/admin/session").content.decode())
        self.assertTrue(settings.WHITENOISE_IMMUTABLE_FILE_TEST("", "/static/admin/assets/admin-testhash12345.js"))
        self.assertFalse(settings.WHITENOISE_IMMUTABLE_FILE_TEST("", "/static/admin/assets/admin.js"))

    def test_reviewer_boundaries_and_submission_status(self):
        record = ContactSubmission.objects.create(
            first_name="Synthetic", last_name="Applicant", email="test@example.invalid",
            phone="+971 500000000", message="Synthetic message", retention_due_at=timezone.now() + timedelta(days=30),
        )
        self.client.force_login(self.user)
        self.assertEqual(self.client.get("/api/v1/admin/submissions/contact").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/admin/roles").status_code, 403)
        self.user.groups.clear()
        self.user.groups.add(Group.objects.get(name="submission_reviewer"))
        listed = self.client.get("/api/v1/admin/submissions/contact")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.json()["data"][0]["id"], str(record.id))
        self.assertEqual(self.client.get("/api/v1/admin/overview").json()["data"]["submissions"]["unreadContact"], 1)
        self.assertEqual(self.client.get("/api/v1/admin/roles").status_code, 403)
        self.assertEqual(self.client.patch(f"/api/v1/admin/submissions/contact/{record.id}", json.dumps({"status": "reviewed"}), content_type="application/json").status_code, 403)
        token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        changed = self.client.patch(f"/api/v1/admin/submissions/contact/{record.id}", json.dumps({"status": "reviewed"}), content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(changed.status_code, 200)
        record.refresh_from_db()
        self.assertEqual(record.status, "reviewed")

    def test_private_resume_key_is_never_serialized_or_downloaded(self):
        record = CareerSubmission.objects.create(
            first_name="Synthetic", last_name="Applicant", email="test@example.invalid", phone="+971 500000000",
            expertise="Engineering", experience="Synthetic experience", private_object_key="never-expose-this-key",
            original_filename="synthetic.pdf", mime="application/pdf", byte_count=8, sha256="0" * 64,
            retention_due_at=timezone.now() + timedelta(days=30),
        )
        self.client.force_login(self.user)
        self.assertEqual(self.client.get("/api/v1/admin/submissions/careers").status_code, 403)
        self.user.groups.clear()
        self.user.groups.add(Group.objects.get(name="submission_reviewer"))
        listed = self.client.get("/api/v1/admin/submissions/careers")
        self.assertEqual(listed.status_code, 200)
        self.assertNotIn("never-expose-this-key", listed.content.decode())
        token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        pending = self.client.post(f"/api/v1/admin/submissions/careers/{record.id}/download", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(pending.status_code, 403)
        self.assertEqual(pending.json()["error"]["code"], "forbidden")
        record.scan_status = "clean"
        record.save()
        self.assertEqual(self.client.post(f"/api/v1/admin/submissions/careers/{record.id}/download", HTTP_X_CSRFTOKEN=token).status_code, 503)

    def test_site_admin_creates_inactive_staff_without_invite_delivery(self):
        self.user.groups.clear()
        self.user.groups.add(Group.objects.get(name="site_admin"))
        self.client.force_login(self.user)
        token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        payload = {"login": "new_editor", "displayName": "New Editor", "email": "editor@example.invalid", "roles": ["content_editor"]}
        created = self.client.post("/api/v1/admin/staff", json.dumps(payload), content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(created.status_code, 201)
        staff = User.objects.get(username="new_editor")
        self.assertFalse(staff.is_active)
        self.assertFalse(staff.is_staff)
        self.assertFalse(staff.is_superuser)
        self.assertFalse(staff.has_usable_password())
        self.assertNotIn("password", created.content.decode())
        self.assertEqual(self.client.post(f"/api/v1/admin/staff/{staff.id}/invite", HTTP_X_CSRFTOKEN=token).status_code, 503)
        self.assertEqual(self.client.patch(f"/api/v1/admin/staff/{self.user.id}", json.dumps({"isActive": False}), content_type="application/json", HTTP_X_CSRFTOKEN=token).status_code, 403)
        self.assertEqual(self.client.put(f"/api/v1/admin/staff/{self.user.id}/roles", json.dumps({"roles": ["content_editor"]}), content_type="application/json", HTTP_X_CSRFTOKEN=token).status_code, 403)

    def test_staff_detail_and_roles_for_a_multi_role_user(self):
        target = User.objects.create_user("synthetic_target")
        target.groups.set(Group.objects.filter(name__in=["content_editor", "publisher"]))
        self.user.groups.add(Group.objects.get(name="site_admin"))
        self.client.force_login(self.user)
        token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        path = f"/api/v1/admin/staff/{target.pk}"
        detail = self.client.get(path)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["data"]["roles"], ["content_editor", "publisher"])
        patched = self.client.patch(path, {"displayName": "Synthetic Reviewer"}, content_type="application/json",
                                    HTTP_X_CSRFTOKEN=token)
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()["data"]["displayName"], "Synthetic Reviewer")
        updated = self.client.put(path + "/roles", {"roles": ["submission_reviewer"]},
                                  content_type="application/json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["data"]["roles"], ["submission_reviewer"])
        target.refresh_from_db()
        self.assertEqual(target.first_name, "Synthetic Reviewer")
        self.client.force_login(target)
        self.assertEqual(self.client.get("/api/v1/admin/submissions/contact").status_code, 200)
        self.assertEqual(self.client.get(path).status_code, 403)

    def test_staff_endpoints_exclude_users_outside_cms_groups(self):
        target = User.objects.create_user("synthetic_nonstaff")
        target.groups.add(Group.objects.create(name="unrelated"))
        self.user.groups.add(Group.objects.get(name="site_admin"))
        self.client.force_login(self.user)
        token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        path = f"/api/v1/admin/staff/{target.pk}"
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.patch(path, {"displayName": "Unexpected"}, content_type="application/json",
                                           HTTP_X_CSRFTOKEN=token).status_code, 404)
        self.assertEqual(self.client.put(path + "/roles", {"roles": ["site_admin"]}, content_type="application/json",
                                         HTTP_X_CSRFTOKEN=token).status_code, 404)
        target.refresh_from_db()
        self.assertEqual(target.first_name, "")
        self.assertEqual(list(target.groups.values_list("name", flat=True)), ["unrelated"])

    def test_publisher_audit_is_content_only(self):
        self.user.groups.clear()
        self.user.groups.add(Group.objects.get(name="publisher"))
        self.client.force_login(self.user)
        AuditEvent.objects.create(action="edit", target_type="service", target_key="mechanical")
        AuditEvent.objects.create(action="login", target_type="session", target_key="private")
        response = self.client.get("/api/v1/admin/audit-events")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["targetType"] for item in response.json()["data"]], ["service"])


@skipUnless(connection.vendor == "postgresql", "Concurrent staff changes require PostgreSQL row locks")
class StaffMutationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        group, _ = Group.objects.get_or_create(name="site_admin")
        Group.objects.get_or_create(name="content_editor")
        self.admins = [User.objects.create_user("first_admin"), User.objects.create_user("second_admin")]
        for admin in self.admins:
            admin.groups.add(group)

    def race_mutations(self, methods):
        ready = Barrier(2)

        def synchronize_authorization(request, action):
            denied = require_action(request, action)
            if denied is None and action == "staff.manage" and not connection.in_atomic_block:
                # Both requests must have observed their original permission before either mutation starts.
                ready.wait(timeout=10)
            return denied

        def mutate(actor, target, method):
            try:
                client = Client(enforce_csrf_checks=True)
                client.force_login(actor)
                token = client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
                args = {"content_type": "application/json", "HTTP_X_CSRFTOKEN": token}
                path = f"/api/v1/admin/staff/{target.pk}"
                if method == "PUT":
                    return client.put(path + "/roles", {"roles": ["content_editor"]}, **args).status_code
                return client.patch(path, {"isActive": False}, **args).status_code
            finally:
                connections.close_all()

        with patch("accounts.admin_api.require_action", synchronize_authorization), ThreadPoolExecutor(max_workers=2) as pool:
            first, second = self.admins
            tasks = [pool.submit(mutate, first, second, methods[0]), pool.submit(mutate, second, first, methods[1])]
            statuses = [task.result(timeout=30) for task in tasks]
        self.assertEqual(User.objects.filter(is_active=True, groups__name="site_admin").count(), 1)
        self.assertEqual(AuditEvent.objects.filter(action__in=["staff_edit", "staff_roles"]).count(), 1)
        return statuses

    def test_demoted_actor_cannot_demote_the_other_admin(self):
        self.assertCountEqual(self.race_mutations(("PUT", "PUT")), [200, 403])

    def test_deactivation_and_demotion_share_the_guard(self):
        statuses = self.race_mutations(("PATCH", "PUT"))
        self.assertIn(statuses, ([200, 401], [403, 200]))
