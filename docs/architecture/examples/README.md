# Reviewed API contract v1.0.1 examples

These JSON files are contract examples, not a claim that the API already exists. The service and project listing responses copy their marketing text and original image associations from `baseline-content.v1.json`; UUIDs and `cdn.example.test` delivery URLs are illustrative transport values. The section example retains the original hero line break. No example replaces the source fixture as the seed authority.

| File | Contract point |
|---|---|
| [home-hero.section.json](home-hero.section.json) | Complete `home.hero` section payload, including ordered slide IDs and exact heading segments. |
| [contact-form.section.json](contact-form.section.json) | Complete `contact.send_message` section with original subtitle, placeholders, Send label, and image association. |
| [career-form.section.json](career-form.section.json) | Complete `careers.submit_resume` section with original placeholders, Browse/Send labels, and image/CSS background associations. |
| [service-list.response.json](service-list.response.json) | First page of service listing, exact Mechanical card text, release pin and original image association. |
| [project-list.response.json](project-list.response.json) | First page of project listing, exact Luxury Villa card text and original image association. |
| [validation-error.json](validation-error.json) | HTTP 400 field validation shape. |
| [stale-draft-error.json](stale-draft-error.json) | HTTP 409 optimistic concurrency shape. |
| [session.response.json](session.response.json) | Anonymous same-origin CSRF bootstrap. |

Before production implementation, Backend generates full published 18-route responses from the seeded staging database and Frontend verifies them against the original rendered content. The sample UUIDs and CDN URLs must not be seeded.

The form examples retain the exact baseline-v1 placeholders and visible Browse/Send text. Baseline JSX has **no separate field labels or per-field help text**. Example `label` values reflect the accessible labels now present in Frontend commit `2631a9f`; `Message *`, `Message (Optional)`, `Upload your resume`, and `Selected resume file` are accessibility additions, not claims about original displayed copy. Example `helpText:null` means the source has no per-field editorial help. Contact subtitle stays in `content.body`. All sample UUIDs/URLs are transport illustrations; original files remain `src/assets/send_us.jpg`, `src/assets/resume_section.png`, and the career form CSS-linked `src/assets/cta_bg.png`. This contract revision does not mutate the baseline fixture or authorize new validation rules.
