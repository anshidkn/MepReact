# Dynamic CMS and media management — independent QA handoff

Status: implementation candidate on `fix/mep-cms-dynamic-media`, based on `047528239d0bd10d49b83376263ff042a2c4a369`. No merge, push, deployment, production CMS activation, or owner-review database mutation was performed. The synthetic test database is `C:\Users\hp\Desktop\MEP\mep-dynamic-qa-20261125\qa.sqlite3`; uploaded test bytes and screenshots are outside Git.

## Contract and behavior

- Compatible API contract revision **1.0.2**; `/api/v1` paths and wire `meta.apiVersion=1.0.0` stay stable. OpenAPI document version is 1.0.2. Frozen fixtures, source images, 44 fixed section keys, and original content are unchanged.
- The three seeded hero slides remain the baseline. The separately published HeroSlide collection, with pagination, now controls carousel membership and order. Slide images are individual records; heading, description, and CTA remain shared `home.hero` section fields. Unique per-slide copy, per-slide visibility flags, or arbitrary page/section creation require approved new schemas.
- Published Partner, Industry, Testimonial, Service, and Project collections control current membership/order. Historical page `recordRefs` arrays remain in snapshots for fixture compatibility. The three original partners retain the original two-pass display pattern; newly authored partners display once. Service/Project list-order publication reorders previously published card payloads only. Individual detail publication updates only that item's card/detail; another item's draft stays private.
- The public version endpoint is an uncached active-release probe. CMS pages poll every five seconds while visible and on visibility/online/page-show; changed releases are fetched through the release-pinned loader. No Redis or process-local cache is used. Public and admin JSON responses remain `Cache-Control:no-store`.
- `DELETE /api/v1/admin/media/{id}` means **archive**, not physical deletion. Only site admins can archive unused uploaded local/Cloudinary media, with a current media `If-Match`. Every relational draft reference, inline page JSON reference, and retained ContentRevision snapshot blocks archive with 409. The storage object, media ID, and delivery path remain intact after archive; original bundled/external media cannot be archived. Site admins can restore with a fresh `If-Match`. Editors can upload, search/filter, read usage, and update alt/focal metadata. Removing a page/collection reference does not delete the underlying asset.
- No automated physical garbage collection is enabled. `purge_orphan_media` is report-only. Eventual deletion requires an approved revision/release retention policy, expiry checks, storage inventory reconciliation, backup and recovery procedure, and a separate dry-run plus reviewed destructive operation. The same rule applies to local and Cloudinary objects.

## CRUD support matrix

| Content | Create | Edit | Reorder | Hide/remove | Restore | Publish |
|---|---|---|---|---|---|---|
| Pages | Fixed 8 keys only | Title/meta | Sections | Sections can be disabled | Whole page revision to draft | Whole page |
| Sections | Fixed 44 keys only | Typed text, media, enabled | Within page | Disable; no deletion | Whole page revision | Parent page |
| Hero slides | Add image item | Image association | Collection | Archive item | Collection revision to draft | Collection |
| Partners, industries, testimonials | Add item | Typed fields/media; testimonial portrait may be null | Collection | Archive item | Collection revision to draft | Collection |
| Services, projects | Add with immutable slug | Typed fields and owned child arrays/galleries | Dedicated list order | `visible=false` then publish unlists; DELETE archives only unpublished item | Published detail revision to draft while active | Detail and list order separately |
| Project gallery | Add/remove/replace item in parent draft | Alt override/media | Owned array order | Remove item from parent draft | Parent project revision to draft | Parent project |
| Footer, navigation, social, settings | Fixed site record; links can be added | Typed fields and media | Ordered link arrays | Disable/remove link | Site revision to draft | Site |
| Media asset | Validated multipart upload | Alt/focal metadata | N/A | Archive only unused uploaded media; no physical delete | Restore archived record | Referencing content publishes; media itself is not a public content revision |

Known limits: archived services/projects have no self-service unarchive endpoint; restore applies to a nonarchived record's historical revision. Required section image slots cannot be cleared; replace them with another ready image. Per-slide copy and a per-slide visibility flag are outside the frozen schema. No raw CMS page builder exists. Contact/careers submission endpoints remain disabled in the disposable environment and require separate production approval.

## Executed evidence

| Gate | Result | Evidence |
|---|---|---|
| Django full suite | PASS | 59/59 tests with compiled admin installed and disposable intake disabled, including archive/restore CSRF, role and stale ETag checks. |
| Django check/migrations | PASS | `manage.py check`, `makemigrations --check --dry-run`; migration `media_library.0003` applied only to disposable SQLite. |
| Fixture/section contract | PASS | `verify-fixtures.mjs` checksum and seed reference; `verify-section-contract.mjs` 44 sections. |
| Frontend lint/build isolation | PASS | `npm run lint`, `build:render`, `build:pages`, `build:admin`, `public-artifact-check.mjs`. |
| Original public parity | PASS | Real Chrome, 18 original routes × 320/375/430/768/1024/1280/1440/1920/2560 px = 162 comparisons after restoring three slides. Exact main text, headings/styles, image count/geometry/crop, CSS backgrounds, no new overflow or page errors. |
| Hero scale/freshness | PASS | Real Chrome with 3→4→6→10 slides, two open public contexts, keyboard/dots/mobile; first fresh API probe after each publish saw new release. Publish invocation through response/first probe took 300–844 ms; response to both open tabs updating took 3,385–4,728 ms. Historical release stayed at 3. |
| Media archive and publication | PASS | Rerun on the final compiled React admin: upload/alt/archive/restore; real Django media usage, 11th slide publish and image replacement; in-use and historical-reference archives each returned 409; prior release retained the older slide. Media Library shows 12 records per page at mobile width. |
| Service/project/collections/site lifecycle | PASS | Real authenticated Django plus Chrome public page: service text and list order, project gallery and list order, footer, industry add/archive, home heading preview/publish/restore, partner add/edit/order/archive, testimonial add/edit/remove portrait/restore. Draft isolation and stale list ETag 409 observed. |
| Eight admin screens at nine widths | PASS | Final compiled admin on real Django passed one complete 72/72 Chrome run. All screenshots captured, with no horizontal overflow, browser page errors, or visible alerts. |
| PostgreSQL, Docker, real Cloudinary, private R2, staging HTTPS | NOT VERIFIED | Disposable test used SQLite and local image storage. No external or production service was touched. |

Evidence folder: `C:\Users\hp\Desktop\MEP\mep-dynamic-qa-20261125`. Key machine-readable results: `browser-slides-freshness-results.json`, `browser-smoke-results.json`, `browser-media-lifecycle-results.json`, `browser-content-crud-results.json`, `browser-misc-crud-results.json`, and `screenshots\admin-9-widths-pagination\results.json`. Screenshot subfolders: `screenshots\smoke`, `screenshots\media`, `screenshots\crud`, `screenshots\admin-9-widths-pagination`.

## Independent QA acceptance

1. Review the dedicated-branch diff and migration. Verify no fixture, bundled image, production flag, secret, database file, or generated admin asset entered the commit.
2. On a new disposable database, seed/publish the exact baseline; run all Django tests, 44-section and fixture checks, lint and three builds, and verify public/admin artifact isolation.
3. Exercise 3/4/6/10 hero slides, image replacement, arrows/dots/keyboard and mobile dot scroll. Confirm draft isolation, immediate fresh API version, under-one-poll open-tab update, old release pin, and baseline restore.
4. Upload local test media; edit alt, search/filter, inspect usage, archive/restore when unused, verify no bytes deleted, and verify current draft or historical revision blocks archive. Repeat with a Cloudinary-compatible adapter in automated tests; real Cloudinary delivery stays a staging gate.
5. Verify service/project ordering and item publication do not leak another item's draft. Test 409 stale ETags, CSRF absence, editor versus site-admin archive permissions, invalid/archived media IDs, and collection add/edit/reorder/archive/restore.
6. Compare all 18 original routes at nine widths, direct load and refresh, with the bundled baseline. Inspect all eight admin screens and media picker/gallery/confirmation states. Keep contact/careers intake disabled.
