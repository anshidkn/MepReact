import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const base = process.env.CMS_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.route('**/api/v1/public/pages/about', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'temporarily_unavailable', message: 'Disposable API unavailable' } }) }));
  await page.goto(new URL('about', base).href);
  await page.getByRole('alert').getByText('Disposable API unavailable').waitFor();
  assert.equal(await page.getByText('Engineering reliability, safety, and performance').count(), 0, 'no bundled fallback on API failure');
  await page.unrouteAll();
  await page.getByRole('button', { name: 'Retry' }).click();
  await page.getByRole('heading', { name: 'ABOUT US' }).waitFor();

  await page.route('**/api/v1/public/pages/about', async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.data.sections = [];
    await route.fulfill({ response, body: JSON.stringify(payload) });
  });
  await page.reload();
  await page.getByRole('alert').getByText('The published release is incomplete.').waitFor();
  assert.equal(await page.getByText('Engineering reliability, safety, and performance').count(), 0);
  await page.unrouteAll();

  let expiry = 0;
  let primary = 0;
  await page.route('**/api/v1/public/pages/home', async (route) => { primary += 1; await route.continue(); });
  await page.route('**/api/v1/public/site?release=*', async (route) => {
    if (expiry++ === 0) await route.fulfill({ status: 410, contentType: 'application/json', body: JSON.stringify({ error: { code: 'release_expired', message: 'Pin expired' } }) });
    else await route.continue();
  });
  await page.goto(base);
  await page.getByRole('heading', { name: /Transforming Spaces|Disposable published heading/ }).waitFor();
  assert(primary >= 2, '410 restarts the entire route load');
  assert.equal(await page.getByRole('alert').count(), 0);
  console.log('PASS mocked fault/real API: 503 error and retry, incomplete-publication error, 410 full-route retry');
} finally {
  await browser.close();
}
