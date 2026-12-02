import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const web = 'https://mep-web.example.invalid';
const api = 'https://mep-api.example.invalid';
const about = `${api}/api/v1/public/pages/about`;
const careers = `${api}/api/v1/public/pages/careers`;
const releaseId = 'hosted-test-release';
const media = { url: `${api}/media/bundled/hosted-logo`, alt: 'Synthetic logo' };
const heading = { segments: [{ text: 'Hosted published heading', emphasis: false, breakAfter: false }] };
const section = (key, names, slots) => ({
  key, enabled: key === 'hero', content: Object.fromEntries(names.split(' ').map((name) => [name, heading])),
  media: Object.fromEntries(slots.split(' ').map((slot) => [slot, media])), recordRefs: {},
});
const published = {
  key: 'about', title: 'Hosted preview', sections: [
    section('hero', 'heading', 'background'), section('intro', 'eyebrow heading body', 'primary'),
    section('trusted_partner', 'eyebrow heading paragraphs', 'primary background'),
    section('mep_solutions', 'eyebrow heading cards', 'background'),
    section('mission_vision_values', 'mission vision valuesHeading values', 'mission vision background'),
    section('numbers_trust', 'heading stats', 'background'),
    section('safety_quality', 'heading body', 'primary'), section('cta', 'heading body action', 'background illustration'),
  ].map((item, order) => ({ ...item, order })),
};
const careerPublication = {
  key: 'careers', title: 'Hosted careers', sections: [
    { ...section('hero', 'heading', 'background'), enabled: false },
    section('intro', 'eyebrow heading body', 'primary'),
    section('why_join', 'heading body items', 'primary background'),
    {
      ...section('submit_resume', 'heading', 'primary background'), enabled: true,
      content: {
        heading, formCopy: {
          submitButtonLabel: 'Send', browseButtonLabel: 'Browse', selectedFileLabel: 'Selected resume file',
          fields: Object.fromEntries('firstName lastName email phone expertise experience resume message'.split(' ')
            .map((name) => [name, { label: name, placeholder: null, helpText: null }])),
        },
      },
    },
  ].map((item, order) => ({ ...item, order })),
};
const site = {
  brand: { displayName: 'Synthetic hosted site', logoLight: media, logoDark: media },
  navigation: [], social: [], contact: { address: 'Test address', phone: '0000000000', email: 'a@example.invalid', website: web },
  footer: { quickLinks: [], serviceLinks: [], displayNameLines: ['Synthetic site'], description: 'Synthetic footer',
    quickLinksHeading: 'Links', serviceLinksHeading: 'Services', companyHeading: 'Company',
    socialHeading: 'Social', copyrightTemplate: '{year}' },
};
const cors = { 'access-control-allow-origin': web };
const envelope = (data) => ({ data, meta: { apiVersion: '1.0.0', releaseId } });

// Load the built files with the routing rules of each origin. No live service is used.
async function serveArtifact(page, origin, directory, { prefix = '', admin = false } = {}) {
  await page.route(`${origin}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const assetPrefix = admin ? '/static/admin/' : `${prefix}/`;
    const asset = pathname.startsWith(`${assetPrefix}assets/`) ? pathname.slice(assetPrefix.length) : null;
    return route.fulfill({ path: path.join(directory, asset || (admin ? 'admin.html' : 'index.html')) });
  });
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.route('**/*', (route) => route.abort());
  await serveArtifact(page, web, 'dist');
  const requests = [];
  await page.addInitScript(() => {
    const fetchOriginal = window.fetch;
    window.apiOptions = [];
    window.fetch = (url, options) => {
      window.apiOptions.push(options);
      return fetchOriginal(url, options);
    };
  });
  let status = 'starting';
  await page.route(`${api}/api/v1/public/**`, (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    if (url.pathname.endsWith('/pages/about')) {
      if (status === 'starting') return route.fulfill({ status: 503, headers: cors, contentType: 'text/html', body: '<p>Starting service</p>' });
      if (status === 'failed') return route.fulfill({ status: 503, headers: cors, json: { error: { code: 'temporarily_unavailable', message: 'Publication unavailable' } } });
      if (status === 'offline') return route.abort();
      return route.fulfill({ headers: cors, json: envelope(published) });
    }
    if (url.href === careers) return route.fulfill({ headers: cors, json: envelope(careerPublication) });
    return route.fulfill({ headers: cors, json: envelope(url.pathname.endsWith('/site') ? site : { releaseId }) });
  });
  await page.route(`${api}/media/bundled/**`, (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }));
  await page.clock.install();
  await page.goto(`${web}/about`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('status', { name: 'Loading published content' }).waitFor();
  await page.clock.fastForward(4_100);
  await page.getByText('The content service may be starting up.', { exact: false }).waitFor();
  assert.equal(await page.getByRole('heading', { name: 'ABOUT US' }).count(), 0, 'warm-up uses the existing skeleton');
  status = 'ready';
  await page.clock.fastForward(5_000);
  await page.getByRole('heading', { name: 'Hosted published heading' }).waitFor();
  assert.equal(await page.getByText('The content service may be starting up.', { exact: false }).count(), 0);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), `${web}/about`);
  const publishedLogo = page.getByRole('img', { name: 'Synthetic hosted site' }).first();
  assert.equal(await publishedLogo.getAttribute('src'), media.url);
  await publishedLogo.evaluate((image) => image.decode());
  assert.deepEqual(requests.slice(0, 3).map((url) => url.href), [about, about, `${api}/api/v1/public/site?release=${releaseId}`]);
  assert.equal(await page.evaluate(() => window.apiOptions.every((options) => options.cache === 'no-store' && options.credentials === 'omit')), true);

  status = 'failed';
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('alert').getByText('Publication unavailable').waitFor();
  assert.equal(await page.getByRole('heading', { name: 'ABOUT US' }).count(), 0, 'explicit API error never uses bundled copy');
  status = 'ready';
  await page.getByRole('button', { name: 'Retry' }).click();
  await page.getByRole('heading', { name: 'Hosted published heading' }).waitFor();

  status = 'offline';
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('status', { name: 'Loading published content' }).waitFor();
  await page.clock.fastForward(91_000);
  await page.getByRole('alert').getByText('The content service is taking too long to respond. Please retry.').waitFor();

  status = 'starting';
  const warmupResponse = page.waitForResponse(about);
  await page.getByRole('button', { name: 'Retry' }).click();
  await warmupResponse;
  await page.getByText('Navigate', { exact: true }).click();
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  const aboutReads = requests.filter((url) => url.href === about).length;
  await page.clock.fastForward(10_000);
  assert.equal(requests.filter((url) => url.href === about).length, aboutReads, 'navigation cancels the prior warm-up retry');
  await page.goto(`${web}/careers`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Online applications are currently unavailable.').waitFor();
  assert.equal(await page.locator('.submit-resume-form').count(), 0);
  assert.equal(await page.locator('input[type="file"]').count(), 0, 'hosted preview never asks visitors to select a resume');
  await page.close();

  for (const [directory, prefix, expected] of [
    ['dist-pages', '/MepReact', 'ABOUT US'],
    ['dist/legacy', '/MepReact', 'ABOUT US'],
    ['dist/render-off', '', 'ABOUT US'],
    ['dist/render-invalid', '', 'Published content unavailable'],
  ]) {
    const guarded = await browser.newPage();
    const apiRequests = [];
    guarded.on('request', (request) => { if (request.url().includes('/api/v1/')) apiRequests.push(request.url()); });
    await guarded.route('**/*', (route) => route.abort());
    await serveArtifact(guarded, web, directory, { prefix });
    await guarded.goto(`${web}${prefix}/about`, { waitUntil: 'domcontentloaded' });
    await guarded.getByRole('heading', { name: expected, exact: true }).waitFor();
    if (directory.endsWith('invalid')) {
      await guarded.getByRole('alert').getByText('The published content API is not configured.').waitFor();
    }
    if (prefix) {
      await guarded.goto(`${web}${prefix}/careers`, { waitUntil: 'domcontentloaded' });
      await guarded.locator('#career-resume').waitFor({ state: 'attached' });
      assert.equal(await guarded.getByText('Online applications are currently unavailable.').count(), 0);
    }
    assert.deepEqual(apiRequests, [], `${directory} does not attempt CMS reads`);
    await guarded.close();
  }

  const admin = await browser.newPage();
  await admin.route('**/*', (route) => route.abort());
  await serveArtifact(admin, api, 'dist-admin', { admin: true });
  const adminReads = [];
  admin.on('request', (request) => {
    if (request.url().includes('/api/v1/admin/')) adminReads.push(new URL(request.url()).origin);
  });
  await admin.route(`${api}/api/v1/admin/**`, (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/').at(-1);
    const user = { displayName: 'Synthetic administrator', permissions: ['content.edit'] };
    if (endpoint === 'media' && route.request().method() === 'POST') {
      return route.fulfill({ status: 503, json: { error: { message: 'Media uploads are unavailable in this preview.' } } });
    }
    const data = endpoint === 'session' ? { authenticated: true, user, csrfToken: 'synthetic' } : endpoint === 'me' ? user : {};
    return route.fulfill({ json: { data, meta: {} } });
  });
  await admin.goto(`${api}/manage/`, { waitUntil: 'domcontentloaded' });
  const viewWebsite = admin.getByRole('link', { name: 'View website', exact: false }).first();
  assert.equal(await viewWebsite.getAttribute('href'), `${web}/`);
  await admin.goto(`${api}/manage/media`, { waitUntil: 'domcontentloaded' });
  await admin.getByText('Upload media', { exact: true }).click();
  await admin.getByLabel('Image file').setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: Buffer.from('synthetic upload') });
  await admin.getByLabel('Alternative text').fill('Synthetic image');
  await admin.getByRole('button', { name: 'Upload image', exact: true }).click();
  await admin.getByRole('alert').getByText('Media uploads are unavailable in this preview.').waitFor();
  assert.equal(await admin.getByText('Media uploaded.', { exact: true }).count(), 0);
  assert.ok(adminReads.length > 0 && adminReads.every((origin) => origin === api));
  console.log('PASS: hosted CMS guard, cross-origin API/media, warm-up/retry/cancellation/timeout, closed career intake, Pages, same-origin admin, and upload rejection.');
} finally {
  await browser.close();
}
