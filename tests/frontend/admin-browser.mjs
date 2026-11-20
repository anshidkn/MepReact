import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const origin = 'http://127.0.0.1:5173';
const output = process.env.ADMIN_SCREENSHOT_DIR || path.join(os.tmpdir(), 'mep-admin-browser-audit');
await mkdir(output, { recursive: true });
const devShell = (await (await fetch(`${origin}/MepReact/`)).text()).replace('/MepReact/src/main.jsx', '/MepReact/src/adminMain.jsx');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of [320, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    let signedIn = false;
    let expireOverview = false;
    let title = 'Home';
    let etag = '"1"';
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('dialog', (dialog) => dialog.accept());
    await page.route(`${origin}/manage/**`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: devShell }));
    await page.route('**/api/v1/admin/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const apiPath = url.pathname.replace('/api/v1/admin', '');
      const respond = (data, status = 200, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify({ data, meta: { apiVersion: '1.0.0' } }) });
      if (apiPath === '/session') return respond({ authenticated: signedIn, user: signedIn ? { id: 'u1', displayName: 'Test Editor', roles: ['editor'] } : null, csrfToken: 'masked-csrf' });
      if (apiPath === '/login') {
        assert.equal(request.headers()['x-csrftoken'], 'masked-csrf');
        signedIn = true;
        return respond({ authenticated: true, user: { id: 'u1', displayName: 'Test Editor', roles: ['editor'] }, csrfToken: 'rotated-csrf' });
      }
      if (apiPath === '/me') return respond({ id: 'u1', displayName: 'Test Editor', roles: ['editor'], permissions: ['content.edit', 'content.publish'] });
      if (apiPath === '/overview') {
        if (expireOverview) return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'not_authenticated', message: 'Session expired' } }) });
        return respond({ content: { services: { draft: 6, published: 6 }, projects: { draft: 6, published: 6 }, pendingMedia: 0 }, recentAuditEvents: [] });
      }
      if (apiPath === '/media') return respond([{ id: '00000000-0000-4000-8000-000000000001', kind: 'public_image', url: '/MepReact/media-placeholder.png', alt: 'Test image', width: 400, height: 300, focalPoint: null, state: 'ready', originalFilename: 'test.png' }]);
      if (apiPath === '/media/00000000-0000-4000-8000-000000000001' && request.method() === 'PATCH') {
        assert.deepEqual(request.postDataJSON(), { alt: 'Updated image', focalPoint: { x: 0.25, y: 0.75 } });
        return respond({ id: '00000000-0000-4000-8000-000000000001', kind: 'public_image', url: null, alt: 'Updated image', width: 400, height: 300, focalPoint: { x: 0.25, y: 0.75 }, state: 'ready', originalFilename: 'test.png' });
      }
      if (apiPath === '/media/00000000-0000-4000-8000-000000000001') return respond({ id: '00000000-0000-4000-8000-000000000001', kind: 'public_image', url: null, alt: 'Test image', width: 400, height: 300, focalPoint: null, state: 'ready', originalFilename: 'test.png' });
      if (apiPath === '/pages/home/sections') return respond([{ key: 'hero', type: 'home_hero', enabled: true }]);
      if (apiPath === '/pages/home' && request.method() === 'PATCH') {
        assert.equal(request.headers()['x-csrftoken'], 'rotated-csrf');
        assert.equal(request.headers()['if-match'], etag);
        title = request.postDataJSON().title;
        etag = '"2"';
        return respond({ key: 'home', title, draftVersion: 2, status: 'draft' }, 200, { ETag: etag });
      }
      if (apiPath === '/pages/home') return respond({ key: 'home', title, draftVersion: etag === '"1"' ? 1 : 2, status: 'draft' }, 200, { ETag: etag });
      if (apiPath === '/pages/home/publish') {
        assert.equal(request.headers()['x-csrftoken'], 'rotated-csrf');
        assert.equal(request.headers()['if-match'], etag);
        return respond({ revisionId: 'revision-test', releaseId: 'release-test', publishedAt: '2026-11-20T00:00:00Z' });
      }
      return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'not_found', message: 'No mock response' } }) });
    });
    await page.goto(`${origin}/manage/`);
    try { await page.getByRole('heading', { name: 'Sign in to MEP Manage' }).waitFor({ timeout: 10000 }); }
    catch (error) { console.error('Admin load diagnostics', page.url(), errors, (await page.content()).slice(0, 1000)); throw error; }
    await page.screenshot({ path: path.join(output, `login-${width}.jpg`), type: 'jpeg', quality: 80 });
    await page.getByLabel('Username or email').fill('test-editor');
    await page.getByLabel('Password').fill('synthetic-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('heading', { name: 'Overview' }).waitFor();
    assert.equal(await page.getByText('6', { exact: true }).count(), 4);
    assert.equal(await page.getByRole('link', { name: 'Contact messages' }).count(), 0, 'permission-aware navigation');
    await page.screenshot({ path: path.join(output, `overview-${width}.jpg`), type: 'jpeg', quality: 80 });
    if (width < 900) {
      await page.getByRole('button', { name: 'Open navigation' }).click();
      assert.equal(await page.locator('.admin-menu-toggle').getAttribute('aria-expanded'), 'true');
    }
    await page.getByRole('link', { name: 'Pages' }).click();
    await page.getByRole('link', { name: /Home.*Page metadata/ }).click();
    await page.getByRole('heading', { name: 'Home page' }).waitFor();
    if (width === 320) {
      await page.getByLabel('Title').fill('Home Updated');
      await page.getByRole('button', { name: 'Save draft' }).click();
      await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor();
      await page.getByRole('button', { name: 'Publish' }).click();
      await page.getByRole('status').filter({ hasText: 'release-test' }).waitFor();
      await page.getByRole('button', { name: 'Open navigation' }).click();
      await page.getByRole('link', { name: 'Media library' }).click();
      await page.getByRole('link', { name: /test.png/ }).click();
      await page.getByLabel('Alternative text').last().fill('Updated image');
      await page.getByLabel('Horizontal, 0 to 1').fill('0.25');
      assert.equal(await page.getByRole('button', { name: 'Save draft' }).isDisabled(), true);
      await page.getByLabel('Vertical, 0 to 1').fill('0.75');
      await page.getByRole('button', { name: 'Save draft' }).click();
      await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor();
    }
    await page.screenshot({ path: path.join(output, `page-editor-${width}.jpg`), type: 'jpeg', quality: 80 });
    if (width === 1280) {
      expireOverview = true;
      await page.goto(`${origin}/manage/`);
      await page.getByRole('heading', { name: 'Sign in to MEP Manage' }).waitFor();
      assert.match(page.url(), /\/manage\/login/, 'session expiry returns to login');
    }
    assert.deepEqual(errors, [], `${width}px browser errors`);
    await page.close();
    console.log(`PASS: admin login, overview, page editor at ${width}px`);
  }
} finally {
  await browser.close();
}
