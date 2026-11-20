# Existing content and media inventory

Snapshot scope: branch `audit/mep-foundation`, 2026-11-19. The source files listed here, not revised prose in this plan, are the canonical byte-for-byte extraction source. The [browser image manifest](../../../mep-browser-audit/output/image-manifest.md) lists **all 71 assets**, dimensions, sizes, and crop observations. No asset or displayed copy is approved for replacement. This same inventory drives both the public API and the branded React admin editors; the dashboard must not create a second source of truth.

## Routes and content blocks

| Public route(s) | Current content blocks and source | Proposed CMS record(s) |
|---|---|---|
| `/` | Hero carousel (3 images), partner strip (3 logos repeated), Trusted MEP, Why Choose Us, six core service cards, six industries, three Project Excellence cards, four testimonials, CTA. Four industry images are local and two are remote Unsplash URLs. Testimonial portraits are also remote URLs. [Composition](../../src/pages/Home.jsx); [industry source](../../src/components/sections/homesections/IndustriesSection/IndustriesSection.jsx), section copy in `src/components/sections/homesections/*` and [CTA](../../src/components/CtaSection/CtaSection.jsx). | `PageSection(home,*)`, `HeroSlide` ×3, `Partner` ×3 plus display sequence, `Service` references, `Industry` ×6, `Project` references only after broken home-card targets are approved, `Testimonial` ×4. |
| `/about` | Hero, intro, Trusted Partner, six MEP solution tiles, Mission/Vision/Values, trust numbers, Safety/Quality, CTA. [Composition](../../src/pages/AboutUs.jsx); `src/components/sections/aboutsections/*`. | `PageSection(about,*)`, service references for solution tiles, `SiteSettings` for repeated claims only if same exact copy. |
| `/services` | Hero, intro, six service cards. [Data](../../src/pages/Services.jsx); `src/components/sections/servicessections/*`. | `PageSection(services,*)`, ordered `Service` records. |
| `/services/{slug}` ×6 | Shared hero/tabs, breadcrumb, title/highlight, description, offering checklist, detail image. [Records](../../src/pages/ServiceDetail.jsx), [renderer](../../src/components/sections/servicessections/ServiceDetailSection/ServiceDetailSection.jsx). | `Service`, ordered `ServiceOffering`; fixed slug. |
| `/projects` | Hero, intro, experience section, six featured cards, **Numbers Trust section**, Projects CTA. A `stats` array exists in source but is unused; the rendered Numbers Trust component has its own copy. [Data](../../src/pages/Projects.jsx); [rendered stats component](../../src/components/sections/projectssections/ProjectsnumbersTrustSection/ProjectsNumbersTrustSection.jsx). | `PageSection(projects,*)`, ordered `Project` records; seed rendered Numbers Trust copy, not the unused page `stats` array. |
| `/projects/{slug}` ×6 | Project hero/tag, two description fields, scope groups/items, highlights, gallery, CTA. [Records](../../src/pages/ProjectDetail.jsx); `src/components/sections/projectssections/ProjectsDetailSections/*`. | `Project`, ordered scope/highlight/gallery children. |
| `/careers` | Hero, intro, Why Join, resume section/form. [Composition](../../src/pages/Careers.jsx); `src/components/sections/careersections/*`. | `PageSection(careers,*)`; private `CareerSubmission` for future submissions. |
| `/contact` | Hero, intro, contact/map, message section/form. [Composition](../../src/pages/ContactUs.jsx); `src/components/sections/contactsections/*`. | `PageSection(contact,*)`, `SiteSettings` for approved shared contact details; private `ContactSubmission`. |
| All routes | Logo/navigation, footer, Back To Top, CTA where used. [Navbar](../../src/components/Navbar/Navbar.jsx), [Footer](../../src/components/Footer/Footer.jsx), [App](../../src/App.jsx). | `SiteSettings`, navigation/CTA section fields; layout still in React. |

The six **service slugs** are `mechanical`, `electrical`, `plumbing`, `fire-fighting`, `low-current`, `amc`. The six **project slugs** are `luxury-residential-villa-dubai`, `commercial-office-building-sharjah`, `warehouse-facility-jebel-ali`, `retail-showroom-dubai`, `corporate-office-fit-out-abu-dhabi`, `residential-apartment`. These are public URL keys; seed and API must preserve them. [Route table](../../src/App.jsx), [service data](../../src/pages/ServiceDetail.jsx), [project data](../../src/pages/ProjectDetail.jsx).

## Image association map

All paths below are under `src/assets/`. Keep exact originals and current rendering order. Asset families are listed exhaustively; the external manifest carries per-file dimensions and checksums can be recorded at extraction.

| Current placement | Original assets | Source / preservation note |
|---|---|---|
| Header/footer brand | `amemcogray.svg`, `amemcowhite.svg`, `CaretDown.png`, `facebook.svg`, `instagram.svg`, `linkedin.svg` | [Navbar](../../src/components/Navbar/Navbar.jsx), [Footer](../../src/components/Footer/Footer.jsx). Both AMEMCO SVGs embed large raster data. |
| Home hero/partners | `first_image.png`, `second_image.png`, `third_image.png`; `logo-1.png`, `logo-2.png`, `logo-3.png` | [Home](../../src/pages/Home.jsx). Three partner logos display twice; seed three unique assets plus existing order, not six invented organizations. |
| Home narrative/services | `trusted_mep.png`, `silver_image.png`, `home_image_1.png`, `home_image_2.png`, `service_image1.png` through `service_image6.png` | [Home](../../src/pages/Home.jsx). Same service images used on About solution tiles; preserve shared associations. |
| Home industries/projects | `industries_bg.png`, `industry_slide_image1.jpg` through `industry_slide_image4.jpg`; two remote Unsplash industry image URLs; `projectexcellence_image1.png` through `projectexcellence_image3.png` | [Home](../../src/pages/Home.jsx), [Industries](../../src/components/sections/homesections/IndustriesSection/IndustriesSection.jsx). Six industry labels use four local plus two remote images; the carousel duplicates the six-item sequence for animation. Home project links currently do not map to valid project records; preserve images/copy until owner selects intended links. |
| About | `about_image1.png`, `about_image2.png`, `about_image3.png`, `about_mission.png`, `about_vision.png`, `mission_vision_bg.png`, `blue_shade_bg.jpg`, `silver_diamond.jpg` | [About](../../src/pages/AboutUs.jsx); section CSS. Do not conflate decorative background with editable content photo. |
| Service details | `service_detail1.png` through `service_detail6.png`, `red_diamond.png` | [Service data](../../src/pages/ServiceDetail.jsx); [Services Hero CSS](../../src/components/sections/servicessections/ServicesHeroSection/ServicesHeroSection.css). |
| Projects list/details | `projects_image1.png`, `projects_image2.png`, `projects_feature_image1.png` through `projects_feature_image6.png`, `project_gallery1.png` through `project_gallery9.png`, `gallery_bg.jpg`, `red_diamond1.png` | [Projects](../../src/pages/Projects.jsx), [detail records](../../src/pages/ProjectDetail.jsx). Six project records currently reuse the nine gallery files in differing orders; seed **exact** per-record ordering and flag photo authenticity. `project_gallery5.png` and `project_gallery6.png` are byte-identical according to browser audit. `red_diamond1.png` had no captured use. |
| Careers/contact/shared backgrounds | `join_team.png`, `resume_section.png`, `send_us.jpg`, `pages_bg.jpg`, `cta_bg.png`, `silver_shade.png`, `silver_diamond.jpg` | [Careers](../../src/pages/Careers.jsx), [Contact](../../src/pages/ContactUs.jsx), [CTA](../../src/components/CtaSection/CtaSection.jsx), section CSS. `pages_bg.jpg` is reused across inner-page heroes. |
| Shared CTA illustration | `engineer.png` | [CTA](../../src/components/CtaSection/CtaSection.jsx) and [Projects CTA](../../src/components/ProjectsctaSection/projectsctaSection.jsx); captured on many routes. Retain exact illustration. |

The 71 assets occupy roughly **124 MiB**; the largest include `industry_slide_image3.jpg` (6.79 MiB), `industries_bg.png` (5.83 MiB), `engineer.png` (5.29 MiB), and `projects_feature_image3.png` (5.18 MiB). Public media may be served through Cloudinary optimized variants after original upload and visual crop review. Keep originals as source of truth, carry focal point/alt metadata, and compare each variant at seven widths. [Measured evidence](../../../mep-browser-audit/output/image-manifest.md).

## Known content decisions pending approval

- Company identity varies: Projects page says **Al Muqayil** while most other text says **Al Masaya**. Do not harmonize without the official name. [Projects](../../src/pages/Projects.jsx), [Service detail](../../src/pages/ServiceDetail.jsx).
- Contact phone/map values vary or are unused in `ContactUs.jsx`; decide verified public details before centralizing. [Contact page](../../src/pages/ContactUs.jsx), [contact section](../../src/components/sections/contactsections/WeHereToHelpSection/WeHereToHelpSection.jsx).
- Four testimonials and project performance claims are existing text, not independently verified. Preserve display while requesting claim approval; do not fabricate replacements. [Testimonials](../../src/components/sections/homesections/TestimonialsSection/TestimonialsSection.jsx), [project records](../../src/pages/ProjectDetail.jsx).
- All project galleries reuse the same nine images and a warehouse gallery appears to show residential interiors. Association must be approved before replacing imagery. [Browser finding](../../../mep-browser-audit/report.md).
- Project detail record `subtitle` exists but renderer uses a fixed headline; preserve both the stored value and current rendered string until the content owner chooses. [Records](../../src/pages/ProjectDetail.jsx), [renderer](../../src/components/sections/projectssections/ProjectsDetailSections/ProjectDetailContent.jsx).
- The site has broken CTA destinations (`/quote`, `#`, old home project slugs). Treat target choice as editorial input, not permission to invent pages. [Browser finding](../../../mep-browser-audit/report.md).

## Admin editor coverage derived from inventory

| Admin area | Existing records/fields it must manage |
|---|---|
| Site and pages | Brand/contact/footer/navigation/social values; six page keys and their ordered, typed section copy, links, and media slots. |
| Home | Three hero slides, three unique partner logos with existing repeated display sequence, six industry labels/four images, three separate Project Excellence cards, four testimonials, and CTA copy/target. |
| Services | Six stable slugs, card text/media, detail copy, offering lists, order, visibility. |
| Projects | Six stable slugs, card and detail copy/media, scope groups/items, highlights, per-project gallery order, visibility. |
| Submissions | Private contact and career records with review status; resumes available only through permission-checked clean-file access. |
| Publish/history | Draft preview, validation, publish, revision history and restore for each aggregate. |

These are real record counts from source, not proposed dashboard statistics. The overview may report live counts from the database after implementation; it must not display fabricated analytics. [API/model contract](../architecture/api-contract.md).
