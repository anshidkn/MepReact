import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const publicUrl = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const adminUrl = process.env.ADMIN_TEST_URL || 'http://127.0.0.1:5174/manage/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  let releasePublic;
  const waitForPublic = new Promise((resolve) => { releasePublic = resolve; });
  await page.route('**/api/v1/public/**', async (route) => {
    await waitForPublic;
    await route.fulfill({ status: 503, json: { error: { message: 'QA offline' } } }).catch(() => {});
  });
  await page.goto(new URL('about', publicUrl).href, { waitUntil: 'domcontentloaded' });
  await page.getByRole('status', { name: 'Loading published content' }).waitFor();
  assert.equal(await page.getByRole('navigation').count(), 1);
  assert.equal(await page.locator('h1').count(), 0);
  releasePublic();
  await page.getByRole('heading', { name: 'Published content unavailable' }).waitFor();

  let finishSave;
  let savedName;
  let saves = 0;
  const saving = new Promise((resolve) => { finishSave = resolve; });
  let finishSlow;
  const held = new Promise((resolve) => { finishSlow = resolve; });
  await page.route('**/api/v1/admin/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/admin/')[1];
    if (endpoint === 'staff/slow') await held;
    const id = endpoint.split('/')[1];
    if (route.request().method() === 'PATCH') {
      saves += 1;
      savedName = route.request().postDataJSON().displayName;
      await saving;
    }
    const data = endpoint === 'session' ? { authenticated: true, csrfToken: 'synthetic' }
      : endpoint === 'me' ? { displayName: 'QA', permissions: ['staff.manage'] }
      : endpoint === 'roles' ? [] : { id, login: id, displayName: id === 'latest' && savedName || id, email: id + '@example.invalid', isActive: true, roles: [] };
    await route.fulfill({ json: { data, meta: {} } }).catch(() => {});
  });
  await page.goto(new URL('staff/first', adminUrl).href);
  await page.getByRole('heading', { name: 'first', exact: true }).waitFor();
  const navigate = (id) => page.evaluate((href) => {
    history.pushState({ idx: (history.state.idx ?? 0) + 1 }, '', href);
    dispatchEvent(new PopStateEvent('popstate'));
  }, new URL('staff/' + id, adminUrl).href);
  const slowRequest = page.waitForRequest((request) => request.url().endsWith('/staff/slow'));
  await navigate('slow');
  await slowRequest;
  assert.equal(await page.getByLabel('Display name').count(), 0);
  const cancelled = page.waitForEvent('requestfailed', { predicate: (request) => request.url().endsWith('/staff/slow') });
  await navigate('latest');
  await page.getByRole('heading', { name: 'latest', exact: true }).waitFor();
  finishSlow();
  await cancelled;
  assert.equal(await page.getByLabel('Display name').inputValue(), 'latest');
  const displayName = page.getByLabel('Display name');
  await displayName.fill('Updated name');
  await page.getByRole('link', { name: /Dashboard/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('alertdialog').waitFor({ state: 'hidden', timeout: 5000 });
  assert.equal(await displayName.inputValue(), 'Updated name');
  const startedSave = page.waitForRequest((request) => request.method() === 'PATCH');
  const save = page.getByRole('button', { name: 'Save profile' });
  assert.equal(await save.isEnabled(), true);
  await Promise.all([startedSave, save.click()]);
  await save.evaluate((button) => button.click());
  assert.equal(await displayName.isDisabled(), true);
  assert.equal(saves, 1);
  finishSave();
  await page.getByRole('heading', { name: 'Updated name' }).waitFor();
  assert.equal(saves, 1);
  console.log('PASS loading, cancellation, latest record identity, unsaved navigation, and duplicate save prevention.');
} finally {
  await browser.close();
}
