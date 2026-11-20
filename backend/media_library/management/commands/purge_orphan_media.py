import re
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from media_library.models import MediaAsset


OBJECT_NAME = re.compile(r"^[0-9a-f]{32}\.(?:png|jpg|webp)$")


class Command(BaseCommand):
    help = "Remove unreferenced local development image objects; never operates on cloud storage."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, *args, **options):
        if settings.ENVIRONMENT not in ("local", "test") or settings.PUBLIC_MEDIA_DRIVER != "local":
            raise CommandError("Local media cleanup is unavailable in this environment.")
        root = Path(settings.PUBLIC_MEDIA_ROOT).resolve()
        if not root.is_dir():
            self.stdout.write("0 orphan image objects")
            return
        count = 0
        for target in root.iterdir():
            if not target.is_file() or not OBJECT_NAME.fullmatch(target.name):
                continue
            if MediaAsset.objects.filter(provider="local", provider_key=target.name).exists():
                continue
            count += 1
            if not options["dry_run"]:
                target.unlink()
        self.stdout.write(f"{count} orphan image objects")
