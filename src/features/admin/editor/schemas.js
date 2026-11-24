// The fixed v1.0.1 field registry. Unknown response fields are never offered for editing.
const text = (label) => ({ kind: 'text', label });
const long = (label) => ({ kind: 'long', label });
const bool = (label) => ({ kind: 'boolean', label });
const number = (label) => ({ kind: 'number', label });
const media = (label) => ({ kind: 'media', label });
const object = (label, fields) => ({ kind: 'object', label, fields });
const array = (label, item, { create, removable = true } = {}) => ({ kind: 'array', label, item, create, removable });

const headingPart = object('Heading segment', { text: text('Text'), emphasis: bool('Emphasis'), breakAfter: bool('Line break after') });
const heading = (label = 'Heading') => object(label, { segments: array('Segments', headingPart, { create: () => ({ text: '', emphasis: false, breakAfter: false }) }) });
const action = object('Action', { label: text('Label'), target: text('Target') });
const textItem = object('Text item', { text: long('Text') });
const newOwnedTextItem = () => ({ order: 0, text: '' });
const stat = object('Statistic', { number: text('Number'), labelLines: array('Label lines', text('Line'), { create: () => '' }) });
const mediaSlots = (...names) => Object.fromEntries(names.map((name) => [name, media(name)]));
const fields = (...names) => Object.fromEntries(names.map((name) => [name, name === 'body' || name === 'description' || name === 'detailedDescription' ? long(name) : text(name)]));
const refs = (...names) => Object.fromEntries(names.map((name) => [name, array(name, text('ID or slug'), { removable: false })]));
const card = (names, imageKey = 'image') => object('Card', { ...fields(...names), [imageKey]: media('Image') });
const formField = object('Field copy', { label: text('Label'), placeholder: text('Placeholder'), helpText: long('Help text') });
const formCopy = (names, actions) => object('Form copy', {
  fields: object('Field labels and placeholders', Object.fromEntries(names.map((name) => [name, formField]))),
  ...fields(...actions),
});

const sectionDefinitions = {
  'home.hero': { content: { heading: heading(), body: long('Body'), action }, recordRefs: refs('slideIds') },
  'home.partners': { recordRefs: refs('partnerDisplayIds') },
  'home.trusted_mep': { content: { heading: heading(), body: long('Body') }, media: mediaSlots('primary', 'decorative') },
  'home.why_choose_us': { content: { heading: heading(), items: array('Checklist items', textItem, { create: () => ({ id: crypto.randomUUID(), order: 0, text: '' }) }) }, media: mediaSlots('primary', 'secondary') },
  'home.core_services': { content: { heading: heading(), body: long('Body'), cards: array('Service cards', card(['title', 'subtitle', 'description']), { create: () => ({ id: crypto.randomUUID(), order: 0, title: '', subtitle: '', description: '', image: null }) }), action } },
  'home.industries': { content: { heading: heading(), body: long('Body') }, media: mediaSlots('background'), recordRefs: refs('industryIds') },
  'home.project_excellence': { content: { heading: heading(), body: long('Body'), cards: array('Project cards', object('Project card', { ...fields('title', 'description', 'target'), image: media('Image') }), { create: () => ({ id: crypto.randomUUID(), order: 0, title: '', description: '', image: null, target: '' }) }) } },
  'home.testimonials': { content: { heading: heading() }, recordRefs: refs('testimonialIds') },
  'about.intro': { content: { eyebrow: text('Eyebrow'), heading: heading(), body: long('Body') }, media: mediaSlots('primary') },
  'about.trusted_partner': { content: { eyebrow: text('Eyebrow'), heading: heading(), paragraphs: array('Paragraphs', long('Paragraph'), { create: () => '' }) }, media: mediaSlots('primary', 'background') },
  'about.mep_solutions': { content: { eyebrow: text('Eyebrow'), heading: heading(), cards: array('Solutions', object('Solution', { ...fields('title', 'subtitle', 'target'), icon: media('Icon') }), { create: () => ({ id: crypto.randomUUID(), order: 0, title: '', subtitle: '', target: '', icon: null }) }) }, media: mediaSlots('background') },
  'about.mission_vision_values': { content: { mission: object('Mission', { heading: heading(), body: long('Body') }), vision: object('Vision', { heading: heading(), body: long('Body') }), valuesHeading: heading('Values heading'), values: array('Values', object('Value', { ...fields('title', 'description') }), { create: () => ({ id: crypto.randomUUID(), order: 0, title: '', description: '' }) }) }, media: mediaSlots('mission', 'vision', 'background') },
  'services.hero': { content: { heading: heading(), showTabs: bool('Show tabs') }, media: mediaSlots('background', 'decoration') },
  'services.grid': { recordRefs: refs('serviceSlugs') },
  'projects.featured': { content: { heading: heading() }, recordRefs: refs('projectSlugs') },
  'careers.why_join': { content: { heading: heading(), body: long('Body'), items: array('Reasons', textItem, { create: () => ({ id: crypto.randomUUID(), order: 0, text: '' }) }) }, media: mediaSlots('primary', 'background') },
  'careers.submit_resume': { content: { heading: heading(), formCopy: formCopy(['firstName', 'lastName', 'email', 'phone', 'expertise', 'experience', 'resume', 'message'], ['browseButtonLabel', 'selectedFileLabel', 'submitButtonLabel']) }, media: mediaSlots('primary', 'background') },
  'contact.here_to_help': { content: { heading: heading(), body: long('Body'), contact: object('Contact details', fields('address', 'phone', 'email', 'website')), map: object('Map', { lat: number('Latitude'), lng: number('Longitude') }) }, media: mediaSlots('background') },
  'contact.send_message': { content: { heading: heading(), body: long('Body'), formCopy: formCopy(['firstName', 'lastName', 'email', 'phone', 'company', 'message'], ['submitButtonLabel']) }, media: mediaSlots('primary') },
  'service_detail.hero': { content: { heading: heading(), showTabs: bool('Show tabs') }, media: mediaSlots('background', 'decoration'), recordRefs: refs('serviceSlugs') },
  'service_detail.detail': { content: { breadcrumbLabel: text('Breadcrumb label'), offersLabel: text('Offers label'), offersHeading: heading('Offers heading') }, media: mediaSlots('background'), recordRefs: { serviceSlug: text('Service slug') } },
  'project_detail.content': { content: { breadcrumbLabel: text('Breadcrumb label'), fixedHeading: heading('Fixed heading') }, recordRefs: { projectSlug: text('Project slug') } },
  'project_detail.scope': { content: { heading: heading() }, media: mediaSlots('background'), recordRefs: { projectSlug: text('Project slug') } },
  'project_detail.highlights': { content: { heading: heading() }, recordRefs: { projectSlug: text('Project slug') } },
  'project_detail.gallery': { content: { heading: heading() }, media: mediaSlots('background'), recordRefs: { projectSlug: text('Project slug') } },
};

for (const key of ['home.cta', 'about.cta', 'services.cta', 'projects.cta', 'service_detail.cta', 'project_detail.cta']) {
  sectionDefinitions[key] = { content: { heading: heading(), body: long('Body'), action }, media: mediaSlots('background', 'illustration') };
}
for (const key of ['about.hero', 'projects.hero', 'careers.hero', 'contact.hero', 'project_detail.hero']) sectionDefinitions[key] = { content: { heading: heading() }, media: mediaSlots('background') };
for (const key of ['services.intro', 'careers.intro', 'contact.intro']) sectionDefinitions[key] = { content: { eyebrow: text('Eyebrow'), heading: heading(), body: long('Body') } };
for (const key of ['about.numbers_trust', 'projects.numbers_trust']) sectionDefinitions[key] = { content: { heading: heading(), stats: array('Statistics', stat, { create: () => ({ id: crypto.randomUUID(), order: 0, number: '', labelLines: [''] }) }) }, media: mediaSlots('background') };
for (const key of ['about.safety_quality', 'projects.experience']) sectionDefinitions[key] = { content: { heading: heading(), body: long('Body') }, media: mediaSlots('primary', ...(key.startsWith('projects') ? ['background'] : [])) };
sectionDefinitions['projects.intro'] = { content: { eyebrow: text('Eyebrow'), heading: heading(), body: long('Body') }, media: mediaSlots('primary') };

const page = { title: text('Title'), metaDescription: long('Meta description') };
const service = { ...fields('category', 'cardTitle', 'cardDescription', 'breadcrumb', 'title', 'titleHighlight', 'description', 'servicesTitle'), visible: bool('Visible'), cardImage: media('Card image'), detailImage: media('Detail image'), offerings: array('Offerings', textItem, { create: newOwnedTextItem }) };
const project = { ...fields('tag', 'cardTitle', 'title', 'subtitle', 'description', 'detailedDescription', 'cardDescription'), visible: bool('Visible'), cardImage: media('Card image'), mainImage: media('Main image'), scopeOfWork: array('Scope groups', object('Scope group', { title: text('Title'), items: array('Items', textItem, { create: newOwnedTextItem }) }), { create: () => ({ order: 0, title: '', items: [] }) }), highlights: array('Highlights', textItem, { create: newOwnedTextItem }), gallery: array('Gallery images', object('Gallery image', { media: media('Image'), altOverride: text('Gallery alternative text override') }), { create: () => ({ order: 0, media: null, altOverride: '' }) }) };
const collection = {
  'hero-slides': { image: media('Slide image') },
  partners: { displayName: text('Display name'), target: text('Target'), logo: media('Logo') },
  industries: { titleLines: array('Title lines', text('Line'), { create: () => '' }), image: media('Image') },
  testimonials: { quote: long('Quote'), displayName: text('Display name'), attribution: text('Attribution'), portrait: media('Portrait') },
};
const link = object('Link', { ...fields('label', 'path'), enabled: bool('Enabled'), children: array('Children', object('Child link', { ...fields('label', 'path'), enabled: bool('Enabled') }), { create: () => ({ id: crypto.randomUUID(), order: 0, label: '', path: '', enabled: true }) }) });
const simpleLink = object('Link', { ...fields('label', 'path'), enabled: bool('Enabled') });
const site = {
  brand: object('Brand', { displayName: text('Display name'), logoLight: media('Light logo'), logoDark: media('Dark logo') }),
  navigation: array('Navigation', link, { create: () => ({ id: crypto.randomUUID(), order: 0, label: '', path: '', enabled: true, children: [] }) }),
  contact: object('Contact', fields('address', 'phone', 'email', 'website', 'mapEmbedUrl')),
  social: array('Social links', object('Social link', { ...fields('label', 'url'), icon: media('Icon'), enabled: bool('Enabled') }), { create: () => ({ id: crypto.randomUUID(), order: 0, label: '', url: '', icon: null, enabled: true }) }),
  footer: object('Footer', { displayNameLines: array('Display name lines', text('Line'), { create: () => '' }), description: long('Description'), quickLinks: array('Quick links', simpleLink, { create: () => ({ id: crypto.randomUUID(), order: 0, label: '', path: '', enabled: true }) }), serviceLinks: array('Service links', simpleLink, { create: () => ({ id: crypto.randomUUID(), order: 0, label: '', path: '', enabled: true }) }), ...fields('quickLinksHeading', 'serviceLinksHeading', 'companyHeading', 'socialHeading', 'copyrightTemplate') }),
};

export function editorSchema(endpoint) {
  const parts = endpoint.split('/').filter(Boolean);
  if (parts[0] === 'pages' && parts[2] === 'sections' && parts[3]) {
    const definition = sectionDefinitions[`${parts[1]}.${parts[3]}`];
    return definition ? { enabled: bool('Enabled'), content: object('Content', definition.content || {}), media: object('Images', definition.media || {}), recordRefs: object('Record references', definition.recordRefs || {}) } : null;
  }
  if (parts[0] === 'pages' && parts.length === 2) return page;
  if (parts[0] === 'site') return site;
  if (parts[0] === 'services' && parts.length === 2) return service;
  if (parts[0] === 'projects' && parts.length === 2) return project;
  if (collection[parts[0]] && parts.length === 2) return collection[parts[0]];
  return null;
}

export const collectionSchema = collection;
export const sectionKeys = Object.keys(sectionDefinitions);

export function newResource(resource) {
  if (resource === 'hero-slides') return { image: null };
  if (resource === 'partners') return { displayName: null, target: null, logo: null };
  if (resource === 'industries') return { titleLines: [''], image: null };
  if (resource === 'testimonials') return { quote: '', displayName: '', attribution: '', portrait: null };
  if (resource === 'services') return { slug: '', category: '', cardTitle: '', cardDescription: '', breadcrumb: '', title: '', titleHighlight: '', description: '', servicesTitle: '', visible: true, cardImage: null, detailImage: null, offerings: [] };
  if (resource === 'projects') return { slug: '', tag: '', cardTitle: '', title: '', subtitle: '', description: '', detailedDescription: '', cardDescription: '', visible: true, cardImage: null, mainImage: null, scopeOfWork: [], highlights: [], gallery: [] };
  return null;
}
