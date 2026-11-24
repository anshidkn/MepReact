# Public responsive issue register — 23 November 2026

## Method and evidence

Chrome full-page captures cover all 18 routes at 320×568, 375×667, 430×932, 768×1024, 1024×768, 1280×800, 1440×900, 1920×1080, and 2560×1440. The bundled and unmodified published baseline each have 162 captures. A separate 162-case Chrome run passes controlled extended headings, paragraphs, labels, service names and project descriptions through the real Django public API; a compact variant is also recorded. Variations are response interception in the disposable browser test only. `content-fit-audit.mjs` records every visible section, heading line, control, image fit, background position, page error, overflow and text/target geometry. Every full-page image and section atlas was visually inspected, including hero framing and the original media subjects. This goes beyond the automated geometry gate.

The owner-provided Figma overview screenshots were compared for Home, About, Services, service detail, Projects, project detail, Careers and Contact. They confirm the page sequence, original image associations and comparable interior-banner proportions used here. The overview images are too small for reliable pixel-level typography or focal-point measurements, so the Chrome captures remain the measurement evidence.

Evidence root: `C:\Users\hp\Desktop\MEP\content-fit-evidence`. Baseline full pages are `verified-bundled-final/<width>/<route>.jpg` and `verified-cms-final/<width>/<route>.jpg`; extended and compact variants are `verified-extended-final/<width>/<route>.jpg` and `verified-compact-final/<width>/<route>.jpg`. Section-by-section mobile/desktop atlases are in each set's `atlases` folder. Each directory has `results.json`. After the final 2px footer target correction, the stricter mobile/tablet captures are in `verified-mobile-targets-bundled` and `verified-mobile-targets-cms`; compact 320px is in `verified-compact-targets`. Before banners are in `before-hero-crops`; corrected banners in `verified-heroes-cms`, `verified-heroes-bundled` and final full-page sets. The independent prior F6 QA evidence is `C:\Users\hp\Desktop\MEP\mep-qa-f6-20261122\backend\qa-f6-review`.

## Verification result

- **648/648 prior full-page Chrome scenarios** across bundled baseline, real Django baseline, and controlled extended/compact CMS responses. Each set has 18 routes × 9 widths and no recorded clipped text/controls, outside text, failed or distorted main image, script error, or failed selected target. The inherited 1px Home width at 320 was isolated and corrected in CF-10 below.
- **144/144 post-correction mobile/tablet Chrome scenarios** (72 bundled + 72 CMS) passed the expanded check of every visible link and button. **18/18** compact CMS scenarios at 320px also passed with short link labels.
- **162/162** bundled-versus-real-Django parity cases passed at nine widths, checking public text, headings, image associations/layout, backgrounds and release pins. **162/162** current bundled interior banners and **162/162** CMS banners passed measured height/heading comparisons.
- Focused pagination, service-tab, editorial-copy and footer target tests passed in both modes at 320, 375, 430 and 768px. Ten ordered gallery images and lightbox behavior passed at 320/768/1280 using a synthetic tenth item in a real Django reply. Public 503/incomplete/410 states passed with controlled fault injection. Bundled and CMS smoke each passed 36 route loads plus navigation, gallery and form-state interactions; contact/careers receipt responses in smoke are mocked.
- `npm run lint`, `npm run build:render`, `npm run build:pages`, `npm run build:admin`, and `node tests/frontend/public-artifact-check.mjs` passed after the final CSS change.

## Confirmed defects and disposition

| ID | Section / widths | Before evidence | Correction and after evidence |
| --- | --- | --- | --- |
| CF-01 | Home hero at 320–430: extended headline crowded the navigation; fixed height limited long copy | `before-hero-crops/320/home.jpg`; initial extended sweep | Content-sized hero, balanced headline and space for controls. `verified-extended-final/320/home.jpg` |
| CF-02 | About, Careers and Contact banners at 320–1440 were markedly shorter than the comparable Projects banner; heading and following-section rhythm differed | `before-hero-crops/320/about.jpg`, `before-hero-crops/768/about.jpg`, `before-hero-crops/1280/projects.jpg` | Shared interior-banner minimums and heading spacing while retaining the existing template distinctions and original backgrounds. `verified-heroes-cms/<width>/{about,projects,careers,contact}.jpg` |
| CF-03 | Original wide banner crop hid much of the workers' helmets at 1920/2560 | `before-hero-crops/2560/about.jpg` | Shared 20% vertical wide-screen framing; explicit CMS focal points still take precedence. `verified-extended-final/2560/about.jpg` |
| CF-04 | Home and testimonial pagination exposed 8–29px hit areas on phones (F6-PUB-01) | Independent F6 `defect-hero-dots-320.jpg`, `defect-testimonial-dots-320.jpg` | 44px button hit areas, original dot appearance. `content-fit-qa.mjs`, `verified-bundled-final/320/home.jpg` |
| CF-05 | All six service hero tabs at 768 used 10px text and 36px height (F6-PUB-02) | Independent F6 service-tab crops | 14px text, at least 44px targets and wrapping tabs. `content-fit-qa.mjs`, `verified-cms-final/768/service-mechanical.jpg` |
| CF-06 | About value copy, six Projects card descriptions and Contact intro were 12px on phones/tablet (F6-PUB-03) | Independent F6 `F6_INDEPENDENT_PUBLIC_QA.md` | 14px minimum, 1.55 line height. `content-fit-qa.mjs`, final 320/768 full pages |
| CF-07 | Longer CMS navigation, CTA and form labels could crowd fixed controls; project overlays could hide long titles | Initial extended content sweep | Navigation switches to its existing compact menu when measured labels do not fit; controls wrap, retain touch height, and overlays scroll. `verified-extended-final` full pages and metrics |
| CF-08 | CMS media focal point was discarded before `<img>`/background rendering | `content-fit-media.mjs` before implementation | Propagate media objects to existing components and use their focal point for `object-position`/`background-position`; original URLs and item order remain. `content-fit-media.mjs` |
| CF-09 | Footer “Home” link measured 39–42px wide at 320–768 (44px tall) | `verified-cms-final/results.json`, `controls` on `home` | 44px minimum link width. `content-fit-qa.mjs` checks every footer link at 320–768 |
| CF-10 | Home trusted-MEP stats section at 320 increased document width from 320px to 321px; the right flex child was 321px wide and its two minimum-width cards could not fit | Prior independent F6 320 result, `figma-cta-after-bundled/320/home.jpg`, local Chrome `debug-home-320.mjs` | Bound the text column to the available width, reduce narrow-screen side margins, and stack the two stats at 375px and below. Bundled and real Django `figma-cta-home-overflow-final-{bundled,cms}/{320,375}/home.jpg` have zero overflow and legible stats. |
| CF-11 | Shared red engineer CTA on Home, About, Services, six service details, Projects and six project details: person scale/overlap, card spacing and outlined button differed from the owner's high-resolution Figma reference | Owner CTA reference (23 November); `verified-bundled-final/1280/home.jpg` and the prior CTA rows in the section atlases | Shared responsive card rules align the engineer bottom with the card, expose the helmet above it, place copy beside the person at desktop widths, and use the Figma white pill CTA. `figma-cta-sections-{bundled,cms}-final/<width>-{home,project}.png` and `figma-cta-browser.mjs` check nine widths in both modes. |

## Route and section review

Every row was checked at **all nine widths** in bundled baseline, real Django published baseline, and controlled extended CMS content. Header/navigation, CTA or form end, and footer were inspected with each row. “Fit verified” describes the corrected layout and source-image presentation, not editorial approval.

| Route | Sections visually inspected from hero to footer | Result / open item |
| --- | --- | --- |
| `/` | Home hero and pagination; partner strip; trusted MEP; Why Choose; core services; industries; project excellence; testimonials/pagination; CTA; footer | CF-01, 04, 07, 08, 10, 11 corrected |
| `/about` | Hero; intro; trusted partner; MEP solutions; mission/vision/values; numbers; safety/quality; CTA; footer | Fit verified; CF-02, 03, 06, 07 corrected |
| `/services` | Hero; intro; six service cards; CTA; footer | Fit verified; CF-02, 03, 07 corrected |
| `/services/mechanical` | Hero/tabs; mechanical detail/offer cards/image; CTA; footer | Fit verified; CF-05, 07, 08 corrected |
| `/services/electrical` | Hero/tabs; electrical detail/list/image; CTA; footer | Fit verified; CF-05, 07, 08 corrected |
| `/services/plumbing` | Hero/tabs; plumbing detail/list/image; CTA; footer | Fit verified; CF-05, 07, 08 corrected |
| `/services/fire-fighting` | Hero/tabs; fire-fighting detail/list/image; CTA; footer | Fit verified; CF-05, 07, 08 corrected |
| `/services/low-current` | Hero/tabs; ELV detail/list/image; CTA; footer | Fit verified; CF-05, 07, 08 corrected |
| `/services/amc` | Hero/tabs; maintenance detail/list/image; CTA; footer | Fit verified; CF-05, 07, 08 corrected |
| `/projects` | Hero; intro/image; experience; six featured project cards; numbers; CTA; footer | Fit verified; CF-02, 03, 06, 07 corrected |
| `/projects/luxury-residential-villa-dubai` | Shared hero; detail/photo; scope; highlights/photo; gallery; CTA; footer | Fit verified; CF-07, 08 corrected |
| `/projects/commercial-office-building-sharjah` | Shared hero; detail/photo; scope; highlights/photo; gallery; CTA; footer | Fit verified; inherited residential editorial headline awaits owner decision |
| `/projects/warehouse-facility-jebel-ali` | Shared hero; detail/photo; scope; highlights/photo; gallery; CTA; footer | Fit verified; inherited residential editorial headline awaits owner decision |
| `/projects/retail-showroom-dubai` | Shared hero; detail/photo; scope; highlights/photo; gallery; CTA; footer | Fit verified; inherited residential editorial headline awaits owner decision |
| `/projects/corporate-office-fit-out-abu-dhabi` | Shared hero; detail/photo; scope; highlights/photo; gallery; CTA; footer | Fit verified; inherited residential editorial headline awaits owner decision |
| `/projects/residential-apartment` | Shared hero; detail/photo; scope; highlights/photo; gallery; CTA; footer | Fit verified; CF-07, 08 corrected |
| `/careers` | Hero; intro; Why Join; resume form including file selector; footer | Fit verified; CF-02, 03, 07 corrected |
| `/contact` | Hero; intro; contact details/map; message form; footer | Fit verified; CF-02, 03, 06, 07 corrected |

## Limits and decisions

- The four nonresidential project pages inherit the frozen “High-End Residential Development” heading (prior F6-PUB-04). It is editorial content, not a fitting defect. The owner/Lead must approve replacement copy; no CMS or bundled text was changed.
- External map iframe sometimes appears white in full-page Chrome captures even when a normal scrolled viewport renders its pin (prior independent QA captured the latter). Production map availability was not tested.
- These captures use local Chrome and a disposable Django SQLite publication. Controlled variations are mocked response bodies based on **real** public API replies; the unchanged baseline is real Django. No production CMS cutover, live intake, merge, push or deploy is part of this review.

## Figma CTA and image-placement follow-up — 23 November

The owner supplied a detailed 960×416 CTA reference. Its card spans approximately 771×225px. The visible engineer is approximately 183px wide (24% of the card), his helmet rises approximately 62px above the card, and his lower body ends at its bottom edge. The heading starts approximately 33% across the card. These proportions guided the shared CSS; they were not treated as hardcoded screen coordinates. The original transparent engineer asset, red background, text, and `/contact` destination remain. Both CTA components now use one stylesheet. The CMS component receives the complete media object, retaining its focal metadata.

New after captures: `figma-cta-final-bundled` and `figma-cta-final-cms` each contain 18 routes × nine viewport widths, from navigation to footer. The disposable Django database was copied before the CMS run; the published content is real, while `figma-cta-after-extended-cms` and `figma-cta-after-compact-cms` intercept responses only for controlled copy variations. The focused CTA section captures and measured card, engineer, heading and button geometry are in `figma-cta-sections-{bundled,cms}-final`. The before CTA is visible near the bottom of `verified-bundled-final/<width>/home.jpg` and in the prior `atlases/*-desktop.jpg` CTA rows. At 1280px after correction, the card is 1100px wide, the visible engineer is about 265px wide, the title starts 33% across, and the helmet rises about 70px above the card.

The 23 November follow-up passed 324/324 final bundled and real-Django baseline full-page cases, 162/162 long-copy CMS cases, 18/18 short-copy shared-CTA cases, 36/36 focused CTA geometry cases across bundled and CMS, and 162/162 bundled-versus-real-Django parity cases at the nine widths. All final baseline and long-copy records have zero strict overflow, clipped/outside text, page-error, or distorted-image findings. Bundled and CMS smoke tests each passed 36 route loads and the tested interactions. Lint, render/Pages/admin builds, artifact isolation, and the real-Django media-association/focal-point check passed. The final baseline screenshot sweeps are recorded in the two `figma-cta-final-*` directories.

The previously inspected mobile and desktop section atlases cover hero backgrounds, people, service cards, project thumbnails, six detail galleries, forms and footer for all 18 routes. The new full-page captures recheck those associations after the shared CTA change. The overview Figma images supplied for other pages do not have enough resolution for precise image-focal measurements; no unapproved crop or asset replacement was inferred from them. Four nonresidential project editorial headlines and external map availability retain the limits described above.
