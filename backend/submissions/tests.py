import json
from datetime import timedelta

from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone

from submissions.models import ContactSubmission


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

    @override_settings(CORS_ALLOWED_ORIGINS=["https://public.example"])
    def test_cross_origin_contact_allows_idempotency_without_admin_credentials(self):
        headers = {"HTTP_ORIGIN": "https://public.example", "HTTP_ACCESS_CONTROL_REQUEST_METHOD": "POST",
                   "HTTP_ACCESS_CONTROL_REQUEST_HEADERS": "content-type,idempotency-key"}
        preflight = self.client.options("/api/v1/public/contact", **headers)
        self.assertEqual(preflight["Access-Control-Allow-Origin"], headers["HTTP_ORIGIN"])
        self.assertIn("idempotency-key", preflight["Access-Control-Allow-Headers"])
        self.assertNotIn("Access-Control-Allow-Credentials", preflight)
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
