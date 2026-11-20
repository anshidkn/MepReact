"""Frozen v1 section key/type and top-level field registry."""

from django.core.exceptions import ValidationError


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
        "submit_resume": ("form_intro", "heading", "primary background", ""),
    },
    "contact": {
        "hero": ("inner_hero", "heading", "background", ""),
        "intro": ("intro", "eyebrow heading body", "", ""),
        "here_to_help": ("contact_details", "heading body contact map", "background", ""),
        "send_message": ("form_intro", "heading body", "primary", ""),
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
