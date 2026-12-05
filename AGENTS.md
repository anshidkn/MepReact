# MepReact agent rules

This repository backs a live website. Preserve existing public text, branding, all original images and associations, and the 18 URLs/12 service-project slugs until a recorded content-owner decision approves a change. Use `docs/content/content-inventory.md` and the browser audit as baseline. Do not fabricate project claims, testimonials, contact details, dashboard statistics, or applicant data.

## Ownership

- Project Lead owns `docs/**`, shared CI and release configuration, API contract, and deployment decisions.
- Frontend Agent owns `frontend/**`, including public UI and branded React admin at `/manage/`.
- Backend Agent owns `backend/**` and backend-specific tests, including Django/DRF, migrations, Docker, auth, and storage.
- Integration/QA Agent owns integration tests and separate browser-audit evidence, and merges only reviewed work to a nonproduction integration branch.
- Coordinate any contract/root-config change through the Lead before merging. Do not edit another owner's files without explicit reassignment.

## Safety boundaries

Never commit secrets, `.env` files, database dumps, private resumes, or real applicant data. Do not run `npm run deploy`, push to a production-linked branch, trigger a production Render deployment, change DNS, or run a production/shared database migration without explicit release approval. Keep production Auto-Deploy Off. Local Docker volumes and development file adapters are for local use only; no production media/database files on ephemeral container storage.

Use synthetic data for forms and security tests. Django is the authorization authority; React role visibility is not security. Admin uses same-origin HTTP-only session cookies and CSRF, not long-lived browser-storage tokens. Public content comes from published API records after CMS cutover; surface API failure rather than silently serving stale copy.

## Checks

- Frontend: from the repository root, run `npm --prefix frontend run lint` and `npm --prefix frontend run build:render`, `build:pages`, and `build:admin`. Run changed-component and route checks from `frontend/`.
- Backend: `python manage.py check`, `python manage.py makemigrations --check --dry-run`, `python manage.py migrate --plan`, backend tests, and Docker Compose build/start against a disposable local database.
- Integration: contract/role/CSRF/storage tests; all 18 public URLs at 320/375/430/768/1024/1280/1440; direct-load/refresh; admin mobile/tablet/desktop flows; console/network/image/accessibility checks; backup/restore rehearsal.

Report each quality gate as PASS, FAIL, SKIPPED, or NOT VERIFIED with executed evidence. Before implementation read API v1.0.0 in `docs/architecture/api-contract.md`, the 44-section registry, baseline-v1 fixture/manifest, build interface v1.0.0, agent ownership, and acceptance criteria. Frozen public content was captured at `f29d12c0993b3e86a699c07580329c7c61d13da6`. The restructuring starts from the verified intake candidate `eafa2a8fe00e00155eb50ba31ff1564fe2ecf9e4`. Preserve contract fields and persisted asset identifiers.
