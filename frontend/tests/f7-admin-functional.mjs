import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.F7_ADMIN_ORIGIN || 'http://127.0.0.1:5174';
const user = process.env.F7_ADMIN_USER;
const password = process.env.F7_ADMIN_PASSWORD;
if (!user || !password) throw new Error('Set F7_ADMIN_USER/F7_ADMIN_PASSWORD for the disposable Django database.');

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const confirm = (name) => page.getByRole('alertdialog').getByRole('button', { name, exact: true }).click();
  const waitForWrite = async (method, path, action) => {
    const response = page.waitForResponse((result) =>
      result.request().method() === method && path.test(new URL(result.url()).pathname));
    const [result] = await Promise.all([response, action()]);
    assert.ok(result.ok(), `${method} ${path} returned HTTP ${result.status()}`);
  };
  const writes = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/admin/') && !['GET', 'HEAD'].includes(request.method())) {
      writes.push({ path: new URL(request.url()).pathname, method: request.method(), csrf: request.headers()['x-csrftoken'], etag: request.headers()['if-match'] });
    }
  });
  await page.goto(`${origin}/manage/login`);
  await page.getByLabel('Username or email').fill(user);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Dashboard Overview' }).waitFor();

  await page.goto(`${origin}/manage/pages/home`);
  await page.getByRole('heading', { name: 'Home page' }).waitFor();
  const originalTitle = await page.getByLabel('Title', { exact: true }).inputValue();
  await page.getByLabel('Title', { exact: true }).fill(`${originalTitle} F7 review`);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByRole('heading', { name: 'Private preview' }).waitFor();
  await page.getByRole('button', { name: 'Close preview' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await waitForWrite('POST', /^\/api\/v1\/admin\/pages\/home\/publish$/, () => confirm('Publish'));
  await page.getByRole('status').filter({ hasText: 'release' }).waitFor();
  await page.getByRole('button', { name: 'History' }).click();
  await page.getByRole('heading', { name: 'Revisions' }).waitFor();
  await page.getByRole('button', { name: 'Restore to draft' }).last().click();
  await waitForWrite('POST', /^\/api\/v1\/admin\/pages\/home\/restore\/[^/]+$/, () => confirm('Restore to draft'));
  await page.getByRole('status').filter({ hasText: 'Restore complete' }).waitFor();
  assert.equal(await page.getByLabel('Title', { exact: true }).inputValue(), originalTitle);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await waitForWrite('POST', /^\/api\/v1\/admin\/pages\/home\/publish$/, () => confirm('Publish'));
  await page.getByRole('status').filter({ hasText: 'release' }).waitFor();

  await page.goto(`${origin}/manage/footer`);
  await page.getByRole('heading', { name: 'Footer Management' }).waitFor();
  await page.getByRole('button', { name: 'Preview footer' }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Add Quick links link' }).click();
  await page.locator('#admin-item-label').fill('F7 temporary link');
  await page.locator('#admin-item-path').fill('/about');
  await page.getByRole('button', { name: 'Remove F7 temporary link' }).click();
  await confirm('Remove link');
  assert.equal(await page.getByText('F7 temporary link').count(), 0);
  await page.locator('.admin-tree-nested .admin-tree-select').first().click();
  const linkLabel = page.locator('#admin-item-label');
  const originalLink = await linkLabel.inputValue();
  await page.getByRole('button', { name: `Move ${originalLink} down` }).click();
  await page.locator('#admin-item-enabled').uncheck();
  await linkLabel.fill(`${originalLink} F7 review`);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('status').filter({ hasText: 'Site draft saved.' }).waitFor();
  await page.getByRole('button', { name: 'Preview footer' }).click();
  await page.getByRole('heading', { name: 'Private draft preview' }).waitFor();
  await page.getByRole('button', { name: 'Close preview' }).click();
  await page.getByRole('button', { name: 'Publish changes' }).click();
  await waitForWrite('POST', /^\/api\/v1\/admin\/site\/publish$/, () => confirm('Publish changes'));
  await page.getByRole('status').filter({ hasText: 'Site changes published' }).waitFor();
  await page.getByRole('button', { name: 'History' }).click();
  await page.getByRole('heading', { name: 'Site revisions' }).waitFor();
  await page.getByRole('button', { name: 'Restore to draft' }).last().click();
  await waitForWrite('POST', /^\/api\/v1\/admin\/site\/restore\/[^/]+$/, () => confirm('Restore to draft'));
  await page.getByRole('status').filter({ hasText: 'Revision restored' }).waitFor();
  assert.equal(await page.locator('#admin-item-label').inputValue(), originalLink);
  assert.equal(await page.locator('#admin-item-enabled').isChecked(), true);
  await page.getByRole('button', { name: 'Publish changes' }).click();
  await waitForWrite('POST', /^\/api\/v1\/admin\/site\/publish$/, () => confirm('Publish changes'));
  await page.getByRole('status').filter({ hasText: 'Site changes published' }).waitFor();

  await page.goto(`${origin}/manage/media`);
  await page.getByRole('heading', { name: 'Media Library' }).waitFor();
  await page.locator('.admin-media-card').first().click();
  const mediaAlt = page.locator('#media-detail-alt');
  await mediaAlt.waitFor();
  const originalAlt = await mediaAlt.inputValue();
  await mediaAlt.fill(`${originalAlt} F7 review`);
  await waitForWrite('PATCH', /^\/api\/v1\/admin\/media\/[^/]+$/, () =>
    page.getByRole('button', { name: 'Save metadata' }).click());
  await page.getByRole('status').filter({ hasText: 'Media metadata saved.' }).waitFor();
  await mediaAlt.fill(originalAlt);
  await waitForWrite('PATCH', /^\/api\/v1\/admin\/media\/[^/]+$/, () =>
    page.getByRole('button', { name: 'Save metadata' }).click());
  await page.getByRole('status').filter({ hasText: 'Media metadata saved.' }).waitFor();

  await page.goto(`${origin}/manage/staff`);
  await page.getByRole('heading', { name: 'Users & Roles' }).waitFor();
  await page.getByRole('button', { name: 'Roles', exact: true }).click();
  await page.getByRole('heading', { name: 'Site admin' }).waitFor();
  await page.getByRole('button', { name: 'Permissions', exact: true }).click();
  assert.ok(await page.getByText('content.edit').count());
  await page.goto(`${origin}/manage/audit-events`);
  await page.getByRole('heading', { name: 'Activity Logs', exact: true }).waitFor();
  await page.locator('.admin-row-select').first().click();
  assert.ok(await page.getByRole('heading', { name: 'Log details' }).count());

  for (const pathEnd of ['/pages/home', '/pages/home/publish', '/site', '/site/publish']) {
    const hit = writes.find((write) => write.path.endsWith(pathEnd) && write.method !== 'GET');
    assert.ok(hit?.csrf, `${pathEnd} CSRF header`);
    assert.ok(hit?.etag, `${pathEnd} If-Match header`);
  }
  if (process.env.F7_EDITOR_USER && process.env.F7_EDITOR_PASSWORD) {
    const limited = await browser.newContext();
    const editor = await limited.newPage();
    await editor.goto(`${origin}/manage/login`);
    await editor.getByLabel('Username or email').fill(process.env.F7_EDITOR_USER);
    await editor.getByLabel('Password').fill(process.env.F7_EDITOR_PASSWORD);
    await editor.getByRole('button', { name: 'Sign in' }).click();
    await editor.getByRole('heading', { name: 'Dashboard Overview' }).waitFor();
    assert.equal(await editor.locator('nav').getByRole('link', { name: 'Users & roles' }).count(), 0);
    assert.equal(await editor.locator('nav').getByRole('link', { name: 'Activity logs' }).count(), 0);
    await editor.goto(`${origin}/manage/staff`);
    await editor.getByRole('heading', { name: 'Access denied' }).waitFor();
    const forbidden = await editor.request.get(`${origin}/api/v1/admin/staff`);
    assert.equal(forbidden.status(), 403);
    await limited.close();
  }
  console.log('PASS (real disposable Django): login, page/site lifecycle, footer link controls, media metadata, roles, audit, CSRF, If-Match and role denial');
} finally { await browser.close(); }
