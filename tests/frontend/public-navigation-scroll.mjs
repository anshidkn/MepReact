import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const base = process.argv[2];
const cmsOrigin = process.env.SCROLL_TEST_CMS_ORIGIN;
if (!base) throw new Error('Pass the public site URL including its base path.');
const serviceSlugs = ['mechanical', 'electrical', 'plumbing', 'fire-fighting', 'low-current', 'amc'];
const projectSlugs = ['luxury-residential-villa-dubai', 'commercial-office-building-sharjah',
  'warehouse-facility-jebel-ali', 'retail-showroom-dubai', 'corporate-office-fit-out-abu-dhabi', 'residential-apartment'];
const routes = [
  ...['', 'about', 'services', 'projects', 'careers', 'contact'].map((to) => [to ? '' : 'about', to, 'footer']),
  ...serviceSlugs.map((slug) => ['services', `services/${slug}`, 'main']),
  ...projectSlugs.map((slug) => ['projects', `projects/${slug}`, 'main']),
];
const url = (route) => new URL(route, base).href;
const pathname = (route) => new URL(url(route)).pathname;
const routeMatches = (route) => (location) => location.pathname.replace(/\/$/, '') === pathname(route).replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function ready(page) {
  await page.locator('main h1').first().waitFor();
  assert.equal(await page.getByRole('heading', { name: /not found|published content unavailable/i }).count(), 0);
}

async function expectScroll(page, y) {
  await page.waitForFunction((expected) => expected === 0 ? scrollY === 0 : Math.abs(scrollY - expected) <= 1, y, { timeout: 5000 })
    .catch(async (error) => {
      const actual = await page.evaluate(() => window.scrollY);
      throw new Error(`${page.url()} expected scroll ${y}, received ${actual}`, { cause: error });
    });
}

async function scrollDown(page, y) {
  const target = await page.evaluate((top) => {
    const y = Math.min(top, document.documentElement.scrollHeight - innerHeight);
    window.scrollTo({ top: y, behavior: 'instant' });
    return y;
  }, y);
  assert.ok(target > 0, `${page.url()} has scrollable content`);
  await expectScroll(page, target);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return target;
}

try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    const errors = [];
    const cmsReads = [];
    page.on('pageerror', (error) => errors.push(error.message));
    if (cmsOrigin) {
      await page.route('https://cms-scroll.test/api/v1/public/**', async (route) => {
        const request = new URL(route.request().url());
        const upstream = `${cmsOrigin}${request.pathname}${request.search}`;
        const response = await route.fetch({ url: upstream, headers: { accept: 'application/json' } });
        cmsReads.push({ path: request.pathname, status: response.status() });
        await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
      });
    }
    for (const [from, to, area] of routes) {
      await page.goto(url(from), { waitUntil: 'domcontentloaded' });
      await ready(page);
      await scrollDown(page, 600);
      await page.evaluate(() => { window.scrollTestDocument = true; });
      const destination = pathname(to);
      const link = to ? `a[href="${destination}"]` : `a[href="${destination}"], a[href="${destination.replace(/\/$/, '')}"]`;
      await page.locator(area).locator(link).first().evaluate((node) => node.click());
      await page.waitForURL(routeMatches(to));
      await ready(page);
      await expectScroll(page, 0);
      assert.equal(await page.evaluate(() => window.scrollTestDocument), true, `${to} used SPA navigation`);
    }

    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await ready(page);
    const homePosition = await scrollDown(page, 650);
    if (width === 375) await page.getByRole('button', { name: 'Open mobile menu' }).click();
    const about = page.locator(`${width === 375 ? '#mobile-navigation' : 'nav'} a[href="${pathname('about')}"]:visible`).first();
    await about.click();
    await page.waitForURL(url('about'));
    await ready(page);
    await expectScroll(page, 0);
    const aboutPosition = await scrollDown(page, 420);
    await page.goBack();
    await ready(page);
    await expectScroll(page, homePosition);
    await page.goForward();
    await ready(page);
    await expectScroll(page, aboutPosition);
    await page.locator(`main a.cta-btn[href="${pathname('contact')}"]`).first().click();
    await page.waitForURL(url('contact'));
    await ready(page);
    await expectScroll(page, 0);

    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await ready(page);
    await scrollDown(page, 610);
    await page.locator('.skip-link').evaluate((link) => link.click());
    await page.waitForURL(`${base}#main-content`);
    await page.waitForFunction(() => document.activeElement?.id === 'main-content');
    await expectScroll(page, 0);
    await page.goBack();
    await expectScroll(page, 610);

    if (cmsOrigin) {
      const priorPolls = cmsReads.filter(({ path }) => path.endsWith('/version')).length;
      await page.waitForResponse((response) => response.url() === 'https://cms-scroll.test/api/v1/public/version', { timeout: 12000 });
      await expectScroll(page, 610);
      assert.ok(cmsReads.filter(({ path }) => path.endsWith('/version')).length > priorPolls);
      assert.ok(cmsReads.some(({ path, status }) => path.endsWith('/services/mechanical') && status === 200));
    }

    if (width === 375) {
      await page.goto(url('services/amc'), { waitUntil: 'domcontentloaded' });
      await ready(page);
      const strip = page.getByRole('group', { name: 'Service categories' });
      await page.waitForFunction(() => document.querySelector('.services-tabs')?.scrollLeft > 0);
      const x = await strip.evaluate((node) => node.scrollLeft);
      await scrollDown(page, 250);
      assert.equal(await strip.evaluate((node) => node.scrollLeft), x, 'Vertical scrolling keeps Services strip position');
    }
    assert.deepEqual(errors, [], 'Browser errors');
    console.log(`${width}px: 18 SPA routes, navbar, CTA, Back/Forward and skip anchor passed`);
    await page.close();
  }
} finally {
  await browser.close();
}
