import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5246/MepReact/';
const output = process.argv[2];
if (!output) throw new Error('Pass a screenshot evidence directory.');
await mkdir(output, { recursive: true });
const widths = [320, 375, 430, 768, 1024, 1280, 1440, 1920, 2560];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];

async function holdResponse(page, endpoint) {
  let intercepted;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let requestUrl;
  const requestReached = new Promise((resolve) => { intercepted = resolve; });
  const matches = (url) => url.pathname === endpoint;
  await page.route(matches, async (route) => {
    requestUrl = route.request().url();
    intercepted();
    await gate;
    await route.continue();
  });
  return {
    async waitForIntercept() {
      let timer;
      try {
        await Promise.race([requestReached, new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Expected Django request was never intercepted: ${endpoint}`)), 15000);
        })]);
      } finally { clearTimeout(timer); }
    },
    async release() {
      const response = page.waitForResponse((response) => matches(new URL(response.url())));
      release();
      const status = (await response).status();
      assert.equal(status, 200, endpoint);
      return { requestUrl, status };
    },
  };
}

try {
  for (const width of widths) {
    const height = width <= 430 ? 740 : width <= 768 ? 1024 : width >= 1920 ? 1080 : 900;
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const detail = await holdResponse(page, '/api/v1/public/services/mechanical');
    await page.goto(new URL('services/mechanical', base).href, { waitUntil: 'domcontentloaded' });
    await detail.waitForIntercept();
    const skeleton = page.getByRole('status', { name: 'Loading published content' });
    await skeleton.waitFor();
    const loading = await page.evaluate(() => {
      const bar = document.querySelector('.cms-skeleton-tabs');
      const tabs = [...bar.querySelectorAll('.cms-skeleton-tab')];
      const rect = bar.getBoundingClientRect();
      return { count: tabs.length, rows: new Set(tabs.map((tab) => Math.round(tab.getBoundingClientRect().top))).size,
        width: rect.width, height: rect.height, x: rect.x, y: rect.y, scrollWidth: bar.scrollWidth,
        documentWidth: document.documentElement.scrollWidth, headingCount: document.querySelectorAll('main h1').length,
        animation: getComputedStyle(tabs[0].querySelector('b')).animationName };
    });
    assert.equal(loading.count, 6, `${width}px six placeholders`);
    assert.equal(loading.rows, 1, `${width}px one skeleton row`);
    assert.equal(loading.headingCount, 0, `${width}px no bundled-content flash`);
    assert.ok(loading.documentWidth <= width + 2, `${width}px skeleton document overflow`);
    assert.equal(loading.animation, 'none', `${width}px reduced motion`);
    await page.screenshot({ path: path.join(output, `loading-${width}.png`), fullPage: true });
    const response = await detail.release();
    await skeleton.waitFor({ state: 'hidden' });
    await page.getByText('Mechanical (HVAC) Engineering Solutions', { exact: true }).waitFor();
    await page.locator('.services-tabs .services-tab[aria-current="page"]').waitFor();
    const loaded = await page.evaluate(() => {
      const bar = document.querySelector('.services-hero .services-tabs');
      const tabs = [...bar.querySelectorAll('button.services-tab')];
      const rect = bar.getBoundingClientRect();
      return { count: tabs.length, rows: new Set(tabs.map((tab) => Math.round(tab.getBoundingClientRect().top))).size,
        width: rect.width, height: rect.height, x: rect.x, y: rect.y, scrollWidth: bar.scrollWidth,
        documentWidth: document.documentElement.scrollWidth };
    });
    assert.equal(loaded.count, 6, `${width}px six loaded destinations`);
    assert.equal(loaded.rows, 1, `${width}px one loaded row`);
    assert.ok(loaded.documentWidth <= width + 2, `${width}px loaded document overflow`);
    assert.ok(Math.abs(loading.width - loaded.width) <= 2 && Math.abs(loading.height - loaded.height) <= 8,
      `${width}px loading bar ${loading.width}×${loading.height} vs loaded ${loaded.width}×${loaded.height}`);
    assert.ok(Math.abs(loading.y - loaded.y) <= 12, `${width}px loading bar vertical shift ${loading.y} vs ${loaded.y}`);
    if (width <= 900) assert.ok(loading.scrollWidth > loading.width && loaded.scrollWidth > loaded.width, `${width}px both bars scroll horizontally`);
    await page.screenshot({ path: path.join(output, `loaded-${width}.png`), fullPage: true });
    assert.deepEqual(errors, [], `${width}px browser errors`);
    results.push({ width, height, response, loading, loaded, errors });
    await context.close();
    console.log(`${width}px: one row; bar ${loading.width.toFixed(0)}×${loading.height.toFixed(0)} → ${loaded.width.toFixed(0)}×${loaded.height.toFixed(0)}`);
  }
  for (const width of [320, 768]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const listing = await holdResponse(page, '/api/v1/public/pages/services');
    await page.goto(new URL('services', base).href, { waitUntil: 'domcontentloaded' });
    await listing.waitForIntercept();
    await page.getByRole('status', { name: 'Loading published content' }).waitFor();
    assert.equal(await page.locator('.cms-skeleton-tabs').count(), 0, `${width}px listing skeleton has no tabs`);
    await page.screenshot({ path: path.join(output, `listing-loading-${width}.png`), fullPage: true });
    const response = await listing.release();
    await page.locator('main h1').waitFor();
    assert.equal(await page.locator('.services-tabs').count(), 0, `${width}px loaded listing has no tabs`);
    results.push({ width, listing: true, response });
    await page.close();
  }
  await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
  console.log('PASS (real delayed Django CMS): nine widths, matching single-row tab geometry and tab-free listing');
} finally { await browser.close(); }
