"""Import reviewed source defaults as drafts only; never publish or overwrite."""

import hashlib
import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from content.models import HeroSlide, Industry, OrderedSiteLink, Page, PageSection, Partner, SectionMedia, SeedLedger, SiteSettings, Testimonial
from content.baseline_mapper import mapping
from content.asset_catalog import load_catalog
from content.schema import REGISTRY
from media_library.models import MediaAsset
from projects.models import Project, ProjectGalleryItem, ProjectHighlight, ProjectScopeGroup, ProjectScopeItem
from services.models import Service, ServiceOffering


BASELINE_COMMIT = "f29d12c0993b3e86a699c07580329c7c61d13da6"
BASELINE_SHA = "0e85bd4da4e8c6ba87bcc77880f7eba6bf9f6177be2e2866154344aceb72f733"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical_bytes(path):
    # Git autocrlf may materialize frozen JSON with CRLF on Windows.
    return path.read_bytes().replace(b"\r\n", b"\n")


def verified_fixture(path):
    path = Path(path).resolve()
    manifest_path = path.parent / "manifest.v1.json"
    assets_path = path.parent / "assets.sha256.v1.json"
    if not path.is_file() or not manifest_path.is_file() or not assets_path.is_file():
        raise CommandError("Baseline fixture, manifest, and asset digest file are all required.")
    raw = canonical_bytes(path)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    listed = {entry["name"]: entry["sha256"] for entry in manifest["files"]}
    if sha(raw) != BASELINE_SHA or listed.get(path.name) != BASELINE_SHA:
        raise CommandError("Baseline fixture checksum does not match the frozen manifest.")
    assets_raw = canonical_bytes(assets_path)
    if sha(assets_raw) != listed.get(assets_path.name):
        raise CommandError("Asset digest checksum does not match the frozen manifest.")
    fixture, assets = json.loads(raw), json.loads(assets_raw)
    if fixture.get("schemaVersion") != "baseline-v1" or fixture.get("baselineCommit") != BASELINE_COMMIT or manifest.get("baselineCommit") != BASELINE_COMMIT:
        raise CommandError("Baseline version or source commit mismatch.")
    if len(fixture["pages"]) != 8 or sum(len(p["sections"]) for p in fixture["pages"]) != 44 or len(assets["assets"]) != 71:
        raise CommandError("Frozen fixture counts do not match.")
    asset_paths = {item["path"] for item in assets["assets"]}
    if len(asset_paths) != len(assets["assets"]) or len({p.lower() for p in asset_paths}) != len(asset_paths):
        raise CommandError("Duplicate or case-colliding asset paths.")
    def walk(value):
        if isinstance(value, dict):
            for item in value.values():
                yield from walk(item)
        elif isinstance(value, list):
            for item in value:
                yield from walk(item)
        elif isinstance(value, str) and value.startswith("src/assets/"):
            yield value
    missing = sorted(set(walk(fixture)) - asset_paths)
    if missing:
        raise CommandError("Image references missing from signed asset manifest: " + ", ".join(missing))
    return fixture, assets["assets"]


class Command(BaseCommand):
    help = "Seed frozen baseline draft records without publishing or overwriting edits."

    def add_arguments(self, parser):
        parser.add_argument("--fixture", required=True)

    def handle(self, *args, **options):
        fixture, assets = verified_fixture(options["fixture"])
        fixture_dir = Path(options["fixture"]).resolve().parent
        examples_dir = fixture_dir if (fixture_dir / "contact-form.section.json").is_file() else fixture_dir.parents[1] / "architecture" / "examples"
        try:
            form_examples = {
                "contact": json.loads((examples_dir / "contact-form.section.json").read_text(encoding="utf-8")),
                "careers": json.loads((examples_dir / "career-form.section.json").read_text(encoding="utf-8")),
            }
        except FileNotFoundError as exc:
            raise CommandError("Reviewed form-copy examples are required.") from exc
        self.created = 0
        with transaction.atomic():
            if connection.vendor == "postgresql":
                with connection.cursor() as cursor:
                    cursor.execute("SELECT pg_advisory_xact_lock(%s)", [1080189197])
            self.seed(fixture, assets, form_examples)
        self.stdout.write(f"Created {self.created} draft records. Baseline publication was not performed.")

    def once(self, key, payload, model, defaults):
        lookup = ({"source_path": defaults["source_path"], "sha256": defaults["sha256"]}
                  if model is MediaAsset and defaults.get("source_path") else
                  {"external_url": defaults["external_url"]} if model is MediaAsset else
                  {"source_key": key})
        if SeedLedger.objects.filter(source_key=key).exists():
            return model.objects.filter(**lookup).first(), False
        obj, created = model.objects.get_or_create(**lookup, defaults=defaults)
        SeedLedger.objects.create(
            fixture_version="baseline-v1", source_key=key,
            baseline_commit=BASELINE_COMMIT,
            source_hash=sha(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()),
        )
        self.created += int(created)
        return obj, created

    def seed(self, f, assets, form_examples):
        catalog = load_catalog(assets)
        alt_by_path = {
            "src/assets/amemcogray.svg": "AMEMCO Logo", "src/assets/amemcowhite.svg": "AMEMCO Logo",
            "src/assets/trusted_mep.png": "MEP Engineer", "src/assets/home_image_1.png": "Engineers working",
            "src/assets/home_image_2.png": "Construction crane", "src/assets/engineer.png": "MEP Engineer",
            "src/assets/about_image1.png": "MEP Engineers", "src/assets/about_image2.png": "MEP Engineer",
            "src/assets/about_image3.png": "Safety and Quality", "src/assets/projects_image1.png": "Project showcase 1",
            "src/assets/projects_image2.png": "Experienced professional at work", "src/assets/join_team.png": "Join our team",
            "src/assets/resume_section.png": "Join our team", "src/assets/send_us.jpg": "Contact us",
        }
        alt_by_path.update({item["image"]: " ".join(item["title"]) for item in f["home"]["industries"]})
        alt_by_path.update({item["image"]: item["name"] for item in f["home"]["testimonials"]})
        alt_by_path.update({item["image"]: item["title"] for item in f["services"]["cards"]})
        alt_by_path.update({item["image"]: item["title"] for item in f["projects"]["cards"]})
        by_path = {}
        for asset in assets:
            path = asset["path"]
            key = "media:" + path + ":" + asset["sha256"]
            obj, _ = self.once(key, asset, MediaAsset, {
                "kind": "public_logo" if "logo" in path.lower() else "public_image",
                "source_path": path, "sha256": asset["sha256"], "provider": "bundled",
                "provider_key": path, "original_filename": Path(path).name,
                "mime": catalog[path]["mime"],
                "bytes": asset["bytes"], "width": catalog[path]["width"], "height": catalog[path]["height"],
                "alt": alt_by_path.get(path, ""), "state": "ready",
            })
            if obj:
                by_path[path] = obj

        def media(value):
            if not value:
                return None
            if value in by_path:
                return by_path[value]
            if isinstance(value, str) and value.startswith("src/assets/"):
                raise CommandError("Seeded media reference is missing or retired: " + value)
            if isinstance(value, str) and value.startswith("https://"):
                key = "media:external:" + sha(value.encode())
                obj, _ = self.once(key, value, MediaAsset, {
                    "kind": "public_image", "provider": "external_url", "external_url": value,
                    "original_filename": value.split("/")[-1].split("?")[0][:255],
                    "mime": "image/jpeg", "alt": alt_by_path.get(value, ""), "state": "ready",
                })
                return obj
            raise CommandError("Unresolved image reference: " + str(value))

        footer = f["shared"]["footer"]
        rendered = footer["renderedContact"]
        # These values are the currently rendered footer, including the disputed phone.
        site, created = self.once("site:default", footer, SiteSettings, {
            "key": "site", "display_name": "Al Masaya Electro Mechanical Company",
            "display_name_lines": ["Al Masaya Electro", "Mechanical Company"],
            "address": rendered["address"], "phone": rendered["phone"],
            "email": rendered["email"], "website": rendered["website"],
            "footer_description": "Delivering high-quality MEP engineering solutions with a focus on safety, efficiency, and long-term performance.",
            "copyright_template": "© {year} AMEMCO – Al Masaya Electro Mechanical Company. All rights reserved.",
            "footer_headings": {"quickLinksHeading": "Quick Links", "serviceLinksHeading": "Our Services", "companyHeading": "Company", "socialHeading": "Follow us on"},
            "logo_light": media("src/assets/amemcowhite.svg"), "logo_dark": media("src/assets/amemcogray.svg"),
        })
        # Owner-approved footer configuration (footer regression review): the
        # frozen baseline captured the pre-correction footer, whose Quick Links
        # included "Request a Quote" (/quote) and whose service links pointed at
        # /services#anchor destinations. The approved configuration keeps the
        # six canonical service routes, preserves all eight approved service
        # names, and leaves BMS & Automation and Testing & Commissioning
        # without an invented destination pending content-owner approval.
        approved_quick_links = [link for link in footer["quickLinks"] if link["path"] != "/quote"]
        approved_service_links = [
            {"name": "Electrical Engineering", "path": "/services/electrical"},
            {"name": "HVAC / Mechanical", "path": "/services/mechanical"},
            {"name": "Plumbing & Drainage", "path": "/services/plumbing"},
            {"name": "Fire Fighting Systems", "path": "/services/fire-fighting"},
            {"name": "Low-Current Systems (ELV)", "path": "/services/low-current"},
            {"name": "BMS & Automation", "path": None},
            {"name": "Annual Maintenance", "path": "/services/amc"},
            {"name": "Testing & Commissioning", "path": None},
        ]
        for group, links in (("footer_quick", approved_quick_links), ("footer_service", approved_service_links)):
            for pos, link in enumerate(links):
                self.once(f"site:{group}:{pos}", link, OrderedSiteLink, {"site": site, "group": group, "label": link["name"], "path": link["path"], "position": pos, "legacy_destination_review": not link["path"]})

        nav = [("Home", "/"), ("About Us", "/about"), ("Services", None),
               ("Projects", "/projects"), ("Careers", "/careers"), ("Contact Us", "/contact")]
        for pos, (label, path) in enumerate(nav):
            parent, _ = self.once(f"site:navigation:{pos}", {"label": label, "path": path}, OrderedSiteLink,
                                  {"site": site, "group": "navigation", "label": label, "path": path, "position": pos})
            if label == "Services":
                service_links = [("Mechanical (HVAC)", "/services/mechanical"), ("Electrical Engineering", "/services/electrical"),
                                 ("Plumbing & Drainage", "/services/plumbing"), ("Fire Fighting & Fire Alarm", "/services/fire-fighting"),
                                 ("Low-Current (ELV)", "/services/low-current"), ("AMC & Facility Maintenance", "/services/amc")]
                for child_pos, (child_label, child_path) in enumerate(service_links):
                    self.once(f"site:navigation:services:{child_pos}", {"label": child_label, "path": child_path}, OrderedSiteLink,
                              {"site": site, "group": "navigation", "parent": parent, "label": child_label, "path": child_path, "position": child_pos})
        for pos, (label, url, icon_path) in enumerate((("Facebook", "https://facebook.com", "src/assets/facebook.svg"),
                                                       ("Instagram", "https://instagram.com", "src/assets/instagram.svg"),
                                                       ("LinkedIn", "https://linkedin.com", "src/assets/linkedin.svg"))):
            self.once(f"site:social:{pos}", {"label": label, "url": url}, OrderedSiteLink,
                      {"site": site, "group": "social", "label": label, "url": url,
                       "icon": media(icon_path), "position": pos})

        for page in f["pages"]:
            self.once("page:" + page["key"], page, Page, {"key": page["key"], "title": page["key"].replace("_", " ").title()})

        home = f["home"]
        for item in home["heroSlides"]:
            self.once(f"hero:{item['order']}", item, HeroSlide, {"position": item["order"], "image": media(item["image"])})
        for item in home["partners"]:
            self.once("partner:" + item["logo"], item, Partner, {"position": item["order"], "logo": media(item["logo"])})
        for pos, item in enumerate(home["industries"]):
            self.once(f"industry:{pos}", item, Industry, {"position": pos, "title_lines": item["title"], "image": media(item["image"])})
        for pos, item in enumerate(home["testimonials"]):
            self.once(f"testimonial:{pos}", item, Testimonial, {"position": pos, "quote": item["text"], "display_name": item["name"], "attribution": item["role"], "portrait": media(item["image"]), "claim_review": True})

        for pos, card in enumerate(f["services"]["cards"]):
            slug = card["id"]
            detail = f["services"]["details"][slug]
            obj, created = self.once("service:" + slug, {"card": card, "detail": detail}, Service, {
                "slug": slug, "position": pos, "category": detail["category"],
                "card_title": card["title"], "card_description": card["description"], "card_image": media(card["image"]),
                "breadcrumb": detail["breadcrumb"], "detail_title": detail["title"],
                "title_highlight": detail["titleHighlight"], "detail_description": detail["description"],
                "services_title": detail["servicesTitle"], "detail_image": media(detail["image"]),
            })
            if created:
                for i, text in enumerate(detail["services"]):
                    ServiceOffering.objects.create(service=obj, position=i, text=text)

        cards = {card["id"]: card for card in f["projects"]["cards"]}
        for pos, (slug, detail) in enumerate(f["projects"]["details"].items()):
            card = cards[detail["id"]]
            obj, created = self.once("project:" + slug, {"card": card, "detail": detail}, Project, {
                "slug": slug, "position": pos, "tag": detail["tag"],
                "card_title": card["title"], "card_description": card["description"], "card_image": media(card["image"]),
                "detail_title": detail["title"], "subtitle": detail["subtitle"], "description": detail["description"],
                "detailed_description": detail["detailedDescription"], "main_image": media(detail["mainImage"]),
                "content_review": True,
            })
            if created:
                for i, group in enumerate(detail["scopeOfWork"]):
                    scope = ProjectScopeGroup.objects.create(project=obj, title=group["title"], position=i)
                    for j, text in enumerate(group["items"]):
                        ProjectScopeItem.objects.create(group=scope, text=text, position=j)
                for i, text in enumerate(detail["highlights"]):
                    ProjectHighlight.objects.create(project=obj, text=text, position=i)
                for i, image in enumerate(detail["gallery"]):
                    ProjectGalleryItem.objects.create(project=obj, media=media(image), position=i)

        for page_data in f["pages"]:
            page = Page.objects.get(key=page_data["key"])
            for section_data in page_data["sections"]:
                content, slots, refs = mapping(page.key, section_data, form_examples)
                source_key = f"page:{page.key}:section:{section_data['key']}"
                section, created = self.once(source_key, section_data, PageSection, {
                    "page": page, "key": section_data["key"], "type": REGISTRY[page.key][section_data["key"]][0],
                    "position": section_data["order"], "content_json": content, "record_refs": refs,
                })
                if created:
                    for slot, path in slots.items():
                        SectionMedia.objects.create(section=section, slot=slot, media=media(path))
