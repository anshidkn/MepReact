import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import hero from '../../docs/architecture/examples/home-hero.section.json' with { type: 'json' };
import contactForm from '../../docs/architecture/examples/contact-form.section.json' with { type: 'json' };

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const origin = new URL(process.env.ADMIN_TEST_URL || 'http://127.0.0.1:5174').origin;
const output = process.env.ADMIN_SCREENSHOT_DIR || path.join(os.tmpdir(), 'mep-admin-editor-audit');
await mkdir(output, { recursive: true });
const syntheticPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/SAAAAABJRU5ErkJggg==', 'base64');
const image = { id: '00000000-0000-4000-8000-000000000501', url: 'https://cdn.example.test/new-image.webp', alt: 'Replacement image', width: 1200, height: 800, focalPoint: null };
const uploadedImage = { ...image, id: '00000000-0000-4000-8000-000000000503', url: 'https://cdn.example.test/uploaded-image.png', alt: 'Uploaded image' };
const oldImage = { ...image, id: '00000000-0000-4000-8000-000000000500', url: 'https://cdn.example.test/old-image.webp', alt: '' };
const slides = [
  { id: '00000000-0000-4000-8000-000000000601', order: 0, image: oldImage },
  { id: '00000000-0000-4000-8000-000000000602', order: 1, image: oldImage },
];
let slideMediaMetadataChanged = false;
let pageVersion = 1;
let sectionVersion = 1;
let collectionVersion = 1;
let itemVersion = 1;
let body = hero.content.body;
let selectedImage = oldImage;
let validationSent = false;
let calls = [];
const projectId = '00000000-0000-4000-8000-000000000701';
const galleryA = '00000000-0000-4000-8000-000000000702';
const galleryB = '00000000-0000-4000-8000-000000000703';
const createdSlideId = '00000000-0000-4000-8000-000000000603';
let gallery = [{ id: galleryA, order: 0, media: oldImage }, { id: galleryB, order: 1, media: oldImage }];
let projectVersion = 1;
let projectConflictNext = false;
let formCopySaved = false;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('dialog', (dialog) => dialog.accept());
await page.route('https://cdn.example.test/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: syntheticPng }));
await page.route('**/api/v1/public/hero-slides?**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: slides, meta: { releaseId: 'synthetic-release', total: slides.length } }) }));
await page.route('**/api/v1/admin/**', (route) => {
  const request = route.request();
  const apiPath = new URL(request.url()).pathname.replace('/api/v1/admin', '');
  const method = request.method();
  const etag = request.headers()['if-match'];
  calls.push(`${method} ${apiPath} ${etag || ''}`);
  const respond = (data, token, meta = {}, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: token ? { ETag: token } : {}, body: JSON.stringify({ data, meta: { apiVersion: '1.0.0', ...meta } }) });
  const fail = (status, code, message, fields) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { code, message, ...(fields ? { fields } : {}) } }) });
  if (apiPath === '/session') return respond({ authenticated: true, user: { id: '1', displayName: 'Synthetic Publisher', roles: ['publisher'] }, csrfToken: 'masked-csrf' });
  if (apiPath === '/me') return respond({ id: '1', displayName: 'Synthetic Publisher', roles: ['publisher'], permissions: ['content.edit', 'content.publish', 'audit.content.read'] });
  if (apiPath === '/overview') return respond({ content: { services: { draft: 6, published: 6 } } });
  if (apiPath === '/pages/home/sections' && method === 'GET') return respond([{ key: 'hero', type: 'home_hero', enabled: true }, { key: 'partners', type: 'partners', enabled: true }]);
  if (apiPath === '/pages/home' && method === 'GET') return respond({ key: 'home', title: 'Home', metaDescription: null }, `"page-${pageVersion}"`);
  if (apiPath === '/pages/home/section-order' && method === 'PATCH') {
    assert.equal(etag, '"page-1"');
    assert.deepEqual(request.postDataJSON(), { sectionKeys: ['partners', 'hero'] });
    pageVersion = 2;
    return respond({ sectionKeys: ['partners', 'hero'] }, '"page-2"');
  }
  if (apiPath === '/pages/home/sections/hero' && method === 'GET') return respond({ ...hero, content: { ...hero.content, body } }, `"section-${sectionVersion}"`);
  if (apiPath === '/pages/home/sections/hero' && method === 'PATCH') {
    assert.equal(etag, '"section-1"');
    assert.equal(request.headers()['x-csrftoken'], 'masked-csrf');
    if (!validationSent) { validationSent = true; return fail(400, 'validation_error', 'Check the highlighted fields.', { 'content.body': ['Please review this text.'] }); }
    body = request.postDataJSON().content.body;
    assert.equal(body, 'Revised hero copy');
    sectionVersion = 2; pageVersion = 3;
    return respond({ ...hero, content: { ...hero.content, body } }, '"section-2"', { parentETag: '"page-3"' });
  }
  if (apiPath === '/pages/home/publish' && method === 'POST') {
    assert.equal(etag, '"page-3"');
    return respond({ releaseId: 'synthetic-release', revisionId: 'synthetic-revision' });
  }
  if (apiPath === '/pages/home/preview' && method === 'GET') return respond({ key: 'home', title: 'Home', metaDescription: null, sections: [{ ...hero, content: { ...hero.content, body } }] }, `"page-${pageVersion}"`);
  if (apiPath === '/pages/contact/sections/send_message' && method === 'GET') {
    const content = formCopySaved ? contactForm.content : { heading: contactForm.content.heading, body: contactForm.content.body };
    return respond({ ...contactForm, content }, formCopySaved ? '"contact-section-2"' : '"contact-section-1"');
  }
  if (apiPath === '/pages/contact/sections/send_message' && method === 'PATCH') {
    assert.equal(etag, '"contact-section-1"');
    assert.deepEqual(request.postDataJSON().content.formCopy, contactForm.content.formCopy);
    formCopySaved = true;
    return respond(contactForm, '"contact-section-2"', { parentETag: '"contact-page-2"' });
  }
  if (apiPath === '/hero-slides' && method === 'GET') return respond(slideMediaMetadataChanged
    ? slides.map((slide, index) => index === 0 ? { ...slide, image: { ...slide.image, alt: 'Updated image description', focalPoint: { x: 0.2, y: 0.8 } } } : slide)
    : slides, `"collection-${collectionVersion}"`);
  if (apiPath === '/hero-slides' && method === 'POST') {
    assert.equal(etag, '"collection-3"');
    assert.equal(request.postDataJSON().image.id, uploadedImage.id);
    return respond({ id: createdSlideId, order: 2, image: uploadedImage }, '"item-new"', {}, 201);
  }
  if (apiPath === '/hero-slides/order' && method === 'PATCH') {
    assert.equal(etag, '"collection-1"');
    assert.deepEqual(request.postDataJSON(), { ids: [slides[1].id, slides[0].id] });
    collectionVersion = 2;
    return respond(slides.toReversed(), '"collection-2"');
  }
  if (apiPath === `/hero-slides/${slides[0].id}` && method === 'GET') return respond({ ...slides[0], image: selectedImage }, `"item-${itemVersion}"`);
  if (apiPath === `/hero-slides/${createdSlideId}` && method === 'GET') return respond({ id: createdSlideId, order: 2, image: uploadedImage }, '"item-new"');
  if (apiPath === `/hero-slides/${createdSlideId}` && method === 'DELETE') {
    assert.equal(etag, '"item-new"');
    return respond({ archived: true });
  }
  if (apiPath === `/hero-slides/${slides[0].id}` && method === 'PATCH') {
    assert.equal(etag, '"item-1"');
    assert.equal(request.postDataJSON().image.id, image.id);
    selectedImage = request.postDataJSON().image;
    itemVersion = 2; collectionVersion = 3;
    return respond({ ...slides[0], image: selectedImage }, '"item-2"', { parentETag: '"collection-3"' });
  }
  if (apiPath === '/hero-slides/publish' && method === 'POST') {
    assert.equal(etag, '"collection-3"');
    return respond({ releaseId: 'synthetic-release-2' });
  }
  if (apiPath === '/projects/synthetic-project' && method === 'GET') return respond({ id: projectId, slug: 'synthetic-project', title: 'Synthetic project', gallery }, `"project-${projectVersion}"`);
  if (apiPath === '/projects/synthetic-project' && method === 'PATCH') {
    if (projectConflictNext) { projectConflictNext = false; return fail(409, 'conflict', 'Draft changed on the server.'); }
    assert.equal(etag, '"project-1"');
    const next = request.postDataJSON().gallery;
    assert.equal(next.length, 2);
    assert.equal(next[0].media.id, image.id);
    assert.equal(next[1].id, galleryB);
    assert.equal(next[1].altOverride, oldImage.alt);
    assert.deepEqual(next.map((entry) => entry.order), [0, 1]);
    gallery = next; projectVersion = 2;
    projectConflictNext = true;
    return respond({ id: projectId, slug: 'synthetic-project', title: 'Synthetic project', gallery }, '"project-2"');
  }
  if (apiPath === '/projects/synthetic-project/preview') return fail(503, 'temporarily_unavailable', 'Preview is unavailable.');
  if (apiPath === '/audit-events') return fail(403, 'forbidden', 'Insufficient permission.');
  if (apiPath === '/media' && method === 'POST') {
    assert.equal(request.headers()['x-csrftoken'], 'masked-csrf');
    assert.match(request.headers()['content-type'], /multipart\/form-data/);
    return respond(uploadedImage, null, {}, 201);
  }
  if (apiPath === '/media' && method === 'GET') return respond([{ ...image, state: 'ready', archived: false, originalFilename: 'replacement.webp' }], null, { total: 1, limit: 50, offset: 0 });
  if (apiPath === `/media/${oldImage.id}` && method === 'GET') return respond({ ...oldImage, originalFilename: 'original-hero.webp' });
  return fail(404, 'not_found', `${apiPath} has no mock`);
});

try {
  await page.goto(`${origin}/manage/pages/home`);
  await page.getByRole('heading', { name: 'Home page' }).waitFor();
  await page.getByRole('button', { name: 'Move down' }).first().click();
  await page.getByRole('status').filter({ hasText: 'Section order saved.' }).waitFor();
  await page.getByRole('link', { name: 'Hero', exact: true }).click();
  await page.getByRole('heading', { name: 'Home · Hero' }).waitFor();
  await page.getByLabel('Body').fill('Revised hero copy');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Please review this text.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor();
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('heading', { name: 'Private preview' }).waitFor();
  await page.locator('.admin-draft-preview').getByText('Body: Revised hero copy').waitFor();
  await page.getByRole('button', { name: 'Close preview' }).click();
  await page.getByRole('button', { name: 'Publish page', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'synthetic-release' }).waitFor();
  await page.getByRole('link', { name: 'Home hero' }).click();
  await page.getByText('original-hero.webp').first().waitFor();
  assert.equal(await page.locator('.admin-hero-slide-card img').count(), 2);
  await page.getByText('Published', { exact: true }).first().waitFor();
  await page.getByRole('button', { name: 'Move slide 1 down: original-hero.webp' }).click();
  await page.getByText('Draft changes pending').first().waitFor();
  await page.getByRole('button', { name: 'Save order' }).click();
  await page.getByRole('status').filter({ hasText: 'Order saved.' }).waitFor();
  await page.getByRole('link', { name: 'Edit slide 1 image: original-hero.webp' }).click();
  await page.getByRole('button', { name: 'Replace image' }).click();
  await page.getByRole('button', { name: /replacement.webp/ }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor();
  await page.getByRole('button', { name: 'Publish collection', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'synthetic-release-2' }).waitFor();
  await page.goto(`${origin}/manage/projects/synthetic-project`);
  await page.getByRole('heading', { name: 'Projects · synthetic-project' }).waitFor();
  await page.getByRole('button', { name: 'Add gallery image' }).click();
  await page.getByRole('button', { name: 'Select image' }).click();
  await page.getByRole('button', { name: /replacement.webp/ }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove from draft' }).click();
  await page.getByRole('button', { name: 'Move up' }).last().click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor();
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByText('Preview is unavailable.').waitFor();
  await page.getByLabel('Title').fill('Changed title');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Draft changed on the server.').waitFor();
  await page.getByRole('button', { name: 'Discard edits and reload' }).click();
  await page.getByRole('heading', { name: 'Projects · synthetic-project' }).waitFor();
  await page.goto(`${origin}/manage/hero-slides/new`);
  await page.getByRole('heading', { name: 'Add hero slide' }).waitFor();
  await page.getByRole('button', { name: 'Select image' }).click();
  await page.getByLabel('Image file').setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: syntheticPng });
  await page.getByLabel('Alternative text').fill('Uploaded image');
  await page.getByRole('button', { name: 'Upload and select' }).click();
  await page.getByRole('button', { name: 'Replace image' }).waitFor();
  await page.getByRole('button', { name: 'Create draft' }).click();
  await page.waitForURL(`**/manage/hero-slides/${createdSlideId}`);
  await page.getByRole('heading', { name: 'Hero slide image · Uploaded image' }).waitFor();
  await page.getByRole('button', { name: 'Archive record' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Archive record' }).click();
  await page.getByRole('heading', { name: 'Hero slides' }).waitFor();
  await page.goto(`${origin}/manage/pages/contact/sections/send_message`);
  await page.getByText('This older form draft needs the approved field copy saved before publication.').waitFor();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor();
  await page.goto(`${origin}/manage/audit-events`);
  await page.getByText('Insufficient permission.').waitFor();
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}/manage/projects/synthetic-project`);
    await page.getByRole('heading', { name: 'Projects · synthetic-project' }).waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow <= 1, `${width}px editor has ${overflow}px horizontal overflow`);
    await page.screenshot({ path: path.join(output, `typed-project-editor-${width}.jpg`), type: 'jpeg', quality: 80, fullPage: true });
  }
  slideMediaMetadataChanged = true;
  await page.route('https://cdn.example.test/old-image.webp', (route) => route.fulfill({ status: 404 }));
  await page.goto(`${origin}/manage/hero-slides`);
  await page.getByText('Updated image description').waitFor();
  await page.getByText('Draft changes pending').first().waitFor();
  await page.getByRole('img', { name: 'Slide preview unavailable' }).first().waitFor();
  assert.deepEqual(errors, []);
  assert(calls.some((call) => call === 'PATCH /pages/home/section-order "page-1"'));
  assert(calls.some((call) => call === 'PATCH /pages/home/sections/hero "section-1"'));
  assert(calls.some((call) => call === `PATCH /hero-slides/${slides[0].id} "item-1"`));
  assert(calls.some((call) => call === 'PATCH /hero-slides/order "collection-1"'));
  assert(calls.some((call) => call === 'PATCH /projects/synthetic-project "project-1"'));
  assert(calls.some((call) => call === `DELETE /hero-slides/${createdSlideId} "item-new"`));
  assert(calls.some((call) => call === 'POST /media '));
  assert(formCopySaved);
  console.log('PASS (mocked API): typed validation, upload, gallery CRUD, errors and aggregate ETags');
} finally {
  await browser.close();
}
