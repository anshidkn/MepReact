# Frozen Docker context and Compose contract

Status: **contract revision v1.0.1** for Backend Agent. `backend/Dockerfile`, Dockerfile-specific ignore and Compose now exist only in Backend commit `01f78b8`; the Docker CLI is unavailable in this environment, so actual image/Compose startup is **NOT VERIFIED**. [Docker context rules](https://docs.docker.com/build/concepts/context/), [Compose build paths](https://docs.docker.com/reference/compose-file/build/).

## Build context and ignore location

Run from repository root: `docker build -f backend/Dockerfile -t mep-api:local .`. The final `.` is the **repository root** build context because the Node stage needs root `package.json`, lockfile, `vite.config.js`, `frontend/admin.html`, `frontend/src/adminMain.jsx`, admin/shared source, and approved logo assets. A `backend/.dockerignore` would **not** control that context. Use `backend/Dockerfile.dockerignore` beside the Dockerfile; Docker gives this file precedence over any root `.dockerignore` for that Dockerfile. Do not also create a conflicting root ignore without Lead review.

With the frontend relocation, `admin.html` and `vite.config.js` now live under `frontend/`. The effective `backend/Dockerfile.dockerignore` must still exclude `dist`, `dist-pages`, `dist-admin`, and all generated outputs from the image, while keeping the source library accessible for public builds but not shipped in the backend image.

Required effective `backend/Dockerfile.dockerignore` patterns after the Backend Agent's correction (the existing file is missing the `dev-media` and logo-variant rules):

```dockerignore
.git
**/node_modules
**.venv
**/__pycache__
**.pytest_cache
**.env
**.env.*
!backend/.env.example
**/uploads
backend/dev-media
**/private
**/media
**/screenshots
**/*.sqlite3
**/*.db
**/*.dump
**/*.pgdump
**/*.pem
**/*.key
**/*.zip
dist
dist-pages
dist-admin
mep-browser-audit
src/assets/*
!src/assets/amemcogray.svg
!src/assets/amemcowhite.svg
!src/assets/variants/
!src/assets/variants/amemcogray-156.webp
frontend/public
```

The real admin import in Frontend `2631a9f` is `src/assets/variants/amemcogray-156.webp`; the existing Backend `01f78b8` ignore excludes it via `src/assets/*`, so **Backend must add the two variant exceptions and `backend/dev-media` exclusion above before Docker build**. The existing SVG exceptions may remain but are not needed by this current import. Frontend must notify Backend/Lead before importing another public asset into admin. The 71-asset source library stays in Git and public builds but is not shipped in the backend image. No secret, applicant upload, local DB file, audit screenshot, review ZIP, or generated build belongs in the context or image. Dockerfile explicitly copies `docs/content/fixtures/baseline-content.v1.json`, `assets.sha256.v1.json`, and `manifest.v1.json` to `/app/backend/fixtures/`; `WORKDIR` is `/app/backend`. Uploaded original media is migrated by a controlled separate job, not embedded in the API image. Validate effective context with a Docker build after CLI is available; ignore rules are not a substitute for secret scanning.

## Compose path and persistent development data

`backend/compose.yaml` is located under `backend/`; relative `build.context: ..` resolves to repository root, and `dockerfile: backend/Dockerfile` is interpreted relative to that context:

```yaml
services:
  api:
    build:
      context: ..
      dockerfile: backend/Dockerfile
    depends_on:
      db:
        condition: service_healthy
    env_file:
      - .env
    volumes:
      - ./dev-media:/app/dev-media
  db:
    image: postgres:16-alpine
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
      interval: 5s
      timeout: 3s
      retries: 10
    volumes:
      - mep_pgdata:/var/lib/postgresql/data
volumes:
  mep_pgdata:
```

The Backend Agent's Compose file has these build and volume paths, plus environment/ports/health checks; Windows path resolution and startup remain unverified without Docker CLI. `./dev-media` is relative to the Compose file's directory and is development-only; it must be ignored by Git and Docker. The named Postgres volume persists across ordinary container recreation. Do not use the volume in Render or treat it as a backup.

Exact explicit local commands after Backend implements service `api`, from repository root:

```powershell
docker compose -f backend/compose.yaml build
docker compose -f backend/compose.yaml up -d db
docker compose -f backend/compose.yaml run --rm api python manage.py check
docker compose -f backend/compose.yaml run --rm api python manage.py migrate --plan
docker compose -f backend/compose.yaml run --rm api python manage.py migrate --noinput
docker compose -f backend/compose.yaml run --rm api python manage.py seed_defaults --fixture fixtures/baseline-content.v1.json
docker compose -f backend/compose.yaml up -d api
```

`WORKDIR=/app/backend` makes the fixture path above exact. **No migration or seed runs in Docker entrypoint or web start.** Staging/production run migrations from a controlled one-time runner using direct DB connection. Local `.env` is never copied or committed. Public/admin build outputs follow [build interface](build-interface.md).
