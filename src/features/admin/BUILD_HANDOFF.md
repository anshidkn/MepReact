# Project Lead build handoff

The frontend source entry is `src/adminMain.jsx`. The frozen root build interface still needs the Project Lead to add `admin.html`, package scripts, and mode-based `vite.config.js`. No root files are changed by this frontend branch.

Required scripts in `package.json`:

```json
"build:render": "vite build --mode public-render",
"build:pages": "vite build --mode public-pages",
"build:admin": "vite build --mode admin",
"dev:admin": "vite --mode admin-dev --host 127.0.0.1 --port 5174"
```

Required `admin.html` imports only `/src/adminMain.jsx` into `<div id="root"></div>`. Vite must use one HTML input per build: `index.html` for `public-render` and `public-pages`, `admin.html` for `admin`. Define the exact `__APP_ROUTE_BASE__` compile-time value as `/`, `/MepReact`, or `/manage`, respectively. Set asset bases `/`, `/MepReact/`, `/static/admin/`; output directories `dist`, `dist-pages`, `dist-admin`; enable the admin manifest at `dist-admin/.vite/manifest.json`.

For `admin-dev`, proxy `/api` unchanged to `http://127.0.0.1:8000` and rewrite `/manage/*` to `/admin.html` in development middleware. Keep the browser hostname `127.0.0.1` to match Django CSRF trusted origins and host-only cookies. Django must serve the admin shell with a nested-route fallback and no-store caching as specified in `docs/architecture/build-interface.md`.

After the Lead adds these root files, verify `npm run build:render`, `npm run build:pages`, `npm run build:admin`, `npm run dev:admin`, artifact isolation, direct `/manage/` refresh, and real login/CSRF through the proxy. The source-only admin test is `node tests/frontend/admin-source-check.mjs`; the temporary-shell browser mock is `node tests/frontend/admin-browser.mjs`.
