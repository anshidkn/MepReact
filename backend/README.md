# MEP backend

## Render Free native staging with Neon

Create a Python web service on the Free instance type. Leave Root Directory empty so the build can access `frontend/`, `backend/`, and `docs/` from the repository root. Use the reviewed staging branch, Auto-Deploy Off and health path `/healthz`. The build checks all 71 original media checksums against `frontend/src/assets/`, runs the admin build in `frontend/`, and copies its output into the Django template and static directories before `collectstatic`. Django serves the branded CMS at `/manage/` with assets at `/static/admin/assets/`. [Render native runtimes](https://render.com/docs/native-runtimes)

| Setting | Value |
| --- | --- |
| Build Command | `bash backend/render-build.sh` |
| `PYTHON_VERSION` | `3.14.7`, the interpreter version used for local staging verification |
| Start Command | `gunicorn --chdir backend config.wsgi:application --bind 0.0.0.0:$PORT --workers 1 --threads 4 --env MEP_WSGI_WORKERS=1 --no-control-socket --access-logfile -` |
| `MEP_ENVIRONMENT` / `DJANGO_DEBUG` | `staging` / `false` |
| `DJANGO_SECRET_KEY` | Stable random secret of at least 50 characters, stored only in secret settings |
| `DATABASE_URL` | Secret pooled connection URI for the isolated Neon Free staging branch, including its TLS parameters |
| `DJANGO_ALLOWED_HOSTS` | Exact backend hostname |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | `https://<backend-host>` |
| `DJANGO_CORS_ALLOWED_ORIGINS` | `https://<public-static-host>` |
| `DJANGO_TRUST_PROXY_HEADER` | `true` behind Render HTTPS ingress |
| `VITE_PUBLIC_SITE_URL` | `https://<public-static-host>/` at admin build time |
| `PUBLIC_MEDIA_DRIVER` / `PRIVATE_MEDIA_DRIVER` | `bundled` / `disabled` |
| `CONTACT_SUBMISSIONS_ENABLED` / `CONTACT_QA_ENABLED` / `CAREER_SUBMISSIONS_ENABLED` | `false` / `false` / `false` |

The separate public static build uses `VITE_API_BASE_URL=https://<backend-host>/api/v1`. Staff log in on the backend origin. Public requests omit credentials. Staging allows cross-origin reads from the configured public origin. The existing image library is part of the deployed commit, so a restart or rebuild recreates it. Editors can select existing media. New uploads return HTTP 503 before an upload record or file is saved. Contact and career intake return HTTP 503 in the default staging configuration. This profile needs no Cloudinary, R2, Redis or Celery.

Staging uses HTTPS redirects and Secure cookies. `manage.py check --deploy` reports W004 because the staging policy reserves HSTS for production. The native build and start commands leave database migrations, seed and publication to the operator.

### Initial staging data

Use an operator workstation with the same reviewed checkout and `backend/requirements.lock` installed. Set the staging configuration above in the operator environment, using the **direct** TLS URI of the same Neon staging branch for `DATABASE_URL`. The app uses the pooled URI at runtime. Render Free lacks shell access and one-off jobs. Migrations and publication are explicit operator actions. [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) · [Render Free limitations](https://render.com/docs/free)

Run from the repository root after checking the target branch and database.

```sh
python backend/manage.py migrate --plan
python backend/manage.py migrate --noinput
python backend/manage.py seed_defaults --fixture docs/content/fixtures/baseline-content.v1.json
python backend/manage.py verify_baseline --fixture docs/content/fixtures/baseline-content.v1.json
```

For the initial CMS operator, start `python backend/manage.py shell` on the operator workstation. Create a named account with the CMS `site_admin` role. Enter the password at the hidden prompt.

```python
from getpass import getpass
from django.contrib.auth.models import Group, User
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
operator = User(username=input("CMS operator username: ").strip())
operator.full_clean(exclude=["password"])
password = getpass("CMS operator password: ")
validate_password(password, operator)
operator.set_password(password)
del password
with transaction.atomic():
    operator.save()
    operator.groups.add(Group.objects.get(name="site_admin"))
```

After reviewing the staging content and media, publish explicitly using `python backend/manage.py promote_baseline --reviewed --actor <cms-operator>`. An existing active release should be managed via CMS publication and revision history.

Enable `CONTACT_SUBMISSIONS_ENABLED=true` in staging only after the owner reviews privacy, throttling and retention for intake. Contact receipts and idempotency records live in PostgreSQL, and reviewers read them through the CMS. A 201 receipt confirms persistence. Email notifications are outside this profile. Verify the same synthetic receipt and image after a hosted restart. Check rate limiting from two independent networks before wider intake because Render may present shared proxy addresses to the limiter. The current limiter uses the direct peer address. Contact retention is 30 days. Run `python backend/manage.py purge_expired_submissions --dry-run` to inspect due counts and the same command without `--dry-run` to apply approved retention from the operator workstation.

### Staging contact verification

After separate hosted approval, the staging operator can set `CONTACT_QA_ENABLED=true` while keeping `CONTACT_SUBMISSIONS_ENABLED=false`. Startup rejects other deployment profiles and simultaneous public intake. A site admin with a same-origin Django session and CSRF token can then POST JSON to `/api/v1/admin/submissions/contact/verify`. Use one UUID per run, retain it through the two-network and restart checks, and send an `Idempotency-Key` for each distinct submission. The minimal body is `{"runId":"<uuid>","variant":"initial"}`. Use `"edited"` to exercise a changed-body conflict with the same key. Omit the optional honeypot and challenge fields on successful requests.

The server generates the contact fields and a reserved `example.invalid` address. The 8 KiB request cap applies to verification. New receipts appear in the existing reviewer inbox. The audit ledger records their IDs and operator. The verification limiter uses the same direct peer identity and five-per-hour rule as contact, with a separate namespace for each QA run. Keep the run ID fixed across both clients when evaluating ingress. An unreadable proxy boundary blocks a public launch. This path performs no external challenge verification.

Close the verification flag after testing. From the approved operator environment for the same closed staging database, inspect `python backend/manage.py purge_contact_qa --run-id <uuid>`. Repeat with `--apply` to atomically close that run and remove its recorded, fixture-matched receipts, synthetic idempotency rows and run-specific rate buckets. A marker mismatch aborts cleanup. The audit trail remains, and the closed run rejects new submissions.

## Local development and Docker

The API uses PostgreSQL outside explicit tests. Copy `.env.example` to `.env` for local Docker only, and replace its example secret before starting. The admin image build depends on the Frontend Agent's `admin.html`, `src/adminMain.jsx`, and `build:admin` script.

Current scope: the draft-only seed maps all 44 fixed page sections and 71 checked bundled asset paths. It also seeds the site, navigation, footer, social links, six services, six projects, and four ordered collections. Staff CMS endpoints cover site, pages, sections, services, projects, and collections with draft ETags, preview, publication, revisions, and restore. Public reads use immutable release maps and return 503 until an explicitly reviewed first promotion. The reviewed form-copy examples are editable display copy; form validation remains fixed in code. The release command is `python manage.py promote_baseline --reviewed --actor <active-site-admin-login>` after manual parity review. It never runs on web startup.

Local development and the native staging profile serve bundled originals at `/media/bundled/<id>`. Files are under `frontend/src/assets/` in the checkout. Persisted source paths keep their `src/assets/` prefix. Local Compose mounts `../frontend/src/assets` read-only at `/app/source-assets` for this preview. The Docker build uses the approved branding assets in the admin bundle and excludes the full original library from the runtime image. Staging and production publication rejects incomplete media. Once a baseline record is migrated, old release-pinned URLs resolve to the same media ID's durable Cloudinary URL. Docker/PostgreSQL, real Cloudinary upload and delivery, and full 18-route rendered parity remain integration gates. Staff invitations, private R2 resume scan/download, and production form intake remain unavailable. Do not switch the live website to this backend yet.

For an approved **nonproduction** Cloudinary environment, set `PUBLIC_MEDIA_DRIVER=cloudinary` and server-only `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. After the draft seed, use `python manage.py migrate_public_media --fixture fixtures/baseline-content.v1.json --actor <active-site-admin-login>` for read-only preflight. The same command with `--apply --approved-nonproduction` uploads the 71 verified originals using stable public IDs and no overwrite, then changes all database mappings in one transaction. It preserves media IDs, source paths, manifest checksums, filenames, dimensions, section associations and gallery order. Repeat runs skip migrated records. A failed upload leaves database mappings unchanged; any completed remote uploads from that attempt can be reused on retry. No originals are deleted. Production execution is rejected by the command.

The source library must be mounted read-only for the separate migration job; it is never baked into the runtime image. The checked asset catalog records actual MIME types, including a `.jpg` source whose bytes are PNG. SVG line endings are normalized only in the uploaded bytes to match the frozen Git manifest; the checked-out originals are untouched. Cloudinary response metadata and signatures are validated, but real remote delivery still needs a nonproduction account test and visual crop review before cutover.

Before first promotion, run `python manage.py verify_baseline --fixture fixtures/baseline-content.v1.json`. The checked [field provenance](fixtures/baseline-provenance.v1.json) covers 522 semantic field leaves and 48 media slots across the 44 sections. The verifier fails when a section, order, mapped value, media association, or reference differs from the frozen extraction.

Local Python checks run from `backend/` with `MEP_ENVIRONMENT=test`: `python manage.py check`, `python manage.py makemigrations --check --dry-run`, and `python manage.py test`. The tests use only synthetic contact/resume metadata. Install from `requirements.lock` in an isolated virtual environment. Local development defaults and `backend/.env.example` disable contact, contact QA, and career intake.

From the repository root, after that artifact exists:

```powershell
docker compose -f backend/compose.yaml build
docker compose -f backend/compose.yaml up -d db
docker compose -f backend/compose.yaml run --rm api python manage.py check
docker compose -f backend/compose.yaml run --rm api python manage.py migrate --plan
docker compose -f backend/compose.yaml run --rm api python manage.py migrate --noinput
docker compose -f backend/compose.yaml run --rm api python manage.py seed_defaults --fixture fixtures/baseline-content.v1.json
docker compose -f backend/compose.yaml up -d api
```

Migrations, seeding, and baseline publication are separate operator actions. Nothing runs them on web startup. Production migration requires a controlled runner and a direct database URL. Back up with `pg_dump --format=custom` to encrypted off-host storage; test restoration to a disposable database with `pg_restore` before release. Never use the local Compose volume as a backup.

For a Docker host other than Render, build with repository root context and `backend/Dockerfile`, set the documented environment, supply a managed PostgreSQL database and durable public/private media drivers, run migrations separately, and expose the container on port 8000 behind an HTTPS proxy. For the Render Free staging service, use the native build below.

Deployment settings require explicit `DJANGO_ALLOWED_HOSTS`, HTTPS `DJANGO_CSRF_TRUSTED_ORIGINS`, a strong secret, and exact public `DJANGO_CORS_ALLOWED_ORIGINS`. Set `DJANGO_TRUST_PROXY_HEADER=true` only when the service is reachable solely through a trusted HTTPS-terminating proxy that sets `X-Forwarded-Proto`. The native staging profile can explicitly enable database-backed contact intake. Career submissions remain disabled.
