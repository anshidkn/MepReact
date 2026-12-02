import json
from pathlib import Path

from django.core.management.base import BaseCommand

from content.asset_catalog import CATALOG_PATH, generate_catalog
from content.management.commands.seed_defaults import verified_fixture


class Command(BaseCommand):
    help = "Regenerate checked baseline asset dimensions and MIME from the frozen source files."

    def add_arguments(self, parser):
        parser.add_argument("--fixture", required=True)
        parser.add_argument("--check", action="store_true", help="Verify tracked originals and metadata without rewriting the catalog")

    def handle(self, *args, **options):
        _, assets = verified_fixture(options["fixture"])
        repo_root = Path(__file__).resolve().parents[4]
        catalog = generate_catalog(repo_root, assets)
        if options["check"]:
            if catalog != json.loads(CATALOG_PATH.read_text(encoding="utf-8")):
                raise CommandError("Bundled asset metadata differs from the checked catalog.")
            self.stdout.write(f"Verified {len(catalog['assets'])} bundled originals.")
            return
        CATALOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        CATALOG_PATH.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        self.stdout.write(f"Verified {len(catalog['assets'])} asset dimensions.")
