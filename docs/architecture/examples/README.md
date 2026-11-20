# Reviewed API v1.0.0 examples

These JSON files are contract examples, not a claim that the API already exists. The service and project listing responses copy their marketing text and original image associations from `baseline-content.v1.json`; UUIDs and `cdn.example.test` delivery URLs are illustrative transport values. The section example retains the original hero line break. No example replaces the source fixture as the seed authority.

| File | Contract point |
|---|---|
| [home-hero.section.json](home-hero.section.json) | Complete `home.hero` section payload, including ordered slide IDs and exact heading segments. |
| [service-list.response.json](service-list.response.json) | First page of service listing, exact Mechanical card text, release pin and original image association. |
| [project-list.response.json](project-list.response.json) | First page of project listing, exact Luxury Villa card text and original image association. |
| [validation-error.json](validation-error.json) | HTTP 400 field validation shape. |
| [stale-draft-error.json](stale-draft-error.json) | HTTP 409 optimistic concurrency shape. |
| [session.response.json](session.response.json) | Anonymous same-origin CSRF bootstrap. |

Before production implementation, Backend generates full published 18-route responses from the seeded staging database and Frontend verifies them against the original rendered content. The sample UUIDs and CDN URLs must not be seeded.
