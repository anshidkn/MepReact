// The approved v1.0.3 renderer keeps the frozen label and resolves its null target to Services.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const staticBase = process.env.STATIC_TEST_URL || 'http://127.0.0.1:5175/MepReact/';
const cmsBase = process.env.CMS_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  for (const width of [320, 375, 430, 768, 1024, 1280, 1440]) {
    for (const base of [staticBase, cmsBase]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto(base);
      const action = page.getByRole('link', { name: 'Explore Our Services' });
      await action.waitFor();
      assert.equal(await action.count(), 1, `${width}: shared hero CTA is a real link`);
      assert.equal(await action.getAttribute('href'), '/MepReact/services', `${width}: approved Services destination`);
      assert.equal(await page.locator('main h1').first().count(), 1, `${width}: page ready`);
      await action.click();
      assert.match(page.url(), /\/services$/, `${width}: hero CTA navigates`);
      await page.goto(base);
      for (const [index, slug] of ['luxury-residential-villa-dubai', 'commercial-office-building-sharjah', 'warehouse-facility-jebel-ali'].entries()) {
        const link = page.locator('.project-slide').nth(index).getByRole('link', { name: /View details for/i });
        assert.match(await link.getAttribute('href'), new RegExp(`/projects/${slug}$`), `${width}: project ${index + 1} destination`);
      }
      await page.close();
    }
  }
  console.log(`PASS Chrome CTA destinations at seven widths for ${staticBase} and ${cmsBase}`);
} finally {
  await browser.close();
}
