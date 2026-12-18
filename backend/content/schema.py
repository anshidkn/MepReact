"""Frozen v1 section key/type and top-level field registry."""

from django.core.exceptions import ValidationError
import uuid


# Values are (renderer type, content keys, media slots, record reference keys).
REGISTRY = {
    "home": {
        "hero": ("home_hero", "heading body action", "", "slideIds"),
        "partners": ("partners", "", "", "partnerDisplayIds"),
        "trusted_mep": ("text_media", "heading body", "primary decorative", ""),
        "why_choose_us": ("checklist_media", "heading items", "primary secondary", ""),
        "core_services": ("home_service_cards", "heading body cards action", "", ""),
        "industries": ("industries", "heading body", "background", "industryIds"),
        "project_excellence": ("home_project_cards", "heading body cards", "", ""),
        "testimonials": ("testimonials", "heading", "", "testimonialIds"),
        "cta": ("cta", "heading body action", "background illustration", ""),
    },
    "about": {
        "hero": ("inner_hero", "heading", "background", ""),
        "intro": ("text_media", "eyebrow heading body", "primary", ""),
        "trusted_partner": ("text_media", "eyebrow heading paragraphs", "primary background", ""),
        "mep_solutions": ("solution_cards", "eyebrow heading cards", "background", ""),
        "mission_vision_values": ("mission_vision", "mission vision valuesHeading values", "mission vision background", ""),
        "numbers_trust": ("stats", "heading stats", "background", ""),
        "safety_quality": ("text_media", "heading body", "primary", ""),
        "cta": ("cta", "heading body action", "background illustration", ""),
    },
    "services": {
        "hero": ("services_hero", "heading showTabs", "background decoration", ""),
        "intro": ("intro", "eyebrow heading body", "", ""),
        "grid": ("service_grid", "", "", "serviceSlugs"),
        "cta": ("cta", "heading body action", "background illustration", ""),
    },
    "projects": {
        "hero": ("inner_hero", "heading", "background", ""),
        "intro": ("text_media", "eyebrow heading body", "primary", ""),
        "experience": ("text_media", "heading body", "primary background", ""),
        "featured": ("project_grid", "heading", "", "projectSlugs"),
        "numbers_trust": ("stats", "heading stats", "background", ""),
        "cta": ("cta", "heading body action", "background illustration", ""),
    },
    "careers": {
        "hero": ("inner_hero", "heading", "background", ""),
        "intro": ("intro", "eyebrow heading body", "", ""),
        "why_join": ("checklist_media", "heading body items", "primary background", ""),
        "submit_resume": ("form_intro", "heading formCopy", "primary background", ""),
    },
    "contact": {
        "hero": ("inner_hero", "heading", "background", ""),
        "intro": ("intro", "eyebrow heading body", "", ""),
        "here_to_help": ("contact_details", "heading body contact map", "background", ""),
        "send_message": ("form_intro", "heading body formCopy", "primary", ""),
    },
    "service_detail": {
        "hero": ("services_hero", "heading showTabs", "background decoration", "serviceSlugs"),
        "detail": ("service_detail", "breadcrumbLabel offersLabel offersHeading", "background", "serviceSlug"),
        "cta": ("cta", "heading body action", "background illustration", ""),
    },
    "project_detail": {
        "hero": ("inner_hero", "heading", "background", ""),
        "content": ("project_content", "breadcrumbLabel fixedHeading", "", "projectSlug"),
        "scope": ("project_scope", "heading", "background", "projectSlug"),
        "highlights": ("project_highlights", "heading", "", "projectSlug"),
        "gallery": ("project_gallery", "heading", "background", "projectSlug"),
        "cta": ("cta", "heading body action", "background illustration", ""),
    },
}


def validate_section(page_key, key, kind, content, media_slots, refs):
    spec = REGISTRY.get(page_key, {}).get(key)
    if spec is None or kind != spec[0]:
        raise ValidationError({"type": "Unknown section key or renderer type."})
    fields = [("content", content, spec[1]), ("recordRefs", refs, spec[3])]
    if media_slots is not None:
        fields.append(("media", media_slots, spec[2]))
    for field_name, value, expected in fields:
        if not isinstance(value, dict):
            raise ValidationError({field_name: "Expected an object."})
        keys = set(expected.split())
        if set(value) != keys or any(item is None for item in value.values()):
            raise ValidationError({field_name: f"Expected exactly: {', '.join(sorted(keys))}."})
    for heading_key in ("heading", "offersHeading", "fixedHeading", "valuesHeading"):
        if heading_key in content:
            heading = content[heading_key]
            if not isinstance(heading, dict) or set(heading) != {"segments"} or not isinstance(heading["segments"], list) or not heading["segments"]:
                raise ValidationError({"content": f"{heading_key} must contain nonempty segments."})
            if any(not isinstance(segment, dict) or set(segment) != {"text", "emphasis", "breakAfter"} or not isinstance(segment["text"], str) or not isinstance(segment["emphasis"], bool) or not isinstance(segment["breakAfter"], bool) for segment in heading["segments"]):
                raise ValidationError({"content": f"{heading_key} has invalid segments."})
    if "action" in content:
        action = content["action"]
        if not isinstance(action, dict) or set(action) != {"label", "target"} or not isinstance(action["label"], str) or (action["target"] is not None and not isinstance(action["target"], str)):
            raise ValidationError({"content": "Invalid action."})
    if "formCopy" in content:
        copy = content["formCopy"]
        names = ("firstName", "lastName", "email", "phone", "company", "message") if page_key == "contact" else ("firstName", "lastName", "email", "phone", "expertise", "experience", "resume", "message")
        keys = {"fields", "submitButtonLabel"} if page_key == "contact" else {"fields", "browseButtonLabel", "selectedFileLabel", "submitButtonLabel"}
        if not isinstance(copy, dict) or set(copy) != keys or not isinstance(copy.get("fields"), dict) or set(copy["fields"]) != set(names):
            raise ValidationError({"content": "Invalid fixed form copy fields."})
        for field in copy["fields"].values():
            if not isinstance(field, dict) or set(field) != {"label", "placeholder", "helpText"} or any(value is not None and not isinstance(value, str) for value in field.values()):
                raise ValidationError({"content": "Invalid form field copy."})
        if any(not isinstance(copy[name], str) for name in keys - {"fields"}):
            raise ValidationError({"content": "Invalid form button copy."})
    _validate_nested(page_key, key, content, media_slots, refs)


def _uuid(value):
    try:
        uuid.UUID(str(value))
        return True
    except (ValueError, TypeError):
        return False


def _ordered(items, fields, media_fields=()):
    if not isinstance(items, list) or any(not isinstance(item, dict) or set(item) != set(fields) or
            not _uuid(item.get("id")) or item.get("order") != i for i, item in enumerate(items)):
        raise ValidationError({"content": "Invalid ordered items."})
    if len({item["id"] for item in items}) != len(items):
        raise ValidationError({"content": "Duplicate item ID."})
    for item in items:
        for field in media_fields:
            _media(item[field])
        for field in set(fields) - {"id", "order", *media_fields}:
            if field == "labelLines":
                if not isinstance(item[field], list) or any(not isinstance(line, str) for line in item[field]):
                    raise ValidationError({"content": "Invalid label lines."})
            elif not isinstance(item[field], str):
                raise ValidationError({"content": "Invalid ordered item text."})


def _media(value):
    required = {"id", "url", "alt", "width", "height", "focalPoint"}
    if not isinstance(value, dict) or set(value) != required or not _uuid(value["id"]) or not isinstance(value["url"], str) or not (value["url"].startswith("https://") or value["url"].startswith("/media/")) or not isinstance(value["alt"], str):
        raise ValidationError({"media": "Invalid media payload."})
    if any(value[dimension] is not None and (not isinstance(value[dimension], int) or value[dimension] < 1) for dimension in ("width", "height")):
        raise ValidationError({"media": "Invalid media dimensions."})
    point = value["focalPoint"]
    if point is not None and (not isinstance(point, dict) or set(point) != {"x", "y"} or
                              any(not isinstance(point[axis], (int, float)) or not 0 <= point[axis] <= 1 for axis in ("x", "y"))):
        raise ValidationError({"media": "Invalid focal point."})


def _validate_nested(page_key, key, content, media_slots, refs):
    for field, value in content.items():
        if field in {"body", "eyebrow", "breadcrumbLabel", "offersLabel"} and not isinstance(value, str):
            raise ValidationError({"content": f"{field} must be text."})
        if field == "showTabs" and not isinstance(value, bool):
            raise ValidationError({"content": "showTabs must be a boolean."})
        if field == "paragraphs" and (not isinstance(value, list) or any(not isinstance(part, str) for part in value)):
            raise ValidationError({"content": "Invalid paragraphs."})
        if field == "items":
            _ordered(value, ("id", "order", "text"))
        if field == "stats":
            _ordered(value, ("id", "order", "number", "labelLines"))
        if field == "values":
            _ordered(value, ("id", "order", "title", "description"))
        if field == "cards":
            if page_key == "home" and key == "core_services":
                _ordered(value, ("id", "order", "title", "subtitle", "description", "image"), ("image",))
            elif page_key == "home":
                _ordered(value, ("id", "order", "title", "description", "image", "target"), ("image",))
            else:
                _ordered(value, ("id", "order", "title", "subtitle", "icon", "target"), ("icon",))
        if field in {"mission", "vision"}:
            if not isinstance(value, dict) or set(value) != {"heading", "body"} or not isinstance(value["body"], str):
                raise ValidationError({"content": "Invalid mission or vision."})
        if field == "contact" and (not isinstance(value, dict) or set(value) != {"address", "phone", "email", "website"} or any(not isinstance(v, str) for v in value.values())):
            raise ValidationError({"content": "Invalid contact details."})
        if field == "map":
            valid_pair = isinstance(value, dict) and set(value) == {"lat", "lng"}
            if not valid_pair or (value != {"lat": None, "lng": None} and any(not isinstance(v, (int, float)) for v in value.values())):
                raise ValidationError({"content": "Enter both map coordinates or leave both blank to use the contact address."})
    if media_slots is not None:
        for value in media_slots.values():
            if isinstance(value, dict):
                _media(value)
            elif not _uuid(value):
                raise ValidationError({"media": "Invalid media ID."})
    for name, value in refs.items():
        if name in {"slideIds", "partnerDisplayIds", "industryIds", "testimonialIds"}:
            if not isinstance(value, list) or any(not _uuid(item) for item in value):
                raise ValidationError({"recordRefs": "Invalid collection IDs."})
        elif name in {"serviceSlugs", "projectSlugs"}:
            if not isinstance(value, list) or any(not isinstance(item, str) or not item for item in value):
                raise ValidationError({"recordRefs": "Invalid slugs."})
        elif not isinstance(value, str) or not value:
            raise ValidationError({"recordRefs": "Invalid record slug."})
