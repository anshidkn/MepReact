import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const base = process.argv[3] || process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const output = process.argv[2] || process.env.SCREENSHOT_DIR || path.resolve('tests/frontend/output');
const widths = [320, 375, 430, 768, 1024, 1280, 1440];
const projects = ['luxury-residential-villa-dubai', 'commercial-office-building-sharjah', 'warehouse-facility-jebel-ali', 'retail-showroom-dubai', 'corporate-office-fit-out-abu-dhabi', 'residential-apartment'];
const services = ['mechanical', 'electrical', 'plumbing', 'fire-fighting', 'low-current', 'amc'];
const routes = [
  ['home', ''], ['about', 'about'], ['services', 'services'],
  ...services.map((slug) => [`service-${slug}`, `services/${slug}`]),
  ['projects', 'projects'], ...projects.map((slug) => [`project-${slug}`, `projects/${slug}`]),
  ['careers', 'careers'], ['contact', 'contact'],
];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
try {
  for (const width of widths) {
    const directory = path.join(output, String(width));
    await mkdir(directory, { recursive: true });
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    for (const [name, route] of routes) {
      pageErrors.length = 0;
      const response = await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(200);
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 800) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await page.waitForTimeout(30);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(150);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        failedImages: [...document.images].filter((image) => image.complete && image.naturalWidth === 0).map((image) => image.src),
        heading: document.querySelector('main h1')?.textContent?.trim() || '',
      }));
      await page.screenshot({ path: path.join(directory, `${name}.jpg`), type: 'jpeg', quality: 75, fullPage: true });
      results.push({ width, name, route, status: response?.status(), ...metrics, pageErrors: [...pageErrors] });
    }
    console.log(`Captured ${routes.length} routes at ${width}px`);
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
const failures = results.filter((result) => result.status !== 200 || result.scrollWidth > result.width + 1 || result.failedImages.length || result.pageErrors.length || !result.heading);
console.log(JSON.stringify({ scenarios: results.length, failures: failures.length, examples: failures.slice(0, 10) }, null, 2));
if (failures.length) process.exitCode = 1;
