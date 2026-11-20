import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

// Reuse the separate, approved browser-audit runner without changing root dependencies.
const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const projectSlugs = [
  'luxury-residential-villa-dubai', 'commercial-office-building-sharjah',
  'warehouse-facility-jebel-ali', 'retail-showroom-dubai',
  'corporate-office-fit-out-abu-dhabi', 'residential-apartment',
];
const serviceSlugs = ['mechanical', 'electrical', 'plumbing', 'fire-fighting', 'low-current', 'amc'];
const routes = ['', 'about', 'services', ...serviceSlugs.map((slug) => `services/${slug}`),
  'projects', ...projectSlugs.map((slug) => `projects/${slug}`), 'careers', 'contact'];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of [320, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    for (const route of routes) {
      const response = await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded' });
      assert.equal(response?.status(), 200, `${width}: ${route} HTTP status`);
      assert.equal(await page.locator('main h1').count() > 0, true, `${width}: ${route} heading`);
      assert.equal(await page.locator('.not-found-page').count(), 0, `${width}: ${route} should resolve`);
    }
    await page.goto(new URL('projects', base).href);
    await page.locator('.project-card-btn').first().click();
    assert.match(page.url(), /projects\/luxury-residential-villa-dubai$/, 'project card uses canonical slug');
    if (width === 1280) {
      await page.goto(base);
      const trigger = page.getByRole('button', { name: 'Services', exact: true });
      await trigger.focus();
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
      await page.keyboard.press('Escape');
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    } else {
      await page.goto(new URL('services/mechanical', base).href);
      const size = await page.locator('.services-tab').first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
      assert.ok(size >= 14, `mobile service tab font-size ${size}`);
      await page.getByRole('button', { name: 'Open mobile menu' }).click();
      assert.equal(await page.getByRole('button', { name: 'Close mobile menu' }).getAttribute('aria-expanded'), 'true');
    }
    await page.close();
  }
  console.log(`PASS: ${routes.length * 2} route loads; project navigation, keyboard menu, mobile tabs/menu`);
} finally {
  await browser.close();
}
