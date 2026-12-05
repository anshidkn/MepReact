# Render Free preview frontend

| Artifact | Build | URL |
|---|---|---|
| Render static public site | `npm --prefix frontend ci && npm --prefix frontend run build:render` from the repository root. Publish `frontend/dist`. Add a Render Rewrite from `/*` to `/index.html` for direct loads and refreshes. | `https://<public-static-host>/` |
| Django admin | `npm --prefix frontend ci && npm --prefix frontend run build:admin` from the repository root. Django serves the resulting admin shell and static assets. | `https://<backend-host>/manage/` |
| GitHub Pages | `npm --prefix frontend run build:pages` emits `frontend/dist-pages`. The legacy build remains available. | `https://anshidkn.github.io/MepReact/` |

Set `VITE_PUBLIC_CMS_RENDERING=true` and `VITE_API_BASE_URL=https://<backend-host>/api/v1` on the Render static build to opt into published CMS rendering. The default Render build uses bundled content. GitHub Pages uses bundled content even if the CMS flag is supplied. An opted-in Render build requires an absolute HTTPS API v1 base and otherwise displays a configuration error without requesting the static origin's API path. These are build-time values.

Career intake is closed by default on the Render build. The careers page displays an availability message in the existing section and hides the form, including the resume picker. The frontend opt-in is `VITE_CAREER_SUBMISSIONS_ENABLED=true` for a future approved deployment with backend intake open.

Give the Django build `VITE_PUBLIC_SITE_URL=https://<public-static-host>/` so both admin View website links open the static frontend. The admin browser uses its own origin for session/API calls. Set Django's `DJANGO_CORS_ALLOWED_ORIGINS=https://<public-static-host>` for credential-free public API requests. Public responses already provide absolute media URLs, including Django's bundled image delivery.

During a cold backend start, the public skeleton gains a visible status after four seconds. The route retries connection failures and HTML gateway responses at five-second intervals, with a 90-second total budget. Application JSON errors use the existing error and Retry state. Changing routes cancels the previous wait. Render can take about one minute to wake the backend. [Render Free service behavior](https://render.com/docs/free#spinning-down-on-idle)

The local hosted-build smoke test uses [Playwright](../../../tests/README.md) to exercise simulated origins against the built files. Run the following in PowerShell from `frontend/` after installing dependencies.

```powershell
$env:VITE_PUBLIC_CMS_RENDERING = 'true'
$env:VITE_API_BASE_URL = 'https://mep-api.example.invalid/api/v1/'
Remove-Item Env:VITE_CAREER_SUBMISSIONS_ENABLED -ErrorAction SilentlyContinue
npm run build:render
$env:VITE_CAREER_SUBMISSIONS_ENABLED = 'false'
npm run build:pages
npm run build -- --outDir dist/legacy
$env:VITE_API_BASE_URL = '/api/v1'
npm run build:render -- --outDir dist/render-invalid
$env:VITE_PUBLIC_CMS_RENDERING = 'false'
npm run build:render -- --outDir dist/render-off
$env:VITE_PUBLIC_SITE_URL = 'https://mep-web.example.invalid/'
npm run build:admin
node tests/public-artifact-check.mjs
node tests/hosted-cms-browser.mjs
```
