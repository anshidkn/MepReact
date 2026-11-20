import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const fixture = JSON.parse(read('docs/content/fixtures/baseline-content.v1.json'));
const registry = read('docs/architecture/section-schema.v1.md');
const rows = [...registry.matchAll(/^\| ([a-z_]+)\.([a-z_]+) \/ `([a-z_]+)` \|/gm)]
  .map(([, page, section]) => `${page}.${section}`);
const sections = fixture.pages.flatMap((page) => page.sections.map((section) => ({
  key: `${page.key}.${section.key}`, section,
})));

assert.equal(sections.length, 44, 'baseline section count');
assert.equal(rows.length, 44, 'registry row count');
assert.deepEqual(rows, sections.map(({ key }) => key), 'registry keys and order');
assert.equal(new Set(rows).size, 44, 'unique registry rows');

for (const [page, key, exampleName, fieldNames, buttons] of [
  ['contact', 'send_message', 'contact-form.section.json',
    ['firstName', 'lastName', 'email', 'phone', 'company', 'message'], ['Send']],
  ['careers', 'submit_resume', 'career-form.section.json',
    ['firstName', 'lastName', 'email', 'phone', 'expertise', 'experience', 'resume', 'message'], ['Browse', 'Send']],
]) {
  const source = fixture.pages.find((item) => item.key === page).sections.find((item) => item.key === key);
  const example = JSON.parse(read(`docs/architecture/examples/${exampleName}`));
  assert.equal(example.key, key);
  assert.equal(example.type, 'form_intro');
  assert.equal(example.order, source.order);
  assert.deepEqual(Object.keys(example.content.formCopy.fields), fieldNames);
  const originalPlaceholders = source.text.filter((item) => item.name === 'placeholder').map((item) => item.value);
  assert.deepEqual(Object.values(example.content.formCopy.fields).map((field) => field.placeholder), originalPlaceholders);
  for (const field of Object.values(example.content.formCopy.fields)) {
    assert.deepEqual(Object.keys(field), ['label', 'placeholder', 'helpText']);
    assert.equal(field.helpText, null, 'baseline has no per-field help text');
  }
  const originalButtons = source.text.filter((item) => item.kind === 'jsxText' && item.display).map((item) => item.display);
  assert.deepEqual(originalButtons, buttons);
  assert.equal(example.content.formCopy.submitButtonLabel, 'Send');
  assert.equal(example.content.heading.segments[0].text, source.defaultProps.title);
  assert.deepEqual(example.recordRefs, {});
  assert.ok(!('websiteTrap' in example.content.formCopy.fields));
}

const contact = JSON.parse(read('docs/architecture/examples/contact-form.section.json'));
assert.equal(contact.content.body,
  fixture.pages.find((page) => page.key === 'contact').sections.find((section) => section.key === 'send_message').defaultProps.subtitle);
assert.equal(contact.media.primary.url.endsWith('/send_us.jpg'), true);
const careers = JSON.parse(read('docs/architecture/examples/career-form.section.json'));
assert.equal(careers.media.primary.url.endsWith('/resume_section.png'), true);
assert.equal(careers.media.background.url.endsWith('/cta_bg.png'), true);

console.log('PASS: 44 ordered section keys and original form copy/media associations');
