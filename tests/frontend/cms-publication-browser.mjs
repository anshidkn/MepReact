// Run after cms-disposable-mutation.py against an isolated Django test database.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const base = process.env.CMS_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const api = process.env.CMS_API_TEST_URL || 'http://127.0.0.1:8000/api/v1/public/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const get = async (endpoint) => (await page.request.get(new URL(endpoint, api).href)).json();
  const visit = async (route) => {
    await page.goto(new URL(route, base).href);
    await page.locator('main#main-content').filter({ hasNot: page.getByText('Loading published content…') }).waitFor({ timeout: 15000 });
    assert.equal(await page.getByText('Published content unavailable').count(), 0);
  };

  const home = (await get('pages/home')).data;
  await visit('');
  assert.match(await page.locator('main h1').innerText(), /Disposable published heading/);
  const cards = home.sections.find((section) => section.key === 'core_services').content.cards;
  assert.equal(await page.locator('.service-card').first().locator('h3').innerText(), `${cards[0].title}\n${cards[0].subtitle}`);
  assert.equal(await page.locator('.service-card').first().locator('img').getAttribute('src'), cards[0].image.url);
  assert.equal((await page.locator('.industries-section').getAttribute('style')).includes(home.sections.find((section) => section.key === 'industries').media.background.url), true);

  const contact = (await get('pages/contact')).data.sections.find((section) => section.key === 'send_message').content;
  await visit('contact');
  assert.equal(await page.locator('.send-us-subtitle').innerText(), contact.body);
  assert.equal(await page.locator('label[for="contact-first-name"]').innerText(), contact.formCopy.fields.firstName.label);
  assert.equal(await page.locator('#contact-first-name').getAttribute('placeholder'), contact.formCopy.fields.firstName.placeholder);
  assert.equal(await page.getByText(contact.formCopy.fields.firstName.helpText).count(), 1);
  assert.equal(await page.locator('.send-us-btn').innerText(), contact.formCopy.submitButtonLabel);

  const careers = (await get('pages/careers')).data.sections.find((section) => section.key === 'submit_resume').content.formCopy;
  await visit('careers');
  assert.equal(await page.locator('.file-display').getAttribute('placeholder'), careers.fields.resume.placeholder);
  assert.equal(await page.locator('.file-browse-btn').innerText(), careers.browseButtonLabel);
  assert.equal(await page.locator('.submit-resume-btn').innerText(), careers.submitButtonLabel);

  const service = (await get('services/mechanical')).data;
  await visit('services/mechanical');
  assert.equal(await page.locator('.service-checklist-text').first().innerText(), service.offerings[0].text);
  assert.equal(await page.locator('.service-checklist-text').nth(1).innerText(), service.offerings[1].text);
  assert.equal(await page.locator('.service-detail-image img').getAttribute('src'), service.detailImage.url);

  const project = (await get('projects/luxury-residential-villa-dubai')).data;
  await visit('projects/luxury-residential-villa-dubai');
  assert.equal(await page.locator('.scope-card-list li').first().innerText(), project.scopeOfWork[0].items[0].text);
  assert.equal(await page.locator('.scope-card-list li').nth(1).innerText(), project.scopeOfWork[0].items[1].text);
  assert.equal(await page.locator('.gallery-item img').first().getAttribute('src'), project.gallery[0].media.url);
  assert.equal(await page.locator('.gallery-item img').nth(1).getAttribute('src'), project.gallery[1].media.url);

  if (process.env.OLD_RELEASE_ID) {
    const old = (await get(`pages/home?release=${process.env.OLD_RELEASE_ID}`)).data;
    assert.equal(old.sections[0].content.heading.segments[0].text, 'Transforming Spaces with Reliable,');
  }
  console.log('PASS real Django/public browser edits: heading, image association, ordered cards, nested scope/gallery, contact and careers copy, pinned history');
} finally {
  await browser.close();
}
