import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const origin = process.env.F7_ADMIN_ORIGIN || 'http://127.0.0.1:5174';
const user = process.env.F7_ADMIN_USER;
const password = process.env.F7_ADMIN_PASSWORD;
const output = process.argv[2];
if (!user || !password || !output) throw new Error('Set F7_ADMIN_USER/F7_ADMIN_PASSWORD and pass an evidence directory.');
const widths = (process.env.F7_WIDTHS || '320,375,430,768,1024,1280,1440,1920,2560').split(',').map(Number);
const screens = [
  ['dashboard', '', 'Dashboard Overview'], ['pages', 'pages', 'Pages Management'],
  ['sections', 'sections', 'Sections Management'], ['media', 'media', 'Media Library'],
  ['footer', 'footer', 'Footer Management'], ['staff', 'staff', 'Users & Roles'],
  ['audit', 'audit-events', 'Activity Logs'], ['settings', 'site', 'Settings / Website Configuration'],
];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
try {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const login = await context.newPage();
  await login.goto(`${origin}/manage/login`);
  await login.getByLabel('Username or email').fill(user);
  await login.getByLabel('Password').fill(password);
  await login.getByRole('button', { name: 'Sign in' }).click();
  try { await login.getByRole('heading', { name: 'Dashboard Overview' }).waitFor({ timeout: 30000 }); }
  catch (error) { console.error('Login did not complete:', await login.locator('[role=alert]').allTextContents()); throw error; }
  await login.close();
  for (const width of widths) {
    const height = width <= 430 ? 740 : width <= 768 ? 1024 : width >= 1920 ? 1080 : 900;
    const directory = path.join(output, String(width));
    await mkdir(directory, { recursive: true });
    const page = await context.newPage();
    await page.setViewportSize({ width, height });
    for (const [name, route, heading] of screens) {
      const errors = [];
      const onError = (error) => errors.push(error.message);
      page.on('pageerror', onError);
      const response = await page.goto(`${origin}/manage/${route}`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: heading, exact: true }).waitFor({ timeout: 20000 });
      await page.waitForFunction(() => ![...document.querySelectorAll('[role=status]')].some((node) => node.textContent.trim().startsWith('Loading ')), null, { timeout: 30000 });
      if (name === 'pages') await page.locator('.admin-tree-child').first().waitFor({ timeout: 30000 });
      if (name === 'sections') await page.getByRole('heading', { name: 'Home · Hero' }).waitFor({ timeout: 30000 });
      if (name === 'media') await page.getByRole('heading', { name: /Images/ }).waitFor({ timeout: 30000 });
      if (name === 'footer' || name === 'settings') await page.getByRole('button', { name: `Preview ${name === 'footer' ? 'footer' : 'site'}` }).waitFor({ state: 'visible' });
      if (name === 'media') {
        await page.locator('.admin-media-card img').evaluateAll((images) => images.forEach((img) => { img.loading = 'eager'; }));
        await page.waitForFunction(() => [...document.querySelectorAll('.admin-media-card img')].every((img) => img.complete), null, { timeout: 30000 });
      }
      await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 2500))]));
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        alerts: [...document.querySelectorAll('[role=alert]')].map((node) => node.textContent.slice(0, 180)),
        failedImages: [...document.querySelectorAll('.admin-media-card img')].filter((img) => img.complete && !img.naturalWidth).map((img) => img.src),
        clipped: [...document.querySelectorAll('main h1, main h2, main button, main a, main input')].filter((node) => node.scrollWidth > node.clientWidth + 3).slice(0, 12).map((node) => ({ tag: node.tagName, text: (node.value || node.textContent || '').slice(0, 70), className: String(node.className).slice(0, 70), width: node.clientWidth, scrollWidth: node.scrollWidth })),
      }));
      const screenshot = path.join(directory, `${name}.jpg`);
      await page.screenshot({ path: screenshot, type: 'jpeg', quality: 75, fullPage: true, animations: 'disabled' });
      results.push({ name, route, width, height, status: response?.status(), screenshot, errors, ...metrics });
      page.off('pageerror', onError);
      console.log(`${width}px ${name}: ${metrics.scrollWidth}px scroll width, ${metrics.alerts.length} alerts, ${errors.length} errors`);
    }
    await page.close();
  }
  await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
  for (const result of results) {
    assert.equal(result.status, 200, `${result.width}px ${result.name} status`);
    assert.ok(result.scrollWidth <= result.width + 2, `${result.width}px ${result.name} horizontal overflow`);
    assert.deepEqual(result.errors, [], `${result.width}px ${result.name} browser errors`);
    assert.deepEqual(result.clipped, [], `${result.width}px ${result.name} clipped controls`);
    assert.deepEqual(result.failedImages, [], `${result.width}px ${result.name} failed media thumbnails`);
  }
  console.log(`PASS (real disposable Django): ${results.length} admin screen/viewport captures`);
} finally { await browser.close(); }
