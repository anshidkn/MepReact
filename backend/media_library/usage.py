"""Find every current or restorable reference before a media archive.

Relational draft references are discovered from every inbound MediaAsset FK;
JSON drafts and all immutable revisions are scanned because FKs cannot protect
their embedded media IDs. Keeping all revisions makes this conservative.
"""

from content.models import ActiveRelease, ContentRevision, PageSection
from media_library.models import MediaAsset


ID_FIELDS = {"mediaId", "cardImageId", "detailImageId", "mainImageId", "logoLightId", "logoDarkId"}


def media_usages(media):
    """Return stable, readable current-draft and historical references."""
    return media_usage_index([media.id])[str(media.id)]


def _json_media_paths(value, wanted, path="$"):
    """Walk a snapshot once for all requested media IDs."""
    if isinstance(value, dict):
        media_id = str(value.get("id"))
        if media_id in wanted and "url" in value:
            yield media_id, path
            return
        for key, item in value.items():
            next_path = f"{path}.{key}"
            media_id = str(item)
            if key in ID_FIELDS and media_id in wanted:
                yield media_id, next_path
            else:
                yield from _json_media_paths(item, wanted, next_path)
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from _json_media_paths(item, wanted, f"{path}[{index}]")


def media_usage_index(media_ids):
    """Batch reference scan for media lists and single-item archive checks."""
    usages = {str(media_id): [] for media_id in media_ids}
    if not usages:
        return usages
    wanted = set(usages)
    wanted_ids = list(wanted)
    for relation in MediaAsset._meta.related_objects:
        field = relation.field
        model = relation.related_model
        for obj in model._default_manager.filter(**{field.name + "__in": wanted_ids}):
            media_id = str(getattr(obj, field.attname))
            location = f"{model._meta.label_lower}:{obj.pk}.{field.name}"
            if model._meta.label_lower == "content.sectionmedia":
                location = f"pages:{obj.section.page.key}.{obj.section.key}.media.{obj.slot}"
            elif model._meta.label_lower == "projects.projectgalleryitem":
                location = f"projects:{obj.project.slug}.gallery[{obj.position}]"
            elif hasattr(obj, "slug"):
                location = f"{model._meta.model_name}:{obj.slug}.{field.name}"
            usages[media_id].append({"scope": "draft", "location": location})
    for section in PageSection.objects.select_related("page").only("content_json", "key", "page__key"):
        for media_id, path in _json_media_paths(section.content_json, wanted):
            usages[media_id].append({"scope": "draft", "location": f"pages:{section.page.key}.{section.key}.content{path[1:]}"})
    active = ActiveRelease.objects.select_related("release").filter(pk="active").first()
    active_ids = set(active.release.revision_map.values()) if active else set()
    for revision in ContentRevision.objects.only("id", "content_type", "content_key", "revision_number", "snapshot"):
        for media_id, path in _json_media_paths(revision.snapshot, wanted):
            usages[media_id].append({"scope": "active_release" if str(revision.id) in active_ids else "revision",
                                     "location": f"{revision.content_type}:{revision.content_key}@{revision.revision_number}{path[1:]}"})
    return usages
