"""Find every current or restorable reference before a media archive.

Relational draft references are discovered from every inbound MediaAsset FK;
JSON drafts and all immutable revisions are scanned because FKs cannot protect
their embedded media IDs. Keeping all revisions makes this conservative.
"""

from content.models import ActiveRelease, ContentRevision, PageSection
from media_library.models import MediaAsset


ID_FIELDS = {"mediaId", "cardImageId", "detailImageId", "mainImageId", "logoLightId", "logoDarkId"}


def json_paths(value, media_id, path="$"):
    if isinstance(value, dict):
        if str(value.get("id")) == media_id and "url" in value:
            yield path
            return
        for key, item in value.items():
            next_path = f"{path}.{key}"
            if key in ID_FIELDS and str(item) == media_id:
                yield next_path
            else:
                yield from json_paths(item, media_id, next_path)
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from json_paths(item, media_id, f"{path}[{index}]")


def media_usages(media):
    """Return stable, readable current-draft and historical references."""
    media_id = str(media.id)
    usages = []
    for relation in MediaAsset._meta.related_objects:
        field = relation.field
        model = relation.related_model
        for obj in model._default_manager.filter(**{field.name: media.id}):
            location = f"{model._meta.label_lower}:{obj.pk}.{field.name}"
            if model._meta.label_lower == "content.sectionmedia":
                location = f"pages:{obj.section.page.key}.{obj.section.key}.media.{obj.slot}"
            elif model._meta.label_lower == "projects.projectgalleryitem":
                location = f"projects:{obj.project.slug}.gallery[{obj.position}]"
            elif hasattr(obj, "slug"):
                location = f"{model._meta.model_name}:{obj.slug}.{field.name}"
            usages.append({"scope": "draft", "location": location})
    for section in PageSection.objects.select_related("page").only("content_json", "key", "page__key"):
        for path in json_paths(section.content_json, media_id):
            usages.append({"scope": "draft", "location": f"pages:{section.page.key}.{section.key}.content{path[1:]}"})
    active = ActiveRelease.objects.select_related("release").filter(pk="active").first()
    active_ids = set(active.release.revision_map.values()) if active else set()
    for revision in ContentRevision.objects.only("id", "content_type", "content_key", "revision_number", "snapshot"):
        for path in json_paths(revision.snapshot, media_id):
            usages.append({"scope": "active_release" if str(revision.id) in active_ids else "revision",
                           "location": f"{revision.content_type}:{revision.content_key}@{revision.revision_number}{path[1:]}"})
    return usages
