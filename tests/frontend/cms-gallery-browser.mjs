// Exercise an extra valid published gallery item without changing the disposable database.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const base = process.env.CMS_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  for (const width of [320, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    let expected;
    await page.route('**/api/v1/public/projects/luxury-residential-villa-dubai', async (route) => {
      const response = await route.fetch();
      const payload = await response.json();
      assert.equal(payload.data.gallery.length, 9, 'baseline gallery fixture has nine images');
      const extra = { ...payload.data.gallery[0], id: 'synthetic-tenth-gallery-item', order: 9 };
      payload.data.gallery.push(extra);
      expected = payload.data.gallery.map((item) => item.media.url);
      await route.fulfill({ response, body: JSON.stringify(payload) });
    });
    await page.goto(new URL('projects/luxury-residential-villa-dubai', base).href);
    const gallery = page.locator('.gallery-item');
    await gallery.nth(9).waitFor();
    assert.equal(await gallery.count(), 10, `${width}: all published images render`);
    assert.deepEqual(await page.locator('.gallery-item img').evaluateAll((images) => images.map((image) => image.getAttribute('src'))), expected, `${width}: original order and tenth association`);
    const tenth = await gallery.nth(9).boundingBox();
    assert(tenth && tenth.width > 0 && tenth.height > 0, `${width}: tenth image has visible layout`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${width}: no horizontal overflow`);
    await gallery.nth(9).click();
    assert.equal(await page.locator('.lightbox-counter').innerText(), '10 / 10', `${width}: tenth image opens in lightbox`);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.lightbox-counter').innerText(), '1 / 10', `${width}: lightbox wraps to first image`);
    await page.close();
  }
  console.log('PASS mocked extra item/real Django API: ten ordered gallery images and lightbox at 320, 768, 1280px');
} finally {
  await browser.close();
}
