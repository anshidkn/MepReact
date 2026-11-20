# CMS interface decision record

Status: **revised by Technical Lead, 2026-11-19**. The previous Django Admin primary-interface recommendation is superseded. The confirmed requirement is a branded React administration dashboard.

## Decision against the real inventory

The site has a fixed set of page sections, six services, six projects, three hero images, three unique partner logos, six industries, four testimonials, shared contact/footer values, and two submission types. [Inventory](../content/content-inventory.md). A custom dashboard is justified by the explicit administrator experience requirement, but it remains a **structured editor** for these records. It does not need a drag-and-drop page builder, generic CMS schema designer, fabricated analytics, or a second backend.

| Option | Result |
|---|---|
| Branded React dashboard + Django/DRF | **Selected.** Existing frontend skills and brand can be reused; backend owns auth, validation, permissions, revisions, and storage. More UI work than Django Admin, so shared components and contract tests are required. |
| Django Admin as primary interface | Rejected by updated requirement. May remain restricted at `/internal-admin/` for emergency operator maintenance, with separate authorization tests. |
| Hosted or self-hosted headless CMS | Adds another editorial service/auth/storage boundary while the project still needs a secure submissions backend. No demonstrated advantage for this finite record set. Revisit only if editorial scope changes. |

The admin SPA is served on the Django API origin under `/manage/` in the Docker image. This makes Django HTTP-only session cookies and CSRF practical without relying on cross-site cookies from a separate Render static hostname. Public React remains independently hosted. The dashboard may reuse design tokens and form primitives, but public page layout and admin information architecture are separate. The API remains the sole authority for edit/publish rights.

Required workflow: editor creates/changes a draft → sees validation and a private preview → publisher reviews and publishes → public API serves an immutable published revision → publisher may restore an earlier revision into a new draft. Audit events capture material actions. Submission reviewers have no implicit content-publishing rights; content editors have no implicit applicant-data rights. [Exact contract](api-contract.md), [UI specification](../design/ui-specification.md).
