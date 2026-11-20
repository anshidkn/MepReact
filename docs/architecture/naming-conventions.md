# Naming and compatibility conventions

Status: proposed. Apply incrementally when editing; do not rename files merely to satisfy style.

| Area | Convention |
|---|---|
| React components/pages | `PascalCase.jsx`; public pages end `Page`, admin routes end `AdminPage`, reusable pieces end `Section`, `Card`, `Dialog`, etc. Exports match filename. |
| Hooks | `useSomething.js` or `.jsx` only when JSX is returned; hooks live with their feature unless reused. |
| API and utilities | `camelCase.js` functions, `client.js` at shared boundary, feature `api/` adapters. Keep separate anonymous public and same-origin credentialed admin clients. No direct `fetch` scattered through sections. |
| CSS | Co-locate `ComponentName.css` with the component; use feature-prefixed class names to avoid global collisions. Keep existing CSS selectors until visual parity is verified. |
| Static assets | Preserve original filenames and checksums. New optimized derivatives use a traceable stem, dimensions, and format; DB stores Cloudinary public ID and original source key. |
| Django | apps/modules/fields `snake_case`; model classes `PascalCase`; stable names for migrations; admin permissions named by role. |
| API JSON | `camelCase` external keys; `snake_case` internal Django fields mapped by serializers. Public slugs are immutable identifiers unless explicit redirect is approved. |
| Environment | Frontend public values `VITE_*`; backend secrets uppercase; `.env.example` contains names and safe placeholders only. Never put secrets in `VITE_*`. Public Router bases are selected with `__APP_ROUTE_BASE__`; admin uses same-origin API paths, `/manage` Router basename, and `/static/admin/` asset base. |
| Tests | `*.test.jsx` for public/admin React units, `test_*.py` for Django, descriptive Playwright `*.spec.js`; fixtures use reviewed content snapshots and synthetic submissions. |
| Git | `feat/...`, `fix/...`, `audit/...`, `docs/...` branches; small imperative commits with area and effect; no case-only rename bundled with logic change. |
| Docs | Markdown under `docs/architecture`, `docs/content`, `docs/testing`; link evidence and date plan assumptions. |

Public route spellings remain `/about`, `/services`, six service slugs, `/projects`, six project slugs, `/careers`, and `/contact`. Keep the company name exactly as current content in seed data until the business owner resolves the `Al Masaya`/`Al Muqayil` discrepancy. [Route source](../../src/App.jsx), [project source](../../src/pages/Projects.jsx).
