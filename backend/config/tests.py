import os
import runpy
from pathlib import Path
from unittest.mock import patch

from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase


class BundledStagingSettingsTests(SimpleTestCase):
    def settings_for(self, **overrides):
        env = {
            "MEP_ENVIRONMENT": "staging", "DJANGO_SECRET_KEY": "synthetic-configuration-test-" * 3,
            "DJANGO_ALLOWED_HOSTS": "stage.example", "DJANGO_CSRF_TRUSTED_ORIGINS": "https://stage.example",
            "DATABASE_URL": "postgresql://user:synthetic@db.example/test",
            "PUBLIC_MEDIA_DRIVER": "bundled", "PRIVATE_MEDIA_DRIVER": "disabled",
        }
        with patch.dict(os.environ, {**env, **overrides}, clear=True):
            return runpy.run_path(str(Path(__file__).with_name("settings.py")))

    def test_staging_uses_tls_secure_cookies_and_opt_in_contact(self):
        settings = self.settings_for()
        self.assertFalse(settings["DEBUG"])
        self.assertFalse(settings["CONTACT_SUBMISSIONS_ENABLED"])
        self.assertFalse(settings["CONTACT_QA_ENABLED"])
        self.assertFalse(settings["CAREER_SUBMISSIONS_ENABLED"])
        self.assertTrue(settings["SESSION_COOKIE_SECURE"])
        self.assertTrue(settings["CSRF_COOKIE_SECURE"])
        db = settings["DATABASES"]["default"]
        self.assertEqual(db["OPTIONS"]["sslmode"], "require")
        self.assertTrue(db["CONN_HEALTH_CHECKS"])
        self.assertTrue(db["DISABLE_SERVER_SIDE_CURSORS"])
        explicit = self.settings_for(DATABASE_URL="postgresql://db.example/test?sslmode=verify-full&channel_binding=require",
                                     CONTACT_SUBMISSIONS_ENABLED="true")
        self.assertTrue(explicit["CONTACT_SUBMISSIONS_ENABLED"])
        self.assertEqual(explicit["DATABASES"]["default"]["OPTIONS"],
                         {"sslmode": "verify-full", "channel_binding": "require"})

    def test_local_defaults_disable_intake_and_resolve_relocated_originals(self):
        settings = self.settings_for(MEP_ENVIRONMENT="local", PUBLIC_MEDIA_DRIVER="local", PRIVATE_MEDIA_DRIVER="local")
        self.assertFalse(settings["CONTACT_SUBMISSIONS_ENABLED"])
        self.assertFalse(settings["CONTACT_QA_ENABLED"])
        self.assertFalse(settings["CAREER_SUBMISSIONS_ENABLED"])
        frontend = Path(__file__).resolve().parents[2] / "frontend"
        self.assertEqual(settings["BUNDLED_ASSET_ROOT"], frontend / "src" / "assets")

    def test_verification_requires_closed_bundled_staging(self):
        self.assertTrue(self.settings_for(CONTACT_QA_ENABLED="true")["CONTACT_QA_ENABLED"])
        for overrides in ({"CONTACT_SUBMISSIONS_ENABLED": "true"}, {"MEP_ENVIRONMENT": "local"},
                          {"MEP_ENVIRONMENT": "production"}, {"MEP_ENVIRONMENT": "test"},
                          {"PUBLIC_MEDIA_DRIVER": "local"}):
            with self.subTest(overrides=overrides), self.assertRaises(ImproperlyConfigured):
                self.settings_for(CONTACT_QA_ENABLED="true", **overrides)

    def test_rejects_ephemeral_writes_and_unsafe_profile_combinations(self):
        for overrides in (
            {"PUBLIC_MEDIA_DRIVER": "local"}, {"PRIVATE_MEDIA_DRIVER": "local"},
            {"DATABASE_URL": "sqlite:///:memory:"}, {"DATABASE_URL": "postgresql://db.example/test?sslmode=disable"},
            {"CAREER_SUBMISSIONS_ENABLED": "true"}, {"MEP_ENVIRONMENT": "production"},
            {"DJANGO_ALLOWED_HOSTS": ".example"}, {"DJANGO_CSRF_TRUSTED_ORIGINS": "https://*.example"},
        ):
            with self.subTest(overrides=overrides), self.assertRaises(ImproperlyConfigured):
                self.settings_for(**overrides)
