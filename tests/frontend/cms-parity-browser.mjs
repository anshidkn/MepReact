import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { serviceSlugs } from '../../src/features/services/serviceSlugs.js';
import { projectSlugs } from '../../src/features/projects/projectSlugs.js';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const staticBase = process.env.STATIC_TEST_URL || 'http://127.0.0.1:5175/MepReact/';
const cmsBase = process.env.CMS_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const routes = ['/', 'about', 'services', 'projects', 'careers', 'contact',
  ...Object.values(serviceSlugs).map((slug) => `services/${slug}`),
  ...Object.values(projectSlugs).map((slug) => `projects/${slug}`)];
const widths = process.env.PARITY_WIDTHS?.split(',').map(Number) || [320, 375, 430, 768, 1024, 1280, 1440];
const selectedRoutes = process.env.PARITY_ROUTES ? routes.filter((route) => process.env.PARITY_ROUTES.split(',').includes(route)) : routes;
const normalize = (text) => text.replace(/\s+/g, ' ').trim();

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
    const bundled = await context.newPage();
    const published = await context.newPage();
    for (const route of selectedRoutes) {
      const errors = [];
      const reads = [];
      const onError = (error) => errors.push(error.message);
      const onResponse = (response) => {
        if (response.url().includes('/api/v1/public/')) reads.push(new URL(response.url()));
      };
      published.on('pageerror', onError);
      published.on('response', onResponse);
      await Promise.all([bundled.goto(new URL(route.replace(/^\/+/, ''), staticBase).href), published.goto(new URL(route.replace(/^\/+/, ''), cmsBase).href)]);
      await published.locator('main#main-content').filter({ hasNot: published.getByText('Loading published content…') }).waitFor({ timeout: 15000 });
      await Promise.all([bundled, published].map((page) => page.evaluate(async () => {
        const images = [...document.querySelectorAll('main img')].filter((image) => !image.src.includes('unsplash.com'));
        images.forEach((image) => { image.loading = 'eager'; });
        await Promise.all(images.map((image) => image.decode().catch(() => {})));
      })));
      const [staticView, cmsView] = await Promise.all([bundled, published].map((page) => page.evaluate(() => ({
        text: document.querySelector('main#main-content')?.innerText || '',
        headings: [...document.querySelectorAll('main h1,main h2,main h3')].map((node) => node.innerText.replace(/\s+/g, ' ').trim()),
        headingStyles: [...document.querySelectorAll('main h1,main h2,main h3')].map((node) => ({
          height: Math.round(node.getBoundingClientRect().height),
          spans: [...node.querySelectorAll('span')].map((span) => ({ text: span.textContent.trim(), color: getComputedStyle(span).color, fontStyle: getComputedStyle(span).fontStyle })),
        })),
        images: [...document.querySelectorAll('main img')].map((node) => ({ alt: node.alt, complete: node.complete, width: node.naturalWidth, src: node.getAttribute('src') })),
        imageStyles: [...document.querySelectorAll('main img')].map((node) => ({ fit: getComputedStyle(node).objectFit, position: getComputedStyle(node).objectPosition,
          rect: { width: Math.round(node.getBoundingClientRect().width), height: Math.round(node.getBoundingClientRect().height) } })),
        backgrounds: [...document.querySelectorAll('main *')].map((node) => ({ node, style: getComputedStyle(node) }))
          .filter(({ style }) => style.backgroundImage !== 'none')
          .map(({ style }) => ({ size: style.backgroundSize, position: style.backgroundPosition })),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }))));
      assert(!cmsView.text.includes('Published content unavailable'), `${route} ${width}: CMS error`);
      const actual = normalize(cmsView.text);
      const expected = normalize(staticView.text);
      if (actual !== expected) {
        let index = 0;
        while (index < actual.length && actual[index] === expected[index]) index += 1;
        throw new Error(`${route} ${width}: main content differs at ${index}\nstatic: ${expected.slice(index, index + 180)}\ncms: ${actual.slice(index, index + 180)}`);
      }
      assert.deepEqual(cmsView.headings, staticView.headings, `${route} ${width}: heading parity`);
      for (let index = 0; index < cmsView.headingStyles.length; index += 1) {
        if (JSON.stringify(cmsView.headingStyles[index]) !== JSON.stringify(staticView.headingStyles[index])) {
          throw new Error(`${route} ${width}: heading style ${index}: static ${JSON.stringify(staticView.headingStyles[index])}; CMS ${JSON.stringify(cmsView.headingStyles[index])}`);
        }
      }
      assert.equal(cmsView.images.length, staticView.images.length, `${route} ${width}: image count`);
      assert(cmsView.images.every((image) => image.src), `${route} ${width}: image association missing ${JSON.stringify(cmsView.images.filter((image) => !image.src))}`);
      assert(cmsView.images.filter((image) => !image.src.includes('unsplash.com')).every((image) => image.width > 0), `${route} ${width}: local CMS image failed to load`);
      for (let index = 0; index < cmsView.imageStyles.length; index += 1) {
        const a = cmsView.imageStyles[index];
        const b = staticView.imageStyles[index];
        if (a.fit !== b.fit || a.position !== b.position || Math.abs(a.rect.width - b.rect.width) > 1 || Math.abs(a.rect.height - b.rect.height) > 1) {
          throw new Error(`${route} ${width}: image ${index} geometry/crop: static ${JSON.stringify(staticView.imageStyles[index])}; CMS ${JSON.stringify(cmsView.imageStyles[index])}`);
        }
      }
      assert.deepEqual(cmsView.backgrounds, staticView.backgrounds, `${route} ${width}: CSS background placement`);
      assert(cmsView.overflow <= Math.max(staticView.overflow, 1), `${route} ${width}: introduced horizontal overflow ${cmsView.overflow}`);
      assert.deepEqual(errors, [], `${route} ${width}: browser errors`);
      assert(reads.length > 0, `${route} ${width}: no public API reads`);
      const release = reads[0].searchParams.get('release');
      assert.equal(release, null, `${route} ${width}: first read must be unpinned`);
      const pins = reads.map((url) => url.searchParams.get('release')).filter(Boolean);
      assert(pins.length && pins.every((pin) => pin === pins[0]), `${route} ${width}: mixed release pins`);
      published.off('pageerror', onError);
      published.off('response', onResponse);
    }
    await context.close();
    console.log(`PASS real Django/public browser parity: ${selectedRoutes.length} routes at ${width}px`);
  }
} finally {
  await browser.close();
}
