"""Prepare the AL MASAYA identity in CMS drafts, leaving releases immutable."""

import hashlib
import re
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import AuditEvent
from content.models import Page, PageSection, SiteSettings, Testimonial
from media_library.models import MediaAsset
from services.models import Service


NAME = "AL MASAYA"
CONTACT = {
    "address": (
        "Office 205, CEO Building\n"
        "Dubai Investment Park 1\n"
        "Dubai, United Arab Emirates\n"
        "P.O. Box 2898"
    ),
    "phone": "+971 55 513 5031",
    "email": "info@almasaya.ae",
    "website": "www.almasaya.ae",
}
LOGOS = {
    "logo_light": ("logo-dark-surface.webp", "abd87a24c174988fc075dc439388cae3baa563f7b5d99cf04e69d20b09e0b14c"),
    "logo_dark": ("logo-light-surface.webp", "af09caa14a2ba9fc855c22cbedbc50d2dcfc371afd7c4d1158abf7c8d6f72012"),
}
LEGACY_NAME = re.compile(r"\b(?:AMEMCO|Al Masaya Electro Mechanical Company)\b", re.IGNORECASE)


def brand_copy(value):
    if isinstance(value, str):
        return LEGACY_NAME.sub(NAME, value)
    if isinstance(value, list):
        return [brand_copy(item) for item in value]
    if isinstance(value, dict):
        return {key: item if key in {"path", "target", "url"} else brand_copy(item) for key, item in value.items()}
    return value


def update_draft(obj, changes, actor):
    values = {field: value for field, value in changes.items() if getattr(obj, field) != value}
    if not values:
        return False
    for field, value in values.items():
        setattr(obj, field, value)
    obj.draft_version += 1
    if hasattr(obj, "updated_by"):
        obj.updated_by = actor
    obj.full_clean()
    obj.save()
    return True


def register_logo(filename, sha256):
    relative = f"al-masaya/{filename}"
    try:
        raw = (Path(settings.BUNDLED_ASSET_ROOT) / relative).read_bytes()
    except OSError as exc:
        raise CommandError(f"Brand asset is unavailable: {relative}") from exc
    if hashlib.sha256(raw).hexdigest() != sha256:
        raise CommandError(f"Brand asset checksum does not match: {relative}")
    asset, _ = MediaAsset.objects.get_or_create(
        source_path=f"src/assets/{relative}", sha256=sha256,
        defaults={"kind": "public_logo", "provider": "bundled", "state": "ready", "original_filename": filename,
                  "mime": "image/webp", "bytes": len(raw), "width": 468, "height": 276, "alt": NAME},
    )
    if asset.state != "ready" or asset.provider != "bundled" or asset.archived_at:
        raise CommandError(f"Brand asset is not available for bundled delivery: {relative}")
    return asset


class Command(BaseCommand):
    help = "Stage the AL MASAYA logos and reviewed identity copy without publishing a release."

    def add_arguments(self, parser):
        parser.add_argument("--actor", required=True, help="Active CMS site administrator recording the draft edits")

    @transaction.atomic
    def handle(self, *args, **options):
        actor = get_user_model().objects.filter(username=options["actor"], is_active=True, groups__name="site_admin").first()
        site = SiteSettings.objects.select_for_update().filter(key="site", archived=False).first()
        if not actor or not site:
            raise CommandError("An active site administrator and seeded CMS site are required.")
        logos = {field: register_logo(*details) for field, details in LOGOS.items()}
        changed = update_draft(site, {
            **logos, **CONTACT, "display_name": NAME, "display_name_lines": [NAME], "map_embed_url": None,
            "copyright_template": "© {year} AL MASAYA. All rights reserved.",
            "footer_description": brand_copy(site.footer_description),
        }, actor)

        archived_ids = set()
        for quote in Testimonial.objects.select_for_update().filter(archived=False):
            if LEGACY_NAME.search(quote.quote):
                update_draft(quote, {"archived": True}, actor)
                archived_ids.add(str(quote.id))

        for page in Page.objects.select_for_update().filter(archived=False).order_by("key"):
            section_changed = False
            for section in page.sections.select_for_update():
                content = brand_copy(section.content_json)
                refs = section.record_refs.copy()
                if page.key == "contact" and section.key == "here_to_help":
                    content.update(contact=CONTACT, map={"lat": None, "lng": None})
                if "testimonialIds" in refs:
                    refs["testimonialIds"] = [item for item in refs["testimonialIds"] if item not in archived_ids]
                section_changed |= update_draft(section, {"content_json": content, "record_refs": refs}, actor)
            page_changed = update_draft(page, {"title": brand_copy(page.title), "meta_description": brand_copy(page.meta_description)}, actor)
            if section_changed and not page_changed:
                page.draft_version += 1
                page.updated_by = actor
                page.save()
            changed |= section_changed or page_changed

        for service in Service.objects.select_for_update().filter(archived=False):
            changed |= update_draft(service, {
                "card_description": brand_copy(service.card_description), "detail_description": brand_copy(service.detail_description),
            }, actor)
        if changed or archived_ids:
            AuditEvent.objects.create(actor=actor, action="stage_brand_identity", target_type="site", target_key="site")
        self.stdout.write("AL MASAYA logo and identity drafts prepared. Published releases were preserved.")
