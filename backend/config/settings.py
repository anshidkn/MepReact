"""Environment driven Django settings. SQLite is restricted to explicit tests."""

import os
from pathlib import Path

import dj_database_url
from corsheaders.defaults import default_headers
from django.core.exceptions import ImproperlyConfigured


BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR.parent / "frontend"
ENVIRONMENT = os.getenv("MEP_ENVIRONMENT", "local")
if ENVIRONMENT not in ("local", "test", "staging", "production"):
    raise ImproperlyConfigured("MEP_ENVIRONMENT must be local, test, staging, or production")
DEBUG = os.getenv("DJANGO_DEBUG", "false").lower() == "true"
if ENVIRONMENT in ("staging", "production") and DEBUG:
    raise ImproperlyConfigured("DEBUG must be disabled outside local development")
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if ENVIRONMENT == "test":
        SECRET_KEY = "test-only-key-not-for-deployment"
    else:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY is required")
if ENVIRONMENT in ("staging", "production") and len(SECRET_KEY) < 50:
    raise ImproperlyConfigured("A strong deployment secret is required")

ALLOWED_HOSTS = [x.strip() for x in os.getenv("DJANGO_ALLOWED_HOSTS", "127.0.0.1,localhost").split(",") if x.strip()]
CSRF_TRUSTED_ORIGINS = [x.strip() for x in os.getenv("DJANGO_CSRF_TRUSTED_ORIGINS", "http://127.0.0.1:5174").split(",") if x.strip()]
if ENVIRONMENT in ("staging", "production") and (not os.getenv("DJANGO_ALLOWED_HOSTS") or not os.getenv("DJANGO_CSRF_TRUSTED_ORIGINS")):
    raise ImproperlyConfigured("Explicit hosts and CSRF origins are required")
CSRF_FAILURE_VIEW = "config.http.csrf_failure"
CORS_ALLOWED_ORIGINS = [x.strip() for x in os.getenv("DJANGO_CORS_ALLOWED_ORIGINS", "").split(",") if x.strip()]
CORS_ALLOW_CREDENTIALS = False
CORS_EXPOSE_HEADERS = ["Retry-After"]
CORS_URLS_REGEX = r"^/(?:api/v1/(?:public/|openapi\.json$)|media/)"
CORS_ALLOW_HEADERS = (*default_headers, "idempotency-key")
if ENVIRONMENT in ("staging", "production"):
    if (any("*" in host or host.startswith(".") for host in ALLOWED_HOSTS)
            or any("*" in origin or not origin.startswith("https://") for origin in CSRF_TRUSTED_ORIGINS + CORS_ALLOWED_ORIGINS)):
        raise ImproperlyConfigured("Deployment hosts must be exact and origins HTTPS")

INSTALLED_APPS = [
    "django.contrib.admin", "django.contrib.auth", "django.contrib.contenttypes",
    "django.contrib.sessions", "django.contrib.messages", "django.contrib.staticfiles",
    "rest_framework", "corsheaders", "accounts", "media_library", "content",
    "services", "projects", "submissions",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "config.public_cache.PublicNoStoreMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "config.urls"
TEMPLATES = [{
    "BACKEND": "django.template.backends.django.DjangoTemplates",
    "DIRS": [BASE_DIR / "templates"], "APP_DIRS": True,
    "OPTIONS": {"context_processors": [
        "django.template.context_processors.debug", "django.template.context_processors.request",
        "django.contrib.auth.context_processors.auth", "django.contrib.messages.context_processors.messages",
    ]},
}]
WSGI_APPLICATION = "config.wsgi.application"

DATABASE_URL = os.getenv("DATABASE_URL", "")
if not DATABASE_URL and ENVIRONMENT != "test":
    raise ImproperlyConfigured("DATABASE_URL is required")
PUBLIC_MEDIA_DRIVER = os.getenv("PUBLIC_MEDIA_DRIVER", "local")
PRIVATE_MEDIA_DRIVER = os.getenv("PRIVATE_MEDIA_DRIVER", "local")
BUNDLED_STAGING = ENVIRONMENT == "staging" and PUBLIC_MEDIA_DRIVER == "bundled" and PRIVATE_MEDIA_DRIVER == "disabled"
DATABASES = {"default": dj_database_url.parse(
    DATABASE_URL or "sqlite:///:memory:", conn_max_age=60,
    conn_health_checks=BUNDLED_STAGING, disable_server_side_cursors=BUNDLED_STAGING,
)}
if ENVIRONMENT != "test" and DATABASES["default"]["ENGINE"] != "django.db.backends.postgresql":
    raise ImproperlyConfigured("PostgreSQL is required outside tests")
if BUNDLED_STAGING:
    sslmode = DATABASES["default"].setdefault("OPTIONS", {}).setdefault("sslmode", "require")
    if sslmode not in ("require", "verify-ca", "verify-full"):
        raise ImproperlyConfigured("Hosted PostgreSQL connections must require TLS")

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "EXCEPTION_HANDLER": "config.errors.exception_handler",
}

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "static"] if (BASE_DIR / "static").exists() else []
STORAGES = {"staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"}}
WHITENOISE_IMMUTABLE_FILE_TEST = lambda path, url: url.startswith("/static/admin/assets/") and bool(__import__("re").search(r"-[a-zA-Z0-9_-]{8,}\.", url))

SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = True
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = ENVIRONMENT not in ("local", "test")
CSRF_COOKIE_SECURE = ENVIRONMENT not in ("local", "test")
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https") if os.getenv("DJANGO_TRUST_PROXY_HEADER", "false").lower() == "true" else None
SECURE_SSL_REDIRECT = ENVIRONMENT not in ("local", "test")
SECURE_HSTS_SECONDS = 31536000 if ENVIRONMENT == "production" else 0
SECURE_HSTS_INCLUDE_SUBDOMAINS = ENVIRONMENT == "production"
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
FILE_UPLOAD_MAX_MEMORY_SIZE = 6 * 1024 * 1024
DATA_UPLOAD_MAX_MEMORY_SIZE = 7 * 1024 * 1024

CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME", "")
CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY", "")
CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET", "")
BUNDLED_ASSET_ROOT = Path(os.getenv("BUNDLED_ASSET_ROOT", str(FRONTEND_DIR / "src" / "assets")))
CAREER_SUBMISSIONS_ENABLED = os.getenv("CAREER_SUBMISSIONS_ENABLED", "false").lower() == "true"
CONTACT_SUBMISSIONS_ENABLED = os.getenv("CONTACT_SUBMISSIONS_ENABLED", "true" if ENVIRONMENT == "test" else "false").lower() == "true"
CONTACT_QA_ENABLED = os.getenv("CONTACT_QA_ENABLED", "false").lower() == "true"
if CONTACT_QA_ENABLED and (not BUNDLED_STAGING or CONTACT_SUBMISSIONS_ENABLED):
    raise ImproperlyConfigured("Contact verification requires bundled staging with public contact disabled")
if CAREER_SUBMISSIONS_ENABLED:
    raise ImproperlyConfigured("Career intake awaits approved private storage, scanning, and retention integration")
if ENVIRONMENT in ("staging", "production") and CONTACT_SUBMISSIONS_ENABLED and not BUNDLED_STAGING:
    raise ImproperlyConfigured("Production contact intake awaits operational and privacy approval")
PUBLIC_MEDIA_ROOT = Path(os.getenv("PUBLIC_MEDIA_ROOT", str(BASE_DIR / "dev-media" / "public")))
PRIVATE_MEDIA_ROOT = Path(os.getenv("PRIVATE_MEDIA_ROOT", str(BASE_DIR / "dev-media" / "private")))
if ENVIRONMENT in ("staging", "production"):
    if not BUNDLED_STAGING and (PUBLIC_MEDIA_DRIVER != "cloudinary" or PRIVATE_MEDIA_DRIVER != "r2"):
        raise ImproperlyConfigured("Choose durable storage or the staging bundled/disabled media profile")
    if PUBLIC_MEDIA_DRIVER == "cloudinary" and not all((CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET)):
        raise ImproperlyConfigured("Cloudinary server credentials are required for public media")

EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend" if ENVIRONMENT == "local" else "django.core.mail.backends.locmem.EmailBackend"
