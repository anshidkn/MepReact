import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { serviceSlugs } from '../../src/features/services/serviceSlugs.js';
import { projectSlugs } from '../../src/features/projects/projectSlugs.js';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const output = process.argv[2];
if (!output) throw new Error('Pass an evidence directory.');
const widths = (process.env.F6_WIDTHS || '320,375,430,768,1024,1280,1440,1920,2560').split(',').map(Number);
const allRoutes = [['home', ''], ['about', 'about'], ['services', 'services'],
  ...Object.values(serviceSlugs).map((slug) => [`service-${slug}`, `services/${slug}`]),
  ['projects', 'projects'], ...Object.values(projectSlugs).map((slug) => [`project-${slug}`, `projects/${slug}`]),
  ['careers', 'careers'], ['contact', 'contact']];
const routes = process.env.F6_ROUTES ? allRoutes.filter(([name]) => process.env.F6_ROUTES.split(',').includes(name)) : allRoutes;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
try {
  for (const width of widths) {
    const height = width <= 430 ? 740 : width <= 768 ? 1024 : width >= 1920 ? 1080 : 900;
    const directory = path.join(output, String(width));
    await mkdir(directory, { recursive: true });
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    for (const [name, route] of routes) {
      console.log(`Capturing ${name} at ${width}px`);
      const errors = [];
      const onError = (error) => errors.push(error.message);
      page.on('pageerror', onError);
      const response = await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded' });
      await page.locator('main#main-content').filter({ hasNot: page.getByText('Loading published content…') }).waitFor({ timeout: 20000 });
      await page.locator('main h1').first().waitFor();
      await page.evaluate(async (imageTimeout) => {
        await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 3000))]);
        const step = Math.max(500, innerHeight - 100);
        const limit = Math.min(document.documentElement.scrollHeight, 30000);
        for (let top = 0; top < limit; top += step) {
          scrollTo(0, top);
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        scrollTo(0, 0);
        const images = [...document.images];
        images.forEach((image) => { image.loading = 'eager'; });
        await Promise.race([Promise.all(images.map((image) => image.decode().catch(() => {}))),
          new Promise((resolve) => setTimeout(resolve, imageTimeout))]);
      }, Number(process.env.F6_IMAGE_TIMEOUT_MS || 5000));
      if (name === 'contact' && process.env.F6_MAP_WAIT_MS) await page.waitForTimeout(Number(process.env.F6_MAP_WAIT_MS));
      const metrics = await page.evaluate(() => {
        const box = (node) => {
          const rect = node.getBoundingClientRect();
          return { x: Math.round(rect.x), y: Math.round(rect.y + scrollY), width: Math.round(rect.width), height: Math.round(rect.height) };
        };
        const text = (node) => ({ text: node.innerText?.trim().slice(0, 200), box: box(node), fontSize: getComputedStyle(node).fontSize,
          lineHeight: getComputedStyle(node).lineHeight, clipped: node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2 });
        const sections = [...document.querySelectorAll('main section')].map((node, index) => ({
          index, className: typeof node.className === 'string' ? node.className.slice(0, 120) : '', box: box(node),
          heading: node.querySelector('h1,h2,h3')?.innerText?.trim().slice(0, 100) || '',
        }));
        const headings = [...document.querySelectorAll('main h1,main h2,main h3')].map(text);
        const paragraphs = [...document.querySelectorAll('main p')].map(text);
        const controls = [...document.querySelectorAll('main button,main a,header button,header a,footer button,footer a')]
          .filter((node) => getComputedStyle(node).display !== 'none' && node.getBoundingClientRect().width)
          .map((node) => ({ tag: node.tagName, ...text(node) }));
        const images = [...document.querySelectorAll('main img')].map((node) => ({ src: node.getAttribute('src'), alt: node.alt, box: box(node),
          naturalWidth: node.naturalWidth, naturalHeight: node.naturalHeight,
          fit: getComputedStyle(node).objectFit, position: getComputedStyle(node).objectPosition }));
        const outside = [...document.querySelectorAll('main *,header *,footer *')].filter((node) => {
          const style = getComputedStyle(node);
          if (style.position === 'absolute' || style.position === 'fixed' || style.display === 'none') return false;
          const rect = node.getBoundingClientRect();
          return rect.width && rect.height && (rect.left < -3 || rect.right > innerWidth + 3);
        }).slice(0, 20).map((node) => ({ tag: node.tagName, className: String(node.className).slice(0, 100), box: box(node) }));
        return { scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
          nav: box(document.querySelector('header') || document.querySelector('nav')), sections, headings, paragraphs, controls, images, outside };
      });
      const screenshot = path.join(directory, `${name}.jpg`);
      await page.screenshot({ path: screenshot, type: 'jpeg', quality: 65, fullPage: true, timeout: 20000, animations: 'disabled' });
      results.push({ name, route, width, height, status: response?.status(), errors, screenshot, ...metrics });
      page.off('pageerror', onError);
    }
    console.log(`Captured ${routes.length} public routes at ${width}px`);
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
console.log(`Saved ${results.length} public scenarios to ${output}`);
