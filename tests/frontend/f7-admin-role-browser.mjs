import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const origin = process.env.F7_ADMIN_ORIGIN || 'http://127.0.0.1:5174';
const screenshotDir = process.env.F7_ROLE_SCREENSHOT_DIR;
if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
const roles = [
  { name: 'site admin', prefix: 'F7_ADMIN', collections: true, audit: true, review: true, staff: true },
  { name: 'content editor', prefix: 'F7_EDITOR', collections: true, audit: false, review: false, staff: false },
  { name: 'publisher', prefix: 'F7_PUBLISHER', collections: true, audit: true, review: false, staff: false },
  { name: 'submission reviewer', prefix: 'F7_REVIEWER', collections: false, audit: false, review: true, staff: false },
];
for (const role of roles) {
  if (!process.env[`${role.prefix}_USER`] || !process.env[`${role.prefix}_PASSWORD`]) {
    throw new Error(`Set ${role.prefix}_USER and ${role.prefix}_PASSWORD for the disposable Django database.`);
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const role of roles) {
    const context = await browser.newContext({ viewport: { width: 375, height: 740 } });
    const page = await context.newPage();
    await page.goto(`${origin}/manage/login`);
    await page.getByLabel('Username or email').fill(process.env[`${role.prefix}_USER`]);
    await page.getByLabel('Password').fill(process.env[`${role.prefix}_PASSWORD`]);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('heading', { name: 'Dashboard Overview' }).waitFor();
    const menu = page.getByRole('button', { name: 'Open navigation' });
    await menu.click();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#admin-navigation')).visibility === 'visible');
    const collectionNav = page.getByRole('navigation', { name: 'Content collections' });
    assert.equal(await collectionNav.count(), role.collections ? 1 : 0, `${role.name}: collection navigation`);
    for (const title of ['Partners', 'Industries', 'Testimonials']) {
      assert.equal(await collectionNav.getByRole('link', { name: title }).count(), role.collections ? 1 : 0, `${role.name}: ${title} link`);
    }
    const sectionNav = page.getByRole('navigation', { name: 'Admin sections' });
    assert.equal(await sectionNav.getByRole('link', { name: 'Activity logs' }).count(), role.audit ? 1 : 0, `${role.name}: audit link`);
    assert.equal(await sectionNav.getByRole('link', { name: 'Contact' }).count(), role.review ? 1 : 0, `${role.name}: submission link`);
    assert.equal(await sectionNav.getByRole('link', { name: 'Users & roles' }).count(), role.staff ? 1 : 0, `${role.name}: staff link`);
    if (screenshotDir && role.name === 'submission reviewer') await page.screenshot({ path: path.join(screenshotDir, 'reviewer-open.jpg'), type: 'jpeg', quality: 85, fullPage: true });

    assert.equal(await page.locator('#admin-navigation').evaluate((node) => getComputedStyle(node).visibility), 'visible');
    const destination = role.collections ? collectionNav.getByRole('link', { name: 'Partners' }) : sectionNav.getByRole('link', { name: 'Contact' });
    await destination.click();
    await page.waitForURL(role.collections ? '**/manage/partners' : '**/manage/submissions/contact');
    await page.waitForFunction(() => document.activeElement?.id === 'admin-main');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#admin-navigation')).visibility === 'hidden');
    assert.equal(await page.locator('#admin-navigation').evaluate((node) => getComputedStyle(node).visibility), 'hidden', `${role.name}: drawer closed`);
    assert.equal(await page.getByRole('button', { name: 'Open navigation' }).getAttribute('aria-expanded'), 'false');
    if (screenshotDir && role.name === 'submission reviewer') await page.screenshot({ path: path.join(screenshotDir, 'reviewer-closed.jpg'), type: 'jpeg', quality: 85, fullPage: true });

    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Open navigation', `${role.name}: Escape returns focus`);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.locator('.admin-scrim').click({ position: { x: 350, y: 370 } });
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Open navigation', `${role.name}: scrim returns focus`);

    if (!role.collections) {
      await page.goto(`${origin}/manage/partners`);
      await page.getByRole('heading', { name: 'Access denied' }).waitFor();
      assert.equal((await page.request.get(`${origin}/api/v1/admin/partners`)).status(), 403, `${role.name}: backend collection denial`);
    }
    if (!role.audit) {
      await page.goto(`${origin}/manage/audit-events`);
      await page.getByRole('heading', { name: 'Access denied' }).waitFor();
      assert.equal((await page.request.get(`${origin}/api/v1/admin/audit-events`)).status(), 403, `${role.name}: backend audit denial`);
    }
    if (!role.staff) {
      await page.goto(`${origin}/manage/staff`);
      await page.getByRole('heading', { name: 'Access denied' }).waitFor();
      assert.equal((await page.request.get(`${origin}/api/v1/admin/staff`)).status(), 403, `${role.name}: backend staff denial`);
    }
    await page.getByRole('button', { name: 'Log out' }).click();
    await page.getByRole('heading', { name: 'Sign in to MEP Manage' }).waitFor();
    assert.equal((await page.request.get(`${origin}/api/v1/admin/me`)).status(), 401, `${role.name}: logout ended session`);
    await context.close();
    console.log(`${role.name}: navigation, focus, direct route, API authorization and logout passed`);
  }
  console.log('PASS (real disposable Django): all four role navigation policies');
} finally { await browser.close(); }
