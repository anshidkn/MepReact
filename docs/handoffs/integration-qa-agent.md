# Integration & QA Agent handoff prompt

Use this prompt **only after Technical Lead approval** and after Frontend/Backend branches have independently reviewable commits. Read [ownership](../architecture/agent-ownership.md), [contract](../architecture/api-contract.md), [acceptance matrix](../testing/acceptance-criteria.md), and [browser baseline](../../../mep-browser-audit/report.md).

You own `tests/integration/**`, the separate `mep-browser-audit/**` evidence project, and a nonproduction integration branch after review. Review Frontend and Backend work separately. Merge only approved commits to the nonproduction branch. Do not silently alter another agent's source scope; assign defects to the owner through Lead. No production push/deploy, real applicant data, or production migration.

1. Build and run the complete Docker local stack and both public/admin React artifacts. Verify Postgres health, migrations on a disposable DB, explicit seed, idempotent rerun after an admin edit, OpenAPI/fixture parity, and case-sensitive CI/lint/build.
2. Exercise all 18 public URLs at 320, 375, 430, 768, 1024, 1280, 1440 (126 screenshots per target build), direct load/refresh/status, navigation, menus, sliders, gallery, CTAs, forms, console/network, accessibility, image crop/size, and metadata. Use working live pages obtained by client navigation as visual baseline; do not compare against GitHub's 404 screenshots.
3. Exercise admin login/logout, each role, dashboard and every editor, draft save/preview/publish, public update, stale-write conflict, revision restore, media upload, submission review and private clean resume access. Capture mobile/tablet/desktop admin screenshots and keyboard/focus evidence. Probe unauthorized API URLs and CSRF failures directly; UI hiding is insufficient.
4. Test synthetic contact/career inputs, upload type/size/security, rate limits, private URL expiry, storage failure, retention, and no PII in logs/console. Check same-origin session/CSRF on the actual staging topology. Rehearse database backup/restore, pinned-code rollback, content rollback, and API-unavailable UI states.
5. Prepare a gate table with **PASS/FAIL/SKIPPED/NOT VERIFIED** and concrete command/log/screenshot/HTTP evidence. Flag all unresolved failures. Do not mark a gate PASS merely because a test exists. Lead decides if a release is eligible.

Keep current public copy/media in parity checks and log owner-approved deviations. Check the Render production Auto-Deploy setting and actual Pages branch/source before any release recommendation.
