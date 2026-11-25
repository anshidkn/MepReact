"""Resolve public media references from their database IDs, never supplied URLs."""

import uuid
from urllib.parse import urlparse

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import connection

from media_library.models import MediaAsset
from media_library.storage import MediaDeliveryError, delivery_url


MEDIA_KEYS = {"id", "url", "alt", "width", "height", "focalPoint"}


def _known_url(media, supplied, canonical):
    if supplied == canonical:
        return True
    paths = {canonical} if canonical.startswith("/media/") else set()
    if media.provider in ("bundled", "cloudinary") and media.source_path and media.source_path.startswith("src/assets/"):
        paths.add(f"/media/bundled/{media.id}")
    if supplied in paths:
        return True
    try:
        parsed = urlparse(supplied) if isinstance(supplied, str) else None
    except ValueError:
        return False
    if parsed is None:
        return False
    try:
        parsed.port
    except ValueError:
        return False
    schemes = ("http", "https") if settings.ENVIRONMENT in ("local", "test") else ("https",)
    hosts = set(settings.ALLOWED_HOSTS)
    if settings.ENVIRONMENT == "test":
        hosts.add("testserver")
    return (parsed.scheme in schemes and parsed.hostname in hosts and parsed.path in paths
            and not parsed.username and not parsed.password and not parsed.query and not parsed.fragment)


def resolve_media(value, *, historical=False):
    """Return a ready public asset and its current delivery URL.

    Historical immutable snapshots may contain an old URL, but callers must
    replace it with the returned URL before displaying or restoring them.
    """
    key = value.get("id") if isinstance(value, dict) else value
    try:
        media_id = uuid.UUID(str(key))
    except (ValueError, TypeError, AttributeError) as exc:
        raise ValidationError({"media": ["Choose a ready public image."]}) from exc
    query = MediaAsset.objects.filter(pk=media_id, state="ready", kind__in=("public_image", "public_logo", "decorative"))
    if not historical:
        query = query.filter(archived_at__isnull=True)
        if connection.in_atomic_block:
            query = query.select_for_update()
    media = query.first()
    if media is None:
        raise ValidationError({"media": ["Choose a ready public image."]})
    try:
        canonical = delivery_url(media)
    except MediaDeliveryError as exc:
        raise ValidationError({"media": [str(exc)]}) from exc
    if isinstance(value, dict) and "url" in value and not historical and not _known_url(media, value["url"], canonical):
        raise ValidationError({"media": ["Media URL does not match the selected image."]})
    return media, canonical


def canonicalize_media(value, *, historical=False):
    """Copy nested presentation data with URLs derived from ready media IDs."""
    if isinstance(value, dict):
        if MEDIA_KEYS.issubset(value):
            _, canonical = resolve_media(value, historical=historical)
            return {**value, "url": canonical}
        return {key: canonicalize_media(item, historical=historical) for key, item in value.items()}
    if isinstance(value, list):
        return [canonicalize_media(item, historical=historical) for item in value]
    return value
