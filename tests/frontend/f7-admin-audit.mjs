import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const origin = process.env.F7_ADMIN_ORIGIN || 'http://127.0.0.1:5174';
const user = process.env.F7_ADMIN_USER;
const password = process.env.F7_ADMIN_PASSWORD;
const output = process.argv[2];
if (!user || !password || !output) throw new Error('Set F7_ADMIN_USER/F7_ADMIN_PASSWORD and pass an evidence directory.');
const widths = (process.env.F7_WIDTHS || '320,375,430,768,1024,1280,1440,1920,2560').split(',').map(Number);
const screens = [
  ['dashboard', '', 'Dashboard Overview'], ['pages', 'pages', 'Pages Management'],
  ['sections', 'sections', 'Sections Management'], ['media', 'media', 'Media Library'],
  ['footer', 'footer', 'Footer Management'], ['staff', 'staff', 'Users & Roles'],
  ['audit', 'audit-events', 'Activity Logs'], ['settings', 'site', 'Settings / Website Configuration'],
];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
try {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const login = await context.newPage();
  await login.goto(`${origin}/manage/login`);
  await login.getByLabel('Username or email').fill(user);
  await login.getByLabel('Password').fill(password);
  await login.getByRole('button', { name: 'Sign in' }).click();
  try { await login.getByRole('heading', { name: 'Dashboard Overview' }).waitFor({ timeout: 30000 }); }
  catch (error) { console.error('Login did not complete:', await login.locator('[role=alert]').allTextContents()); throw error; }
  await login.close();
  for (const width of widths) {
    const height = width <= 430 ? 740 : width <= 768 ? 1024 : width >= 1920 ? 1080 : 900;
    const directory = path.join(output, String(width));
    await mkdir(directory, { recursive: true });
    const page = await context.newPage();
    await page.setViewportSize({ width, height });
    for (const [name, route, heading] of screens) {
      const errors = [];
      const onError = (error) => errors.push(error.message);
      page.on('pageerror', onError);
      const response = await page.goto(`${origin}/manage/${route}`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: heading, exact: true }).waitFor({ timeout: 20000 });
      await page.waitForFunction(() => ![...document.querySelectorAll('[role=status]')].some((node) => node.textContent.trim().startsWith('Loading ')), null, { timeout: 30000 });
      if (name === 'pages') await page.locator('.admin-tree-child').first().waitFor({ timeout: 30000 });
      if (name === 'sections') await page.getByRole('heading', { name: 'Home · Hero' }).waitFor({ timeout: 30000 });
      if (name === 'media') await page.getByRole('heading', { name: /Images/ }).waitFor({ timeout: 30000 });
      if (name === 'footer' || name === 'settings') await page.getByRole('button', { name: `Preview ${name === 'footer' ? 'footer' : 'site'}` }).waitFor({ state: 'visible' });
      if (name === 'media') {
        await page.locator('.admin-media-card img').evaluateAll((images) => images.forEach((img) => { img.loading = 'eager'; }));
        await page.waitForFunction(() => [...document.querySelectorAll('.admin-media-card img')].every((img) => img.complete), null, { timeout: 30000 });
      }
      let staffMetrics = null;
      if (name === 'staff') {
        const staffResponse = await page.request.get(`${origin}/api/v1/admin/staff?limit=10&offset=0`);
        assert.equal(staffResponse.status(), 200, `${width}px staff API`);
        const staffData = await staffResponse.json();
        const expected = staffData.data;
        assert.ok(expected.length > 0, 'Disposable Django staff fixture must have records');
        staffMetrics = await page.evaluate(() => ({
          cards: document.querySelectorAll('.admin-staff-card').length,
          tableRows: document.querySelectorAll('.admin-staff-table-wrap tbody tr').length,
          cardVisible: getComputedStyle(document.querySelector('.admin-staff-cards')).display !== 'none',
          tableVisible: getComputedStyle(document.querySelector('.admin-staff-table-wrap')).display !== 'none',
          tableWidth: document.querySelector('.admin-staff-table-wrap table').getBoundingClientRect().width,
          roleWordBreak: getComputedStyle(document.querySelector('.admin-staff-table-wrap td:nth-child(2)')).wordBreak,
          minimumActionHeight: Math.min(...[...document.querySelectorAll('.admin-staff-card-actions :is(button, a)')].map((node) => node.getBoundingClientRect().height)),
        }));
        const isMobile = width <= 700;
        assert.equal(staffMetrics.cards, expected.length, `${width}px staff card count`);
        assert.equal(staffMetrics.tableRows, expected.length, `${width}px staff row count`);
        assert.equal(staffMetrics.cardVisible, isMobile, `${width}px staff card layout`);
        assert.equal(staffMetrics.tableVisible, !isMobile, `${width}px staff table layout`);
        if (isMobile) {
          assert.ok(staffMetrics.minimumActionHeight >= 44, `${width}px staff touch actions`);
          for (const [index, person] of expected.entries()) {
            const card = page.locator('.admin-staff-card').nth(index);
            assert.equal(await card.locator('.admin-staff-identifier').first().textContent(), person.login, `${width}px complete login`);
            assert.equal(await card.locator('.admin-staff-identifier').nth(1).textContent(), person.email || '—', `${width}px complete email`);
            assert.equal(await card.locator('.admin-staff-roles span').count(), person.roles.length, `${width}px complete roles`);
            assert.ok((await card.innerText()).includes(person.isActive ? 'Active' : 'Inactive'), `${width}px staff status`);
          }
        } else {
          assert.ok(staffMetrics.tableWidth >= 660, `${width}px readable staff table`);
          assert.equal(staffMetrics.roleWordBreak, 'normal', `${width}px intact role names`);
        }
      }
      let auditMetrics = null;
      if (name === 'audit') {
        const apiResponse = await page.request.get(`${origin}/api/v1/admin/audit-events?limit=10&offset=0`);
        assert.equal(apiResponse.status(), 200, `${width}px audit API`);
        const api = await apiResponse.json();
        const expected = api.data;
        assert.ok(expected.length > 0, 'Disposable Django audit fixture must have records');
        const isMobile = width <= 700;
        const selector = isMobile ? '.admin-audit-card' : '.admin-row-select';
        await page.locator(selector).first().waitFor();
        auditMetrics = await page.evaluate(() => {
          const table = document.querySelector('.admin-audit-table');
          const moduleColumn = table.querySelector('th:nth-child(4)');
          return {
            cards: document.querySelectorAll('.admin-audit-card').length,
            tableRows: table.querySelectorAll('tbody tr').length,
            cardVisible: getComputedStyle(document.querySelector('.admin-audit-cards')).display !== 'none',
            tableVisible: getComputedStyle(document.querySelector('.admin-audit-table-wrap')).display !== 'none',
            moduleWidth: moduleColumn.getBoundingClientRect().width,
            wordBreak: getComputedStyle(moduleColumn).wordBreak,
            tableWidth: table.getBoundingClientRect().width,
          };
        });
        assert.equal(auditMetrics.cards, expected.length, `${width}px audit card count`);
        assert.equal(auditMetrics.tableRows, expected.length, `${width}px audit table count`);
        assert.equal(auditMetrics.cardVisible, isMobile, `${width}px audit card layout`);
        assert.equal(auditMetrics.tableVisible, !isMobile, `${width}px audit table layout`);
        if (!isMobile) {
          assert.ok(auditMetrics.moduleWidth >= 90, `${width}px module column readable`);
          assert.equal(auditMetrics.wordBreak, 'normal', `${width}px no character-level wrapping`);
          assert.ok(auditMetrics.tableWidth >= 700, `${width}px table width`);
        }
        const first = page.locator(selector).first();
        if (isMobile) {
          const text = await first.innerText();
          assert.ok(text.includes(expected[0].targetKey), `${width}px card target`);
          assert.ok(text.includes(expected[0].actorId), `${width}px card actor`);
        }
        if (width === 320) await page.screenshot({ path: path.join(directory, 'audit-unselected.jpg'), type: 'jpeg', quality: 80, fullPage: true, animations: 'disabled' });
        await first.click();
        await page.waitForFunction((target) => document.querySelectorAll('.admin-audit-detail .admin-details dd')[4]?.textContent === target, String(expected[0].targetKey || '—'));
        if (isMobile) {
          await page.waitForFunction(() => document.activeElement?.classList.contains('admin-audit-detail'), null, { timeout: 5000 });
          assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('admin-audit-detail')), true, `${width}px detail focus`);
        }
        auditMetrics.focus = await page.evaluate(() => ({ active: document.activeElement?.className, scrollY, skipTop: document.querySelector('.admin-skip').getBoundingClientRect().top, skipFocused: document.activeElement?.classList.contains('admin-skip') }));
        if (width === 320) {
          const nextPage = await (await page.request.get(`${origin}/api/v1/admin/audit-events?limit=10&offset=10`)).json();
          assert.notEqual(nextPage.data[0].id, expected[0].id, 'Fixture has distinct first and second audit pages');
          await page.getByRole('button', { name: 'Next' }).click();
          await page.getByText(/11–20 of/).waitFor();
          await page.waitForFunction((id) => document.querySelector('.admin-audit-card')?.dataset.auditId === id, nextPage.data[0].id);
          await page.getByRole('button', { name: 'Previous' }).click();
          await page.getByText(/1–10 of/).waitFor();
          await page.waitForFunction((id) => document.querySelector('.admin-audit-card')?.dataset.auditId === id, expected[0].id);
          await page.getByLabel('Search this page').fill('unlikely-audit-search-value');
          await page.getByText('No logs on this page match the filters.').waitFor();
          await page.getByLabel('Search this page').fill('');
          await page.locator('.admin-audit-card').first().waitFor();
        }
        await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
      }
      await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 2500))]));
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        alerts: [...document.querySelectorAll('[role=alert]')].map((node) => node.textContent.slice(0, 180)),
        failedImages: [...document.querySelectorAll('.admin-media-card img')].filter((img) => img.complete && !img.naturalWidth).map((img) => img.src),
        clipped: [...document.querySelectorAll('main h1, main h2, main button, main a, main input')].filter((node) => node.scrollWidth > node.clientWidth + 3).slice(0, 12).map((node) => ({ tag: node.tagName, text: (node.value || node.textContent || '').slice(0, 70), className: String(node.className).slice(0, 70), width: node.clientWidth, scrollWidth: node.scrollWidth })),
      }));
      const screenshot = path.join(directory, `${name}.jpg`);
      await page.screenshot({ path: screenshot, type: 'jpeg', quality: 75, fullPage: true, animations: 'disabled' });
      results.push({ name, route, width, height, status: response?.status(), screenshot, errors, ...metrics, ...(staffMetrics ? { staffMetrics } : {}), ...(auditMetrics ? { auditMetrics } : {}) });
      page.off('pageerror', onError);
      console.log(`${width}px ${name}: ${metrics.scrollWidth}px scroll width, ${metrics.alerts.length} alerts, ${errors.length} errors`);
    }
    await page.close();
  }
  await writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
  for (const result of results) {
    assert.equal(result.status, 200, `${result.width}px ${result.name} status`);
    assert.ok(result.scrollWidth <= result.width + 2, `${result.width}px ${result.name} horizontal overflow`);
    assert.deepEqual(result.errors, [], `${result.width}px ${result.name} browser errors`);
    assert.deepEqual(result.clipped, [], `${result.width}px ${result.name} clipped controls`);
    assert.deepEqual(result.failedImages, [], `${result.width}px ${result.name} failed media thumbnails`);
  }
  console.log(`PASS (real disposable Django): ${results.length} admin screen/viewport captures`);
} finally { await browser.close(); }
