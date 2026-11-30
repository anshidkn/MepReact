"""Computed media-library facets; no baseline records are reclassified.

These bundled files are referenced directly by public CSS, so replacing a CMS
section slot does not replace every appearance of the file. Keep that distinction
visible in the library and ordinary image picker.
"""


CSS_BACKGROUND_SOURCES = frozenset({
    "src/assets/cta_bg.png",
    "src/assets/industries_bg.png",  # CSS uses its checked responsive variant.
    "src/assets/silver_diamond.jpg",
    "src/assets/silver_shade.png",
})


def media_origin(media):
    if media.source_path:
        return "bundled"
    if media.uploaded_by_id and media.provider in ("local", "cloudinary"):
        return "uploaded"
    return "external"


def media_purposes(media, references):
    purposes = set()
    if media.source_path in CSS_BACKGROUND_SOURCES:
        purposes.update(("background", "system"))
    for reference in references:
        location = reference["location"].lower()
        if location.startswith("content.heroslide:") or location.startswith("hero-slides:"):
            purposes.add("hero")
        elif ".gallery[" in location or location.startswith("projects.projectgalleryitem:"):
            purposes.add("project_gallery")
        elif ".media.background" in location or ".media.decoration" in location:
            purposes.add("background")
        elif "logo" in location or location.startswith(("content.partner:", "partners:")):
            purposes.add("branding")
        else:
            purposes.add("content")
    if media.kind == "public_logo":
        purposes.add("branding")
    if not purposes:
        purposes.add("content")
    return sorted(purposes)


def media_usage_summary(media, references):
    current = sum(row["scope"] in ("draft", "active_release") for row in references)
    retained = len(references) - current
    can_archive = (not references and media_origin(media) == "uploaded"
                   and media.state == "ready" and media.archived_at is None)
    return {"currentCount": current, "retainedCount": retained,
            "totalCount": len(references), "canArchive": can_archive}
