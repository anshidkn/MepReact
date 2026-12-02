import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

if (process.env.ALLOW_DISPOSABLE_ADMIN_QA !== 'true') throw new Error('Use only a disposable admin database.');
const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const origin = process.env.F7_ADMIN_ORIGIN || 'http://127.0.0.1:8000';
const user = process.env.F7_ADMIN_USER;
const password = process.env.F7_ADMIN_PASSWORD;
if (!user || !password) throw new Error('Set disposable F7_ADMIN_USER and F7_ADMIN_PASSWORD.');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${origin}/manage/login`);
  await page.getByLabel('Username or email').fill(user);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Dashboard Overview' }).waitFor();
  await page.goto(`${origin}/manage/hero-slides`);
  const archive = page.getByRole('button', { name: /^Archive slide 1:/ });
  await archive.waitFor();
  const destructiveCalls = [];
  page.on('request', (request) => {
    if (['DELETE', 'POST'].includes(request.method()) && request.url().includes('/api/v1/admin/hero-slides')) destructiveCalls.push(request.url());
  });
  await archive.click();
  const dialog = page.getByRole('alertdialog', { name: 'Archive slide 1?' });
  await dialog.waitFor();
  assert.equal(await dialog.getByRole('button', { name: 'Cancel' }).evaluate((node) => node === document.activeElement), true, 'Cancel receives initial focus');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await archive.evaluate((node) => node === document.activeElement), true, 'Escape restores trigger focus');
  await archive.click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(destructiveCalls.length, 0, 'Cancel and Escape never reach Django mutation endpoints');
  assert.equal(await page.locator('.admin-notice-success').count(), 0, 'Routine success banners are not left in the page');
  await context.close();
  console.log('PASS branded confirmation dialog: cancel, Escape, focus return, no mutation');
} finally {
  await browser.close();
}
