import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const cmsUrl = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5191/MepReact/';
const staticUrl = process.env.PUBLIC_STATIC_URL || 'http://127.0.0.1:5190/MepReact/';
const visitedMedia = new Set();

function withFocalPoint(value) {
  if (Array.isArray(value)) return value.map(withFocalPoint);
  if (!value || typeof value !== 'object') return value;
  if (typeof value.url === 'string' && Object.hasOwn(value, 'focalPoint')) {
    visitedMedia.add(value.url);
    return { ...value, focalPoint: { x: 0.2, y: 0.8 } };
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withFocalPoint(item)]));
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const cms = await browser.newPage({ viewport: { width: 430, height: 900 } });
  await cms.route('**/api/v1/public/**', async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const payload = await response.json();
    if (payload?.data) payload.data = withFocalPoint(payload.data);
    return route.fulfill({ response, body: JSON.stringify(payload) });
  });
  const checkCms = async (route) => {
    await cms.goto(new URL(route, cmsUrl).href, { waitUntil: 'domcontentloaded' });
    await cms.locator('main#main-content').filter({ hasNot: cms.getByText('Loading published content…') }).waitFor();
  };
  await checkCms('');
  const home = await cms.evaluate(() => ({
    hero: getComputedStyle(document.querySelector('.home-hero > div.absolute')).backgroundPosition,
    card: getComputedStyle(document.querySelector('.project-slide-image')).objectPosition,
    cardUrl: document.querySelector('.project-slide-image').src,
  }));
  assert.equal(home.hero, '20% 80%');
  assert.equal(home.card, '20% 80%');
  assert(visitedMedia.has(home.cardUrl));

  await checkCms('services/mechanical');
  const service = await cms.evaluate(() => ({
    hero: getComputedStyle(document.querySelector('.services-hero')).backgroundPosition,
    image: getComputedStyle(document.querySelector('.service-detail-section img')).objectPosition,
  }));
  assert.equal(service.hero, '20% 80%');
  assert.equal(service.image, '20% 80%');

  await checkCms('projects/luxury-residential-villa-dubai');
  const gallery = await cms.locator('.project-detail-gallery img').first().evaluate((node) => ({ url: node.src, position: getComputedStyle(node).objectPosition }));
  assert.equal(gallery.position, '20% 80%');
  assert(visitedMedia.has(gallery.url));

  await cms.setViewportSize({ width: 2560, height: 1440 });
  await checkCms('about');
  const editorialFocal = await cms.locator('.about-hero-section').evaluate((node) => getComputedStyle(node).backgroundPosition);
  assert.equal(editorialFocal, '20% 80%', 'explicit CMS focal point overrides the wide-screen default');

  const bundled = await browser.newPage({ viewport: { width: 430, height: 900 } });
  await bundled.goto(staticUrl, { waitUntil: 'domcontentloaded' });
  const staticPosition = await bundled.locator('.project-slide-image').first().evaluate((node) => getComputedStyle(node).objectPosition);
  assert.equal(staticPosition, '50% 50%');
  console.log(`Real Django media associations preserved; controlled focal point applied to home, service, gallery and ultra-wide hero; bundled default ${staticPosition}.`);
} finally {
  await browser.close();
}
