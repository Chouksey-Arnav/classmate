// Classmate Voice's "are they typing somewhere?" rule (shared/typingFocus.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { typingFocus } from '../typingFocus.ts';

test('text fields, search boxes and editable web areas are typing', () => {
  assert.equal(typingFocus({ role: 'AXTextArea' }), 'text');
  assert.equal(typingFocus({ role: 'AXSearchField' }), 'text');
  assert.equal(typingFocus({ role: 'AXGroup', hasSelection: true }), 'text'); // a Google Doc in Chrome
  assert.equal(typingFocus({ role: 'AXWebArea', valueSettable: true }), 'text');
});

test('buttons, sliders, lists and nothing focused are not typing', () => {
  assert.equal(typingFocus({ role: 'AXButton' }), 'none');
  assert.equal(typingFocus({ role: 'AXSlider', valueSettable: true }), 'none');
  assert.equal(typingFocus({ role: 'AXList' }), 'none');
  assert.equal(typingFocus({ role: null }), 'none');
});

test('no answer from the OS is "can\'t tell", never "typing"', () => {
  assert.equal(typingFocus(null), 'unknown');
});
