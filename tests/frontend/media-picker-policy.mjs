import assert from 'node:assert/strict';
import { mediaOriginLabel, pickerModeForSlot, selectableInPicker } from '../../src/features/admin/editor/mediaPickerPolicy.js';

assert.equal(pickerModeForSlot('Decoration', ['media', 'decoration']), 'background');
assert.equal(pickerModeForSlot('Background', ['media', 'background']), 'background');
assert.equal(pickerModeForSlot('Logo light', ['brand', 'logoLight']), 'logo');
assert.equal(pickerModeForSlot('Project image', ['cardImage']), 'ordinary');
assert.equal(mediaOriginLabel({ origin: 'bundled', provider: 'cloudinary' }), 'Original bundled', 'durable migration preserves bundled origin');
assert.equal(mediaOriginLabel({ origin: 'uploaded', provider: 'cloudinary' }), 'Uploaded');
assert.equal(selectableInPicker({ state: 'ready', archived: false, purposes: ['background', 'system'] }, 'ordinary'), false);
assert.equal(selectableInPicker({ state: 'ready', archived: false, purposes: ['background', 'content'] }, 'ordinary'), true);
assert.equal(selectableInPicker({ state: 'ready', archived: false, purposes: ['background'] }, 'background'), true);
assert.equal(selectableInPicker({ state: 'pending', archived: false, purposes: ['content'] }, 'all'), false);
assert.equal(selectableInPicker({ state: 'ready', archived: true, purposes: ['content'] }, 'all'), false);
console.log('PASS media picker policy: editable decoration, durable bundled origin, safe selection');
