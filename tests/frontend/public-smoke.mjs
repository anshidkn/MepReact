import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

// Reuse the separate, approved browser-audit runner without changing root dependencies.
const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const base = process.argv[2] || process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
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
      await page.locator('main#main-content').filter({ hasNot: page.getByText('Loading published content…') }).waitFor({ timeout: 15000 });
      await page.locator('main h1').first().waitFor();
      assert.equal(await page.getByRole('heading', { name: 'Published content unavailable' }).count(), 0, `${width}: ${route} publication`);
      assert.equal(await page.locator('main h1').count() > 0, true, `${width}: ${route} heading`);
      assert.equal(await page.locator('.not-found-page').count(), 0, `${width}: ${route} should resolve`);
    }
    await page.goto(new URL('services/unknown-service', base).href);
    await page.locator('main h1').first().waitFor();
    assert.match(await page.locator('main h1').first().innerText(), /^(Service not found|Published content unavailable)$/, 'unknown service has a clear state');
    await page.goto(new URL('projects', base).href);
    const cardImage = page.locator('.project-card-image img').first();
    await cardImage.waitFor();
    const cardSrcset = await cardImage.getAttribute('srcset');
    if (cardSrcset) assert.match(cardSrcset, /\.webp/, 'bundled project card has responsive sources');
    else assert.match(await cardImage.getAttribute('src'), /\/media\//, 'published project card has an API media association');
    await cardImage.scrollIntoViewIfNeeded();
    await cardImage.evaluate((image) => image.decode());
    assert.equal(await cardImage.evaluate((image) => image.naturalWidth > 0), true, 'project card image loads');
    if (cardSrcset) assert.match(await cardImage.evaluate((image) => image.currentSrc), /\.webp/, 'browser selects optimized bundled image');
    await page.locator('.project-card-btn').first().click();
    assert.match(page.url(), /projects\/luxury-residential-villa-dubai$/, 'project card uses canonical slug');
    await page.goto(new URL('services', base).href);
    await page.locator('.service-tile').first().focus();
    await page.keyboard.press('Enter');
    assert.match(page.url(), /services\/mechanical$/, 'service card supports keyboard navigation');
    await page.goto(new URL('projects/luxury-residential-villa-dubai', base).href);
    const galleryOpener = page.getByRole('button', { name: /Open Luxury Residential Villa.*gallery image 1/i });
    await galleryOpener.click();
    await page.getByRole('dialog', { name: /gallery/i }).waitFor();
    await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('.lightbox-counter').innerText(), /^2 \/ 9$/);
    await page.keyboard.press('Escape');
    assert.equal(await galleryOpener.evaluate((node) => node === document.activeElement), true, 'gallery returns focus');
    if (width === 1280) {
      await page.goto(base);
      const trigger = page.getByRole('button', { name: 'Toggle Services submenu' });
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
  const formsPage = await browser.newPage();
  await formsPage.route('**/api/v1/public/contact', async (route) => {
    assert.equal(route.request().method(), 'POST');
    assert.equal(route.request().postDataJSON().firstName, 'Test');
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Service unavailable' } }) });
  });
  await formsPage.goto(new URL('contact', base).href);
  await formsPage.getByLabel('First Name *').fill('Test');
  await formsPage.getByLabel('Last Name *').fill('Person');
  await formsPage.getByLabel('Email Address *').fill('test@example.invalid');
  await formsPage.getByLabel('Phone Number *').fill('0000000000');
  await formsPage.getByLabel('Message *').fill('Synthetic test message');
  await formsPage.getByRole('button', { name: 'Send' }).click();
  await formsPage.getByRole('status').filter({ hasText: 'Service unavailable' }).waitFor();
  await formsPage.unroute('**/api/v1/public/contact');
  await formsPage.route('**/api/v1/public/contact', (route) => route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ data: { receiptId: 'synthetic-receipt', status: 'received' }, meta: { apiVersion: '1.0.0' } }) }));
  await formsPage.getByRole('button', { name: 'Send' }).click();
  await formsPage.getByRole('status').filter({ hasText: /synthetic-receipt/ }).waitFor();
  await formsPage.route('**/api/v1/public/careers', (route) => route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ data: { receiptId: 'synthetic-career-receipt', status: 'received' }, meta: { apiVersion: '1.0.0' } }) }));
  await formsPage.goto(new URL('careers', base).href);
  await formsPage.getByLabel('First Name *').fill('Test');
  await formsPage.getByLabel('Last Name *').fill('Applicant');
  await formsPage.getByLabel('Email Address *').fill('test@example.invalid');
  await formsPage.getByLabel('Phone Number *').fill('0000000000');
  await formsPage.getByLabel('Upload your resume').setInputFiles({ name: 'synthetic.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await formsPage.getByRole('button', { name: 'Send' }).click();
  await formsPage.getByRole('status').filter({ hasText: /synthetic-career-receipt/ }).waitFor();
  await formsPage.close();
  console.log(`PASS: ${routes.length * 2} route loads; responsive image, project navigation, keyboard menu, mobile tabs/menu; contact error/receipt and career receipt states`);
} finally {
  await browser.close();
}
