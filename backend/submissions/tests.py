import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from io import StringIO
from threading import Barrier
from unittest import skipUnless
from unittest.mock import patch
from uuid import uuid4

from django.core.management import call_command
from django.core.management.base import CommandError
from django.contrib.auth.models import Group, User
from django.db import connection, connections
from django.test import Client, TestCase, TransactionTestCase, override_settings
from django.utils import timezone

from submissions.models import ContactSubmission, RateLimitBucket, SubmissionIdempotency
from accounts.models import AuditEvent


VALID = {"firstName": "Test", "lastName": "Person", "email": "test@example.invalid", "phone": "+971 500000000", "message": "Synthetic enquiry for backend test."}


@override_settings(CONTACT_SUBMISSIONS_ENABLED=True)
class ContactTests(TestCase):
    def post(self, data, **headers):
        return self.client.post("/api/v1/public/contact", json.dumps(data), content_type="application/json", **headers)

    def test_durable_receipt_and_idempotent_retry(self):
        first = self.post(VALID, HTTP_IDEMPOTENCY_KEY="repeat-key-123")
        self.assertEqual(first.status_code, 201)
        self.assertEqual(first.json()["data"]["status"], "received")
        second = self.post(VALID, HTTP_IDEMPOTENCY_KEY="repeat-key-123")
        self.assertEqual(first.json()["data"]["receiptId"], second.json()["data"]["receiptId"])
        conflict = self.post({**VALID, "message": "Different synthetic enquiry"}, HTTP_IDEMPOTENCY_KEY="repeat-key-123")
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(ContactSubmission.objects.count(), 1)

    def test_validation_honeypot_and_rate_limit(self):
        bad = self.post({**VALID, "email": "bad", "websiteTrap": "spam"})
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(bad.json()["error"]["code"], "validation_error")
        self.assertEqual(ContactSubmission.objects.count(), 0)
        for _ in range(5):
            self.assertEqual(self.post(VALID).status_code, 201)
        limited = self.post(VALID)
        self.assertEqual(limited.status_code, 429)
        self.assertIn("Retry-After", limited)

    def test_expired_unpurged_key_accepts_new_receipt_then_replays(self):
        headers = {"HTTP_IDEMPOTENCY_KEY": "expired-key-123"}
        first = self.post(VALID, **headers).json()["data"]["receiptId"]
        SubmissionIdempotency.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        updated = {**VALID, "message": "A later synthetic enquiry."}
        next_response = self.post(updated, **headers)
        self.assertEqual(next_response.status_code, 201)
        receipt = next_response.json()["data"]["receiptId"]
        self.assertNotEqual(receipt, first)
        self.assertEqual(self.post(updated, **headers).json()["data"]["receiptId"], receipt)
        self.assertEqual(self.post(VALID, **headers).status_code, 409)
        self.assertEqual(ContactSubmission.objects.count(), 2)
        self.assertEqual(str(SubmissionIdempotency.objects.get().receipt_id), receipt)
        self.assertEqual(RateLimitBucket.objects.get().count, 2)

    def test_invalid_fields_return_errors_before_any_write(self):
        for key, value in (("email", 123), ("email", None), ("email", ["synthetic"]),
                           ("firstName", {}), ("phone", False), ("company", None),
                           ("message", "Synthetic\x00text"), ("lastName", "\ud800"),
                           ("websiteTrap", []), ("challengeToken", {})):
            with self.subTest(key=key, value=value):
                response = self.post({**VALID, key: value}, HTTP_IDEMPOTENCY_KEY="synthetic-test-key")
                self.assertEqual(response.status_code, 400)
                self.assertIn(key, response.json()["error"]["fields"])
        self.assertFalse(ContactSubmission.objects.exists())
        self.assertFalse(SubmissionIdempotency.objects.exists())
        self.assertFalse(RateLimitBucket.objects.exists())

    @override_settings(DATA_UPLOAD_MAX_MEMORY_SIZE=64)
    def test_oversized_json_returns_api_error(self):
        response = self.post(VALID)
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.json()["error"]["code"], "payload_too_large")
        self.assertFalse(ContactSubmission.objects.exists())

    @override_settings(CORS_ALLOWED_ORIGINS=["https://public.example"])
    def test_cross_origin_contact_allows_idempotency_without_admin_credentials(self):
        headers = {"HTTP_ORIGIN": "https://public.example", "HTTP_ACCESS_CONTROL_REQUEST_METHOD": "POST",
                   "HTTP_ACCESS_CONTROL_REQUEST_HEADERS": "content-type,idempotency-key"}
        preflight = self.client.options("/api/v1/public/contact", **headers)
        self.assertEqual(preflight["Access-Control-Allow-Origin"], headers["HTTP_ORIGIN"])
        self.assertIn("idempotency-key", preflight["Access-Control-Allow-Headers"])
        self.assertNotIn("Access-Control-Allow-Credentials", preflight)
        for _ in range(5):
            self.assertEqual(self.post(VALID).status_code, 201)
        limited = self.post(VALID, HTTP_ORIGIN=headers["HTTP_ORIGIN"])
        self.assertEqual(limited.status_code, 429)
        self.assertIn("Retry-After", limited["Access-Control-Expose-Headers"])
        self.assertGreaterEqual(int(limited["Retry-After"]), 1)
        admin = self.client.options("/api/v1/admin/login", **headers)
        self.assertNotIn("Access-Control-Allow-Origin", admin)
        headers["HTTP_ORIGIN"] = "https://other.example"
        denied = self.client.options("/api/v1/public/contact", **headers)
        self.assertNotIn("Access-Control-Allow-Origin", denied)

    def test_career_intake_is_unavailable(self):
        response = self.client.post("/api/v1/public/careers")
        self.assertEqual(response.status_code, 503)

    def test_expired_contact_is_purged_explicitly(self):
        record = ContactSubmission.objects.create(
            first_name="Synthetic", last_name="Old", email="old@example.invalid", phone="+971 500000000",
            message="Synthetic old contact", retention_due_at=timezone.now() - timedelta(days=1),
        )
        call_command("purge_expired_submissions", dry_run=True, verbosity=0)
        self.assertTrue(ContactSubmission.objects.filter(pk=record.pk).exists())
        call_command("purge_expired_submissions", verbosity=0)
        self.assertFalse(ContactSubmission.objects.filter(pk=record.pk).exists())


@override_settings(ENVIRONMENT="staging", CONTACT_SUBMISSIONS_ENABLED=False, CONTACT_QA_ENABLED=True)
class ContactVerificationTests(TestCase):
    path = "/api/v1/admin/submissions/contact/verify"

    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)
        self.admin = User.objects.create_user("synthetic_operator")
        self.admin.groups.add(Group.objects.get(name="site_admin"))
        self.client.force_login(self.admin)
        self.token = self.client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
        self.run_id = str(uuid4())

    def post(self, key="verification-001", **fields):
        return self.client.post(self.path, {"runId": self.run_id, **fields}, content_type="application/json",
                                HTTP_X_CSRFTOKEN=self.token, HTTP_IDEMPOTENCY_KEY=key)

    def test_closed_and_authorized_entry_points(self):
        with override_settings(CONTACT_QA_ENABLED=False):
            self.assertEqual(Client(enforce_csrf_checks=True).post(self.path).status_code, 503)
        self.assertEqual(Client(enforce_csrf_checks=True).post(self.path).status_code, 401)
        self.assertEqual(self.client.post(self.path).status_code, 403)
        self.assertEqual(self.client.post("/api/v1/public/contact", VALID, content_type="application/json").status_code, 503)
        self.admin.groups.set(Group.objects.filter(name="submission_reviewer"))
        self.assertEqual(self.post().status_code, 403)
        self.assertFalse(ContactSubmission.objects.exists())

    def test_input_is_bounded_and_cannot_supply_personal_fields(self):
        for fields in ({"runId": "invalid"}, {"variant": []}, {"message": "custom text"}, {"email": "x@example.invalid"},
                       {"websiteTrap": "filled"}, {"challengeToken": "any-token"}):
            with self.subTest(fields=fields):
                self.assertEqual(self.post(**fields).status_code, 400)
        self.assertEqual(self.post(variant="X" * 8200).status_code, 413)
        self.assertFalse(ContactSubmission.objects.exists())
        self.assertFalse(RateLimitBucket.objects.exists())

    def test_receipt_replay_conflict_review_and_isolated_limit(self):
        first = self.post()
        self.assertEqual(first.status_code, 201, first.content)
        receipt = first.json()["data"]["receiptId"]
        self.assertEqual(self.post().json()["data"]["receiptId"], receipt)
        self.assertEqual(self.post(variant="edited").status_code, 409)
        entry = AuditEvent.objects.get(action="contact_qa_received")
        self.assertEqual((entry.actor_id, entry.target_key, entry.metadata["receiptId"]),
                         (self.admin.pk, self.run_id, receipt))
        for index in range(4):
            self.assertEqual(self.post(key=f"verification-new-{index}").status_code, 201)
        limited = self.post(key="verification-sixth")
        self.assertEqual(limited.status_code, 429)
        self.assertGreater(int(limited["Retry-After"]), 0)
        with override_settings(CONTACT_QA_ENABLED=False, CONTACT_SUBMISSIONS_ENABLED=True):
            public = self.client.post("/api/v1/public/contact", VALID, content_type="application/json",
                                      HTTP_IDEMPOTENCY_KEY="verification-001")
            self.assertEqual(public.status_code, 201)
            self.assertNotEqual(public.json()["data"]["receiptId"], receipt)
        self.admin.groups.set(Group.objects.filter(name="submission_reviewer"))
        self.assertEqual(self.client.get("/api/v1/admin/submissions/contact/" + receipt).status_code, 200)

    def test_failed_ledger_rolls_back_receipt_throttle_and_key(self):
        with patch("submissions.views.AuditEvent.objects.create", side_effect=RuntimeError("synthetic failure")):
            with self.assertRaises(RuntimeError):
                self.post()
        self.assertFalse(ContactSubmission.objects.exists())
        self.assertFalse(SubmissionIdempotency.objects.exists())
        self.assertFalse(RateLimitBucket.objects.exists())

    def test_cleanup_checks_markers_and_only_removes_the_selected_run(self):
        first = self.post().json()["data"]["receiptId"]
        other = self.post(runId=str(uuid4())).json()["data"]["receiptId"]
        def cleanup(apply):
            call_command("purge_contact_qa", run_id=self.run_id, apply=apply, stdout=StringIO())
        cleanup(False)
        self.assertTrue(ContactSubmission.objects.filter(pk=first).exists())
        row = ContactSubmission.objects.get(pk=first)
        original = row.message
        ContactSubmission.objects.filter(pk=first).update(message="changed marker")
        with self.assertRaises(CommandError):
            cleanup(True)
        self.assertEqual(ContactSubmission.objects.count(), 2)
        ContactSubmission.objects.filter(pk=first).update(message=original)
        cleanup(True)
        cleanup(True)
        self.assertEqual(str(ContactSubmission.objects.get().pk), other)
        self.assertEqual(str(SubmissionIdempotency.objects.get().receipt_id), other)
        self.assertEqual(RateLimitBucket.objects.count(), 1)
        self.assertEqual(AuditEvent.objects.filter(action="contact_qa_purged").count(), 1)
        self.assertEqual(self.post().status_code, 409)


@skipUnless(connection.vendor == "postgresql", "Contact key locking uses PostgreSQL advisory locks")
@override_settings(CONTACT_SUBMISSIONS_ENABLED=True)
class ConcurrentContactTests(TransactionTestCase):
    @override_settings(ENVIRONMENT="staging", CONTACT_SUBMISSIONS_ENABLED=False, CONTACT_QA_ENABLED=True)
    def test_concurrent_verification_has_one_row_charge_and_ledger_entry(self):
        actor = User.objects.create_user("qa_concurrent")
        actor.groups.add(Group.objects.get_or_create(name="site_admin")[0])
        run_id = str(uuid4())
        ready = Barrier(2)

        def post():
            try:
                client = Client(enforce_csrf_checks=True)
                client.force_login(actor)
                token = client.get("/api/v1/admin/session").json()["data"]["csrfToken"]
                ready.wait(timeout=10)
                response = client.post(ContactVerificationTests.path, {"runId": run_id}, content_type="application/json",
                                       HTTP_X_CSRFTOKEN=token, HTTP_IDEMPOTENCY_KEY="concurrent-demo")
                return response.status_code, response.json()["data"]["receiptId"]
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            retries = [pool.submit(post) for _ in range(2)]
            first, second = [retry.result(timeout=30) for retry in retries]
        self.assertEqual(first, second)
        self.assertEqual(first[0], 201)
        self.assertEqual(ContactSubmission.objects.count(), 1)
        self.assertEqual(SubmissionIdempotency.objects.count(), 1)
        self.assertEqual(RateLimitBucket.objects.get().count, 1)
        self.assertEqual(AuditEvent.objects.filter(action="contact_qa_received").count(), 1)

    def test_two_retries_of_expired_key_accept_once(self):
        path = "/api/v1/public/contact"
        args = {"content_type": "application/json", "HTTP_IDEMPOTENCY_KEY": "synthetic-parallel-key"}
        original = self.client.post(path, VALID, **args)
        self.assertEqual(original.status_code, 201)
        SubmissionIdempotency.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        ready = Barrier(2)

        def post():
            try:
                ready.wait(timeout=10)
                response = Client().post(path, VALID, **args)
                return response.status_code, response.json()["data"]["receiptId"]
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as executor:
            retries = [executor.submit(post) for _ in range(2)]
            first, second = [retry.result(timeout=30) for retry in retries]
        self.assertEqual(first, second)
        self.assertEqual(first[0], 201)
        self.assertNotEqual(first[1], original.json()["data"]["receiptId"])
        self.assertEqual(ContactSubmission.objects.count(), 2)
