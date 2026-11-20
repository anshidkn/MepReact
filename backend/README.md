# MEP backend

The API uses PostgreSQL outside explicit tests. Copy `.env.example` to `.env` for local Docker only, and replace its example secret before starting. The admin image build depends on the Frontend Agent's `admin.html`, `src/adminMain.jsx`, and `build:admin` script.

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
