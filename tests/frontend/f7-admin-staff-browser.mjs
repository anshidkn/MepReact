import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const origin = process.env.F7_ADMIN_ORIGIN || 'http://127.0.0.1:5174';
const user = process.env.F7_ADMIN_USER;
const password = process.env.F7_ADMIN_PASSWORD;
const evidence = process.env.F7_STAFF_SCREENSHOT_DIR;
if (!user || !password) throw new Error('Set F7_ADMIN_USER/F7_ADMIN_PASSWORD for disposable Django staff.');
if (evidence) await mkdir(evidence, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 320, height: 740 } });
  const page = await context.newPage();
  await page.goto(`${origin}/manage/login`);
  await page.getByLabel('Username or email').fill(user);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Dashboard Overview' }).waitFor();

  for (const width of [320, 375, 430, 768, 1024, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: width <= 430 ? 740 : width <= 768 ? 1024 : width >= 1920 ? 1080 : 900 });
    await page.goto(`${origin}/manage/staff`);
    await page.getByRole('heading', { name: 'Users & Roles' }).waitFor();
    const api = await (await page.request.get(`${origin}/api/v1/admin/staff?limit=10&offset=0`)).json();
    const people = api.data;
    const mobile = width <= 700;
    await page.locator(mobile ? '.admin-staff-card' : '.admin-staff-table-wrap tbody tr').first().waitFor();
    assert.equal(await page.locator('.admin-staff-card').count(), people.length, `${width}px staff count`);
    assert.equal(await page.locator('.admin-staff-cards').isVisible(), mobile, `${width}px layout`);
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= width + 2, `${width}px document width`);
    const long = people.find((person) => person.login.length >= 25 && person.email.length >= 30);
    if (process.env.F7_EXPECT_LONG_STAFF === '1') assert.ok(long, `${width}px long real staff identity fixture`);
    if (mobile) {
      if (long) {
        const card = page.locator(`[data-staff-id="${long.id}"]`);
        assert.equal(await card.locator('.admin-staff-identifier').first().textContent(), long.login);
        assert.equal(await card.locator('.admin-staff-identifier').nth(1).textContent(), long.email);
        assert.equal(await card.locator('.admin-staff-identifier').first().locator('wbr').count(), (long.login.match(/[_@.-]/g) || []).length);
        assert.equal(await card.locator('.admin-staff-roles span').count(), long.roles.length);
      }
    } else if (long) {
      const row = page.locator('.admin-staff-table-wrap tbody tr').nth(people.indexOf(long));
      assert.equal(await row.locator('td:first-child small').textContent(), long.email, `${width}px complete desktop email`);
      assert.equal(await row.locator('td:first-child small').evaluate((node) => getComputedStyle(node).wordBreak), 'normal');
    }
    if (evidence && [320, 375, 430, 1280].includes(width)) await page.screenshot({ path: path.join(evidence, `staff-${width}.jpg`), type: 'jpeg', quality: 80, fullPage: true });
  }

  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(`${origin}/manage/staff`);
  await page.locator('.admin-staff-card').first().waitFor();
  const firstPage = await (await page.request.get(`${origin}/api/v1/admin/staff?limit=10&offset=0`)).json();
  const person = firstPage.data.find((item) => item.login.startsWith('qa_long_')) || firstPage.data[0];
  await page.getByLabel('Search loaded users').fill(person.login);
  assert.equal(await page.locator('.admin-staff-card').count(), 1, 'Search narrows the loaded page');
  const card = page.locator(`[data-staff-id="${person.id}"]`);
  await card.getByRole('button', { name: 'Edit' }).click();
  const detail = page.locator('.admin-staff-workspace > aside');
  await detail.getByRole('button', { name: 'Save profile' }).waitFor();
  assert.equal(await detail.evaluate((node) => document.activeElement === node), true, 'Mobile edit moves focus to detail');
  const originalName = await detail.getByLabel('Display name').inputValue();
  await detail.getByLabel('Display name').fill(`${originalName} QA check`);
  await detail.getByRole('button', { name: 'Save profile' }).click();
  await detail.getByRole('status').filter({ hasText: 'Staff profile updated.' }).waitFor();
  let saved = await (await page.request.get(`${origin}/api/v1/admin/staff/${person.id}`)).json();
  assert.equal(saved.data.displayName, `${originalName} QA check`, 'Real Django profile save');
  await detail.getByLabel('Display name').fill(originalName);
  await detail.getByRole('button', { name: 'Save profile' }).click();
  await detail.getByRole('status').filter({ hasText: 'Staff profile updated.' }).waitFor();
  saved = await (await page.request.get(`${origin}/api/v1/admin/staff/${person.id}`)).json();
  assert.equal(saved.data.displayName, originalName, 'Disposable profile restored');

  await page.getByLabel('Search loaded users').fill('');
  if (firstPage.meta.total > 10) {
    const nextPage = await (await page.request.get(`${origin}/api/v1/admin/staff?limit=10&offset=10`)).json();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.waitForFunction((id) => document.querySelector('.admin-staff-card')?.dataset.staffId === String(id), nextPage.data[0].id);
    await page.getByRole('button', { name: 'Previous' }).click();
    await page.waitForFunction((id) => document.querySelector('.admin-staff-card')?.dataset.staffId === String(id), firstPage.data[0].id);
  }
  await page.locator(`[data-staff-id="${person.id}"]`).getByRole('link', { name: 'Open profile' }).click();
  await page.waitForURL(`**/manage/staff/${person.id}`);
  await page.getByRole('heading', { name: originalName }).waitFor();
  await page.goto(`${origin}/manage/staff`);
  await page.getByRole('button', { name: 'Roles', exact: true }).click();
  await page.getByRole('heading', { name: 'Site admin' }).waitFor();
  await page.getByRole('button', { name: 'Permissions', exact: true }).click();
  assert.ok(await page.getByText('content.edit').count(), 'Role permissions remain available');

  console.log('PASS (real disposable Django): nine staff widths, long identities, search, edit/save/restore, pagination, profile, roles and permissions');
} finally { await browser.close(); }
