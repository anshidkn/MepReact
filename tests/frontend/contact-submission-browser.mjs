import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.resolve('../mep-browser-audit/package.json'))('playwright');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5288/MepReact/';
if (new URL(base).hostname !== '127.0.0.1') throw new Error('Use a disposable localhost frontend.');
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  const page = await browser.newPage({ viewport: { width: 375, height: 850 } });
  const requests = [];
  let respond;
  await page.route((url) => url.pathname.endsWith('/public/contact'), async (route) => {
    const request = route.request();
    assert.equal(request.method(), 'POST');
    requests.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() });
    await respond(route);
  });
  await page.goto(new URL('contact', base).href);
  const form = page.locator('.send-us-form');
  const input = (name) => form.locator(`[name="${name}"]`);
  const send = form.getByRole('button', { name: 'Send', exact: true });
  const status = form.getByRole('status');
  const show = (message) => status.getByText(message).waitFor();
  const respondJson = (code, json, headers) => {
    respond = (route) => route.fulfill({ status: code, json, headers });
  };
  const values = { firstName: 'Test', lastName: 'Person', email: 'test@example.invalid', phone: '000000', message: 'Synthetic contact message' };
  const fill = async () => {
    for (const [name, value] of Object.entries(values)) await input(name).fill(value);
  };

  await send.click();
  assert.equal(await form.evaluate((node) => node.checkValidity()), false);
  assert.equal(requests.length, 0);
  await fill();
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  respond = async (route) => {
    await held;
    await route.fulfill({ status: 400, json: { error: { message: 'Check the highlighted fields.', fields: {
      email: ['Check this email.'], firstName: ['Check this name.'], nonFieldErrors: ['Synthetic form issue.'],
    } } } });
  };
  await send.click();
  await show('Sending your message…');
  assert.equal(await form.getByRole('button', { name: 'Sending…' }).isDisabled(), true);
  await form.evaluate((node) => {
    node.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    node.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  });
  release();
  await show(/Synthetic form issue/);
  assert.equal(requests.length, 1, 'in-flight lock suppresses duplicate submit events');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('name')), 'firstName');
  for (const [name, message] of [['firstName', 'Check this name.'], ['email', 'Check this email.']]) {
    assert.equal(await input(name).getAttribute('aria-invalid'), 'true');
    const description = await input(name).getAttribute('aria-describedby');
    assert.equal(await form.locator(`#${description}`).innerText(), message);
  }
  assert.equal(requests[0].body.websiteTrap, '');
  assert.equal(requests[0].body.challengeToken, '');
  assert.match(requests[0].key, /^[\da-f-]{36}$/i);

  respondJson(429, { error: { message: 'Rate limited.' } }, { 'Retry-After': '60' });
  await send.click();
  await show(/Please wait 60 seconds/);
  assert.equal(requests.at(-1).key, requests[0].key);
  respondJson(429, { error: { message: 'Rate limited without guidance.' } }, { 'Retry-After': 'invalid' });
  await send.click();
  await show('Rate limited without guidance.');
  assert.equal(await status.innerText(), 'Rate limited without guidance.');

  respond = (route) => route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Gateway</h1>' });
  await send.click();
  await show(/Your submission could not be sent/);
  respond = (route) => route.abort('failed');
  await send.click();
  await show(/The server is unavailable/);
  for (const [code, data] of [[200, { receiptId: 'bad', status: 'received' }],
    [201, { receiptId: 'bad', status: 'unknown' }], [201, { receiptId: 42, status: 'received' }],
    [201, { receiptId: '  ', status: 'received' }]]) {
    respondJson(code, { data });
    await send.click();
    await show(/The server did not confirm receipt/);
    await send.waitFor();
    assert.equal(await input('message').inputValue(), values.message);
    assert.equal(requests.at(-1).key, requests[0].key);
  }
  respond = (route) => route.fulfill({ status: 201, contentType: 'text/html', body: '<h1>Unknown receipt</h1>' });
  await send.click();
  await show(/The server did not confirm receipt/);
  const edited = 'Edited synthetic contact message';
  await input('message').fill(edited);
  respondJson(409, { error: { message: 'Idempotency key conflict.' } });
  await send.click();
  await show('Idempotency key conflict.');
  const editedKey = requests.at(-1).key;
  assert.notEqual(editedKey, requests[0].key);
  assert.equal(await input('message').inputValue(), edited);
  respondJson(201, { data: { receiptId: 'synthetic-reference', status: 'received' } });
  await send.click();
  await show('Message received. Reference: synthetic-reference');
  assert.equal(requests.at(-1).key, editedKey);
  assert.equal(await input('message').inputValue(), '');
  await fill();
  await send.click();
  await show('Message received. Reference: synthetic-reference');
  assert.notEqual(requests.at(-1).key, requests[0].key, 'success starts a new submission lifecycle');
  console.log('PASS synthetic Chrome at 375px: validation and focus, pending and double-submit lock, 201 receipts, malformed success, 400/409/429, gateway/network failure, and retry key lifecycle');
} finally {
  await browser.close();
}
