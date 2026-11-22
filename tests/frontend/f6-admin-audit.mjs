import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const origin = process.env.F6_ADMIN_ORIGIN || 'http://127.0.0.1:5174';
const user = process.env.F6_ADMIN_USER;
const password = process.env.F6_ADMIN_PASSWORD;
const output = process.argv[2];
if (!user || !password || !output) throw new Error('Set F6_ADMIN_USER/F6_ADMIN_PASSWORD and pass an evidence directory.');
const widths = (process.env.F6_WIDTHS || '320,375,430,768,1024,1280,1440,1920,2560').split(',').map(Number);
const pageKeys = ['home', 'about', 'services', 'projects', 'careers', 'contact', 'service_detail', 'project_detail'];
const resources = ['hero-slides', 'partners', 'industries', 'testimonials', 'services', 'projects', 'media'];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
try {
  const context = await browser.newContext();
  const signInPage = await context.newPage();
  await signInPage.goto(`${origin}/manage/login`);
  await signInPage.getByLabel('Username or email').fill(user);
  await signInPage.getByLabel('Password').fill(password);
  await signInPage.getByRole('button', { name: 'Sign in' }).click();
  await signInPage.getByRole('heading', { name: 'Overview' }).waitFor({ timeout: 30000 });
  await signInPage.close();
  for (const width of widths) {
    const height = width <= 430 ? 740 : width <= 768 ? 1024 : width >= 1920 ? 1080 : 900;
    const directory = path.join(output, String(width));
    await mkdir(directory, { recursive: true });
    const page = await context.newPage();
    await page.setViewportSize({ width, height });
    const capture = async (name, route) => {
      const errors = [];
      const onError = (error) => errors.push(error.message);
      page.on('pageerror', onError);
      const response = await page.goto(`${origin}/manage/${route}`, { waitUntil: 'domcontentloaded' });
      await page.locator('main h1').first().waitFor({ timeout: 15000 });
      await page.waitForFunction(() => ![...document.querySelectorAll('.admin-panel')].some((node) => node.textContent.trim().startsWith('Loading ')), null, { timeout: 10000 }).catch(() => {});
      await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 3000))]));
      const metrics = await page.evaluate(() => ({
        heading: document.querySelector('main h1')?.innerText || '',
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        alerts: [...document.querySelectorAll('[role=alert]')].map((node) => node.innerText.slice(0, 200)),
        failedImages: [...document.images].filter((image) => image.complete && !image.naturalWidth).map((image) => image.src),
        clipped: [...document.querySelectorAll('main h1,main h2,main button,main a,main input,main textarea')].filter((node) => node.scrollWidth > node.clientWidth + 3).slice(0, 15).map((node) => ({ text: node.innerText?.slice(0, 80), className: String(node.className).slice(0, 80) })),
      }));
      const screenshot = path.join(directory, `${name}.jpg`);
      await page.screenshot({ path: screenshot, type: 'jpeg', quality: 60, fullPage: true, timeout: 20000, animations: 'disabled' });
      results.push({ name, route, width, height, status: response?.status(), screenshot, errors, ...metrics });
      page.off('pageerror', onError);
    };
    const loginPage = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await loginPage.goto(`${origin}/manage/login`);
    await loginPage.getByRole('heading', { name: 'Sign in to MEP Manage' }).waitFor();
    const loginScreenshot = path.join(directory, 'login.jpg');
    await loginPage.screenshot({ path: loginScreenshot, type: 'jpeg', quality: 60, fullPage: true });
    results.push({ name: 'login', route: 'login', width, height, status: 200, screenshot: loginScreenshot,
      heading: 'Sign in to MEP Manage', scrollWidth: width, scrollHeight: height, alerts: [], failedImages: [], errors: [] });
    await loginPage.close();
    const get = async (endpoint) => {
      const response = await page.request.get(`${origin}/api/v1/admin/${endpoint}`);
      if (!response.ok()) throw new Error(`${endpoint}: ${response.status()}`);
      const payload = await response.json();
      return Array.isArray(payload.data) ? payload.data : payload.data?.results || payload.data?.items || [];
    };
    const screens = [['overview', ''], ['pages', 'pages']];
    for (const key of pageKeys) {
      screens.push([`page-${key}`, `pages/${key}`]);
      for (const section of await get(`pages/${key}/sections`)) screens.push([`section-${key}-${section.key}`, `pages/${key}/sections/${section.key}`]);
    }
    for (const resource of resources) {
      screens.push([`list-${resource}`, resource]);
      const item = (await get(resource))[0];
      if (item) screens.push([`record-${resource}`, `${resource}/${encodeURIComponent(item.slug || item.id)}`]);
      if (resource !== 'media') screens.push([`new-${resource}`, `${resource}/new`]);
    }
    screens.push(['site', 'site'], ['submissions-contact', 'submissions/contact'], ['submissions-careers', 'submissions/careers'], ['audit-events', 'audit-events'], ['staff', 'staff']);
    const staff = (await get('staff'))[0];
    if (staff) screens.push(['staff-detail', `staff/${staff.id}`]);
    for (const [name, route] of screens) {
      console.log(`Capturing admin ${name} at ${width}px`);
      await capture(name, route);
    }
    console.log(`Captured ${screens.length + 1} admin screens at ${width}px`);
    await writeFile(path.join(output, `results-${width}.json`), JSON.stringify(results.filter((item) => item.width === width), null, 2));
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
console.log(`Saved ${results.length} admin scenarios to ${output}`);
