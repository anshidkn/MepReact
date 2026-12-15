import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2];
if (!base) throw new Error('Pass a local public preview URL including its base path.');

const preview = new URL(base);
assert.equal(preview.hostname, '127.0.0.1', 'Use a loopback public preview.');
const cms = process.env.BACK_TO_TOP_TEST_CMS_URL;
if (cms) assert.equal(new URL(cms).hostname, '127.0.0.1', 'Use a loopback CMS.');

const widths = [320, 375, 430, 768, 1024, 1280, 1440, 1920];
const forms = { contact: '.send-us-btn', careers: '.submit-resume-btn' };
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
const context = await browser.newContext({ viewport: { width: 375, height: 800 }, serviceWorkers: 'block' });
await context.route('**/*', async (route) => {
  const request = route.request();
  if (request.method() !== 'GET') return route.abort();
  const url = new URL(request.url());
  if (url.origin === preview.origin) return route.continue();
  if (cms && request.url().startsWith(cms)) {
    const response = await route.fetch();
    return route.fulfill({
      response,
      headers: { ...response.headers(), 'access-control-allow-origin': preview.origin },
    });
  }
  return route.abort();
});

async function sweep(page, selector, direction) {
  return page.evaluate(async ({ selector, direction }) => {
    const send = document.querySelector(selector);
    const control = document.querySelector('.back-to-top');
    const step = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.scrollTo({ top: 400, behavior: 'instant' });
    await step();
    await Promise.all(control.getAnimations().map((animation) => animation.finished.catch(() => {})));

    const visibleBox = control.getBoundingClientRect();
    const sendBox = send.getBoundingClientRect();
    const initialScroll = window.scrollY;
    const start = Math.ceil(initialScroll + sendBox.top - visibleBox.bottom - 26);
    const end = Math.floor(initialScroll + sendBox.bottom - visibleBox.top + 26);
    const positions = Array.from({ length: end - start + 1 }, (_, index) => start + index);
    if (direction === 'up') positions.reverse();

    const states = [];
    for (const top of positions) {
      window.scrollTo({ top, behavior: 'instant' });
      await step();
      const action = send.getBoundingClientRect();
      const floating = control.getBoundingClientRect();
      const style = getComputedStyle(control);
      const shown = style.visibility === 'visible' && Number(style.opacity) > 0;
      const overlaps = floating.left < action.right && floating.right > action.left
        && floating.top < action.bottom && floating.bottom > action.top;
      const hit = document.elementFromPoint((floating.left + floating.right) / 2, (floating.top + floating.bottom) / 2);
      states.push({
        top,
        scrollY,
        visible: control.classList.contains('visible'),
        overlap: shown && overlaps,
        intercepts: !control.classList.contains('visible') && control.contains(hit),
      });
    }
    return {
      states,
      horizontallyAligned: visibleBox.left < sendBox.right && visibleBox.right > sendBox.left,
    };
  }, { selector, direction });
}

async function checkCollision(page, route, width) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(new URL(route, base).href, { waitUntil: 'domcontentloaded' });
  const selector = forms[route];
  const send = page.locator(selector);
  await send.waitFor();
  const backToTop = page.locator('.back-to-top');
  let steps = 0;
  for (const direction of ['down', 'up']) {
    const { states, horizontallyAligned } = await sweep(page, selector, direction);
    const label = `${route} at ${width} scrolling ${direction}`;
    assert.ok(states.length > 100, label);
    assert.ok(states.every((state) => state.top === state.scrollY), `${label} did not reach every pixel`);
    assert.equal(states.find((state) => state.overlap || state.intercepts), undefined, `${label} overlaps Send`);
    const transitions = states.filter((state, index) => index === 0 || state.visible !== states[index - 1].visible);
    assert.deepEqual(transitions.map((state) => state.visible), horizontallyAligned ? [true, false, true] : [true], label);
    const hidden = states.find((state) => !state.visible);
    if (hidden) {
      await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), hidden.top);
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.back-to-top')).visibility === 'hidden');
      await send.focus();
      await backToTop.evaluate((button) => button.focus({ preventScroll: true }));
      assert.equal(await send.evaluate((button) => document.activeElement === button), true);
      assert.equal(await backToTop.isDisabled(), true);
      assert.equal(await backToTop.evaluate((button) => getComputedStyle(button).pointerEvents), 'none');
    }
    steps += states.length;
  }
  return steps;
}

async function checkNavigationAndResize() {
  const page = await context.newPage();
  try {
    await page.goto(new URL('contact', base).href, { waitUntil: 'domcontentloaded' });
    const send = page.locator(forms.contact);
    await send.waitFor();
    const backToTop = page.locator('.back-to-top');
    assert.equal(await backToTop.isDisabled(), true);
    await page.setViewportSize({ width: 1280, height: 800 });
    await send.evaluate((button) => window.scrollBy({ top: button.getBoundingClientRect().top - 735, behavior: 'instant' }));
    await page.waitForFunction(() => document.querySelector('.back-to-top').disabled);
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.waitForFunction(() => !document.querySelector('.back-to-top').disabled);
    await backToTop.focus();
    assert.equal(await backToTop.evaluate((button) => document.activeElement === button), true);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => scrollY === 0);
    assert.equal(await backToTop.isDisabled(), true);

    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
    await page.waitForFunction(() => !document.querySelector('.back-to-top').disabled);
    await page.locator('nav a[href$="/projects"]').first().evaluate((link) => link.click());
    await page.waitForURL('**/projects');
    await page.locator('main h1').filter({ hasText: /projects/i }).waitFor();
    await page.waitForFunction(() => scrollY === 0 && document.querySelector('.back-to-top').disabled);
    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'instant' }));
    await backToTop.click();
    await page.waitForFunction(() => scrollY === 0);
  } finally {
    await page.close();
  }
}

try {
  const cases = widths.flatMap((width) => Object.keys(forms).map((route) => ({ width, route })));
  const results = await Promise.allSettled(Array.from({ length: 4 }, async () => {
    const page = await context.newPage();
    try {
      let count = 0;
      while (cases.length) {
        const { route, width } = cases.shift();
        count += await checkCollision(page, route, width);
      }
      return count;
    } finally {
      await page.close();
    }
  }));
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
  const steps = results.reduce((total, result) => total + result.value, 0);
  console.log(`PASS: 16 form/viewport cases, 32 directional sweeps, ${steps} scroll positions.`);
  await checkNavigationAndResize();
  console.log('PASS: keyboard, resize and SPA navigation.');
} finally {
  await browser.close();
}
