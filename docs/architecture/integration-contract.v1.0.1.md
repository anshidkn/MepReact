# Shared integration handoff — contract revision 1.0.1

This is the cross-agent acceptance checklist for [API v1.0.1](api-contract.md), [44-section registry](section-schema.v1.md), immutable [baseline-v1 fixture](../content/fixtures/baseline-content.v1.json), and [build interface](build-interface.md). The wire path `/api/v1` and `meta.apiVersion="1.0.0"` remain stable. Neither agent renames a field or changes the original source fixture independently.

## Content and publication

1. Map all **44 ordered `(page,section)` keys** from eight Page/template keys to the exact typed `content`, `media`, and `recordRefs` shapes. Preserve heading segment breaks, original strings, card order, visible media and CSS-linked media. The two detail templates resolve slugs at request time; do not create twelve duplicate detail pages. `node docs/testing/verify-section-contract.mjs` checks keys and form defaults; rendered 18-route parity remains required before first publication.
2. Seed six Services and six Projects with exact immutable baseline slugs, every original card/detail/scope/highlight/gallery string, ordered child ID, and existing image association. A Service/Project draft and its children form one publishable aggregate. Do not map the three home Project Excellence cards to Project records until owner approval resolves their original destinations.
3. Keep baseline asset path and SHA-256 provenance from `assets.sha256.v1.json` on each locally seeded `MediaAsset`. Public published payloads return HTTPS delivery `url`, `alt`, nullable verified dimensions/focal point, and media ID; they never reveal a private resume key. New replacement images create **new immutable** MediaAsset records; editing a page/service/project/collection draft swaps only its media reference. Old referenced originals remain available for old releases and rollback. Admin media replacement must preview before publish; gallery reorder updates stable gallery-item IDs/order transactionally and does not shuffle images or alt overrides.
4. A baseline seed inserts missing natural keys only and records `SeedLedger` tombstones. It never overwrites edited fields, reactivates archived records, or implicitly publishes. The reviewed first promotion atomically publishes site, eight page/template aggregates, six services, six projects, and four ordered collections into a complete `ContentRelease` map. Later publish swaps one aggregate revision into a new complete release map transactionally. The first public request receives `meta.releaseId`; all subsequent page render requests pin `?release=<id>`, including section `recordRefs`, collection reads and Service/Project details. A 410 restarts the whole render once. Old and new release content may not mix. Keep prior release maps at least 24 hours.

## Draft and collection operations

| Operation | Required concurrency token | Result |
|---|---|---|
| `PATCH /api/v1/admin/pages/{key}` metadata or `/section-order`; page `POST .../publish` | Parent **aggregate** ETag from page GET | Parent ETag changes on metadata, section, or order edit; publish creates a new release. |
| `PATCH /api/v1/admin/pages/{key}/sections/{sectionKey}` | That **child section** ETag from section GET | Section ETag changes; response also supplies `meta.parentETag`. No nested section write in page PATCH. |
| `PATCH/DELETE /api/v1/admin/{hero-slides|partners|industries|testimonials}/{id}` | Item ETag | Collection aggregate ETag also changes. Existing baseline item archive requires reference repair. |
| `PATCH /api/v1/admin/{collection}/order` and `POST .../publish` | Collection aggregate ETag | Full ordered ID list is atomic; publish snapshots the entire collection. |
| Service/Project PATCH, gallery/scope/offerings edit, publish | Service/Project aggregate ETag | Ordered owned children change the aggregate ETag. |

All draft writes use `If-Match`; stale token returns 409 `conflict` without a partial write. Public release-qualified ETags are for cache validation only and cannot authorize draft mutation. Preview is no-store and must show the draft with referenced records pinned consistently; it does not switch the active release.

## Form copy and security boundary

`contact.send_message.content.formCopy` and `careers.submit_resume.content.formCopy` use the exact [example payloads](examples/README.md). Baseline placeholders and Browse/Send text come from source; contact editorial subtitle stays `content.body`. Current accessibility labels from Frontend `2631a9f` are recorded as additions, and baseline per-field `helpText` is null. Admin may edit labels, placeholders, and help text through the two fixed section drafts; publication changes public display copy only. Field names and requiredness, message policy, MIME/signature/size limits, honeypot, challenge, rate limiting, private resume storage, permissions, and validation errors are server-owned and unaffected by copy. Frontend must not infer requiredness or upload policy from an editable `*` or text string.

## Build and ownership gate

Lead owns root `package.json`, `vite.config.js`, `admin.html`, and this contract. Frontend owns `src/adminMain.jsx`, branded admin UI, public Router base, and typed content rendering. Backend owns `backend/Dockerfile`, `backend/Dockerfile.dockerignore`, Django `/manage/` fallback and static collection. Backend's existing Docker ignore must allow `src/assets/variants/amemcogray-156.webp`, which the real admin entry imports, while excluding all other original assets, secrets, local DBs, dev uploads and audit outputs. See [Docker contract](docker-contract.md). Integration/QA verifies actual three-mode builds, nested `/manage/` refresh, 18 public direct loads, API examples/permissions/ETags, seed parity, and a disposable Docker image before enabling CMS publication. No production auto-deploy, migration, or content cutover is authorized by this handoff.
