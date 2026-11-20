# Multi-agent ownership and safe handoff

Status: **ready for Technical Lead acceptance** against [API v1.0.0](api-contract.md), [baseline-v1 fixture](../content/fixtures/README.md), and [build interface v1.0.0](build-interface.md). Handoff prompts: [Frontend](../handoffs/frontend-agent.md), [Backend](../handoffs/backend-agent.md), [Integration/QA](../handoffs/integration-qa-agent.md). Do not start coding or create worktrees until the documentation-only contract package is accepted.

| Owner | Exclusive implementation scope | Expected outcome |
|---|---|---|
| Project Lead | `docs/**`, root `package.json`/lock/config, `vite.config.js`, CI/release settings, cross-boundary contract and design decisions | Freeze API/fixtures, approve root build changes and Docker interface, arbitrate schema changes, review all gates and release. |
| Frontend Agent | `src/**`, frontend-specific tests and styles | Fix all public defects; build branded, responsive React admin at `/manage/`; consume public/admin contracts; preserve existing defaults; never edit Django models/migrations. |
| Backend Agent | `backend/**` including Dockerfile/Compose, migrations, Python tests | Django/DRF models/API/auth/roles/revisions/storage/submissions/seed; portable Docker deployment. No public React edits. |
| Integration & QA Agent | `tests/integration/**`, separate `mep-browser-audit/**`, test evidence; approved integration-branch merge resolution only | Review each agent independently, merge to a **nonproduction** integration branch, run Docker, contract, browser, admin, privacy, and rollback gates. Route fixes to owner rather than quietly changing another scope. |

Shared root files are Lead-owned. The backend Dockerfile can reference root React source to build the admin artifact, but Backend must not modify that source or root scripts. Frontend proposes required admin build commands/interfaces to Lead; Lead updates root config. Integration/QA may report an integration conflict; Lead assigns any source patch to Frontend or Backend.

## Worktree and merge plan after approval

1. Record current branch/commit and clean worktree; keep `audit/mep-foundation` and the live Pages branch untouched. Review the untracked planning docs before creating new branches.
2. Lead creates **separate** nonproduction worktrees/branches for `feat/public-admin-ui` and `feat/django-api` from the same approved base. Each agent owns only its paths. Keep local `.env`, Docker volumes, uploads, and generated builds ignored; no shared database secrets between worktrees.
3. Freeze contract fixtures in a Lead-owned commit. Agents may work independently against them. A contract change is a small Lead-reviewed patch, communicated to both agents before either merges.
4. QA reviews each branch separately, then merges to `integration/full-stack` (nonproduction) after required checks. Resolve root/package/Docker build-interface conflicts through Lead. No auto production deployment from this branch.
5. Run full integration and staging gates. A production merge, deploy, migration, or DNS switch needs explicit release approval. Do not assume a worktree or branch is harmless until GitHub Pages and Render linked-branch settings are checked.

## Public frontend backlog from measured evidence

| Priority | Task and evidence |
|---|---|
| P0 | Fix Render direct-route/reload behavior for all 18 URLs; document Pages status-404 fallback. [Browser audit](../../../mep-browser-audit/report.md): 119/119 nested live direct cases returned 404. |
| P1 | Repair invalid home project links, root-relative services link, inactive hero CTA, empty `/quote`, footer hashes, and About `#` links after target approval. [Interactions](../../../mep-browser-audit/output/extra-interactions.json), [home cards](../../src/components/sections/homesections/ProjectExcellenceSection/ProjectExcellenceSection.jsx). |
| P1 | Contact/career API integration and accessible validation, pending/success/error; no PII logging. [Contact](../../src/components/sections/contactsections/SendUsMessageSection/SendUsMessageSection.jsx), [careers](../../src/components/sections/careersections/SubmitResumeSection/SubmitResumeSection.jsx). |
| P1 | Clear 10 ESLint errors in seven files: Navbar (1), TrustedPartnerSection (1), ProjectDetailGallery (1), ProjectsHeroSection (3), ProjectsIntroSection (1), ContactUs (2), Projects (1). [Audit](../../../mep-browser-audit/report.md). |
| P2 | Fix 7–8px mobile service tabs, keyboard Services trigger, gallery focus/dialog, mobile toggle semantics, form labels, reduced motion, crop and heavy image delivery, page 404/error states, SEO. [UI metrics](../../../mep-browser-audit/output/ui-metrics.json), [asset manifest](../../../mep-browser-audit/output/image-manifest.md). |

The admin dashboard backlog is derived from [verified content inventory](../content/content-inventory.md) and [UI specification](../design/ui-specification.md): login/logout, overview with real counts, site/page/hero/service/project/gallery/media/testimonial/partner editors, submissions, preview/publish/history/restore, roles, and mobile layouts. No placeholder data or fake charts.

## Definition of handoff readiness

Lead provides exact route list, current-content snapshot/checksums, API fixture/OpenAPI version, design tokens, role matrix, Docker build interface, test commands, and business decisions. Agents must label each gate PASS/FAIL/SKIPPED/NOT VERIFIED with evidence. Nothing in these prompts authorizes a production push/deploy or a real applicant upload.
