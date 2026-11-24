// The frozen home hero has a null target: both presentations keep its original button.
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
      const button = page.getByRole('button', { name: 'Explore Our Services' });
      await button.waitFor();
      assert.equal(await button.count(), 1, `${width}: original CTA button`);
      assert.equal(await page.getByRole('link', { name: 'Explore Our Services' }).count(), 0, `${width}: no invented destination`);
      assert.equal(await page.locator('main h1').first().count(), 1, `${width}: page ready`);
      await page.close();
    }
  }
  console.log('PASS real Django/bundled browser: original unlinked hero CTA button at seven widths in both modes');
} finally {
  await browser.close();
}
