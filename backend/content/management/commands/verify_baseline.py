"""Read-only verification of the draft baseline against the frozen extraction."""

import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from content.baseline_mapper import mapping
from content.management.commands.seed_defaults import verified_fixture
from content.models import PageSection
from media_library.models import MediaAsset


class Command(BaseCommand):
    help = "Compare all 44 seeded draft sections with the immutable baseline and print field provenance."

    def add_arguments(self, parser):
        parser.add_argument("--fixture", required=True)
        parser.add_argument("--report", help="Optional JSON report path")

    def handle(self, *args, **options):
        fixture, assets = verified_fixture(options["fixture"])
        fixture_dir = Path(options["fixture"]).resolve().parent
        examples_dir = fixture_dir if (fixture_dir / "contact-form.section.json").exists() else fixture_dir.parents[1] / "architecture" / "examples"
        forms = {"contact": json.loads((examples_dir / "contact-form.section.json").read_text(encoding="utf-8")),
                 "careers": json.loads((examples_dir / "career-form.section.json").read_text(encoding="utf-8"))}
        by_path = {item["path"]: item["sha256"] for item in assets}
        report = {"baselineCommit": fixture["baselineCommit"], "sections": []}
        for page in fixture["pages"]:
            for source in page["sections"]:
                key = f"{page['key']}.{source['key']}"
                section = PageSection.objects.filter(page__key=page["key"], key=source["key"]).first()
                if section is None:
                    raise CommandError("Missing section: " + key)
                content, slots, refs = mapping(page["key"], source, forms)
                actual_slots = {item.slot: item.media.source_path for item in section.media_slots.select_related("media")}
                if section.position != source["order"] or section.content_json != content or section.record_refs != refs or actual_slots != slots:
                    raise CommandError("Baseline differs from draft: " + key)
                def provenance(value, path=""):
                    if isinstance(value, dict) and {"id", "url", "alt", "width", "height", "focalPoint"}.issubset(value):
                        media = MediaAsset.objects.get(pk=value["id"])
                        return {path: {"path": media.source_path, "sha256": media.sha256} if media.source_path else {"externalUrl": media.external_url}}
                    if isinstance(value, dict):
                        result = {}
                        for field, item in value.items():
                            result.update(provenance(item, f"{path}.{field}" if path else field))
                        return result
                    if isinstance(value, list):
                        result = {}
                        for index, item in enumerate(value):
                            result.update(provenance(item, f"{path}[{index}]"))
                        return result
                    if path.startswith("formCopy"):
                        example = "contact-form.section.json" if page["key"] == "contact" else "career-form.section.json"
                        return {path: f"docs/architecture/examples/{example}"}
                    if path.endswith(".id"):
                        return {path: "generated:stable-id"}
                    line = next((item["line"] for item in source["text"]
                                 if item.get("line") and str(item.get("display", item.get("value", ""))).strip() == str(value).strip()), source["sourceLine"])
                    return {path: f"{source['source']}:{line}"}
                report["sections"].append({"key": key, "order": source["order"],
                                           "fields": provenance(content),
                                           "media": {name: {"path": path, "sha256": by_path[path]} for name, path in slots.items()},
                                           "recordRefs": list(refs)})
        if len(report["sections"]) != 44:
            raise CommandError("Expected exactly 44 sections.")
        if options["report"]:
            Path(options["report"]).write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        self.stdout.write("PASS: 44 draft sections match frozen semantic mapping, order, media paths and references.")
