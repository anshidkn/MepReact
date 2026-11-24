"""Validated presentation snapshots for immutable content revisions."""

from copy import deepcopy

from content.baseline_mapper import payload_for
from content.models import ActiveRelease, HeroSlide, Industry, OrderedSiteLink, Page, Partner, PublishedContent, SiteSettings, Testimonial
from content.schema import REGISTRY, validate_section
from media_library.integrity import canonicalize_media
from projects.models import Project
from services.models import Service


def link_data(link):
    return {"id": str(link.id), "label": link.label, "path": link.path,
            "order": link.position, "enabled": link.enabled}


def site_data(site):
    root = list(OrderedSiteLink.objects.filter(site=site, parent__isnull=True, group="navigation").order_by("position"))
    footer_quick = OrderedSiteLink.objects.filter(site=site, group="footer_quick").order_by("position")
    footer_service = OrderedSiteLink.objects.filter(site=site, group="footer_service").order_by("position")
    socials = OrderedSiteLink.objects.filter(site=site, group="social").select_related("icon").order_by("position")
    headings = site.footer_headings
    return {
        "brand": {"displayName": site.display_name, "logoLight": payload_for(site.logo_light), "logoDark": payload_for(site.logo_dark)},
        "navigation": [{**link_data(link), "children": [link_data(child) for child in link.children.order_by("position")]} for link in root],
        "contact": {"address": site.address, "phone": site.phone, "email": site.email,
                    "website": site.website, "mapEmbedUrl": site.map_embed_url},
        "social": [{"id": str(item.id), "label": item.label, "url": item.url,
                    "icon": payload_for(item.icon), "order": item.position, "enabled": item.enabled} for item in socials],
        "footer": {"displayNameLines": site.display_name_lines, "description": site.footer_description,
                   "quickLinks": [link_data(item) for item in footer_quick],
                   "serviceLinks": [link_data(item) for item in footer_service],
                   "quickLinksHeading": headings.get("quickLinksHeading", ""),
                   "serviceLinksHeading": headings.get("serviceLinksHeading", ""),
                   "companyHeading": headings.get("companyHeading", ""),
                   "socialHeading": headings.get("socialHeading", ""),
                   "copyrightTemplate": site.copyright_template},
    }


def section_data(section):
    slots = {item.slot: payload_for(item.media) for item in section.media_slots.select_related("media")}
    validate_section(section.page.key, section.key, section.type, section.content_json, slots, section.record_refs)
    return {"key": section.key, "type": section.type, "order": section.position,
            "enabled": section.enabled, "content": canonicalize_media(section.content_json, historical=True), "media": slots,
            "recordRefs": deepcopy(section.record_refs)}


def page_data(page):
    expected = set(REGISTRY[page.key])
    actual = set(page.sections.values_list("key", flat=True))
    if actual != expected:
        raise ValueError(f"Page {page.key} is missing fixed sections: {sorted(expected - actual)}")
    return {"key": page.key, "title": page.title, "metaDescription": page.meta_description,
            "sections": [section_data(section) for section in page.sections.order_by("position")]}


def detail_preview(kind, slug, data):
    template_key = "service_detail" if kind == "services" else "project_detail"
    sections = page_data(Page.objects.get(key=template_key))["sections"]
    for section in sections:
        ref_key = "serviceSlug" if kind == "services" else "projectSlug"
        if section["recordRefs"].get(ref_key) == "{slug}":
            section["recordRefs"][ref_key] = slug
    return {**data, "sections": sections}


def service_list_data():
    published = None
    if ActiveRelease.objects.exists():
        published = set(PublishedContent.objects.filter(content_type="services").exclude(content_key="all").values_list("content_key", flat=True))
    return [{"id": str(item.id), "slug": item.slug, "order": item.position,
             "category": item.category, "cardTitle": item.card_title,
             "cardDescription": item.card_description, "cardImage": payload_for(item.card_image)}
            for item in Service.objects.filter(archived=False, visible=True).select_related("card_image").order_by("position", "id")
            if published is None or item.slug in published]


def service_data(item):
    return {"id": str(item.id), "slug": item.slug, "breadcrumb": item.breadcrumb,
            "category": item.category, "title": item.detail_title, "titleHighlight": item.title_highlight,
            "description": item.detail_description, "servicesTitle": item.services_title,
            "offerings": [{"id": str(child.id), "order": child.position, "text": child.text}
                          for child in item.offerings.order_by("position")],
            "cardImage": payload_for(item.card_image), "detailImage": payload_for(item.detail_image)}


def project_list_data():
    published = None
    if ActiveRelease.objects.exists():
        published = set(PublishedContent.objects.filter(content_type="projects").exclude(content_key="all").values_list("content_key", flat=True))
    return [{"id": str(item.id), "slug": item.slug, "order": item.position, "tag": item.tag,
             "title": item.card_title, "cardDescription": item.card_description,
             "cardImage": payload_for(item.card_image)}
            for item in Project.objects.filter(archived=False, visible=True).select_related("card_image").order_by("position", "id")
            if published is None or item.slug in published]


def project_data(item):
    return {"id": str(item.id), "slug": item.slug, "tag": item.tag, "title": item.detail_title,
            "subtitle": item.subtitle, "description": item.description,
            "detailedDescription": item.detailed_description, "mainImage": payload_for(item.main_image),
            "scopeOfWork": [{"id": str(group.id), "order": group.position, "title": group.title,
                             "items": [{"id": str(child.id), "order": child.position, "text": child.text}
                                       for child in group.items.order_by("position")]}
                            for group in item.scope_groups.order_by("position")],
            "highlights": [{"id": str(child.id), "order": child.position, "text": child.text}
                           for child in item.highlights.order_by("position")],
            "gallery": [{"id": str(child.id), "order": child.position,
                         "media": {**payload_for(child.media), "alt": child.alt_override or child.media.alt}}
                        for child in item.gallery.select_related("media").order_by("position")]}


def collection_data(kind):
    if kind == "hero-slides":
        return [{"id": str(item.id), "order": item.position, "image": payload_for(item.image)}
                for item in HeroSlide.objects.filter(archived=False).select_related("image").order_by("position")]
    if kind == "partners":
        return [{"id": str(item.id), "order": item.position, "displayName": item.display_name,
                 "target": item.target, "logo": payload_for(item.logo)}
                for item in Partner.objects.filter(archived=False).select_related("logo").order_by("position")]
    if kind == "industries":
        return [{"id": str(item.id), "order": item.position, "titleLines": item.title_lines,
                 "image": payload_for(item.image)}
                for item in Industry.objects.filter(archived=False).select_related("image").order_by("position")]
    if kind == "testimonials":
        return [{"id": str(item.id), "order": item.position, "quote": item.quote,
                 "displayName": item.display_name, "attribution": item.attribution,
                 "portrait": payload_for(item.portrait) if item.portrait else None}
                for item in Testimonial.objects.filter(archived=False).select_related("portrait").order_by("position")]
    raise ValueError("Unknown fixed collection")


def aggregate_data(content_key):
    kind, key = content_key.split(":", 1)
    if kind == "site" and key == "site":
        return site_data(SiteSettings.objects.get(key="site"))
    if kind == "pages" and key in REGISTRY:
        return page_data(Page.objects.get(key=key))
    if kind == "services":
        return service_list_data() if key == "all" else service_data(Service.objects.get(slug=key, archived=False, visible=True))
    if kind == "projects":
        return project_list_data() if key == "all" else project_data(Project.objects.get(slug=key, archived=False, visible=True))
    if kind in ("hero-slides", "partners", "industries", "testimonials") and key == "all":
        return collection_data(kind)
    raise ValueError("Unknown aggregate key")


def draft_state(content_key):
    kind, key = content_key.split(":", 1)
    if kind == "services" and key != "all":
        item = Service.objects.get(slug=key)
        return {"slug": item.slug, "order": item.position, "category": item.category,
                "cardTitle": item.card_title, "cardDescription": item.card_description,
                "cardImageId": str(item.card_image_id), "breadcrumb": item.breadcrumb,
                "title": item.detail_title, "titleHighlight": item.title_highlight,
                "description": item.detail_description, "servicesTitle": item.services_title,
                "detailImageId": str(item.detail_image_id), "visible": item.visible,
                "offerings": [{"id": str(child.id), "order": child.position, "text": child.text}
                              for child in item.offerings.order_by("position")]}
    if kind == "projects" and key != "all":
        item = Project.objects.get(slug=key)
        return {"slug": item.slug, "order": item.position, "tag": item.tag,
                "cardTitle": item.card_title, "cardDescription": item.card_description,
                "cardImageId": str(item.card_image_id), "title": item.detail_title,
                "subtitle": item.subtitle, "description": item.description,
                "detailedDescription": item.detailed_description, "mainImageId": str(item.main_image_id),
                "visible": item.visible,
                "scopeOfWork": [{"id": str(group.id), "order": group.position, "title": group.title,
                                 "items": [{"id": str(child.id), "order": child.position, "text": child.text}
                                           for child in group.items.order_by("position")]}
                                for group in item.scope_groups.order_by("position")],
                "highlights": [{"id": str(child.id), "order": child.position, "text": child.text}
                               for child in item.highlights.order_by("position")],
                "gallery": [{"id": str(child.id), "order": child.position,
                             "mediaId": str(child.media_id), "altOverride": child.alt_override}
                            for child in item.gallery.order_by("position")]}
    return None
