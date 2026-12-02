import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { meaningfulAlt } from '../../src/shared/media/altText.js';
import { projectSlugs } from '../../src/features/projects/projectSlugs.js';

assert.equal(meaningfulAlt('', 'Our Mission'), 'Our Mission');
assert.equal(meaningfulAlt('  ', 'Our Vision'), 'Our Vision');
assert.equal(meaningfulAlt('Owner-authored description', 'Our Mission'), 'Owner-authored description');
assert.equal(meaningfulAlt(null, 'Project - Image 1'), 'Project - Image 1');

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const bases = [process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5175/MepReact/'];
if (process.env.CMS_TEST_URL) bases.push(process.env.CMS_TEST_URL);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const base of bases) for (const width of [320, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(new URL('projects', base).href);
    await page.locator('main h1').first().waitFor();
    assert.equal(await page.locator('.projects-hero-title').evaluate((node) => node.tagName), 'H1', 'Projects listing retains its H1');
    for (const slug of Object.values(projectSlugs)) {
      await page.goto(new URL(`projects/${slug}`, base).href);
      await page.locator('.project-detail-main-title').waitFor();
      assert.equal(await page.locator('main h1').count(), 1, `${width}px ${slug}: one page H1`);
      assert.equal(await page.locator('.projects-hero-title').evaluate((node) => node.tagName), 'P', `${width}px ${slug}: category is not another heading`);
      const first = page.locator('.gallery-item img').first();
      await first.waitFor();
      assert.ok((await first.getAttribute('alt'))?.trim(), `${width}px ${slug}: gallery thumbnail has meaningful alt`);
      await page.locator('.gallery-item').first().click();
      const lightbox = page.locator('.gallery-lightbox img');
      await lightbox.waitFor();
      assert.ok((await lightbox.getAttribute('alt'))?.trim(), `${width}px ${slug}: lightbox has meaningful alt`);
    }
    await page.goto(new URL('about', base).href);
    await page.locator('.mvv-image-mission').waitFor();
    assert.ok((await page.locator('.mvv-image-mission').getAttribute('alt'))?.trim(), `${width}px mission alt`);
    assert.ok((await page.locator('.mvv-image-vision').getAttribute('alt'))?.trim(), `${width}px vision alt`);
    await page.close();
  }
  console.log(`PASS public semantics and media alt at 320/1280 across ${bases.length} presentation(s)`);
} finally { await browser.close(); }
