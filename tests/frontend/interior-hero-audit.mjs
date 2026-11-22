import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { serviceSlugs } from '../../src/features/services/serviceSlugs.js';
import { projectSlugs } from '../../src/features/projects/projectSlugs.js';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const output = process.argv[2];
if (!output) throw new Error('Pass an evidence directory.');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5191/MepReact/';
const routes = [['home', ''], ['about', 'about'], ['services', 'services'],
  ...Object.values(serviceSlugs).map((slug) => [`service-${slug}`, `services/${slug}`]),
  ['projects', 'projects'], ...Object.values(projectSlugs).map((slug) => [`project-${slug}`, `projects/${slug}`]),
  ['careers', 'careers'], ['contact', 'contact']];
const selectedRoutes = process.env.HERO_ROUTES ? routes.filter(([name]) => process.env.HERO_ROUTES.split(',').includes(name)) : routes;
const widths = (process.env.HERO_WIDTHS || '320,375,430,768,1024,1280,1440,1920,2560').split(',').map(Number);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
try {
  for (const width of widths) {
    const height = width <= 430 ? 740 : width <= 768 ? 1024 : width >= 1920 ? 1080 : 900;
    const page = await browser.newPage({ viewport: { width, height } });
    for (const [name, route] of selectedRoutes) {
      await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded' });
      await page.locator('main#main-content').filter({ hasNot: page.getByText('Loading published content…') }).waitFor({ timeout: 45000 });
      if (process.env.HERO_POSITION) await page.locator('main section').first().evaluate((node, position) => {
        node.style.backgroundPosition = position;
      }, process.env.HERO_POSITION);
      const entry = await page.evaluate(() => {
        const node = document.querySelector('main section');
        const title = node?.querySelector('h1');
        const nav = document.querySelector('.navbar');
        const rect = (element) => { const r = element.getBoundingClientRect(); return { top: r.top, height: r.height, bottom: r.bottom }; };
        const style = node && getComputedStyle(node);
        return { hero: node?.className?.toString(), heroBox: node && rect(node), headingBox: title && rect(title),
          navigationBox: nav && rect(nav), backgroundImage: style?.backgroundImage, backgroundPosition: style?.backgroundPosition,
          backgroundSize: style?.backgroundSize, paddingTop: style?.paddingTop, paddingBottom: style?.paddingBottom };
      });
      results.push({ name, route, width, height, ...entry });
      if (process.env.HERO_SCREENSHOTS === '1') {
        const directory = path.join(output, String(width));
        await mkdir(directory, { recursive: true });
        await page.locator('main section').first().screenshot({ path: path.join(directory, `${name}.jpg`), type: 'jpeg', quality: 80 });
      }
    }
    await page.close();
    console.log(`Measured ${selectedRoutes.length} banners at ${width}px`);
  }
} finally {
  await browser.close();
}
await mkdir(output, { recursive: true });
await writeFile(path.join(output, 'interior-heroes.json'), JSON.stringify(results, null, 2));
if (process.env.HERO_COMPARE === '1') {
  for (const width of widths) {
    const at = (name) => results.find((item) => item.width === width && item.name === name);
    const about = at('about');
    const projects = at('projects');
    const contact = at('contact');
    const careers = at('careers');
    for (const item of [projects, contact, careers]) {
      assert(Math.abs(item.heroBox.height - about.heroBox.height) <= 2, `${width}px ${item.name} banner height differs from About`);
      assert.equal(item.backgroundPosition, about.backgroundPosition, `${width}px ${item.name} background position differs from About`);
    }
    for (const item of results.filter((item) => item.width === width && item.name !== 'home')) {
      assert(item.headingBox.top >= item.navigationBox.bottom + 8, `${width}px ${item.name} heading crowds navigation`);
    }
  }
}
console.log(`Saved ${results.length} real browser banner measurements to ${output}`);
