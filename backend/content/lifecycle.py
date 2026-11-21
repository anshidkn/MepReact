"""Atomic revision publication and release map management."""

import hashlib
import json
from copy import deepcopy
from datetime import timedelta

from django.core.exceptions import ValidationError
from django.conf import settings
from django.db import connection, transaction
from django.db.models import F
from django.utils import timezone

from accounts.models import AuditEvent
from content.models import ActiveRelease, ContentRelease, ContentRevision, Page, PublishedContent, SectionMedia
from content.schema import REGISTRY
from content.snapshots import aggregate_data, draft_state
from media_library.models import MediaAsset
from media_library.storage import MediaDeliveryError, bundled_source, cloudinary_url
from pathlib import Path
from projects.models import Project
from services.models import Service


COLLECTION_KEYS = ("hero-slides:all", "partners:all", "industries:all", "testimonials:all")


def required_keys():
    keys = ["site:site", *("pages:" + key for key in REGISTRY),
            "services:all", "projects:all", *COLLECTION_KEYS]
    if ActiveRelease.objects.exists():
        keys.extend("services:" + slug for slug in PublishedContent.objects.filter(content_type="services").exclude(content_key="all").values_list("content_key", flat=True))
        keys.extend("projects:" + slug for slug in PublishedContent.objects.filter(content_type="projects").exclude(content_key="all").values_list("content_key", flat=True))
    else:
        keys.extend("services:" + slug for slug in Service.objects.filter(archived=False, visible=True).values_list("slug", flat=True))
        keys.extend("projects:" + slug for slug in Project.objects.filter(archived=False, visible=True).values_list("slug", flat=True))
    return keys


def checksum(snapshot):
    return hashlib.sha256(json.dumps(snapshot, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def create_revision(content_key, snapshot, actor):
    kind, key = content_key.split(":", 1)
    latest = ContentRevision.objects.filter(content_type=kind, content_key=key).order_by("-revision_number").first()
    internal = draft_state(content_key)
    if internal is not None:
        snapshot = {"_public": snapshot, "_draft": internal}
    revision = ContentRevision.objects.create(
        content_type=kind, content_key=key,
        revision_number=latest.revision_number + 1 if latest else 1,
        snapshot=snapshot, schema_version="1.0.1", actor=actor, checksum=checksum(snapshot),
    )
    PublishedContent.objects.update_or_create(content_type=kind, content_key=key,
                                               defaults={"revision": revision, "published_by": actor})
    return revision


def validate_map(revision_map):
    missing = set(required_keys()) - set(revision_map)
    if missing:
        raise ValidationError({"release": f"Incomplete release map: {', '.join(sorted(missing))}"})
    snapshots = {}
    for key, revision_id in revision_map.items():
        revision = ContentRevision.objects.filter(pk=revision_id).first()
        if revision is None or key != f"{revision.content_type}:{revision.content_key}":
            raise ValidationError({"release": f"Invalid revision mapping for {key}"})
        snapshots[key] = revision.snapshot
    snapshots = {key: value.get("_public", value) if isinstance(value, dict) else value for key, value in snapshots.items()}
    def check_media(value):
        if isinstance(value, dict):
            if {"id", "url", "alt", "width", "height", "focalPoint"}.issubset(value):
                media = MediaAsset.objects.filter(pk=value["id"], state="ready").first()
                if media is None:
                    raise ValidationError({"media": "Published media is not ready."})
                try:
                    if media.provider == "cloudinary":
                        cloudinary_url(media)
                    elif media.provider == "bundled":
                        if settings.ENVIRONMENT not in ("local", "test"):
                            raise MediaDeliveryError("Bundled originals need durable URLs.")
                        bundled_source(media)
                    elif media.provider == "local":
                        root = Path(settings.PUBLIC_MEDIA_ROOT).resolve()
                        target = (root / media.provider_key).resolve()
                        if settings.ENVIRONMENT not in ("local", "test") or target.parent != root or not target.is_file():
                            raise MediaDeliveryError("Local image is unavailable.")
                    elif media.provider != "external_url" or not media.external_url.startswith("https://"):
                        raise MediaDeliveryError("Public delivery URL is incomplete.")
                except MediaDeliveryError as exc:
                    raise ValidationError({"media": str(exc)}) from exc
            for child in value.values():
                check_media(child)
        elif isinstance(value, list):
            for child in value:
                check_media(child)
    for snapshot in snapshots.values():
        check_media(snapshot)
    for key, snapshot in snapshots.items():
        if not key.startswith("pages:"):
            continue
        for section in snapshot["sections"]:
            refs = section["recordRefs"]
            for slug in refs.get("serviceSlugs", []):
                if "services:" + slug not in revision_map or slug not in {item["slug"] for item in snapshots["services:all"]}:
                    raise ValidationError({"recordRefs": f"Unpublished service: {slug}"})
            for slug in refs.get("projectSlugs", []):
                if "projects:" + slug not in revision_map or slug not in {item["slug"] for item in snapshots["projects:all"]}:
                    raise ValidationError({"recordRefs": f"Unpublished project: {slug}"})
            for name, collection_key in (("slideIds", "hero-slides:all"), ("partnerDisplayIds", "partners:all"),
                                         ("industryIds", "industries:all"), ("testimonialIds", "testimonials:all")):
                if name in refs:
                    available = {item["id"] for item in snapshots[collection_key]}
                    if any(item_id not in available for item_id in refs[name]):
                        raise ValidationError({"recordRefs": f"Unpublished {name} reference"})


def create_release(revision_map, actor, action):
    validate_map(revision_map)
    release = ContentRelease.objects.create(revision_map=revision_map, expires_at=timezone.now() + timedelta(days=7))
    ActiveRelease.objects.update_or_create(key="active", defaults={"release": release})
    AuditEvent.objects.create(actor=actor, action=action, target_type="release", target_key=str(release.id))
    return release


@transaction.atomic
def promote_baseline(actor):
    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(%s)", [1080189198])
    if ActiveRelease.objects.exists():
        raise ValidationError("Initial baseline has already been promoted.")
    revision_map = {}
    for key in required_keys():
        snapshot = aggregate_data(key)
        revision_map[key] = str(create_revision(key, snapshot, actor).id)
    return create_release(revision_map, actor, "baseline_publish")


@transaction.atomic
def publish(content_key, actor):
    pointer = ActiveRelease.objects.select_for_update().filter(pk="active").first()
    if pointer is None:
        raise ValidationError("Initial baseline promotion is required first.")
    revision_map = deepcopy(pointer.release.revision_map)
    keys = [content_key]
    if content_key.startswith("services:") and content_key != "services:all":
        keys.append("services:all")
    if content_key.startswith("projects:") and content_key != "projects:all":
        keys.append("projects:all")
    for key in keys:
        revision_map[key] = str(create_revision(key, aggregate_data(key), actor).id)
    return create_release(revision_map, actor, "publish")


@transaction.atomic
def restore_page(page_key, revision_id, actor):
    revision = ContentRevision.objects.filter(pk=revision_id, content_type="pages", content_key=page_key).first()
    if revision is None:
        raise ValidationError({"revisionId": "Page revision not found."})
    page = Page.objects.select_for_update().get(key=page_key)
    snapshot = revision.snapshot.get("_public", revision.snapshot)
    if {section["key"] for section in snapshot["sections"]} != set(REGISTRY[page_key]):
        raise ValidationError({"revisionId": "Revision has incomplete sections."})
    page.title = snapshot["title"]
    page.meta_description = snapshot["metaDescription"]
    page.draft_version += 1
    page.updated_by = actor
    page.save()
    # Shift first so swapping positions never violates the unique order index.
    page.sections.update(position=F("position") + 1000)
    for section_snapshot in snapshot["sections"]:
        section = page.sections.select_for_update().get(key=section_snapshot["key"])
        section.position = section_snapshot["order"]
        section.enabled = section_snapshot["enabled"]
        section.content_json = deepcopy(section_snapshot["content"])
        section.record_refs = deepcopy(section_snapshot["recordRefs"])
        section.draft_version += 1
        section.save()
        section.media_slots.all().delete()
        for slot, presentation in section_snapshot["media"].items():
            media = MediaAsset.objects.get(pk=presentation["id"], state="ready")
            SectionMedia.objects.create(section=section, slot=slot, media=media)
    AuditEvent.objects.create(actor=actor, action="restore_draft", target_type="page", target_key=page_key,
                              metadata={"revisionId": str(revision.id)})
    return page
