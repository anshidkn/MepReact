# AMEMCO · MepReact

MepReact contains the AMEMCO public website, the branded React CMS at `/manage/`, and its Django API. The public and admin builds share one React project and have separate entry points.

| Directory | Contents |
| --- | --- |
| `frontend/` | Vite, React, the public and admin entry points, source assets, and browser tests |
| `backend/` | Django, PostgreSQL models and migrations, tests, Docker Compose, and the Render build script |
| `docs/` | Architecture, API and deployment contracts, acceptance checks, and frozen fixtures |
| `.github/workflows/` | Build and test validation |

## Frontend development

Use Node 24 and npm. Run these commands from the repository root.

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

The bundled public site is available at `http://localhost:5173/MepReact/`. For the CMS, start Django and run `npm --prefix frontend run dev:admin`. Open `http://127.0.0.1:5174/manage/`. Vite proxies `/api` to Django on port 8000. Configure the Django CSRF trusted origin to match the admin preview URL and use `127.0.0.1` consistently for the admin session.

| Target | Command from the repository root | Output | URL base |
| --- | --- | --- | --- |
| Render public | `npm --prefix frontend run build:render` | `frontend/dist/` | `/` |
| GitHub Pages | `npm --prefix frontend run build:pages` | `frontend/dist-pages/` | `/MepReact/` |
| Django admin | `npm --prefix frontend run build:admin` | `frontend/dist-admin/` | `/manage/`, assets under `/static/admin/` |

## Django and PostgreSQL

Use a disposable local PostgreSQL instance for development and tests. For Compose, copy `backend/.env.example` to `backend/.env`, supply local-only connection settings, and set `CONTACT_SUBMISSIONS_ENABLED=false`, `CONTACT_QA_ENABLED=false`, `CAREER_SUBMISSIONS_ENABLED=false`, and `PRIVATE_MEDIA_DRIVER=disabled`. Never use a hosted or owner database in these commands. Run these commands from the repository root after checking the database target.

```sh
docker compose -f backend/compose.yaml build
docker compose -f backend/compose.yaml up -d db
docker compose -f backend/compose.yaml run --rm api python manage.py check
docker compose -f backend/compose.yaml run --rm api python manage.py migrate --plan
docker compose -f backend/compose.yaml run --rm api python manage.py migrate --noinput
docker compose -f backend/compose.yaml up -d api
```

For native development, create a Python 3.14 virtual environment, install `backend/requirements.lock`, and set local Django and PostgreSQL variables in the shell. Django does not load `backend/.env` on its own. Run `python backend/manage.py runserver 127.0.0.1:8000` after initializing your disposable database. See the [backend guide](backend/README.md) for baseline fixtures, CMS access, and the native Render build.

## Verification and deployment

```sh
npm --prefix frontend run lint
node docs/content/fixtures/verify-fixtures.mjs
node docs/testing/verify-section-contract.mjs
node docs/testing/verify-contract-examples.mjs
```

Run `python manage.py check`, `python manage.py makemigrations --check --dry-run`, and `python manage.py test` from `backend/` with a disposable PostgreSQL connection. Use both bundled builds and a sandboxed CMS preview for browser acceptance. See the [acceptance matrix](docs/testing/acceptance-criteria.md).

The [Render and Neon runbook](docs/deployment/render-neon-free-phase1.md) describes the dashboard paths, build commands, and same-origin admin delivery. The [build contract](docs/architecture/build-interface.md) covers Render, GitHub Pages, and admin artifacts. Hosted public contact, new media uploads, and career intake stay closed. Publishing or deploying a candidate requires separate approval.
