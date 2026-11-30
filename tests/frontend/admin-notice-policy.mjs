import assert from 'node:assert/strict';
import React from 'react';
import { noticePresentation, recordSaveCopy } from '../../src/features/admin/noticePolicy.js';

assert.deepEqual(noticePresentation('success', ['Draft saved.', false]),
  { displayState: 'success', hasContent: true, toastMessage: 'Draft saved.' },
  'a successful API response with an empty conditional child becomes a toast');
assert.equal(noticePresentation('success', ['Site changes published.', null]).toastMessage, 'Site changes published.');
assert.equal(noticePresentation('success', 'Creating staff account…').displayState, 'pending', 'in-flight text is not success');
assert.equal(noticePresentation('error', ['Invalid fields.', React.createElement('ul')]).toastMessage, null, 'field errors remain inline');
assert.equal(noticePresentation('success', ['Unexpected extra content', React.createElement('span')]).toastMessage, null,
  'composite content is not hidden behind a toast');
assert.equal(noticePresentation('success', '').hasContent, false);
assert.equal(recordSaveCopy(true).success, 'Media metadata saved.');
assert.equal(recordSaveCopy(true).action, 'Save metadata');
assert.equal(recordSaveCopy(false).success, 'Draft saved.');
console.log('PASS admin notice policy: successful text toasts; pending and validation stay inline');
