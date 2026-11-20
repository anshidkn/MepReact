# MEP backend

The API uses PostgreSQL outside explicit tests. Copy `.env.example` to `.env` for local Docker only, and replace its example secret before starting. The admin image build depends on the Frontend Agent's `admin.html`, `src/adminMain.jsx`, and `build:admin` script.

Current scope: the draft-only seed maps all 44 fixed page sections and 71 checked bundled asset paths. It also seeds the site, navigation, footer, social links, six services, six projects, and four ordered collections. Staff CMS endpoints cover site, pages, sections, services, projects, and collections with draft ETags, preview, publication, revisions, and restore. Public reads use immutable release maps and return 503 until an explicitly reviewed first promotion. The reviewed form-copy examples are editable display copy; form validation remains fixed in code. The release command is `python manage.py promote_baseline --reviewed --actor <active-site-admin-login>` after manual parity review. It never runs on web startup.

Bundled originals are served by `/media/bundled/<id>` only in local/test. Staging and production publication rejects them until each has a reviewed durable public URL association. Docker/PostgreSQL and full 18-route rendered parity remain integration gates. Staff invitations, Cloudinary/R2 adapters, private resume scan/download, and production form intake remain unavailable. Do not switch the live website to this backend yet.

Before first promotion, run `python manage.py verify_baseline --fixture fixtures/baseline-content.v1.json`. The checked [field provenance](fixtures/baseline-provenance.v1.json) covers 522 semantic field leaves and 48 media slots across the 44 sections. The verifier fails when a section, order, mapped value, media association, or reference differs from the frozen extraction.

Local Python checks run from `backend/` with `MEP_ENVIRONMENT=test`: `python manage.py check`, `python manage.py makemigrations --check --dry-run`, and `python manage.py test`. The tests use only synthetic contact/resume metadata. Install from `requirements.lock` in an isolated virtual environment.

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

For a Docker host other than Render, build with repository root context and `backend/Dockerfile`, set the documented environment, supply a managed PostgreSQL database and durable public/private media drivers, run migrations separately, and expose the container on port 8000 behind an HTTPS proxy. On Render, choose Docker and set the Dockerfile path to `backend/Dockerfile` with root context; disable Auto-Deploy and keep career intake disabled pending storage/scanner approval.

Deployment settings require explicit `DJANGO_ALLOWED_HOSTS`, HTTPS `DJANGO_CSRF_TRUSTED_ORIGINS`, a strong secret, and exact public `DJANGO_CORS_ALLOWED_ORIGINS`. Set `DJANGO_TRUST_PROXY_HEADER=true` only when the service is reachable solely through a trusted HTTPS-terminating proxy that sets `X-Forwarded-Proto`. Contact and career intake cannot be enabled in staging/production in this implementation.
