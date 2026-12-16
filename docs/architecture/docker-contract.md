# Frozen Docker context and Compose contract

Status: the Dockerfile and Compose configuration use the monorepo paths. Run the Docker and Compose commands below on a host with a Docker engine.

## Build context and ignore location

Run `docker build -f backend/Dockerfile -t mep-api:local .` from the repository root. The Node stage reads the npm lockfile, Vite and CSS configuration, and admin entry from `frontend/`. The Python stage reads backend code and shared fixtures. Compose uses this same context.

The [Dockerfile-specific ignore rules](../../backend/Dockerfile.dockerignore) exclude generated admin output, dependency directories, local credentials, database files, and runtime uploads from the context. Both the gray and white admin logo variants are included. The runtime image includes the admin artifacts compiled in its Node stage, the backend, and the required fixture files. Compose mounts the originals from `frontend/src/assets` read-only for local use. The Render native build reads them from the repository checkout.

The packaged and native launches run Gunicorn with one worker and four threads, declare `MEP_WSGI_WORKERS=1`, and disable the control socket with `--no-control-socket`. The container binds to port 8000 and the native launch uses Render's `$PORT`. The bundled preview uses `PUBLIC_MEDIA_DRIVER=bundled` and `PRIVATE_MEDIA_DRIVER=disabled`.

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
      - ./dev-media:/app/backend/dev-media
  db:
    image: postgres:16-alpine@sha256:38fc304aa5b136f221507ef048367b45c83eb46f171b72bb944de128966a79d6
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
