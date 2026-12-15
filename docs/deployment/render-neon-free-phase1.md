# Render + Neon Free staging handoff

Status: **prepared, not deployed**. This guide applies to the restructured, QA-verified modernization candidate: commit `0bd6ab719383d3993505a8be5639515462f489fb` on the GitHub review branch `review/mep-modernization` (fresh-checkout reproducible; all build commands below already use the restructured `frontend/` and `backend/` paths). Deploy only an explicitly approved commit on that branch that includes this guide and the hosted media/CMS guards. Keep GitHub Pages, production CMS, and the existing owner PostgreSQL database unchanged. Release blockers tracked for this candidate: the critical Pillow 12.3.0 advisory upgrade, container/base-image vulnerability triage, and the malformed-upload validation response; resolve them before any production-targeted deployment.

## Free-tier boundaries

Use one Render Free Static Site, one Render Free **Python** Web Service, and one Neon Free PostgreSQL project. No card, Docker, Cloudinary, R2, Redis, Celery, persistent Render disk, or paid add-on is required for this staging profile. Render's current free web service sleeps after 15 idle minutes and usually takes about one minute to wake; its writable filesystem is erased by sleep, restart, or redeploy. It has 750 free instance hours per workspace/month. Without a payment method, exceeding included bandwidth suspends free services, and exhausting build minutes prevents new builds. Render Free has no shell or one-off jobs. Neon Free is currently $0 with no card, 1 GB/project and 100 CU-hours/project/month. Check current dashboard limits before creation. [Render Free](https://render.com/docs/free) · [Neon pricing](https://neon.com/pricing)

Existing originals are tracked in `frontend/src/assets` and verified against the 71-entry manifest during the native build. Django serves their stable `/media/bundled/<id>` URLs from that checkout. Editors can reuse and replace references to those originals; **new uploaded images return HTTP 503 before any file or record is written**. Career and résumé intake stays disabled. Contact messages can later be explicitly enabled in staging; they are PostgreSQL records, not filesystem files. This profile is for development/staging, not a production availability or media-storage commitment.

## Names and URLs

Reserve two unique Render names, for example `mep-anshidkn-review-web` and `mep-anshidkn-review-api`. Replace `PUBLIC_HOST` and `API_HOST` below with the actual hostnames shown by Render; the names are examples, not an assumption that those subdomains are available. Use **HTTPS origins without a trailing slash** for Django origin settings, and a trailing slash for `VITE_PUBLIC_SITE_URL`.

| Name in this guide | Example after Render confirms it |
| --- | --- |
| `PUBLIC_HOST` | `mep-anshidkn-review-web.onrender.com` |
| `API_HOST` | `mep-anshidkn-review-api.onrender.com` |
| Public preview | `https://PUBLIC_HOST/` |
| Branded admin | `https://API_HOST/manage/` |

Choose Render Web Service region **Frankfurt, Germany** and Neon project region **AWS Europe (Frankfurt), `eu-central-1`**, if both are available in the account. Render Static Sites are global and have no region selector. Keep the API and database near each other. [Render regions](https://render.com/docs/regions) · [Neon regions](https://neon.com/demos/regional-latency)

## 1. Neon dashboard

1. In the [Neon console](https://console.neon.tech/), create a **Free** project named `mep-modernization-staging` in the Frankfurt region. Use a new database and role, separate from `mep_owner_review`. Do not import the owner's database or real contact/applicant data.
2. In **Connect**, select the staging branch/database/role. Keep connection pooling **on** and copy the pooled URI privately for Render `DATABASE_URL`. Turn pooling **off** and copy the direct URI privately for operator migrations, backups, and restores. Preserve Neon's TLS query parameters, including `sslmode` and `channel_binding`; never put either URI in Git, a screenshot, or a build log. [Neon connection details](https://neon.com/docs/connect/connect-from-any-app) · [Pooled versus direct](https://neon.com/docs/connect/connection-pooling)
3. Record the chosen project, branch, database, role and region in a private operations note. Neon Free's short instant-restore window is not an offsite backup. Before later schema changes, take a `pg_dump -Fc` archive with the direct connection and test `pg_restore` against a separate disposable database/branch. Never target `mep_owner_review`.

## 2. Render static site dashboard

After the combined candidate is approved and available on a GitHub review branch, choose **New → Static Site → `anshidkn/MepReact`**. Set:

| Dashboard field | Value |
| --- | --- |
| Branch | The exact approved free-host candidate branch, not `main`, `dev`, or `gh-pages` |
| Root Directory | Blank (repository root) |
| Build Command | `npm --prefix frontend ci && npm --prefix frontend run build:render` |
| Publish Directory | `frontend/dist` |
| Auto-Deploy | **Off** |
| `NODE_VERSION` | `24.22.1`, the version recorded for the staging build; verify the hosted build before relying on it |
| `SKIP_INSTALL_DEPS` | `true` because the build command `npm --prefix frontend ci && npm --prefix frontend run build:render` runs `npm ci` inside frontend |
| `VITE_PUBLIC_CMS_RENDERING` | `false` for the first staging build |
| `VITE_CAREER_SUBMISSIONS_ENABLED` | `false` (the Render build also defaults closed) |

The first build intentionally shows the original bundled content and design, with résumé intake closed. After the backend URL exists, add `VITE_API_BASE_URL=https://API_HOST/api/v1`. Add one **Rewrite** rule: Source `/*`, Destination `/index.html`, Action `Rewrite`. Verify all 18 concrete routes by direct load and refresh before CMS activation. Render creation triggers its first deploy; do this only after a separate hosted-deployment decision. [Render static sites](https://render.com/docs/static-sites) · [SPA rewrites](https://render.com/docs/redirects-rewrites)

The contact form remains visible but initial submission is intentionally unavailable while `CONTACT_SUBMISSIONS_ENABLED=false`; do not direct real customers to this staging URL. A successful hosted contact workflow requires a later explicit intake decision and the API URL setting.

The 18 route paths are `/`, `/about`, `/services`, `/services/mechanical`, `/services/electrical`, `/services/plumbing`, `/services/fire-fighting`, `/services/low-current`, `/services/amc`, `/projects`, `/projects/luxury-residential-villa-dubai`, `/projects/commercial-office-building-sharjah`, `/projects/warehouse-facility-jebel-ali`, `/projects/retail-showroom-dubai`, `/projects/corporate-office-fit-out-abu-dhabi`, `/projects/residential-apartment`, `/careers`, and `/contact`. Check each path on the actual Render public host in both bundled and approved CMS modes.

## 3. Render Python web service dashboard

Choose **New → Web Service → `anshidkn/MepReact`** with the same exact approved review branch. Choose **Python** native runtime and **Free** instance, not Docker. Use:

| Dashboard field | Value |
| --- | --- |
| Region | Frankfurt, Germany |
| Root Directory | Blank (repository root) |
| Build Command | `bash backend/render-build.sh` |
| Start Command | `gunicorn --chdir backend config.wsgi:application --bind 0.0.0.0:$PORT --workers 1 --threads 4` |
| Health Check Path | `/healthz` |
| Auto-Deploy | **Off** |
| `PYTHON_VERSION` | `3.14.7`, the version used for the local native-build check |
| `NODE_VERSION` | `24.22.1` for the admin build; verify the hosted build |
| `MEP_ENVIRONMENT` | `staging` |
| `DJANGO_DEBUG` | `false` |
| `DJANGO_SECRET_KEY` | A stable, randomly generated secret of at least 50 characters, stored privately; do not rotate casually because it invalidates sessions and signed values |
| `DATABASE_URL` | The Neon **pooled** TLS URI, stored as a secret |
| `DJANGO_ALLOWED_HOSTS` | `API_HOST` only, without scheme |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | `https://API_HOST` |
| `DJANGO_CORS_ALLOWED_ORIGINS` | `https://PUBLIC_HOST` |
| `DJANGO_TRUST_PROXY_HEADER` | `true` behind Render HTTPS ingress |
| `PUBLIC_MEDIA_DRIVER` | `bundled` |
| `PRIVATE_MEDIA_DRIVER` | `disabled` |
| `CONTACT_SUBMISSIONS_ENABLED` | `false` on first deployment |
| `CAREER_SUBMISSIONS_ENABLED` | `false` |
| `VITE_PUBLIC_SITE_URL` | `https://PUBLIC_HOST/` (admin build-time value) |

Do not set Cloudinary, R2, Redis, or Celery variables. The build script installs `backend/requirements.lock`, checks all original asset digests, builds only the React admin, copies its hashed assets into Django's static tree, then runs `collectstatic`. It does **not** migrate, seed, or publish. Django serves `/manage/` and nested refreshes with same-origin session/CSRF; the static site makes credential-free public API requests. [Render native runtimes](https://render.com/docs/native-runtimes)

## 4. Explicit database initialization

Render Free provides no shell/one-off jobs, so use a **separate operator workstation checkout of the same approved candidate**. Install the pinned Python requirements in a virtual environment. Set the web-service staging variables above in that process, except use the Neon **direct** TLS URI for `DATABASE_URL`. Keep values in protected local secret storage, outside Git. Check the database hostname and branch before each command. From the repository root:

```powershell
python backend/manage.py check
python backend/manage.py migrate --plan
python backend/manage.py migrate --noinput
python backend/manage.py seed_defaults --fixture docs/content/fixtures/baseline-content.v1.json
python backend/manage.py verify_baseline --fixture docs/content/fixtures/baseline-content.v1.json
```

The seed inserts only missing natural keys and never overwrites administrator edits. Create a **new staging-only** CMS user through Django's password hashing and assign the `site_admin` group, following [the backend operator instructions](../../backend/README.md#initial-staging-data). Enter its password at the hidden prompt, never in a command argument or commit. The baseline remains a draft until the owner reviews its 18 pages and media. Then, and only then, run `python backend/manage.py promote_baseline --reviewed --actor <staging-operator-username>`. Do not run promotion automatically at service startup or during a build.

## 5. Guarded CMS activation and contact intake

Check the API health, admin login/CSRF, `/manage/` nested refresh, 71 bundled images, published API, all 18 routes, and exact original content before changing the static build. After a separate CMS-cutover decision, set `VITE_PUBLIC_CMS_RENDERING=true` on the **Render static site only**, keep `VITE_API_BASE_URL=https://API_HOST/api/v1`, and manually rebuild. The GitHub Pages mode remains bundled. The frontend waits and retries through a free-service cold start for up to 90 seconds, then offers Retry; never silently substitutes stale bundled content. Test publish, public reload and restore against the new staging database. Keep Auto-Deploy Off on both services. [Render auto-deploy controls](https://render.com/docs/deploys)

The first deployment leaves contact intake disabled. To test durable contact later, review privacy notice, 30-day retention operations, recipient access, and rate limiting behind Render's proxy. Explicitly set `CONTACT_SUBMISSIONS_ENABLED=true` only in this staging profile. Send a **synthetic** message; confirm HTTP 201, CMS inbox visibility, idempotent retry, and persistence after a backend restart. Email notification delivery is not included. Run `python backend/manage.py purge_expired_submissions --dry-run` from the operator workstation to inspect retention before an approved purge; Free has no scheduled worker. Career and résumé intake remains disabled, and hosted image upload stays HTTP 503 until durable storage is added.

## Stop and rollback

This phase stops before creating Render or Neon resources or applying hosted migrations. Keep the local owner database and existing GitHub Pages site untouched. If staging CMS content fails parity, set the static build flag back to `false` and manually deploy the last known bundled artifact; preserve Neon publication history for diagnosis. If a schema/data change is required, take and restore-test a direct-connection backup before migration. Do not use a Render filesystem copy as a backup. Render Free's service rollback only retains two recent deployments; retain the exact Git commit and a database backup separately. [Render rollbacks](https://render.com/docs/rollbacks)
