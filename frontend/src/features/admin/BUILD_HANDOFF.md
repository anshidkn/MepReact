# Frontend integration handoff

These notes record the original admin handoff. See the [frontend test guide](../../../tests/README.md) and [build interface](../../../../docs/architecture/build-interface.md) for current commands.

The approved Lead commit `879a5abd70826d413385edf7bed39712399f8fbf` is cherry-picked on this branch as `ab8fc82`. It supplies `admin.html`, the three build modes and the `/manage/*` development rewrite. The frontend keeps `src/adminMain.jsx` and all editor code in `src/**`.

`npm run build:render`, `npm run build:pages`, and `npm run build:admin` pass with this combined source. `node tests/frontend/public-artifact-check.mjs` confirms separate public and admin shells, the correct asset bases, and an admin-only manifest. `node tests/frontend/admin-browser.mjs` and `node tests/frontend/admin-editor-browser.mjs` exercise the real admin development shell against **mocked API responses**. They do not establish real Django session, CSRF, media storage, or publish behavior.

The typed editor covers the 44 fixed section keys, site/page metadata, services/projects, and the four ordered collections. Page order and publish use the page aggregate ETag, section PATCH uses its child ETag, collection item PATCH uses its item ETag, and collection order/publish use the collection ETag. Form-copy fallback matches the approved v1.0.1 examples. Public published-content adapters cover all 18 routes and remain inactive while the static public UI and original assets retain authority.

The Backend worktree supplies site, page/section, collection, service, and project draft endpoints. Earlier handoff testing used mocked admin responses; the later F7 section below records disposable real Django checks. Production staff invitation, private resume delivery, media adapters, and form intake remain separate gates. Do not enable public CMS rendering until the reviewed release and full public parity gate passes.

## F7 admin UI integration status (2026-11-23)

The eight approved design areas are implemented in the existing admin shell: dashboard, page tree, typed section tree, media grid/detail, footer tree, staff/roles, audit table/detail, and tabbed site settings. The original typed editors and draft APIs remain in use. `tests/frontend/f7-admin-audit.mjs` captures all eight screens at nine widths against disposable Django data; `tests/frontend/f7-admin-functional.mjs` exercises real site/page save, preview, publish, history, restore, footer link controls, CSRF, If-Match and role denial. Both require local synthetic credentials supplied through environment variables. The earlier mocked editor suites remain separate.
Section and collection editors label their parent page or collection publication explicitly; they do not imply a standalone section or item release.

Backend dependencies for the Project Lead and Backend Agent:

- Media usage references are absent from `GET /api/v1/admin/media` and item detail. The UI states this; it cannot show a usage list until the API returns references.
- `POST /api/v1/admin/staff/{id}/invite` currently returns 503. The F7 UI does not present an actionable invitation control; created staff accounts remain inactive.
- Global SEO/meta settings are not part of the site contract. The SEO tab links to supported per-page metadata editing.
- Page draft responses do not include a published/draft comparison status. The page tree shows real section counts and the editor shows the editable draft; a publication status badge needs an explicit API field.
- The baseline page/section registry is fixed. The UI offers ordering and enabled state, without an unsupported Add Section or Add Page operation.
- Media bytes are immutable. A replacement is a new upload and a changed draft media reference, followed by the parent publication.

The F7 work changes admin-owned UI only. It does not enable production CMS rendering or alter public React pages.
The admin "View website" link uses the existing GitHub Pages homepage for builds and the local `/MepReact/` route in development; `VITE_PUBLIC_SITE_URL` can override that destination when the deployment owner provides an approved URL.

## F7 Lead QA fixes (2026-11-23)

All sidebar destinations now use one permission filter and drawer-close handler. The three collection links require `content.edit`; audit navigation and its route accept `audit.read` or `audit.content.read`, as the Django endpoint does. The mobile drawer hides its links from keyboard navigation while closed, returns focus to the menu control on Escape or scrim dismissal, and moves focus to main content after an allowed link selection. Dashboard action links follow the same permissions. Django remains the authorization authority.

Activity Logs shows ten real records per API page. At 700px and below, each record is a keyboard-selectable card with time, actor, action, module and target; wider screens keep a table with readable column widths and local scrolling when needed. The detail panel retains complete metadata. Search and module filtering apply to the loaded page and are labeled accordingly. Previous/Next uses the Django total and offset; no record data is fabricated or dropped.

Real disposable Django and Chrome evidence is in `C:/Users/hp/Desktop/MEP/f7-evidence/lead-f7-fixes/`: 72 full-page captures and `results.json` for eight screens at 320, 375, 430, 768, 1024, 1280, 1440, 1920 and 2560px. Compare the 320px and 1280px audit captures with `after-reviewed/<width>/audit.jpg` in the same evidence root. `reviewer-open.jpg` and `reviewer-closed.jpg` show the mobile role-aware drawer and permitted navigation. `f7-admin-role-browser.mjs` passed for synthetic site admin, editor, publisher and submission reviewer, including direct API denials and logout. `f7-admin-functional.mjs` passed the real Django page/site lifecycle. `admin-browser.mjs` and `admin-editor-browser.mjs` passed with mocked API responses. Lint, 44-section/fixture checks, Pages/Render/admin builds, artifact isolation and the bundled public 36-route smoke check passed. No public source file or production setting changed in this fix.

## F7 final QA corrections (2026-11-23)

Users & Roles keeps the approved desktop table and uses readable cards at 700px and below. Cards show display name, login, email, role, status and 44px Edit/Open actions. Long identifiers wrap at separators rather than splitting words; the desktop table has a readable minimum width with local overflow. Staff paging now uses ten real Django records per page. The detail panel remains mounted during a list refresh so a successful profile save retains its feedback. The Activity Logs pagination browser test compares stable event IDs on the first, next and restored first page, so label formatting such as `media_upload` cannot cause a false failure while an unchanged or wrong page still fails.

Before evidence: `C:/Users/hp/Desktop/MEP/mep-qa-f7-20261123/backend/qa-f7-review/defect-staff-{320,375,430}.jpg`. After evidence: `C:/Users/hp/Desktop/MEP/f7-evidence/final-f7-fixes/screens/<width>/staff.jpg` and `results.json` for all 72 screen/width cases. `f7-admin-staff-browser.mjs` passed against 12 disposable Django staff records, including long inactive identities, all nine widths, search, mobile edit/save/exact restore, Next/Previous, profile navigation, roles and permissions. The 72-case real Chrome audit, four-role authorization browser test, real page/site lifecycle test, mocked admin/editor suites, lint, fixed-schema/fixture checks, Pages/Render/admin builds, artifact isolation and 36 bundled public route loads passed. These checks use local disposable Django and Vite; no production service or public source was changed.
