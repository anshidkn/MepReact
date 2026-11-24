import assert from 'node:assert/strict';
import fixture from '../../docs/content/fixtures/baseline-content.v1.json' with { type: 'json' };
import contact from '../../docs/architecture/examples/contact-form.section.json' with { type: 'json' };
import careers from '../../docs/architecture/examples/career-form.section.json' with { type: 'json' };
import { editorSchema, sectionKeys } from '../../src/features/admin/editor/schemas.js';
import { approvedFormCopy, withFormCopy } from '../../src/features/admin/editor/formCopyDefaults.js';

const expected = fixture.pages.flatMap((page) => page.sections.map((section) => `${page.key}.${section.key}`)).sort();
assert.deepEqual(sectionKeys.sort(), expected, 'every fixed section has an editor schema');
assert.deepEqual(approvedFormCopy.contact, contact.content.formCopy, 'contact fallback matches approved copy');
assert.deepEqual(approvedFormCopy.careers, careers.content.formCopy, 'careers fallback matches approved copy');
for (const [endpoint, example] of [
  ['/pages/contact/sections/send_message', contact],
  ['/pages/careers/sections/submit_resume', careers],
]) {
  assert(editorSchema(endpoint)?.content?.fields.formCopy, `${endpoint} exposes form copy`);
  assert.deepEqual(withFormCopy(endpoint, { ...example, content: { heading: example.content.heading } }).content.formCopy, example.content.formCopy);
}
console.log('PASS: 44 typed editor sections and approved form-copy fallback');
