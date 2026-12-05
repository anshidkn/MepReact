# Frontend checks

Run the commands below from `frontend/`. The frozen content and API fixtures live under the repository's `docs/` directory.

```sh
npm ci
npm run lint
npm run build:render
npm run build:pages
npm run build:admin
node tests/public-artifact-check.mjs
node tests/admin-source-check.mjs
node tests/editor-contract.mjs
node tests/admin-notice-policy.mjs
node tests/media-picker-policy.mjs
```

Install the browser that matches the locked Playwright version with `npx playwright install chromium --only-shell`. On Linux, add `--with-deps` if system browser libraries are missing.

For local browser checks, use `VITE_PUBLIC_CMS_RENDERING=false`, `VITE_CAREER_SUBMISSIONS_ENABLED=false` and `VITE_API_BASE_URL=/api/v1` unless a test explicitly requires mock CMS or intake responses. Start `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` for the Pages-prefixed public shell and `npm run dev:admin` for the admin shell at `http://127.0.0.1:5174/manage/`. For example, run `node tests/public-navigation-scroll.mjs http://127.0.0.1:5173/MepReact/` or set `PUBLIC_TEST_URL` to `http://127.0.0.1:5173/MepReact/` before running `node tests/contact-submission-browser.mjs`. The `admin-browser.mjs` and `admin-editor-browser.mjs` scripts intercept admin API calls. Scripts that require real Django data must use a disposable local backend and synthetic accounts.

`generate-image-variants.mjs` requires the generated browser-audit image manifest. Set `IMAGE_MANIFEST` to its path, or provide `mep-browser-audit/output/image-manifest.json` in a checkout next to this repository. The script writes generated images to `frontend/src/assets/variants/`.
