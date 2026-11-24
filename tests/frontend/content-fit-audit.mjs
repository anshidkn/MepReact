import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { serviceSlugs } from '../../src/features/services/serviceSlugs.js';
import { projectSlugs } from '../../src/features/projects/projectSlugs.js';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5191/MepReact/';
const profile = process.env.FIT_PROFILE || 'baseline';
const output = process.argv[2];
if (!output || !['baseline', 'compact', 'extended'].includes(profile)) throw new Error('Set FIT_PROFILE and pass an evidence directory.');
const widths = (process.env.FIT_WIDTHS || '320,375,430,768,1024,1280,1440,1920,2560').split(',').map(Number);
const viewportHeights = { 320: 568, 375: 667, 430: 932, 768: 1024, 1024: 768, 1280: 800, 1440: 900, 1920: 1080, 2560: 1440 };
const allRoutes = [['home', ''], ['about', 'about'], ['services', 'services'],
  ...Object.values(serviceSlugs).map((slug) => [`service-${slug}`, `services/${slug}`]),
  ['projects', 'projects'], ...Object.values(projectSlugs).map((slug) => [`project-${slug}`, `projects/${slug}`]),
  ['careers', 'careers'], ['contact', 'contact']];
const routes = process.env.FIT_ROUTES ? allRoutes.filter(([name]) => process.env.FIT_ROUTES.split(',').includes(name)) : allRoutes;
await mkdir(output, { recursive: true });

function varied(value, key = '') {
  if (Array.isArray(value)) return value.map((item) => varied(item, key));
  if (!value || typeof value !== 'object') return value;
  if (value.segments && key === 'heading') {
    const segments = value.segments.map((part) => ({ ...part }));
    if (profile === 'compact') segments.forEach((part, index) => { part.text = index ? 'MEP work' : 'Reliable'; });
    if (profile === 'extended' && segments.length) segments.at(-1).text += ' for Complex Residential and Commercial Building Projects';
    return { ...value, segments };
  }
  return Object.fromEntries(Object.entries(value).map(([name, item]) => {
    if (typeof item !== 'string') return [name, varied(item, name)];
    if (profile === 'baseline' || !item.trim()) return [name, item];
    if (['body', 'description', 'detailedDescription', 'shortDescription', 'summary'].includes(name)) {
      return [name, profile === 'compact' ? 'Responsive editorial copy for the same MEP content.' : `${item} Additional editorial detail for responsive layout testing explains scope, coordination, approvals, delivery and ongoing maintenance across different building types.`];
    }
    if (['title', 'subtitle', 'category', 'breadcrumb'].includes(name) && item.length > 8) {
      return [name, profile === 'compact' ? 'MEP Solutions' : `${item} and Integrated Engineering Services`];
    }
    if (name === 'label' || name.endsWith('ButtonLabel')) {
      return [name, profile === 'compact' ? 'View' : `${item} and Explore More Information`];
    }
    if (name === 'text' && item.length > 25) {
      return [name, profile === 'compact' ? 'Reliable MEP work' : `${item} with added detail for responsive content testing`];
    }
    return [name, item];
  }));
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
try {
  for (const width of widths) {
    const height = viewportHeights[width] || 900;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    if (profile !== 'baseline') await page.route('**/api/v1/public/**', async (route) => {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      const payload = await response.json();
      if (payload?.data) payload.data = varied(payload.data);
      await route.fulfill({ response, body: JSON.stringify(payload) });
    });
    const directory = path.join(output, String(width));
    if (process.env.FIT_SCREENSHOTS === 'all') await mkdir(directory, { recursive: true });
    for (const [name, route] of routes) {
      const errors = [];
      const onError = (error) => errors.push(error.message);
      page.on('pageerror', onError);
      const response = await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.locator('main#main-content').filter({ hasNot: page.getByText('Loading published content…') }).waitFor({ timeout: 45000 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        const images = [...document.querySelectorAll('main img')];
        images.forEach((image) => { image.loading = 'eager'; });
        const step = Math.max(500, innerHeight - 100);
        for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 30000); y += step) {
          scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        scrollTo(0, 0);
        await Promise.race([
          Promise.all(images.map((image) => image.decode().catch(() => {}))),
          new Promise((resolve) => setTimeout(resolve, 10000)),
        ]);
      });
      const metrics = await page.evaluate(() => {
        const describe = (node) => ({ tag: node.tagName.toLowerCase(), className: typeof node.className === 'string' ? node.className.slice(0, 90) : '',
          text: (node.innerText || node.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 95),
          section: node.closest('section')?.className?.toString().slice(0, 85) || '' });
        const box = (node) => { const r = node.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y + scrollY), width: Math.round(r.width), height: Math.round(r.height) }; };
        const visible = (node) => { const style = getComputedStyle(node); const r = node.getBoundingClientRect(); return style.visibility !== 'hidden' && style.display !== 'none' && r.width > 0 && r.height > 0; };
        const headings = [...document.querySelectorAll('main h1,main h2,main h3,main h4')].filter(visible).map((node) => {
          const lines = new Map();
          const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
          for (let part = walker.nextNode(); part; part = walker.nextNode()) {
            for (let i = 0; i < part.textContent.length; i += 1) {
              const range = document.createRange(); range.setStart(part, i); range.setEnd(part, i + 1);
              const rect = range.getBoundingClientRect();
              if (rect.width < 1 || rect.height < 1) continue;
              const y = Math.round(rect.top / 3) * 3;
              lines.set(y, (lines.get(y) || '') + part.textContent[i]);
            }
          }
          const lineTexts = [...lines.values()].map((line) => line.trim()).filter(Boolean);
          return { ...describe(node), box: box(node), fontSize: getComputedStyle(node).fontSize, lines: lineTexts };
        });
        const controls = [...document.querySelectorAll('main a,main button,header a,header button,footer a,footer button,main label[for]')].filter(visible)
          .map((node) => ({ ...describe(node), box: box(node), clipped: node.scrollWidth > node.clientWidth + 2 || node.scrollHeight > node.clientHeight + 2 }));
        const touchTargets = [...document.querySelectorAll('.home-hero-action,.cta-btn,.project-card-btn,.services-tab,.home-hero-dot,.slider-dot,.social-icons a,.navbar-mobile-toggle,.core-services-link,.contact-link,.service-detail-breadcrumb .breadcrumb-link,.project-detail-breadcrumb a')]
          .filter(visible).map((node) => ({ ...describe(node), box: box(node) }));
        const smallTouchTargets = [
          ...touchTargets.filter((item) => item.box.width < 44 || item.box.height < 44),
          ...(innerWidth <= 768 ? controls.filter((item) => ['a', 'button'].includes(item.tag)
            && (item.box.width < 44 || item.box.height < 44)) : []),
        ];
        const heroTitle = document.querySelector('main h1');
        const navigation = document.querySelector('.navbar');
        const heroOverlap = heroTitle && navigation && heroTitle.getBoundingClientRect().top < navigation.getBoundingClientRect().bottom - 2;
        const sections = [...document.querySelectorAll('main section')].filter(visible).map((node) => {
          const style = getComputedStyle(node);
          return { ...describe(node), box: box(node), paddingTop: style.paddingTop, paddingBottom: style.paddingBottom,
            backgroundPosition: style.backgroundPosition, backgroundSize: style.backgroundSize,
            headings: [...node.querySelectorAll('h1,h2,h3')].map((heading) => heading.innerText.replace(/\s+/g, ' ').trim().slice(0, 100)),
            imageCount: node.querySelectorAll('img').length, controlCount: node.querySelectorAll('a,button,input,textarea').length };
        });
        const nav = navigation ? { box: box(navigation), mobileToggleVisible: visible(navigation.querySelector('.navbar-mobile-toggle')),
          desktopLinksVisible: visible(navigation.querySelector('.navbar-nav')) } : null;
        const textNodes = [...document.querySelectorAll('main h1,main h2,main h3,main h4,main p,main li,main label,main button,main a,footer a,header a')].filter(visible);
        const clippedText = textNodes.filter((node) => {
          const style = getComputedStyle(node);
          return (style.overflowX !== 'visible' && node.scrollWidth > node.clientWidth + 2) ||
            (style.overflowY !== 'visible' && node.scrollHeight > node.clientHeight + 2);
        }).slice(0, 40).map((node) => ({ ...describe(node), box: box(node) }));
        const outsideText = textNodes.filter((node) => {
          const r = node.getBoundingClientRect();
          return r.left < -3 || r.right > innerWidth + 3;
        }).slice(0, 40).map((node) => ({ ...describe(node), box: box(node) }));
        const images = [...document.querySelectorAll('main img')].filter(visible).map((node) => ({ ...describe(node), box: box(node), naturalWidth: node.naturalWidth,
          naturalHeight: node.naturalHeight, fit: getComputedStyle(node).objectFit, position: getComputedStyle(node).objectPosition }));
        const distortedImages = images.filter((item) => item.naturalWidth && item.naturalHeight && !['cover', 'contain', 'scale-down'].includes(item.fit)
          && Math.abs(item.box.width / item.box.height - item.naturalWidth / item.naturalHeight) > 0.07);
        const overflowElements = document.documentElement.scrollWidth > innerWidth ? [...document.querySelectorAll('body *')].filter((node) => {
          const r = node.getBoundingClientRect();
          return r.width > 0 && r.right > innerWidth + 0.5 && r.left >= -1 && getComputedStyle(node).position !== 'fixed';
        }).slice(0, 15).map((node) => ({ ...describe(node), box: box(node) })) : [];
        return { scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
          nav, sections, headings, controls, touchTargets, smallTouchTargets, heroOverlap, clippedText, outsideText, overflowElements, images, distortedImages };
      });
      const screenshot = process.env.FIT_SCREENSHOTS === 'all' ? path.join(directory, `${name}.jpg`) : null;
      if (screenshot) await page.screenshot({ path: screenshot, type: 'jpeg', quality: 55, fullPage: true, timeout: 90000, animations: 'disabled' });
      results.push({ profile, name, route, width, height, status: response?.status(), errors, screenshot, ...metrics });
      page.off('pageerror', onError);
      console.log(`${profile} ${width}px ${name}: overflow ${metrics.scrollWidth - width}, clipped ${metrics.clippedText.length}, outside ${metrics.outsideText.length}, distorted ${metrics.distortedImages.length}`);
    }
    await writeFile(path.join(output, `results-${width}.json`), JSON.stringify(results.filter((item) => item.width === width), null, 2));
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
console.log(`Saved ${results.length} ${profile} scenarios to ${output}`);
if (process.env.FIT_STRICT === '1') {
  const failures = results.filter((item) => item.status !== 200 || item.errors.length || item.scrollWidth > item.width + 1 || item.heroOverlap || item.clippedText.length || item.outsideText.length || item.distortedImages.length || item.images.some((image) => !image.naturalWidth) || item.smallTouchTargets.length);
  if (failures.length) throw new Error(`${failures.length} content-fit scenarios failed: ${failures.map((item) => `${item.width}px ${item.name}`).join(', ')}`);
}
