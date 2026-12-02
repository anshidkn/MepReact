import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { serviceSlugs } from '../../src/features/services/serviceSlugs.js';
import { projectSlugs } from '../../src/features/projects/projectSlugs.js';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const harness = new URL('__published_api_harness__', base).href;
  // Keep the Vite origin for module imports without mounting the CMS app's own fetches.
  await page.route(harness, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }));
  let primaryReads = 0;
  let failAbout = true;
  const reads = [];
  await page.route('**/api/v1/public/**', (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.replace('/api/v1/public/', '');
    const pin = url.searchParams.get('release');
    reads.push({ endpoint, pin });
    if (endpoint === 'pages/home') primaryReads += 1;
    if (endpoint === 'pages/about' && failAbout) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'temporarily_unavailable', message: 'Service unavailable' } }) });
    if (endpoint === 'site' && pin === 'release-1') return route.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: { code: 'release_expired', message: 'Release expired' } }) });
    const releaseId = primaryReads > 1 ? 'release-2' : 'release-1';
    const data = endpoint === 'site' ? { brand: {} } : /^(hero-slides|partners|industries|testimonials|services|projects)$/.test(endpoint) ? [] : endpoint.startsWith('pages/') ? { key: endpoint.split('/')[1], sections: [] } : { slug: endpoint.split('/')[1], sections: [] };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data, meta: { apiVersion: '1.0.0', releaseId,
      ...(/^(hero-slides|partners|industries|testimonials|services|projects)$/.test(endpoint) ? { total: 0 } : {}) } }) });
  });
  await page.goto(harness);
  await page.evaluate(() => {
    const originalFetch = window.fetch;
    window.publishedFetchOptions = [];
    window.fetch = (url, options) => {
      if (String(url).includes('/api/v1/public/')) window.publishedFetchOptions.push(options);
      return originalFetch(url, options);
    };
  });
  const result = await page.evaluate(async () => {
    const { loadPublishedRoute } = await import('/MepReact/src/shared/api/published.js');
    return loadPublishedRoute('home');
  });
  assert.equal(result.releaseId, 'release-2');
  assert.equal(primaryReads, 2, '410 restarts the complete render once');
  assert.ok(reads.some(({ endpoint, pin }) => endpoint === 'testimonials' && pin === 'release-2'));
  const failure = await page.evaluate(async () => {
    const { loadPublishedRoute } = await import('/MepReact/src/shared/api/published.js');
    try { await loadPublishedRoute('about'); return null; }
    catch (error) { return { status: error.status, message: error.message }; }
  });
  assert.deepEqual(failure, { status: 503, message: 'Service unavailable' }, 'API failure surfaces to caller');
  failAbout = false;
  const routes = ['/', 'about', 'services', 'projects', 'careers', 'contact', ...Object.values(serviceSlugs).map((slug) => `services/${slug}`), ...Object.values(projectSlugs).map((slug) => `projects/${slug}`)];
  for (const route of routes) {
    const from = reads.length;
    const loaded = await page.evaluate(async (routeName) => {
      const { loadPublishedRoute } = await import('/MepReact/src/shared/api/published.js');
      return loadPublishedRoute(routeName);
    }, route);
    const routeReads = reads.slice(from);
    assert.equal(routeReads[0].pin, null, `${route} begins with an unpinned read`);
    assert(routeReads.slice(1).every(({ pin }) => pin === loaded.releaseId), `${route} pins every following read`);
    assert.equal(loaded.type, route.startsWith('services/') ? 'service' : route.startsWith('projects/') ? 'project' : 'page');
  }
  assert.equal(routes.length, 18);
  let historicalReads = 0;
  await page.route('**/public/pages/home?release=expired', (route) => {
    historicalReads += 1;
    return route.fulfill({ status: 410, json: { error: { code: 'release_expired', message: 'Release expired' } } });
  });
  const beforeHistory = primaryReads;
  const expiredStatus = await page.evaluate(async () => {
    const { loadPublishedRoute } = await import('/MepReact/src/shared/api/published.js');
    try { await loadPublishedRoute('/', { pin: 'expired' }); }
    catch (error) { return error.status; }
  });
  assert.equal(expiredStatus, 410);
  assert.equal(historicalReads, 1);
  assert.equal(primaryReads, beforeHistory, 'expired historical URLs never switch to the latest release');

  assert.equal(await page.evaluate(() => window.publishedFetchOptions.length > 0 && window.publishedFetchOptions.every((options) => options.cache === 'no-store' && options.credentials === 'omit')), true, 'all public reads bypass cache and omit credentials');
  console.log('PASS (mocked API): 18 route adapters, release pinning, 410 restart, and explicit API failure');
} finally {
  await browser.close();
}
