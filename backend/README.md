# MEP backend

The API uses PostgreSQL outside explicit tests. Copy `.env.example` to `.env` for local Docker only, and replace its example secret before starting. The admin image build depends on the Frontend Agent's `admin.html`, `src/adminMain.jsx`, and `build:admin` script.

Current scope: the schema, draft-only seed, session/CSRF, contact receipts, protected reviewer reads, release-pinned public read transport, and local public image upload are implemented. The source fixture is not yet a typed section payload: the 44 PageSections, initial baseline promotion, admin draft/publish/revision workflows, staff invitations, Cloudinary/R2 adapters, private resume scan/download, and production form intake remain unavailable. The public read API returns 503 until an approved complete release exists. Do not switch the live website to this backend yet.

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
