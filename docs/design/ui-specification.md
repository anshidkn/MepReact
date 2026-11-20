# Public site and branded admin UI specification

Status: design handoff for review, grounded in current CSS and [browser audit](../../../mep-browser-audit/report.md). Preserve the existing public design and every default image/text. Admin is a new interface that belongs to the brand, not a copy of the public hero layouts.

## Verified design baseline

| Token/behavior | Verified source | Use in admin |
|---|---|---|
| Primary red `#c41e3a`, dark red `#a01729` | [App.css](../../src/App.css), [Tailwind config](../../tailwind.config.js) | Primary actions, active nav, focus/validation accents; test contrast on white/gray. |
| Dark text/background `#1a1a1a`, light gray `#f8f9fa` | [App.css](../../src/App.css) | Text, panels, app shell; do not use low-contrast red as body text. |
| Navbar gray `#6C6C6C`, white nav text | [Navbar.css](../../src/components/Navbar/Navbar.css) | Header/side-nav brand reference; admin may use white surface with red active state if contrast and usability improve. |
| Poppins 300–700 with system fallback | [index.css](../../src/index.css) | Consistent typography; avoid loading a second font. |
| Max-width 1200px and 20px container padding; common button 12×30px and 5px radius | [App.css](../../src/App.css) | Base spacing proportions; admin uses a documented 4/8/12/16/24/32px spacing scale as a **new proposed** token system. |
| AMEMCO gray/white logos | [Navbar](../../src/components/Navbar/Navbar.jsx), [Footer](../../src/components/Footer/Footer.jsx) | Login/admin shell logo without changing company wording; choose contrast-appropriate variant. |

The source includes CSS/Tailwind and section-specific rules; extract shared tokens incrementally. Do not restyle public pages to resemble the dashboard. Confirm legal company display name before any branding text change.

## Public UI requirements

- Keep Home, About, Services, six service details, Projects, six project details, Careers, Contact, shared navbar/footer, all existing sections, imagery, and copy recognizable. Use measured screenshots as baseline, with documented defect fixes.
- Navigation and every CTA need real destinations. Link targets with disputed intent require owner approval; do not create a blank `/quote` page or silently map old home slugs. Use Router links/base-aware URLs.
- At 320–1440px, eliminate observed tiny 7–8px service tabs, 1–2px resize overflow, severe unapproved cover crops, and oversized image delivery. Preserve original files, add responsive variants/focal points, explicit aspect ratios, and loading states. Review compositions at every width.
- Desktop Services menu and mobile toggles must be keyboard/touch accessible with correct expanded semantics. Gallery is a dialog with keyboard entry, arrows, Escape, focus trap/return and descriptive alt text. Sliders respect reduced motion.
- Contact/career forms have visible labels, required markers matching server rules, field errors, pending state, receipt success, retryable failure, and no console PII. API failures show clear state; published content must not silently fall back to outdated bundled copy after CMS cutover.
- Use a deliberate not-found page, empty state, error/retry state, per-route title/description/canonical metadata, and loading skeletons that do not imply submission success.

## Admin information architecture

At `/manage/` on the Django origin:

| Screen | Required UI and real data |
|---|---|
| Login | Logo, username/email and password, validation, rate-limit/error state, secure logout. No persistent browser token. |
| Overview | Actual published/draft service/project counts, unread contact/career counts, pending media, recent permitted audit events. Link to actionable lists; no fabricated charts. |
| Pages | Six page keys; ordered sections with typed fields and current-media previews. Home hero/banner, industries, partners, testimonials, CTAs; About/Services/Projects/Careers/Contact copy and image slots. |
| Services | Search/order/status list, six stable slug editors, card/detail copy, offerings, images, visibility. |
| Projects | Search/order/status list, six stable slug editors, scope groups/items, highlights, gallery ordering/alt/focal preview, images, visibility. |
| Media | Upload with client hint and server errors; list/preview, dimensions/alt/focal metadata, usage references. Block deletion of referenced media. No private resumes in public media library. |
| Site | Brand/contact/map/social/navigation/footer values with verified-value review flags and safe URL validation. |
| Submissions | Separate contact and careers lists/details, read/review status. Resume download visible only to authorized reviewer and only after clean scan; clear retention state. |
| History | Revision list/diff, author/time, preview, restore-to-draft, explicit publish. Audit log visible by role. |

## Admin interaction and responsive rules

- Shell: desktop left sidebar plus top bar with current user/role and logout; tablet collapsible sidebar; mobile drawer with focus management and visible page title. Navigation remains operable at 320px and does not cover save actions.
- Reusable controls: labeled text/textarea/select, media picker/uploader, ordered list editor, table/list card, confirmation dialog, status badge, inline field error, toast/alert, empty/loading/error panels. Tables reflow to cards on narrow screens; no horizontal page scrolling. Sticky save bar may be used if it does not hide content.
- Each editor shows **Draft**, **Published**, **Unpublished** or **Changed since publish** using server state; never infer publication from local React state. Save draft, Preview, Publish, Restore have distinct action labels, authorization, confirmation where appropriate, and request-result feedback. Unsaved-change navigation prompts protect editing work. A stale If-Match response offers reload/compare, not silent overwrite.
- Login expiration clears sensitive UI state and returns to login. Every role sees only its permitted routes/actions, while backend authorization remains mandatory. Errors never expose secrets, applicant data, storage keys, or raw stack traces.
- Use semantic headings/landmarks, visible focus, keyboard navigation, dialog trap/return, labels, announced validation/status, sufficient contrast, and pointer targets at least 44×44 CSS px where feasible. Respect reduced motion.
- QA viewport anchors: admin 320/375/430 mobile, 768 tablet, 1024/1280/1440 desktop. Capture login, overview, representative page/service/project editor, media, submissions, and history at these widths, then test all workflows with keyboard.

Dashboard form/table design tokens should be defined centrally after a verified visual prototype. The red/gray/Poppins/logo baseline is confirmed; any new shadow/radius/spacing palette is a proposed extension and requires design review, not an assertion that it already exists.
