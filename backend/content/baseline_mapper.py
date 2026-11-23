"""Deterministic baseline-v1 source extraction to fixed v1.0.1 section fields.

The frozen extraction is read, never rewritten. Every value below is taken from
its section's source text/props, a reviewed form example, or a named asset in
the inventory. These are draft values; seed never publishes them.
"""

import uuid

from content.models import HeroSlide, Industry, Partner, Testimonial
from media_library.models import MediaAsset
from media_library.storage import MediaDeliveryError, cloudinary_url
from projects.models import Project
from services.models import Service


def stable_id(key):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "mep:baseline-v1:" + key))


def heading(*segments):
    return {"segments": [
        {"text": text, "emphasis": emphasis, "breakAfter": break_after}
        for text, emphasis, break_after in segments
    ]}


def h(text, emphasis=False, break_after=False):
    return heading((text, emphasis, break_after))


def text(section):
    return [item["display"] for item in section["text"] if item["kind"] == "jsxText" and "display" in item]


def values(section, key):
    return [item["value"] for item in section["text"] if item.get("key") == key and item["kind"] in ("dataField", "stringLiteral")]


def array_values(section):
    return [item["value"] for item in section["text"] if item["kind"] == "stringLiteral" and item.get("parentType") == "ArrayExpression"]


def payload_for(media):
    if media is None:
        raise ValueError("Required public media is missing")
    if media.provider == "external_url":
        url = media.external_url
    elif media.provider == "bundled":
        url = f"/media/bundled/{media.id}"
    elif media.provider == "local":
        url = f"/media/{media.id}"
    elif media.provider == "cloudinary":
        try:
            url = cloudinary_url(media)
        except MediaDeliveryError as exc:
            raise ValueError("Cloudinary media delivery is incomplete") from exc
    else:
        raise ValueError("Unknown public media provider")
    return {"id": str(media.id), "url": url, "alt": media.alt,
            "width": media.width, "height": media.height,
            "focalPoint": {"x": media.focal_x, "y": media.focal_y} if media.focal_x is not None and media.focal_y is not None else None}


def mapping(page_key, section, form_examples):
    """Return (content, slot source paths, record refs) for one fixed section."""
    key = section["key"]
    p = section["props"]
    d = section["defaultProps"]
    t = text(section)
    slots = {}
    refs = {}
    content = {}

    def item_list(items, field="text"):
        return [{"id": stable_id(f"{page_key}.{key}.{field}.{i}"), "order": i, field: value} for i, value in enumerate(items)]

    if page_key == "home":
        if key == "hero":
            content = {"heading": heading((t[0], False, True), (t[1], False, False)),
                       "body": t[2], "action": {"label": t[3], "target": None}}
            refs = {"slideIds": [str(obj.id) for obj in HeroSlide.objects.filter(archived=False).order_by("position")]}
        elif key == "partners":
            partners = {obj.logo.source_path: str(obj.id) for obj in Partner.objects.filter(archived=False).select_related("logo")}
            refs = {"partnerDisplayIds": [partners[path] for path in p["logos"] if path in partners]}
        elif key == "trusted_mep":
            content = {"heading": heading((t[0], False, True), (t[1], False, False)), "body": t[2]}
            slots = {"primary": p["trustedMepImage"], "decorative": p["silverImage"]}
        elif key == "why_choose_us":
            content = {"heading": heading((t[0] + " ", True, False), (t[1], False, True),
                                          (t[2] + " ", False, False), (t[3], True, False)),
                       "items": item_list(array_values(section))}
            slots = {"primary": p["homeImage1"], "secondary": p["homeImage2"]}
        elif key == "core_services":
            cards = []
            titles, subtitles, descriptions = (values(section, field) for field in ("title", "subtitle", "description"))
            for i in range(6):
                asset = MediaAsset.objects.get(source_path=p[f"serviceImage{i + 1}"])
                cards.append({"id": stable_id(f"home.core_services.card.{i}"), "order": i,
                              "title": titles[i], "subtitle": subtitles[i], "description": descriptions[i],
                              "image": payload_for(asset)})
            content = {"heading": heading((t[0], False, False), (t[1], True, False)), "body": t[2],
                       "cards": cards, "action": {"label": t[-1], "target": "/services"}}
        elif key == "industries":
            content = {"heading": heading((t[0], False, False), (t[1], True, False)), "body": t[2]}
            slots = {"background": "src/assets/industries_bg.png"}
            refs = {"industryIds": [str(obj.id) for obj in Industry.objects.filter(archived=False).order_by("position")]}
        elif key == "project_excellence":
            cards = []
            titles, descriptions, targets = (values(section, field) for field in ("title", "description", "link"))
            for i in range(3):
                asset = MediaAsset.objects.get(source_path=p[f"projectExcellenceImage{i + 1}"])
                cards.append({"id": stable_id(f"home.project_excellence.card.{i}"), "order": i,
                              "title": titles[i], "description": descriptions[i], "image": payload_for(asset),
                              "target": targets[i]})
            content = {"heading": heading((t[0], False, False), (t[1], True, False)), "body": t[2], "cards": cards}
        elif key == "testimonials":
            content = {"heading": heading((t[0], False, False), (t[1], True, False))}
            refs = {"testimonialIds": [str(obj.id) for obj in Testimonial.objects.filter(archived=False).order_by("position")]}
        elif key == "cta":
            content, slots = standard_cta(section)

    elif page_key == "about":
        if key == "hero":
            content = {"heading": h(p["title"])}
            slots = {"background": p["backgroundImage"]}
        elif key == "intro":
            content = {"eyebrow": t[0], "heading": heading((t[1], False, False), (t[2], True, False), (t[3], False, False)), "body": t[4]}
            slots = {"primary": p["image"]}
        elif key == "trusted_partner":
            content = {"eyebrow": t[0], "heading": heading((t[1], False, True), (t[2], False, False)), "paragraphs": [t[3], t[4]]}
            slots = {"primary": p["image"], "background": "src/assets/silver_shade.png"}
        elif key == "mep_solutions":
            cards = []
            for i, item in enumerate(p["services"]):
                cards.append({"id": stable_id(f"about.mep_solutions.card.{i}"), "order": i,
                              "title": item["title"], "subtitle": item["subtitle"],
                              "icon": payload_for(MediaAsset.objects.get(source_path=item["icon"])), "target": "#"})
            content = {"eyebrow": t[0], "heading": heading((t[1], False, True), (t[2], True, False)), "cards": cards}
            slots = {"background": "src/assets/silver_diamond.jpg"}
        elif key == "mission_vision_values":
            titles, descriptions = values(section, "title"), values(section, "description")
            content = {"mission": {"heading": heading((t[0], False, False), (t[1], True, False)), "body": t[2]},
                       "vision": {"heading": heading((t[3], False, False), (t[4], True, False)), "body": t[5]},
                       "valuesHeading": heading((t[6], False, False), (t[7], True, False)),
                       "values": [{"id": stable_id(f"about.values.{i}"), "order": i, "title": titles[i], "description": descriptions[i]} for i in range(5)]}
            slots = {"mission": p["missionImage"], "vision": p["visionImage"], "background": p["backgroundImage"]}
        elif key == "numbers_trust":
            content = {"heading": heading((t[0], False, True), (t[1], False, False)), "stats": stats(section, page_key)}
            slots = {"background": p["backgroundImage"]}
        elif key == "safety_quality":
            content = {"heading": heading((t[0], False, True), (t[1], False, False)), "body": t[2]}
            slots = {"primary": p["image"]}
        elif key == "cta":
            content, slots = standard_cta(section)

    elif page_key == "services":
        if key == "hero":
            content = {"heading": h(t[-1]), "showTabs": bool(p["showTabs"])}
            slots = {"background": p["backgroundImage"], "decoration": "src/assets/red_diamond.png"}
        elif key == "intro":
            content = {"eyebrow": t[0], "heading": heading((t[1], False, True), (t[2], True, False)), "body": t[3]}
        elif key == "grid":
            refs = {"serviceSlugs": [item["id"] for item in p["services"]]}
        elif key == "cta":
            content, slots = standard_cta(section)

    elif page_key == "projects":
        if key == "hero":
            content = {"heading": h(t[0])}
            slots = {"background": p["backgroundImage"]}
        elif key == "intro":
            content = {"eyebrow": p["label"],
                       "heading": heading((p["title"] + " ", False, False), (p["titleHighlight"], True, True), (t[0], False, False)),
                       "body": p["description"]}
            slots = {"primary": p["image1"]}
        elif key == "experience":
            content = {"heading": heading((p["titleRed"], True, True), (p["titleBlack"], False, False)), "body": p["description"]}
            slots = {"primary": p["image"], "background": p["backgroundImage"]}
        elif key == "featured":
            content = {"heading": heading((p["title"] + " ", False, False), (p["titleHighlight"], True, False))}
            refs = {"projectSlugs": list(Project.objects.filter(archived=False).order_by("position").values_list("slug", flat=True))}
        elif key == "numbers_trust":
            content = {"heading": heading((t[0], False, True), (t[1], False, False)), "stats": stats(section, page_key)}
            slots = {"background": p["backgroundImage"]}
        elif key == "cta":
            content, slots = standard_cta(section)

    elif page_key == "careers":
        if key == "hero":
            content = {"heading": h(p["title"])}
            slots = {"background": p["backgroundImage"]}
        elif key == "intro":
            content = {"eyebrow": d["label"],
                       "heading": heading((d["title"] + " ", False, False), (d["titleHighlight"], True, True), (d["titleEnd"], False, False)),
                       "body": d["description"]}
        elif key == "why_join":
            content = {"heading": heading((d["title"] + " ", False, False), (d["titleHighlight"], True, False)),
                       "body": d["description"], "items": item_list(d["benefits"])}
            slots = {"primary": p["image"], "background": p["backgroundImage"]}
        elif key == "submit_resume":
            content = form_examples["careers"]["content"]
            slots = {"primary": p["image"], "background": "src/assets/cta_bg.png"}

    elif page_key == "contact":
        if key == "hero":
            content = {"heading": h(p["title"])}
            slots = {"background": p["backgroundImage"]}
        elif key == "intro":
            content = {"eyebrow": d["label"],
                       "heading": heading((d["title"] + " ", False, True), (d["titleHighlight"], True, False)),
                       "body": d["description"]}
        elif key == "here_to_help":
            content = {"heading": heading((d["title"] + " ", False, False), (d["titleHighlight"], True, False)),
                       "body": d["description"], "contact": d["contactInfo"], "map": d["mapLocation"]}
            slots = {"background": p["backgroundImage"]}
        elif key == "send_message":
            content = form_examples["contact"]["content"]
            slots = {"primary": p["image"]}

    elif page_key == "service_detail":
        if key == "hero":
            content = {"heading": h(t[-1]), "showTabs": bool(p["showTabs"])}
            slots = {"background": p["backgroundImage"], "decoration": "src/assets/red_diamond.png"}
            refs = {"serviceSlugs": list(Service.objects.filter(archived=False).order_by("position").values_list("slug", flat=True))}
        elif key == "detail":
            content = {"breadcrumbLabel": t[0], "offersLabel": t[2],
                       "offersHeading": heading((t[3], False, True), (t[4], True, False))}
            slots = {"background": p["silverShade"]}
            refs = {"serviceSlug": "{slug}"}
        elif key == "cta":
            content, slots = standard_cta(section)

    elif page_key == "project_detail":
        if key == "hero":
            content = {"heading": h(t[0])}
            slots = {"background": p["backgroundImage"]}
        elif key == "content":
            content = {"breadcrumbLabel": t[0], "fixedHeading": heading((t[2] + " ", False, False), (t[3], False, False))}
            refs = {"projectSlug": "{slug}"}
        elif key == "scope":
            content = {"heading": heading((t[0], False, False), (t[1], True, False))}
            slots = {"background": p["backgroundImage"]}
            refs = {"projectSlug": "{slug}"}
        elif key == "highlights":
            content = {"heading": heading((t[0], False, False), (t[1], True, False))}
            refs = {"projectSlug": "{slug}"}
        elif key == "gallery":
            content = {"heading": heading((t[0], False, False), (t[1], True, False))}
            slots = {"background": p["backgroundImage"]}
            refs = {"projectSlug": "{slug}"}
        elif key == "cta":
            content, slots = standard_cta(section)

    if not content and not refs:
        raise ValueError(f"Unmapped section {page_key}.{key}")
    return content, slots, refs


def stats(section, page_key):
    numbers, first, second = (values(section, name) for name in ("number", "label1", "label2"))
    return [{"id": stable_id(f"{page_key}.stats.{i}"), "order": i, "number": numbers[i],
             "labelLines": [first[i], second[i]]} for i in range(4)]


def standard_cta(section):
    t = text(section)
    target = next(item["value"] for item in section["text"] if item.get("name") == "to" and isinstance(item.get("value"), str))
    return ({"heading": h(t[0]), "body": t[1], "action": {"label": t[2], "target": target}},
            {"background": "src/assets/cta_bg.png", "illustration": "src/assets/engineer.png"})
