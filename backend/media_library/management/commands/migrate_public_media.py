"""Reviewed, repeatable baseline original upload to nonproduction Cloudinary."""

import hashlib
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import AuditEvent
from content.asset_catalog import load_catalog
from content.management.commands.seed_defaults import verified_fixture
from media_library.models import MediaAsset
from media_library.storage import CloudinaryAdapter, MediaDeliveryError, bundled_source, cloudinary_url, inspect_image


class Command(BaseCommand):
    help = "Validate and migrate the 71 frozen bundled originals to durable public media. Dry-run by default."

    def add_arguments(self, parser):
        parser.add_argument("--fixture", required=True)
        parser.add_argument("--actor", required=True)
        parser.add_argument("--apply", action="store_true")
        parser.add_argument("--approved-nonproduction", action="store_true")

    def handle(self, *args, **options):
        from django.conf import settings

        if settings.ENVIRONMENT == "production":
            raise CommandError("Production media migration is not authorized.")
        if options["apply"] and not options["approved_nonproduction"]:
            raise CommandError("Apply requires explicit approved nonproduction storage confirmation.")
        actor = get_user_model().objects.filter(username=options["actor"], is_active=True, groups__name="site_admin").first()
        if actor is None:
            raise CommandError("An active site admin must own the migration audit trail.")
        _, assets = verified_fixture(options["fixture"])
        catalog = load_catalog(assets)
        expected = {row["path"]: row for row in assets}
        baseline_rows = list(MediaAsset.objects.filter(source_path__in=expected))
        records = {record.source_path: record for record in baseline_rows}
        if len(expected) != 71 or len(baseline_rows) != 71 or set(records) != set(expected):
            raise CommandError("The 71 baseline media records are incomplete.")
        pending = []
        for path, source in expected.items():
            record = records[path]
            if record.sha256 != source["sha256"] or record.original_filename != Path(path).name or record.bytes != source["bytes"] or (record.width, record.height) != (catalog[path]["width"], catalog[path]["height"]):
                raise CommandError("Baseline provenance differs: " + path)
            if record.provider == "cloudinary":
                try:
                    cloudinary_url(record)
                except MediaDeliveryError as exc:
                    raise CommandError(f"Incomplete durable mapping: {path}") from exc
                continue
            if record.provider != "bundled":
                raise CommandError("Unexpected baseline media provider: " + path)
            try:
                raw = bundled_source(record).read_bytes()
                if path.endswith(".svg") and hashlib.sha256(raw).hexdigest() != record.sha256:
                    # Git's canonical LF bytes are the frozen manifest source; Windows may check out CRLF.
                    raw = raw.replace(b"\r\n", b"\n")
                inspected = inspect_image(raw, allow_svg=True)
            except (OSError, MediaDeliveryError) as exc:
                raise CommandError(f"Original is unavailable or invalid: {path}: {exc}") from exc
            if inspected.sha256 != record.sha256 or inspected.size != record.bytes or (inspected.width, inspected.height) != (record.width, record.height) or inspected.mime != catalog[path]["mime"]:
                raise CommandError("Original bytes or dimensions differ: " + path)
            public_id = "mep/baseline-v1/" + hashlib.sha256(path.encode()).hexdigest()[:20] + "/" + Path(path).stem
            pending.append((record.id, path, raw, inspected, public_id))
        if not options["apply"]:
            self.stdout.write(f"DRY RUN: {len(pending)} originals ready; {71 - len(pending)} durable mappings already present. No upload or database write.")
            return
        if settings.PUBLIC_MEDIA_DRIVER != "cloudinary":
            raise CommandError("PUBLIC_MEDIA_DRIVER must be cloudinary for migration.")
        try:
            adapter = CloudinaryAdapter()
            uploaded = [(item_id, path, inspected, adapter.upload(raw, Path(path).name, public_id, inspected))
                        for item_id, path, raw, inspected, public_id in pending]
        except MediaDeliveryError as exc:
            raise CommandError(f"Upload failed; database mappings were not changed: {exc}") from exc
        with transaction.atomic():
            locked = {record.id: record for record in MediaAsset.objects.select_for_update().filter(pk__in=[item[0] for item in uploaded])}
            if len(locked) != len(uploaded) or any(locked[item_id].provider != "bundled" for item_id, _, _, _ in uploaded):
                raise CommandError("Media changed during upload; database mappings were not changed.")
            for item_id, path, inspected, result in uploaded:
                record = locked[item_id]
                record.provider = "cloudinary"
                record.provider_key = result["public_id"]
                record.external_url = result["secure_url"]
                record.mime = inspected.mime
                record.full_clean()
                record.save(update_fields=["provider", "provider_key", "external_url", "mime"])
                AuditEvent.objects.create(actor=actor, action="baseline_media_migrate", target_type="media", target_key=str(record.id), metadata={"sourcePath": path})
        self.stdout.write(f"Migrated {len(uploaded)} originals; {71 - len(uploaded)} already durable. Original files and content associations were unchanged.")
