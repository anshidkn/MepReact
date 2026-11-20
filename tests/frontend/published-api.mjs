import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  let primaryReads = 0;
  const reads = [];
  await page.route('**/api/v1/public/**', (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.replace('/api/v1/public/', '');
    const pin = url.searchParams.get('release');
    reads.push({ endpoint, pin });
    if (endpoint === 'pages/home') primaryReads += 1;
    if (endpoint === 'pages/about') return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'temporarily_unavailable', message: 'Service unavailable' } }) });
    if (endpoint === 'site' && pin === 'release-1') return route.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: { code: 'release_expired', message: 'Release expired' } }) });
    const releaseId = primaryReads > 1 ? 'release-2' : 'release-1';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: endpoint === 'site' ? { brand: {} } : {}, meta: { apiVersion: '1.0.0', releaseId } }) });
  });
  await page.goto(base);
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
  console.log('PASS: release pinning, 410 restart, and explicit API failure');
} finally {
  await browser.close();
}
