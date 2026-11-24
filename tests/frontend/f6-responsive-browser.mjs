import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const publicUrl = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5190/MepReact/';
const adminOrigin = process.env.F6_ADMIN_ORIGIN || 'http://127.0.0.1:5174';
const adminUser = process.env.F6_ADMIN_USER;
const adminPassword = process.env.F6_ADMIN_PASSWORD;
const widths = (process.env.F6_WIDTHS || '320,375,430,768,1024,1280,1440,1920,2560').split(',').map(Number);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: width <= 430 ? 740 : 900 }, reducedMotion: 'reduce' });
    await page.goto(publicUrl);
    await page.locator('main h1').first().waitFor();
    const metrics = await page.evaluate(() => {
      const hero = document.querySelector('main h1');
      const choose = [...document.querySelectorAll('main h2')].find((node) => node.textContent.includes('Builders, Consultants'));
      const info = (node) => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height,
        lineHeight: Number.parseFloat(getComputedStyle(node).lineHeight) });
      return { hero: info(hero), choose: info(choose), scrollWidth: document.documentElement.scrollWidth };
    });
    assert.ok(metrics.scrollWidth <= width + 1, `${width}px public horizontal overflow`);
    if (width >= 1024) {
      assert.ok(metrics.hero.height / metrics.hero.lineHeight <= 2.1, `${width}px hero wraps beyond its approved two-part title`);
      assert.ok(metrics.choose.height / metrics.choose.lineHeight <= 2.1, `${width}px Why Choose title has an orphan line`);
    }
    if (width <= 430) {
      for (const route of ['contact', 'careers']) {
        await page.goto(new URL(route, publicUrl).href);
        const heading = page.locator(route === 'contact' ? '.contact-intro-title' : '.careers-intro-title');
        await heading.waitFor();
        const size = await heading.evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize));
        assert.ok(size >= 20, `${width}px ${route} intro too small`);
        if (width === 320 && route === 'contact') {
          const backToTop = page.locator('.back-to-top');
          const dimensions = await backToTop.evaluate((node) => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height }));
          assert.ok(dimensions.width >= 44 && dimensions.height >= 44, 'Mobile back-to-top target is below 44px');
        }
      }
    }
    console.log(`Public responsive headings: ${width}px PASS`);
    await page.close();
  }

  if (adminUser && adminPassword) {
    const page = await browser.newPage({ viewport: { width: 320, height: 740 } });
    await page.goto(`${adminOrigin}/manage/login`);
    await page.getByLabel('Username or email').fill(adminUser);
    await page.getByLabel('Password').fill(adminPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('heading', { name: 'Overview' }).waitFor();
    await page.goto(`${adminOrigin}/manage/pages/home/sections/hero`);
    const nested = page.locator('.admin-array-item .admin-field input[type=text]').first();
    await nested.waitFor();
    const inputWidth = await nested.evaluate((node) => node.getBoundingClientRect().width);
    assert.ok(inputWidth >= 180, `320px nested admin field is only ${inputWidth}px wide`);
    await page.goto(`${adminOrigin}/manage/media`);
    const image = page.locator('.admin-media-card img[src*="/media/bundled/"]').first();
    await image.waitFor();
    await image.scrollIntoViewIfNeeded();
    const media = await image.evaluate(async (node) => {
      await node.decode().catch(() => {});
      return { src: node.src, width: node.naturalWidth };
    });
    assert.ok(media.width > 0, `Bundled admin image failed to load: ${media.src}`);
    if (process.env.F6_MEDIA_SCREENSHOT) {
      await page.locator('.admin-media-card img').evaluateAll(async (images) => {
        await Promise.all(images.map(async (node) => { node.loading = 'eager'; await node.decode().catch(() => {}); }));
      });
      await page.screenshot({ path: process.env.F6_MEDIA_SCREENSHOT, fullPage: true, type: 'jpeg', quality: 65 });
    }
    console.log(`Admin 320px nested field ${Math.round(inputWidth)}px, media ${media.width}px: PASS`);
    await page.close();
  }
} finally {
  await browser.close();
}
