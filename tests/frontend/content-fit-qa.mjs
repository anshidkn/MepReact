import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const bases = [process.env.PUBLIC_STATIC_URL || 'http://127.0.0.1:5190/MepReact/',
  process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5191/MepReact/'];
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  for (const width of [320, 375, 430, 768]) {
    for (const base of bases) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const visit = async (route) => {
        await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded' });
        await page.locator('main#main-content').filter({ hasNot: page.getByText('Loading published content…') }).waitFor({ timeout: 45000 })
          .catch((error) => { throw new Error(`${base} ${width}px ${route}: ${error.message}`); });
      };
      await visit('');
      for (const dot of await page.locator('.home-hero-dot,.slider-dots .slider-dot').all()) {
        const box = await dot.boundingBox();
        assert(box.width >= 44 && box.height >= 44, `${base} ${width}px pagination target`);
      }
      for (const link of await page.locator('footer a').all()) {
        const box = await link.boundingBox();
        assert(box.width >= 44 && box.height >= 44, `${base} ${width}px footer link target`);
      }
      await visit('services/mechanical');
      for (const tab of await page.locator('.services-tab').all()) {
        const box = await tab.boundingBox();
        const font = await tab.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
        assert(box.width >= 44 && box.height >= 44 && font >= 14, `${base} ${width}px service tab`);
      }
      for (const [route, selector] of [['about', '.mvv-value-description'], ['projects', '.project-card-description'], ['contact', '.send-us-subtitle']]) {
        await visit(route);
        const sizes = await page.locator(selector).evaluateAll((nodes) => nodes.map((node) => parseFloat(getComputedStyle(node).fontSize)));
        assert(sizes.length > 0 && sizes.every((size) => size >= 14), `${base} ${width}px ${selector} readability`);
      }
      await page.close();
      console.log(`PASS ${width}px ${base}: pagination, footer links, service tabs, editorial body copy`);
    }
  }
} finally {
  await browser.close();
}
