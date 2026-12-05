# Final contract readiness — Technical Lead review

Date: 2026-11-19. Branch `audit/mep-foundation`; source baseline `f29d12c0993b3e86a699c07580329c7c61d13da6`. The application tree is unchanged. This package is ready for a **documentation-only commit** and final owner review before implementation worktrees are created. No install, migration, push, or deployment occurred.

## Frozen interfaces

| Item | Decision |
|---|---|
| API | **v1.0.0** at `/api/v1`; exact 44 section shapes in [section schema](section-schema.v1.md); examples in [examples](examples/README.md). Public reads use `meta.releaseId` and a release-pinned query; hero/partner/industry/testimonial records use dedicated CRUD and atomic reorder; fixed page sections use nested CRUD and atomic section order. Site admin alone manages staff/roles. |
| Content | **baseline-v1** generated from pinned Git blobs; 8 page templates/44 sections, 3 hero images, 3 partners/6 display positions, 6 services, 6 projects with 9 gallery associations each, 6 industries, 4 testimonials, 71 local asset digests. Exact source strings and associations remain; remote images are URL-only. Explicit seed with `SeedLedger` never updates or resurrects existing records. |
| Public Render | `npm --prefix frontend run build:render` → Vite `public-render`, `dist/index.html`/`dist/assets/*`, asset base `/`, Router basename `/`; Render SPA rewrite `/*` → `/index.html`. |
| GitHub Pages | `npm --prefix frontend run build:pages` → Vite `public-pages`, `dist-pages/index.html`/`dist-pages/assets/*`, asset base `/MepReact/`, Router basename `/MepReact`. Existing deployment is untouched. |
| Admin | `npm --prefix frontend run build:admin` → Vite `admin`, `dist-admin/admin.html`, `dist-admin/assets/*`, `dist-admin/.vite/manifest.json`; asset base `/static/admin/`, Router basename `/manage`. Docker copies shell to `/app/backend/templates/admin_spa.html`, assets to `/app/backend/static/admin/assets/`, then runs collectstatic to `/app/backend/staticfiles/`. Django serves `/manage/` plus nested refresh as no-store shell. Hashed assets are immutable; admin session/CSRF are same-origin. |
| Docker | Repository-root context with `backend/Dockerfile`; `backend/Dockerfile.dockerignore` excludes secrets, uploads, DB/dumps, audit images, generated builds, unused public media. Compose `build.context: ..`, `dockerfile: backend/Dockerfile`, named Postgres volume, development media volume, explicit migration and seed commands. |

The exact build, CSRF, proxy and static details are in [build-interface.md](build-interface.md); the Docker path/volume/commands are in [docker-contract.md](docker-contract.md). Root scripts, admin entry, Django and Docker files are **contracts to implement**, not present application files.

## Fixture files and SHA-256

Hashes come from [manifest.v1.json](../content/fixtures/manifest.v1.json), verified by `node docs/content/fixtures/verify-fixtures.mjs`:

| File | SHA-256 |
|---|---|
| `docs/content/fixtures/baseline-content.v1.json` | `0e85bd4da4e8c6ba87bcc77880f7eba6bf9f6177be2e2866154344aceb72f733` |
| `docs/content/fixtures/assets.sha256.v1.json` | `90a5f825025ee1c5a5050e5118da6d4c4098d786cf27ea0315c881fea4d22f19` |
| `docs/content/fixtures/source-text.v1.json` | `f0baadfb45cf044cc7a6e35c5a85181276f979b0c40563286111868f7517a374` |
| `docs/content/fixtures/manifest.v1.json` | `04fd7d5657a7813e4b7f21fd4ae01dd74393dba31dab11feded954eb9e571e82` |

The [generator](../content/fixtures/generate-baseline.mjs), [verifier](../content/fixtures/verify-fixtures.mjs), and [README](../content/fixtures/README.md) document reproducibility and the seed design. External Unsplash URLs have no local SHA-256. A semantic field-to-source mapping and DOM parity check remain implementation gates; the raw extraction is not itself proof of CMS rendering parity.

## Checks and limits

| Gate | Result | Evidence |
|---|---|---|
| Fixture source, counts, digests, slugs, asset references | **PASS** | `node docs/content/fixtures/verify-fixtures.mjs` → `fixture/checksum/seedReference: PASS`, 37 reference aggregate records. |
| Seed non-overwrite design | **PASS** reference simulation; **NOT VERIFIED** in Django/Postgres | Verifier covers repeat, edited project copy/gallery order, soft deletion/tombstone, new key. Backend must test transactions, concurrency, and rollback against Postgres. |
| Reviewed examples | **PASS** | `node docs/testing/verify-contract-examples.mjs` → `examples/baselineText: PASS`, API v1.0.0. Technical IDs/CDN URLs are explicitly illustrative. |
| Vite asset-base behavior | **PASS** | Existing public Vite 7.3.0 builds with `/` and `/MepReact/` overrides each transformed 243 modules and emitted correct asset URLs in isolated directories outside repo; [synthetic admin probe](../testing/verify-vite-interface.mjs) emitted only `admin.html`, hashed asset, manifest at `/static/admin/`. |
| Implemented root routing, public/admin isolation, Django static fallback/session/CSRF | **NOT VERIFIED** | Required app/admin/backend files do not yet exist; verify during implementation and 18-route browser integration. |
| Docker image, ignore effect, Compose persistence and migrations | **NOT VERIFIED** | Docker CLI unavailable. The [contract](docker-contract.md) specifies paths and explicit commands; Backend/QA must run them in an environment with Docker. |

## Design tokens recorded from baseline

Root CSS/Tailwind primary red `#c41e3a`, dark red `#a01729`, light gray `#f8f9fa`, dark `#1a1a1a`; Navbar scrolled gray `#6C6C6C`; Poppins weights 300–700 with system fallback; 1200px common container and 20px horizontal padding. The home hero also uses `#B20E29` → `#7E1222` inline gradient; preserve its source-level difference until design review. Gray/white AMEMCO logos are the source variants. [App.css](../../src/App.css), [Tailwind](../../tailwind.config.js), [Navbar CSS](../../src/components/Navbar/Navbar.css), [font import](../../src/index.css), [hero](../../src/components/sections/homesections/HeroSection/HeroSection.jsx), [UI specification](../design/ui-specification.md).

## Remaining owner decisions

Confirm legal company display name and two conflicting rendered phone values; approve genuine project/gallery associations and testimonial claims; choose destinations for inert/broken CTA, project cards, `/quote` and hash links. Approve resume file types/size/retention, private storage/scanner and staff invite/notification provider before real submissions. No content value was silently corrected. These decisions do not block the two agents from building against preserved defaults and review flags, but they block changing those defaults or enabling unverified career intake.

## Commit scope and handoff

Permitted for the documentation-only commit: `AGENTS.md` and **only** `docs/**` (architecture, fixture JSON/scripts, examples, design, testing scripts/specifications, handoffs). Do not stage `mep-architecture-review.zip`, `src/**`, `backend/**`, `package.json`, `vite.config.js`, build outputs, audit screenshots, secrets, uploads, database files, or any other path. Review `git diff --cached --name-only` before committing; no commit was created in this task. [Frontend handoff](../handoffs/frontend-agent.md) and [Backend handoff](../handoffs/backend-agent.md) both name API v1.0.0, baseline-v1, build paths, release pinning and role permissions.
