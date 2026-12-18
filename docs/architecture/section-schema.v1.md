# Page-section payload registry — compatible API contract v1.0.2

This registry is normative for page-section responses and `GET/PATCH /api/v1/admin/pages/{key}/sections/{sectionKey}`. It covers the **44 rendered section instances** in [baseline fixture](../content/fixtures/baseline-content.v1.json): six page keys plus service/project detail templates. The fixture retains exact source text, line breaks, props, ordering and provenance; implementation maps those values into these semantic fields without rewriting copy. Revision 1.0.1 added `content.formCopy` to the two existing form sections. Revision 1.0.2 leaves all field names and fixture values intact and treats seeded list `recordRefs` as historical baseline metadata; separately published collections now control current membership and order.

## Common shape and null rules

```json
{
  "key": "hero",
  "type": "home_hero",
  "order": 0,
  "enabled": true,
  "content": {},
  "media": {},
  "recordRefs": {}
}
```

`key,type,order,enabled,content,media,recordRefs` are **required and non-null** on every section. `order` is an integer ≥0, unique within a page. `enabled` is boolean. `content`, `media`, `recordRefs` are objects, even when empty. Unknown keys are rejected with 400. In the table below, **all listed fields are required and non-null unless suffixed `?` (optional, omit when absent) or `|null` (required key whose value may be null)**. Empty string is not a substitute for null; an originally empty string in the baseline is retained if visibly meaningful. Optional fields may not be sent as null unless `|null` is stated.

Reusable types: `Heading = {segments:[{text:string,emphasis:boolean,breakAfter:boolean}]}` (nonempty, exact display order and explicit `<br />` boundaries); `Action = {label:string,target:string|null}`; `Media = {id:UUID,url:HTTPS string,alt:string,width:int|null,height:int|null,focalPoint:{x:number,y:number}|null}`; `TextItem = {id:UUID,order:int,text:string}`; `Stat = {id:UUID,order:int,number:string,labelLines:string[]}`. For migration fixtures, each media item also carries `sourcePath`/SHA-256 provenance server-side; those fields are not public response keys. External Unsplash defaults have provider `external_url` and URL, with no local SHA-256.

`FormFieldCopy = {label:string|null,placeholder:string|null,helpText:string|null}`. `formCopy.fields` is a fixed object keyed by the submission field names specified in the two rows below; it must not contain `websiteTrap`, `challengeToken`, or server-only fields. Each field has all three keys, including explicit null for absent baseline copy. Contact `formCopy` also has `submitButtonLabel:string`. Careers `formCopy` has `browseButtonLabel:string`, `selectedFileLabel:string`, and `submitButtonLabel:string`. The contact subtitle is already `content.body`; no second copy is introduced. The [form examples](examples/README.md) provide exact baseline placeholders and buttons plus provenance for accessibility labels added by the Frontend Agent. Labels and help text are editorial display text. Required fields, allowed MIME/extensions, file size, length limits, challenge, anti-spam, server error codes, and eligibility to submit are code/policy validation rules and cannot be weakened by a content edit. The frontend derives `required`, `type`, `accept`, and constraints from the fixed form definition, never from an asterisk in editable copy.

`Action.target=null` is allowed solely for the existing inert home hero CTA in a baseline-imported record, including its initial published parity snapshot, with a `legacyDestinationReview` flag. Existing broken raw targets remain in the extraction fixture and baseline publication with review flags; any newly created or changed action must have a reviewed internal route or HTTPS target. Publication of corrected destinations needs owner approval. Rich HTML and arbitrary CSS/JS are rejected. Text is escaped on render. Media slots in the table are `Media` unless marked nullable. A decorative slot may remain the bundled original until its Cloudinary association is approved.

## Exact section fields

| Page.section / type | Required `content` fields | Required `media` slots | Required `recordRefs` fields | Optional / nullable notes |
|---|---|---|---|---|
| home.hero / `home_hero` | `heading:Heading,body:string,action:Action` | none | `slideIds:UUID[]` retained historical baseline field | Three exact seeded IDs remain in baseline snapshots. Since v1.0.2, the separately published HeroSlide collection determines carousel membership/order. Shared copy stays here; `action.target|null` legacy only. |
| home.partners / `partners` | none | none | `partnerDisplayIds:UUID[6]` historical baseline field | Three unique Partner records repeat in the exact baseline display pattern. Published Partner collection controls current membership/order; authored partners display once. |
| home.trusted_mep / `text_media` | `heading:Heading,body:string` | `primary,decorative` | none | — |
| home.why_choose_us / `checklist_media` | `heading:Heading,items:TextItem[6]` | `primary,secondary` | none | — |
| home.core_services / `home_service_cards` | `heading:Heading,body:string,cards:HomeServiceCard[6],action:Action` | none | none | `HomeServiceCard={id,order,title,subtitle,description,image:Media}`; keep copy distinct from Services listing. |
| home.industries / `industries` | `heading:Heading,body:string` | `background` | `industryIds:UUID[6]` historical baseline field | Published Industry collection controls membership/order. UI duplicates the current sequence for animation; database does not duplicate records. |
| home.project_excellence / `home_project_cards` | `heading:Heading,body:string,cards:HomeProjectCard[3]` | none | none | `HomeProjectCard={id,order,title,description,image:Media,target:string}`; raw legacy targets flagged. |
| home.testimonials / `testimonials` | `heading:Heading` | none | `testimonialIds:UUID[4]` historical baseline field | Published Testimonial collection controls membership/order. Portrait URLs preserved, claims flagged. |
| home.cta / `cta` | `heading:Heading,body:string,action:Action` | `background,illustration` | none | Same rendered component/defaults on several routes, but page revisions may differ later. |
| about.hero / `inner_hero` | `heading:Heading` | `background` | none | — |
| about.intro / `text_media` | `eyebrow:string,heading:Heading,body:string` | `primary` | none | — |
| about.trusted_partner / `text_media` | `eyebrow:string,heading:Heading,paragraphs:string[2]` | `primary,background` | none | — |
| about.mep_solutions / `solution_cards` | `eyebrow:string,heading:Heading,cards:SolutionCard[6]` | `background` | none | `SolutionCard={id,order,title,subtitle,icon:Media,target:string}`; current `#` targets flagged. |
| about.mission_vision_values / `mission_vision` | `mission:{heading:Heading,body:string},vision:{heading:Heading,body:string},valuesHeading:Heading,values:ValueCard[5]` | `mission,vision,background` | none | `ValueCard={id,order,title,description}`. |
| about.numbers_trust / `stats` | `heading:Heading,stats:Stat[4]` | `background` | none | Preserve label line splits. |
| about.safety_quality / `text_media` | `heading:Heading,body:string` | `primary` | none | — |
| about.cta / `cta` | `heading:Heading,body:string,action:Action` | `background,illustration` | none | — |
| services.hero / `services_hero` | `heading:Heading,showTabs:boolean` | `background,decoration` | none | Existing listing uses `showTabs=false`. |
| services.intro / `intro` | `eyebrow:string,heading:Heading,body:string` | none | none | — |
| services.grid / `service_grid` | none | none | `serviceSlugs:string[6]` historical baseline field | Ordered published Service list controls membership; no duplicated card copy. |
| services.cta / `cta` | `heading:Heading,body:string,action:Action` | `background,illustration` | none | — |
| projects.hero / `inner_hero` | `heading:Heading` | `background` | none | — |
| projects.intro / `text_media` | `eyebrow:string,heading:Heading,body:string` | `primary` | none | The page passes unused `image2`; preserve in raw fixture, do not present as displayed media. |
| projects.experience / `text_media` | `heading:Heading,body:string` | `primary,background` | none | — |
| projects.featured / `project_grid` | `heading:Heading` | none | `projectSlugs:string[6]` historical baseline field | Ordered published Project list controls membership; current card descriptions are separate from detail copy. |
| projects.numbers_trust / `stats` | `heading:Heading,stats:Stat[4]` | `background` | none | Rendered component; unused page-local `stats` array is **not** the source. |
| projects.cta / `cta` | `heading:Heading,body:string,action:Action` | `background,illustration` | none | Projects CTA differs from standard CTA. |
| careers.hero / `inner_hero` | `heading:Heading` | `background` | none | — |
| careers.intro / `intro` | `eyebrow:string,heading:Heading,body:string` | none | none | Preserve three title fragments and break. |
| careers.why_join / `checklist_media` | `heading:Heading,body:string,items:TextItem[5]` | `primary,background` | none | — |
| careers.submit_resume / `form_intro` | `heading:Heading,formCopy:{fields:{firstName,lastName,email,phone,expertise,experience,resume,message}:FormFieldCopy,browseButtonLabel:string,selectedFileLabel:string,submitButtonLabel:string}` | `primary,background` | none | `background` is the CSS-linked `cta_bg.png`, not a page prop. Original placeholders and Browse/Send remain exact; original source supplied no separate field labels or help text. |
| contact.hero / `inner_hero` | `heading:Heading` | `background` | none | — |
| contact.intro / `intro` | `eyebrow:string,heading:Heading,body:string` | none | none | — |
| contact.here_to_help / `contact_details` | `heading:Heading,body:string,contact:{address,phone,email,website},map:{lat,lng}` | `background` | none | Page contact details are editable separately from the footer. Set both coordinates to `null` to search by the section's address. |
| contact.send_message / `form_intro` | `heading:Heading,body:string,formCopy:{fields:{firstName,lastName,email,phone,company,message}:FormFieldCopy,submitButtonLabel:string}` | `primary` | none | Current subtitle becomes body. Original source supplied no separate field labels or per-field help text. |
| service_detail.hero / `services_hero` | `heading:Heading,showTabs:boolean` | `background,decoration` | `serviceSlugs:string[6]` historical baseline field | Tabs follow the published Service list. `activeSlug:string` is route-derived and **not persisted**. |
| service_detail.detail / `service_detail` | `breadcrumbLabel:string,offersLabel:string,offersHeading:Heading` | `background` | `serviceSlug:string` | Service-specific copy/offerings/image come from a pinned Service revision. |
| service_detail.cta / `cta` | `heading:Heading,body:string,action:Action` | `background,illustration` | none | — |
| project_detail.hero / `inner_hero` | `heading:Heading` | `background` | none | — |
| project_detail.content / `project_content` | `breadcrumbLabel:string,fixedHeading:Heading` | none | `projectSlug:string` | Current fixed heading is displayed despite each Project having a `subtitle`; preserve both. |
| project_detail.scope / `project_scope` | `heading:Heading` | `background` | `projectSlug:string` | Groups/items from pinned Project revision. |
| project_detail.highlights / `project_highlights` | `heading:Heading` | none | `projectSlug:string` | Highlight text and main image from pinned Project revision. |
| project_detail.gallery / `project_gallery` | `heading:Heading` | `background` | `projectSlug:string` | Nine ordered images from pinned Project revision. |
| project_detail.cta / `cta` | `heading:Heading,body:string,action:Action` | `background,illustration` | none | — |

The `service_detail` and `project_detail` rows are **template definitions**, not 12 separately editable Page records. Their domain references are resolved per route. Baseline fixture includes `sourceExpression` values for route-derived props; those are not literal defaults to write to Postgres.

The 44 `(page,section)` keys in this table match the 44 keys in the immutable baseline fixture. `npm run` is not needed for the registry check: `node docs/testing/verify-section-contract.mjs` checks exact key coverage, order, original form placeholders/buttons, and required form-copy fields. This establishes structural representability; full 18-route DOM/text/media parity remains a separate integration gate before the first CMS publication.

## Migration parity requirement

The extraction fixture includes raw JSX text, default props, page props, domain arrays, CSS-linked asset provenance, and a full source-literal catalog. A deterministic mapper must produce the fields above and a mapping report from each field to source path/line or asset SHA. Before first publish, compare rendered DOM text and line breaks at all 18 routes to the baseline; fail if a visible source token has no mapped field or an association changes. Admin-created content is later governed by this schema, not source line numbers.
