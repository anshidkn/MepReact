import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5175/MepReact/';
const output = process.argv[2];
const slugs = ['luxury-residential-villa-dubai', 'commercial-office-building-sharjah', 'warehouse-facility-jebel-ali'];
if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of [320, 375, 430, 768, 1280, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(base);
    for (const [index, slug] of slugs.entries()) {
      const card = page.locator('.project-slide').nth(index);
      await card.scrollIntoViewIfNeeded();
      if (width > 768) await card.hover();
      const link = card.getByRole('link', { name: /View details for/i });
      await link.focus();
      await page.waitForTimeout(450);
      const metrics = await card.evaluate((element) => {
        const box = (node) => node.getBoundingClientRect();
        const slide = box(element);
        const title = box(element.querySelector('.project-title'));
        const action = box(element.querySelector('.project-view-btn'));
        return { visible: getComputedStyle(element.querySelector('.project-info')).opacity === '1',
          actionInside: action.top >= slide.top && action.bottom <= slide.bottom,
          separated: action.top >= title.bottom + 4 };
      });
      assert.equal(metrics.visible, true, `${width}px project ${index + 1} CTA visible on focus`);
      assert.equal(metrics.actionInside, true, `${width}px project ${index + 1} CTA inside card`);
      assert.equal(metrics.separated, true, `${width}px project ${index + 1} CTA clear of heading`);
      assert.match(await link.getAttribute('href'), new RegExp(`/projects/${slug}$`), `${width}px project ${index + 1} slug`);
      if (output && index === 0) await card.screenshot({ path: path.join(output, `project-cta-${width}.png`) });
    }
    await page.locator('.project-slide').first().getByRole('link', { name: /View details for/i }).click();
    assert.match(page.url(), /\/projects\/luxury-residential-villa-dubai$/, `${width}px CTA navigates`);
    await page.close();
  }
  console.log('PASS project CTAs at six widths: visible, placed inside cards, no title overlap, correct routes');
} finally { await browser.close(); }
