# Docker, staging, release, and rollback plan

Status: proposed. This document does not trigger deployment or migration. The existing site remains live and unchanged.

## Existing deployment exposure

Current root Vite `base="/MepReact/"`, Router `basename="/MepReact"`, and `npm run deploy` → `gh-pages -d dist` target GitHub Pages. [Vite](../../vite.config.js), [App](../../src/App.jsx), [package](../../package.json). No repository-owned deployment workflow was found in this checkout. The actual GitHub Pages source branch, Render linked branches, custom domain, and external automations remain **NOT VERIFIED**; inspect account settings before any production-connected push. Render defaults connected services to deploy on commit, so production Auto-Deploy must be set **Off**. [Render deploys](https://render.com/docs/deploys).

## Local portable infrastructure to implement

- `backend/Dockerfile`: pinned, multi-stage Node admin build + Python runtime. Build context repository root; compile `dist-admin/` for `/manage/`, copy only compiled assets, backend code, and installed Python packages into runtime image. Run unprivileged, set a health check, avoid baking secrets or dev dependencies, and serve Django static assets without treating container disk as durable storage.
- `backend/Dockerfile.dockerignore`: with repository-root build context, exclude `node_modules`, generated builds, `.env`, Git metadata, screenshots, dumps, private uploads, local database files, unused original public assets, virtualenvs, and caches. Follow the [exact Docker contract](docker-contract.md).
- `backend/compose.yaml`: backend + Postgres, database health check, named persistent **local** Postgres volume, `.env` supplied locally, explicit development-only local public/private file adapters and volumes. Do not commit the local volume/files.
- `backend/.env.example`: safe names/placeholders for DB, Django, origins, storage drivers, Cloudinary/R2, anti-spam, email, and environment. No real credentials. Separate development/test/staging/production settings with secure defaults.
- Startup commands and README: `docker compose -f backend/compose.yaml up --build` for local stack; separate one-time `python manage.py migrate` and explicit seed command in the running backend container; `python manage.py check` and `/healthz` for health. The exact compose service name/commands are frozen when files exist. No migration in Docker entrypoint or Render start command.

Provider portability: domain models and serializers depend on `PublicMediaStorage` and `PrivateFileStorage` interfaces, not Cloudinary/R2 SDKs. Local adapters use development-only mounted directories. Production adapters use Cloudinary and approved private R2; another Docker host may swap compatible adapters by env configuration. PostgreSQL uses standard Django database settings from `DATABASE_URL`, with separate direct migration URL if Neon pooling is used. Export/off-host backup procedures work with standard `pg_dump`/`pg_restore`.

## Target staging

1. Build public React Static Site on Render from root: `npm ci && npm run build:render`, publish `dist`, Vite/Router base `/`, `VITE_API_BASE_URL` to staging API. After reviewing package lifecycle scripts, pin Node/npm versions in implementation. Render rule: Source `/*`, Destination `/index.html`, Action `Rewrite`; assets are served before rewrites. The GitHub Pages build is separately `npm run build:pages` → `dist-pages/`. [Render rewrite docs](https://render.com/docs/redirects-rewrites), [build interface](build-interface.md).
2. Build backend as a Render **Docker Web Service** using `backend/Dockerfile` and repository-root context. The same service serves `/api/v1`, `/manage/` and restricted `/internal-admin/`. Use staging Neon project/branch, Cloudinary staging namespace, and separately approved **private** staging file storage with synthetic resumes. Exact HTTPS hosts/origins, CSRF, cookie settings, and health check are environment configuration, not hardcoded provider URLs.
3. Keep the existing GitHub Pages site on `/MepReact/`. Build/test a separate Pages artifact with that base. A `404.html` fallback can render nested routes but responds with HTTP 404, so Render is the canonical target for true HTTP-200 direct loads. Pages itself needs route-specific static HTML or a redirect to Render if HTTP 200 for nested URLs is required. Record the status, visual result, and URL on all 18 direct/refresh checks. [Current 404 evidence](../../../mep-browser-audit/report.md).
4. Render service creation performs an initial deploy. Use only a staging branch/commit, then set Auto-Deploy Off before connecting any production branch. Staging may use manual pinned-commit deploys. No real applicant data in free-tier staging.

## Route, admin, and privacy release matrix

All 18 paths: `/`, `/about`, `/services`, `/services/mechanical`, `/services/electrical`, `/services/plumbing`, `/services/fire-fighting`, `/services/low-current`, `/services/amc`, `/projects`, `/projects/luxury-residential-villa-dubai`, `/projects/commercial-office-building-sharjah`, `/projects/warehouse-facility-jebel-ali`, `/projects/retail-showroom-dubai`, `/projects/corporate-office-fit-out-abu-dhabi`, `/projects/residential-apartment`, `/careers`, `/contact`. Render must return 200 and correct content on direct load and refresh at seven widths. Admin `/manage/` and every admin child route must direct-load/refresh on backend origin, with unauthenticated redirection to login and no cached private data. Verify no CSRF/cross-origin failures.

## Migration and release sequence

1. Pin current source commit; extract exact default content and image SHA-256 associations; freeze API contract and owner decisions. Run isolated local Docker stack and case-sensitive CI. [Default plan](../content/default-content-plan.md).
2. Review schema/data changes, run Django check, migration dry-run/plan and tests against a disposable DB. Use expand/contract migrations so old/new code can coexist; do not drop fields in the same release that replaces them. Seed only missing natural keys, never overwrite administrator edits.
3. Rehearse staging migration, admin edit → preview → publish → public read, resume upload/scan/reviewer access, contact intake, and rollback. Take encrypted off-host `pg_dump` and **test restore**. Neon Free's six-hour restore window/one manual snapshot is not a backup policy. [Neon plans](https://neon.com/docs/introduction/plans).
4. Before production release, verify paid always-on backend capacity, database recovery/quotas, private storage and scanner, retention/privacy notice, notification delivery, secrets, HTTPS/CORS/CSRF, logs/alerts, 126 screenshots, route/interaction/role tests, and manual rollback. Auto-Deploy Off for frontend and backend.
5. With explicit release approval only: run one-time production migration using direct DB connection from controlled runner, publish reviewed baseline revision, deploy pinned backend/admin and public frontend commits manually, then enable forms after storage/privacy gates. Keep old static artifact and prior published revisions.

Render Free sleeps after idle and loses local files on restart; external DB/object traffic can cause suspension. It is a development/staging target, not the promised service level for live submissions. [Render Free](https://render.com/docs/free). R2 requires subscription/billing setup and may incur overages beyond the free allowance; approval is required before enabling the provider. [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [setup](https://developers.cloudflare.com/r2/get-started/).

## Rollback and portable-host procedure

- Content mistake: restore prior revision to a new draft, approve/publish it, invalidate cache; verify affected routes.
- Code mistake: redeploy known-good pinned public and Docker image versions; keep migration backward-compatible. Render rollback may reuse retained artifacts, but confirm availability. [Render rollbacks](https://render.com/docs/rollbacks).
- Data mistake: stop writes, evaluate data-loss window, restore off-host dump to a new DB, validate, then switch connection under incident procedure. Never assume code rollback reverses a migration.
- Storage/scan outage: disable career intake and show clear failure, preserve private objects/metadata, reconcile orphan keys. Do not accept an upload without durable private storage.
- Another Docker-compatible host: supply Postgres URL, public/private storage adapters, TLS and DNS, start the same image, expose `/api/v1` and `/manage/`, serve the static public build with SPA rewrites, run explicit migrations and backup/restore drill. No Render-specific code or filesystem persistence assumptions.

Production branch push, deployment, DNS/canonical switch, and production migration remain outside the present authorization.
