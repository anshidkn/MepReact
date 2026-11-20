# MepReact final implementation architecture

Status: **architecture for Technical Lead review, 2026-11-19**. The new brief supersedes the earlier Django Admin decision: a **branded React dashboard is the primary administration interface**. This document authorizes planning only; code, migrations, deployment, and production changes remain separate decisions.

## Verified fit

The existing React 19/Vite 7/React Router site has eight route patterns, 18 concrete URLs, six service records, six project records, six industries, four testimonials, three home hero slides, three unique partner logos, shared layout content, two currently nonfunctional submissions, and 71 original assets. It has no operating backend/CMS. [Source inventory](../content/content-inventory.md), [browser evidence](../../../mep-browser-audit/report.md), [router](../../src/App.jsx), [package](../../package.json). Keep every existing text/image default and public slug. Do not turn the site into a generic page builder.

## Deployment and authentication decision

Keep one React source tree at repository root. Build the **public SPA** for Render at base `/` and, separately, GitHub Pages at `/MepReact/`. Build the **admin SPA** with asset base `/static/admin/` and route basename `/manage`, and package that compiled artifact into the Django Docker image. Django serves the admin shell and static assets on the **same origin** as `/api/v1/admin/*`. This avoids third-party-cookie dependence between separate Render hostnames and allows secure HTTP-only Django sessions, `SameSite=Lax`, CSRF validation, and normal logout. Public visitors never receive admin API credentials. The optional restricted Django Admin lives at `/internal-admin/` for emergency maintenance only; ordinary editors use React.

Locally, use a Vite proxy or same-origin development arrangement for `/manage/` and `/api/`; test actual CSRF/session behavior rather than assuming that permissive CORS is sufficient. Public React on Render/GitHub Pages calls the Django public API cross-origin without session credentials. For a future host, the Django Docker image can serve `/manage/` on any Docker-compatible platform, while the public SPA can run on any static host with rewrites.

```mermaid
flowchart LR
  V[Visitor] --> P[Public React SPA: Render or Pages]
  P -->|published GET; anonymous POST| API[Django DRF Docker service]
  E[Editor / Publisher / Reviewer] --> M[Branded React admin at API origin /manage]
  M -->|HTTP-only session + CSRF| API
  API --> PG[(PostgreSQL: local Docker or Neon)]
  API --> PM[Public media adapter: local dev or Cloudinary]
  API --> PR[(Private-file adapter: local dev or approved R2)]
  O[Emergency operator] --> IA[Restricted Django Admin /internal-admin]
  IA --> API
```

## Backend boundaries and content lifecycle

One Django service with apps for `accounts`, `content`, `services`, `projects`, `media_library`, and `submissions`. Explicit relational records cover known sections and domain items; no unbounded editor-supplied HTML. Draft edits are private. Publishing validates and serializes a complete record graph to an immutable `ContentRevision`, then atomically points `PublishedContent` to that revision and creates a complete immutable `ContentRelease` map. Public reads pin one `releaseId` so separately published services/projects and pages remain consistent. Restore copies a prior revision into a new draft and requires explicit publication. Significant login, edit, publish, restore, media, and private-download actions create `AuditEvent` records without PII payloads. [Exact model and API contract](api-contract.md).

Roles are enforced by Django on every endpoint and object: `content_editor` drafts, `publisher` previews/publishes/restores, `submission_reviewer` reads submissions and authorized clean resumes, and `site_admin` manages staff/settings. The React dashboard also hides unavailable actions for usability, but its controls are not an authorization boundary.

Use provider interfaces for public media, private files, and database configuration. Local development can use persistent bind-mounted media and Postgres volumes. Staging/production use Cloudinary for public media and an approved private R2 bucket for resumes. R2 is conditional on account, billing, privacy, and scanner approval. Uploaded images, resumes, and database files never rely on Render's ephemeral filesystem. Public image variants preserve originals and current associations. Resume retrieval is permission checked and short lived. The production career form stays unavailable until durable private storage, malware scanning/quarantine, retention, and staff review are proven.

## Forms and operational controls

The public contact and careers endpoints are anonymous, strictly validated server-side, persist receipts before success, and never claim email delivery merely because a POST succeeded. Require bounded fields, email/phone checks, a persistent rate-limit store, honeypot, and configurable challenge after abuse review. Careers additionally validates file size, extension/MIME/signature/container, uses random private object keys, compensates partial storage failures, and never exposes object paths publicly. No PII in browser console or application logs. Use an HTTPS notification API if needed; Render Free blocks common outbound SMTP ports. [Render Free](https://render.com/docs/free), [submission contract](api-contract.md).

## Environment and build configuration

Frontend: three frozen Vite modes set asset base and compile-time Router basename via `__APP_ROUTE_BASE__`; `VITE_API_BASE_URL` is public configuration, never a secret. The admin artifact uses `/static/admin/` assets, `/manage/` routes, and same-origin `/api/v1`. Backend: environment-specific settings for `DJANGO_SECRET_KEY`, `DEBUG`, hosts, exact CORS/CSRF origins, `DATABASE_URL`, storage drivers/credentials, secure cookies, rate limits, and notifications. `DATABASE_URL` uses Postgres locally and Neon in staging/production; migrations/dumps use a direct Neon URL, while runtime may use a tested pooled URL. Fail startup in staging/production if an enabled feature lacks its required storage or secret; `CAREER_SUBMISSIONS_ENABLED=false` keeps the API available while secure resume handling awaits approval. No Render/Neon/Cloudinary/R2 SDK assumptions inside domain models. [Build interface](build-interface.md).

The backend Dockerfile is a multi-stage build: Node compiles admin assets from the root React project, Python installs pinned backend dependencies, then copies only compiled assets and backend code into the runtime image. Render Docker build context is repository root with `backend/Dockerfile`. A small `/healthz` endpoint checks process readiness without revealing secrets or PII. Migrations are explicit release actions, never build/start side effects. [Directory plan](refactoring-map.md), [portable release plan](release-plan.md).

## Free-tier and production gate

Render Free web services sleep after 15 idle minutes, wake in about a minute, have ephemeral files, and may be suspended for unusually high outbound traffic to external DB/storage; Render advises against Free for production. [Render Free](https://render.com/docs/free). Neon Free currently provides 1 GB/project, 100 CU-hours/project/month, 5 GB public transfer, and only a six-hour restore window with one manual snapshot. [Neon plans](https://neon.com/docs/introduction/plans). Cloudinary Free has 25 monthly credits across storage, delivery, and transformations. [Cloudinary plans](https://cloudinary.com/documentation/billing_and_plans). R2 Standard has a monthly free allowance but requires subscription/billing setup and can incur overages. [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [setup](https://developers.cloudflare.com/r2/get-started/).

Use these tiers for local development and isolated staging. A paid always-on backend, sufficient Neon recovery/quotas, tested encrypted off-host backups, private-file controls, and an incident owner are release gates before real contact/resume intake. Production auto-deploy stays **Off**; deployment is manually approved by pinned commit. Keep the existing GitHub Pages site untouched until a separately approved release.

## Decisions still requiring business/security approval

Official company name and contact details, ambiguous home project/CTA targets, testimonials and project-photo claims, resume type/size/retention/privacy notice, staff roster/roles, R2 billing account, malware scanner, notification provider, and paid-production timing. Existing values remain byte-for-byte defaults and are flagged rather than silently corrected.
