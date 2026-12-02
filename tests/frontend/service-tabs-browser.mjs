import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const output = process.argv[2];
if (!output) throw new Error('Pass an evidence directory.');
await mkdir(output, { recursive: true });
const categories = [
  ['mechanical', /mechanical/i], ['electrical', /electrical/i],
  ['plumbing', /plumbing/i], ['fire-fighting', /fire fighting/i],
  ['low-current', /low.current/i], ['amc', /amc/i],
];
const widths = [320, 375, 430, 768, 1024, 1280, 1440, 1920, 2560];
const modes = {
  bundled: process.env.BUNDLED_TEST_URL || 'http://127.0.0.1:5247/MepReact/',
  cms: process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5246/MepReact/',
};
const results = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function check(page, label, scenario) {
  const bar = page.getByRole('group', { name: 'Service categories' });
  const active = bar.locator('[aria-current="page"]').filter({ hasText: label });
  await active.waitFor();
  assert.match(await active.innerText(), label, scenario);
  assert.equal(await bar.getByRole('button').count(), 6, scenario);
  const geometry = await bar.evaluate((node) => {
    const outer = node.getBoundingClientRect();
    const inner = node.querySelector('[aria-current="page"]').getBoundingClientRect();
    return { scrollLeft: node.scrollLeft, clipping: Math.max(0, outer.left - inner.left, inner.right - outer.right),
      activeWidth: inner.width, stripWidth: node.clientWidth, documentWidth: document.documentElement.scrollWidth, viewport: innerWidth };
  });
  results.push({ scenario, ...geometry });
  assert.ok(geometry.clipping <= 1, `${scenario}: ${geometry.clipping}px clipped`);
  assert.ok(geometry.documentWidth <= geometry.viewport, `${scenario}: document overflow`);
}

try {
  for (const [mode, base] of Object.entries(modes)) {
    const page = await browser.newPage({ reducedMotion: mode === 'cms' ? 'reduce' : 'no-preference' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const url = (slug) => new URL(`services/${slug}`, base).href;
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      for (const [slug, label] of categories) {
        await page.goto(url(slug), { waitUntil: 'domcontentloaded' });
        await check(page, label, `${mode} ${width} direct ${slug}`);
        if (width === 768 && slug === 'fire-fighting') {
          await page.screenshot({ path: path.join(output, `${mode}-fire-768-after.png`) });
        }
      }
      console.log(`${mode} ${width}px: all six direct routes passed`);
    }
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto(url('mechanical'));
    const bar = page.getByRole('group', { name: 'Service categories' });
    await bar.getByRole('button', { name: /electrical/i }).click();
    await check(page, /electrical/i, `${mode} category switch`);
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await check(page, /mechanical/i, `${mode} Back`);
    await page.goForward({ waitUntil: 'domcontentloaded' });
    await check(page, /electrical/i, `${mode} Forward`);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await check(page, /electrical/i, `${mode} refresh`);
    await page.setViewportSize({ width: 320, height: 900 });
    await page.waitForFunction(() => document.querySelector('.services-tabs').scrollLeft > 0);
    await check(page, /electrical/i, `${mode} resize to 320`);
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto(url('mechanical'));
    await bar.hover();
    await page.mouse.wheel(500, 0);
    await page.waitForFunction(() => document.querySelector('.services-tabs').scrollLeft > 100);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await bar.evaluate((node) => node.scrollLeft) > 100, `${mode} manual scroll stays in place`);
    await page.goto(url('mechanical'));
    const mechanical = bar.getByRole('button', { name: /mechanical/i });
    await mechanical.focus();
    await page.keyboard.press('Tab');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /electrical/i);
    await page.keyboard.press('Enter');
    await page.waitForURL(url('electrical'));
    await check(page, /electrical/i, `${mode} keyboard activation`);
    assert.deepEqual(errors, [], `${mode} browser errors`);
    await page.close();
  }
  console.log('PASS: 108 direct service routes plus navigation, resize, manual scrolling and keyboard checks');
} finally {
  await browser.close();
  await writeFile(path.join(output, 'active-tabs.json'), JSON.stringify(results, null, 2));
}
