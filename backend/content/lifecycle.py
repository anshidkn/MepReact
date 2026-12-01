"""Atomic revision publication and release map management."""

import hashlib
import json
from copy import deepcopy
from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db import connection, transaction
from django.db.models import F
from django.utils import timezone

from accounts.models import AuditEvent
from content.models import ActiveRelease, ContentRelease, ContentRevision, Page, PublishedContent, SectionMedia
from content.schema import REGISTRY, validate_section
from content.snapshots import aggregate_data, draft_state
from media_library.integrity import canonicalize_media, resolve_media
from projects.models import Project
from services.models import Service


COLLECTION_KEYS = ("hero-slides:all", "partners:all", "industries:all", "testimonials:all")


def required_keys(revision_map=None):
    keys = ["site:site", *("pages:" + key for key in REGISTRY),
            "services:all", "projects:all", *COLLECTION_KEYS]
    if revision_map is None:
        keys.extend("services:" + slug for slug in Service.objects.filter(archived=False, visible=True).values_list("slug", flat=True))
        keys.extend("projects:" + slug for slug in Project.objects.filter(archived=False, visible=True).values_list("slug", flat=True))
    else:
        for kind in ("services", "projects"):
            revision = ContentRevision.objects.filter(pk=revision_map.get(kind + ":all")).first()
            if revision:
                snapshot = revision.snapshot
                listed = snapshot.get("_public", snapshot) if isinstance(snapshot, dict) else snapshot
                if not isinstance(listed, list):
                    raise ValidationError({"release": f"Invalid published {kind} list."})
                keys.extend(kind + ":" + item["slug"] for item in listed)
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
        snapshot=snapshot, schema_version="1.0.2", actor=actor, checksum=checksum(snapshot),
    )
    PublishedContent.objects.update_or_create(content_type=kind, content_key=key,
                                               defaults={"revision": revision, "published_by": actor})
    return revision


def validate_map(revision_map):
    required = set(required_keys(revision_map))
    missing = required - set(revision_map)
    if missing:
        raise ValidationError({"release": f"Incomplete release map: {', '.join(sorted(missing))}"})
    excess = {key for key in revision_map if key.startswith(("services:", "projects:")) and key not in required}
    if excess:
        raise ValidationError({"release": f"Unlisted detail routes in release map: {', '.join(sorted(excess))}"})
    snapshots = {}
    for key, revision_id in revision_map.items():
        revision = ContentRevision.objects.filter(pk=revision_id).first()
        if revision is None or key != f"{revision.content_type}:{revision.content_key}":
            raise ValidationError({"release": f"Invalid revision mapping for {key}"})
        snapshots[key] = revision.snapshot
    snapshots = {key: value.get("_public", value) if isinstance(value, dict) else value for key, value in snapshots.items()}
    for snapshot in snapshots.values():
        canonicalize_media(snapshot, historical=True)
    # Legacy fixed page lists remain in immutable revisions. Separately
    # published collections determine visible membership and order.


def create_release(revision_map, actor, action, *, previous_release_id=None):
    validate_map(revision_map)
    release = ContentRelease.objects.create(revision_map=revision_map, expires_at=timezone.now() + timedelta(days=7))
    ActiveRelease.objects.update_or_create(key="active", defaults={"release": release})
    if previous_release_id is not None:
        # Extend the pin deadline with the pointer change in the same transaction.
        # The retired release map and revisions remain immutable.
        retained_until = timezone.now() + timedelta(days=1)
        ContentRelease.objects.filter(
            pk=previous_release_id, expires_at__lt=retained_until,
        ).update(expires_at=retained_until)
    AuditEvent.objects.create(actor=actor, action=action, target_type="release", target_key=str(release.id))
    return release


def published_list(revision_map, kind):
    revision = ContentRevision.objects.get(pk=revision_map[f"{kind}:all"])
    return deepcopy(revision.snapshot.get("_public", revision.snapshot)
                    if isinstance(revision.snapshot, dict) else revision.snapshot)


def reordered_published_list(revision_map, kind):
    """Change sequence only; preserve each already-published card payload."""
    rows = published_list(revision_map, kind)
    model = Service if kind == "services" else Project
    positions = dict(model.objects.filter(slug__in=[row["slug"] for row in rows]).values_list("slug", "position"))
    rows.sort(key=lambda row: (positions.get(row["slug"], row["order"]), row["order"]))
    for position, row in enumerate(rows):
        row["order"] = position
    return rows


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
    if content_key.startswith(("services:", "projects:")) and not content_key.endswith(":all"):
        kind, slug = content_key.split(":", 1)
        model = Service if kind == "services" else Project
        item = model.objects.get(slug=slug)
        rows = published_list(revision_map, kind)
        if item.archived or not item.visible:
            PublishedContent.objects.filter(content_type=kind, content_key=slug).delete()
            revision_map.pop(content_key, None)
            rows = [row for row in rows if row["slug"] != slug]
        else:
            revision_map[content_key] = str(create_revision(content_key, aggregate_data(content_key), actor).id)
            updated = next(row for row in aggregate_data(kind + ":all") if row["slug"] == slug)
            rows = [updated if row["slug"] == slug else row for row in rows]
            if not any(row["slug"] == slug for row in rows):
                rows.append(updated)
        for position, row in enumerate(rows):
            row["order"] = position
        revision_map[kind + ":all"] = str(create_revision(kind + ":all", rows, actor).id)
    elif content_key in ("services:all", "projects:all"):
        kind = content_key.split(":", 1)[0]
        revision_map[content_key] = str(create_revision(content_key, reordered_published_list(revision_map, kind), actor).id)
    else:
        revision_map[content_key] = str(create_revision(content_key, aggregate_data(content_key), actor).id)
    return create_release(revision_map, actor, "publish", previous_release_id=pointer.release_id)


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
        content = canonicalize_media(section_snapshot["content"], historical=True)
        media_slots = {slot: resolve_media(presentation, historical=True)[0]
                       for slot, presentation in section_snapshot["media"].items()}
        validate_section(page_key, section.key, section.type, content,
                         {slot: str(media.id) for slot, media in media_slots.items()}, section_snapshot["recordRefs"])
        section.position = section_snapshot["order"]
        section.enabled = section_snapshot["enabled"]
        section.content_json = content
        section.record_refs = deepcopy(section_snapshot["recordRefs"])
        section.draft_version += 1
        section.save()
        section.media_slots.all().delete()
        for slot, media in media_slots.items():
            SectionMedia.objects.create(section=section, slot=slot, media=media)
    AuditEvent.objects.create(actor=actor, action="restore_draft", target_type="page", target_key=page_key,
                              metadata={"revisionId": str(revision.id)})
    return page
