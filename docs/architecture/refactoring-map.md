# Incremental directory and migration map

Status: planned; no application files are moved yet. Keep the working React frontend, `package.json`, lockfile, Vite config, and public URLs at repository root. Move code only when a feature or test benefits. Preserve originals and avoid case-only Windows renames in the same change as behavior.

## Target structure

```text
MepReact/
  src/
    app/{App.jsx,publicRouter.jsx,config.js}
    features/
      home/{HomePage.jsx,components/}
      about/{AboutPage.jsx,components/}
      services/{ServicesPage.jsx,ServiceDetailPage.jsx,components/,api/}
      projects/{ProjectsPage.jsx,ProjectDetailPage.jsx,components/,api/}
      careers/{CareersPage.jsx,components/,api/}
      contact/{ContactPage.jsx,components/,api/}
      admin/
        {AdminApp.jsx,adminRouter.jsx,auth/,layout/,dashboard/,pages/,
         services/,projects/,media/,submissions/,history/,components/,api/}
    shared/{layout/,ui/,api/,styles/,hooks/}
    assets/                 # all 71 originals preserved
    main.jsx
    adminMain.jsx           # separate /manage/ Vite entry
  backend/
    Dockerfile
    Dockerfile.dockerignore
    compose.yaml             # local backend + Postgres
    .env.example
    requirements*.txt        # pinned backend dependencies
    manage.py
    config/{settings/,urls.py,wsgi.py}
    apps/{accounts,content,services,projects,media_library,submissions}/
    tests/
  tests/{frontend,integration}/
  docs/{architecture,content,design,testing,handoffs}/
  package.json
  vite.config.js
  index.html                 # public entry
  admin.html                 # admin-only entry
```

Build commands are frozen in [build-interface.md](build-interface.md): `npm --prefix frontend run build:render` → `dist/` with Vite base `/`; `npm --prefix frontend run build:pages` → `dist-pages/` with base `/MepReact/`; `npm --prefix frontend run build:admin` → `dist-admin/` with **asset base `/static/admin/` and route basename `/manage`**. The compile-time Router constant is `__APP_ROUTE_BASE__`, not `VITE_BASE_PATH`. The backend Dockerfile uses repository-root build context. A single admin HTML input keeps admin code out of public bundles. [Architecture](architecture.md), [release plan](release-plan.md).

## Existing path → target/owner

| Existing path | Target or disposition | Reason |
|---|---|---|
| `src/App.jsx` | `src/app/App.jsx`, `publicRouter.jsx` | Separate public routes/layout and variable base path from admin router. |
| `src/main.jsx` | stays | Public entry point. Add `src/adminMain.jsx` separately. |
| `src/App.css`, `src/index.css` | keep initially; later `src/shared/styles/` | Extract verified tokens first; do not cause wholesale visual drift. |
| `src/api/axios.js` | `src/shared/api/client.js` plus feature adapters | Replace unused hardcoded localhost; separate public requests from same-origin credentialed admin client. |
| `src/pages/Home.jsx`, `AboutUs.jsx` | `src/features/home/HomePage.jsx`, `about/AboutPage.jsx` | Page composition without source duplication. |
| `src/pages/Services.jsx`, `ServiceDetail.jsx` | `src/features/services/` | One service API/fixture source by existing slug. |
| `src/pages/Projects.jsx`, `ProjectDetail.jsx` | `src/features/projects/` | One project API/fixture source with scopes/galleries. |
| `src/pages/Careers.jsx`, `ContactUs.jsx` | matching feature pages | Submission state and validation. |
| `src/components/Navbar`, `Footer`, `BackToTop` | `src/shared/layout/` | Public shared layout. Admin gets its own shell. |
| `src/components/CtaSection`, `ProjectsctaSection`, `CheckItem`, `FeatureIcon`, `ServiceCard`, `StatBox` | `src/shared/ui/` or feature-local after use review | Retain two CTA variants until copy/behavior parity is checked. |
| `src/components/sections/homesections/*` | `src/features/home/components/*` | Existing home sections. |
| `src/components/sections/aboutsections/*` | `src/features/about/components/*` | Existing About sections. |
| `src/components/sections/servicessections/*` | `src/features/services/components/*` | Service sections. |
| `src/components/sections/projectssections/*` | `src/features/projects/components/*` | Project sections and lightbox. |
| `src/components/sections/careersections/*` | `src/features/careers/components/*` | Careers sections/form. |
| `src/components/sections/contactsections/*` | `src/features/contact/components/*` | Contact sections/form. |
| `src/assets/*` | stays initially | Keep every original and association; optimized variants are traceable additions. |
| `public/vite.svg` | review after branding check | Starter asset; no early rename. |
| `eslint.config.js`, `postcss.config.js`, `tailwind.config.js`, `README.md` | stay at root | Shared configuration changes require Lead review. |

The six existing section directories are all covered. Their `index.jsx` barrels and paired CSS move only with their component. Check imported asset paths and case-sensitive CI after each move. Current CSS has root-absolute `/src/assets/...` references that need base-aware resolution before dual-host release. [CSS evidence](../../src/components/sections/homesections/IndustriesSection/IndustriesSection.css).

## Safe implementation slices

1. Freeze content snapshot, design tokens, API fixtures and owners. Fix public lint/routing defects in current locations.
2. Add public/admin build entries and admin auth shell without bulk moves; verify `/manage/` same-origin session/CSRF using Docker. Move public and admin source into `frontend/` in committed refactoring `766ac52`.
3. Backend creates schema, API, storage adapters, and explicit seed independently. Frontend consumes fixtures. Contract tests reconcile.
4. Move one public feature group at a time where it reduces duplicated data. Add admin editors incrementally against real endpoints and role tests.
5. Integrate, capture 126 public screenshots, test admin at mobile/tablet/desktop, rehearse migration/rollback, then stage manually.

For Windows case-only renames such as `Statbox.jsx` → `StatBox.jsx`, use an intermediate distinct path and a separate reviewed commit. Avoid circular imports: feature modules may import `shared`, but `shared` cannot import feature modules; admin can import shared UI/tokens but public pages cannot import admin.
