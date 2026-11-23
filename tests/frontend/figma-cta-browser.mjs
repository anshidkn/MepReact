import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5191/MepReact/';
const output = process.argv[2];
if (!output) throw new Error('Pass an evidence directory.');
const widths = [320, 375, 430, 768, 1024, 1280, 1440, 1920, 2560];
const heights = [568, 667, 932, 1024, 768, 800, 900, 1080, 1440];
const routes = [['home', ''], ['project', 'projects/luxury-residential-villa-dubai']];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
await mkdir(output, { recursive: true });

try {
  for (const [index, width] of widths.entries()) {
    const page = await browser.newPage({ viewport: { width, height: heights[index] }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    for (const [name, route] of routes) {
      await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded' });
      await page.locator('main#main-content').filter({ hasNot: page.getByText('Loading published content…') }).waitFor();
      const section = page.locator('.cta-section');
      await section.scrollIntoViewIfNeeded();
      await page.evaluate(async () => { await document.fonts.ready; await document.querySelector('.cta-image')?.decode(); });
      const geometry = await section.evaluate((node) => {
        const box = (selector) => {
          const rect = node.querySelector(selector).getBoundingClientRect();
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, bottom: rect.bottom };
        };
        const image = node.querySelector('.cta-image');
        const button = node.querySelector('.cta-btn');
        return {
          card: box('.cta-card'), image: box('.cta-image-wrapper'), title: box('.cta-title'),
          description: box('.cta-description'), button: box('.cta-btn'),
          imageLoaded: image.complete && image.naturalWidth > 0,
          imageSource: new URL(image.currentSrc).pathname,
          imageFit: getComputedStyle(image).objectFit,
          buttonColor: getComputedStyle(button).backgroundColor,
          buttonTarget: button.getAttribute('href'),
          buttonClipped: button.scrollWidth > button.clientWidth + 2 || button.scrollHeight > button.clientHeight + 2,
          titleClipped: node.querySelector('.cta-title').scrollWidth > node.querySelector('.cta-title').clientWidth + 2,
        };
      });
      const desktop = width > 900;
      const failures = [];
      if (!geometry.imageLoaded) failures.push('engineer image did not load');
      if (geometry.imageFit !== 'cover') failures.push('engineer image fit changed');
      if (geometry.buttonTarget !== '/MepReact/contact') failures.push('contact destination changed');
      if (geometry.button.height < 44 || geometry.buttonClipped) failures.push('button target is too small or clipped');
      if (geometry.titleClipped) failures.push('title is clipped');
      if (!geometry.buttonColor.startsWith('rgb(255, 255, 255)')) failures.push('Figma white button is missing');
      if (desktop) {
        if (Math.abs(geometry.image.bottom - geometry.card.bottom) > 2) failures.push('engineer is not flush with card bottom');
        if (geometry.image.y >= geometry.card.y) failures.push('helmet does not rise above card');
        const textRatio = (geometry.title.x - geometry.card.x) / geometry.card.width;
        if (textRatio < 0.30 || textRatio > 0.37) failures.push('Figma text column is misaligned');
      } else if (geometry.image.bottom > geometry.title.y + 2) {
        failures.push('engineer overlaps the mobile heading');
      }
      // Fixed navigation and scroll controls can overlay a scrolled section capture.
      // Hide them only in this evidence image; the layout checks above use the real page.
      await page.addStyleTag({ content: '.navbar, .back-to-top { visibility: hidden !important; }' });
      await section.screenshot({ path: path.join(output, `${width}-${name}.png`) });
      results.push({ width, route: name, ...geometry, failures });
      console.log(`${width}px ${name}: ${failures.length ? failures.join('; ') : 'PASS'}`);
    }
    await page.close();
  }
} finally {
  await browser.close();
}

await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
if (results.some((result) => result.failures.length)) process.exitCode = 1;
