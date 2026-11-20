# Frozen frontend/admin build interface

Status: **contract v1.0.0**, 2026-11-19. Commands below are the exact scripts to add during implementation; none exists in the current root `package.json` yet. Current installed Vite is 7.3.0. [Vite build documentation](https://vite.dev/guide/build.html).

## Three separate Vite invocations

| Target | Command from repository root after scripts are added | HTML input | Vite `base` | Router basename | Output |
|---|---|---|---|---|---|
| Public Render | `npm run build:render` → `vite build --mode public-render` | `index.html` | `/` | `/` | `dist/index.html`, `dist/assets/*` |
| Public GitHub Pages | `npm run build:pages` → `vite build --mode public-pages` | `index.html` | `/MepReact/` | `/MepReact` | `dist-pages/index.html`, `dist-pages/assets/*` |
| Admin Docker | `npm run build:admin` → `vite build --mode admin` | `admin.html` → `src/adminMain.jsx` | `/static/admin/` | `/manage` | `dist-admin/admin.html`, `dist-admin/assets/*`, `dist-admin/.vite/manifest.json` |

Root `vite.config.js` selects **one HTML input per mode**, output directory, Vite base, and a compile-time `__APP_ROUTE_BASE__` constant for React Router. The admin asset base is deliberately different from its route base. Public `VITE_API_BASE_URL` is an environment value (no secret); admin calls relative `/api/v1/admin/*` on the same origin. Mode names do not imply deployment. The current `npm run build` and `npm run deploy` remain unchanged until Lead reviews their replacement; never run `npm run deploy` during implementation.

Public source entry `index.html` imports only `src/main.jsx` and public routes. Admin entry `admin.html` imports only `src/adminMain.jsx` and admin/shared components. Each build has a **single** Rollup/Vite HTML input, preventing admin chunks from entering the public artifact. Contract test: inspect public output/manifest and fail if any admin entry/chunk is present; grep is a supplemental check, not the sole security boundary. No admin secrets are shipped in either build.

## Django Docker copy and static collection

The Node build stage runs `npm ci && npm run build:admin` from repository root. The runtime stage copies `dist-admin/admin.html` to `/app/backend/templates/admin_spa.html` and `dist-admin/assets/` to `/app/backend/static/admin/assets/`. It does **not** copy `dist`, `dist-pages`, original public image library, or Node modules. Django `STATIC_URL=/static/`, `STATIC_ROOT=/app/backend/staticfiles/`, and `python manage.py collectstatic --noinput` at image build time collect admin assets to `/static/admin/assets/*`. Use a staticfiles storage mode that **does not rename Vite's already-hashed filenames** (for example WhiteNoise `CompressedStaticFilesStorage`), and configure immutable caching for the Vite hashed asset pattern. Do not use a Django manifest storage mode that rewrites filenames without also rewriting Vite's HTML. [Django staticfiles](https://docs.djangoproject.com/en/5.2/ref/contrib/staticfiles/), [WhiteNoise storage and immutable test](https://whitenoise.readthedocs.io/en/stable/django.html).

`GET /manage/` and `GET /manage/<non-asset-path>` return the same `admin_spa.html` with HTTP 200 and `Cache-Control: no-store`; `/manage` may redirect once to `/manage/`. API, `/internal-admin/`, `/static/`, and `/healthz` routes take precedence. React Router with basename `/manage` handles the path after server fallback. Direct refresh of `/manage/projects/<slug>` and `/manage/login` must return the admin shell, not 404 or the public index. HTML, admin API, and submissions are no-store; hashed admin JS/CSS/fonts/images use `Cache-Control: public,max-age=31536000,immutable`. Deploys create new hashes; old assets should remain available through in-flight sessions or users may need a forced shell refresh.

## Session and local development

`GET /api/v1/admin/session` is the bootstrap for both anonymous and signed-in users. It sets a CSRF cookie and returns a masked `csrfToken` in JSON with `Cache-Control: no-store`; the session cookie is HTTP-only, host-only, Secure on HTTPS, SameSite=Lax. Set `CSRF_COOKIE_HTTPONLY=True` and keep the returned token **in memory**. Send `X-CSRFToken` on every unsafe admin request. Login validates credentials, rotates session and CSRF token, returns new session/CSRF state; logout invalidates the server session and clears sensitive React state. On 401 expiry, clear admin data and navigate to `/manage/login?next=<safe-relative-path>`; 403 is a permission/CSRF error, not a silent redirect. Bootstrap again after login or page refresh. No localStorage auth token.

Local dev: `npm run dev:admin` → `vite --mode admin-dev --host 127.0.0.1 --port 5174`. Vite serves `/manage/*` by a dev-only middleware rewrite to `/admin.html` so nested admin routes refresh. Vite proxy `/api` to `http://127.0.0.1:8000` without path rewrite; browser sees same origin `127.0.0.1:5174` for cookies. Django dev settings include `http://127.0.0.1:5174` in `CSRF_TRUSTED_ORIGINS`; `Secure` cookies are disabled **only** for HTTP localhost. Use the same hostname consistently; mixing `localhost` and `127.0.0.1` breaks host-only cookies. Public dev remains the existing Vite command at port 5173 and calls the configured public API. Test real local login/CSRF through the proxy once implementation exists.

## Verification performed now

- **PASS:** Existing public Vite build with CLI override `--base /` and a separate `--base /MepReact/` both transformed 243 modules and emitted the expected root/prefixed HTML asset URLs in isolated output directories outside the repository. This checks Vite's base handling, not the currently hardcoded React Router basename.
- **PASS:** [Synthetic installed-Vite check](../testing/verify-vite-interface.mjs) built a single `admin.html` input with base `/static/admin/`, output `dist-admin/admin.html`, hashed `assets/admin-*.js`, and manifest; it emitted no public `index.html`.
- **NOT VERIFIED:** Real admin React entry, Django static collection/HTML fallback, Vite dev rewrite/proxy, cookies/CSRF, and public bundle isolation until those files are implemented and tested. No new dependencies were installed.
