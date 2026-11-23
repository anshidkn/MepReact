from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from content.lifecycle import promote_baseline


class Command(BaseCommand):
    help = "Explicitly publish the reviewed complete baseline as one immutable release."

    def add_arguments(self, parser):
        parser.add_argument("--actor", required=True, help="Active site-admin username that approved the parity review")
        parser.add_argument("--reviewed", action="store_true", help="Confirm the external content and media parity review completed")

    def handle(self, *args, **options):
        if not options["reviewed"]:
            raise CommandError("Baseline parity review must be explicitly confirmed.")
        actor = get_user_model().objects.filter(username=options["actor"], is_active=True, groups__name="site_admin").first()
        if actor is None:
            raise CommandError("An active site admin must be the promotion actor.")
        try:
            release = promote_baseline(actor)
        except (ValidationError, ValueError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(f"Published complete baseline release {release.id}")
