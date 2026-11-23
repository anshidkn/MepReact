# Frontend integration handoff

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
