import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockedHandsText, judge, landed, landingTarget, LandingWatch } from '../landing.ts';

test('landed: within 3 points counts, further does not, an unreadable cursor is not evidence', () => {
  assert.equal(landed({ x: 100, y: 200 }, { x: 102.5, y: 197 }), true);
  assert.equal(landed({ x: 100, y: 200 }, { x: 104, y: 200 }), false);
  assert.equal(landed({ x: 100, y: 200 }, { x: 512, y: 384 }), false, 'the pointer never moved');
  assert.equal(landed({ x: 100, y: 200 }, null), true);
});

test('landingTarget: clicks, moves, drags and spot scrolls are checked; keys and typing are not', () => {
  const c = { x: 5, y: 6 };
  for (const a of ['left_click', 'right_click', 'middle_click', 'double_click', 'triple_click', 'mouse_move', 'scroll']) assert.deepEqual(landingTarget(a, { coordinate: c }), c, a);
  assert.deepEqual(landingTarget('left_click_drag', { coordinate: { x: 0, y: 0 }, end: c }), c);
  assert.equal(landingTarget('scroll', {}), null, 'a scroll with no spot scrolls where the pointer is');
  assert.equal(landingTarget('left_click', {}), null, 'a click with no spot clicks where the pointer is');
  for (const a of ['type', 'key', 'hold_key', 'wait', 'left_mouse_down']) assert.equal(landingTarget(a, { coordinate: c }), null, a);
});

test('judge: got there / never moved (dropped input) / somewhere else (the student moved it)', () => {
  const target = { x: 300, y: 300 };
  assert.equal(judge(target, { x: 10, y: 10 }, { x: 301, y: 299 }), 'landed');
  assert.equal(judge(target, { x: 10, y: 10 }, { x: 10, y: 10 }), 'stuck');
  assert.equal(judge(target, { x: 10, y: 10 }, { x: 640, y: 80 }), 'elsewhere');
  assert.equal(judge(target, null, { x: 10, y: 10 }), 'elsewhere', 'no before reading: never call it stuck');
  assert.equal(judge(target, { x: 300, y: 300 }, { x: 300, y: 300 }), 'landed', 'already there counts as there');
});

test('LandingWatch: two stuck actions in a row is blocked; anything else in between resets', () => {
  const w = new LandingWatch();
  assert.equal(w.record('stuck'), 'ok');
  assert.equal(w.record('landed'), 'ok');
  assert.equal(w.record('stuck'), 'ok');
  assert.equal(w.record('elsewhere'), 'ok', 'the student moving the mouse is not a blocked OS');
  assert.equal(w.record('stuck'), 'ok');
  assert.equal(w.record('stuck'), 'blocked');
});

test('blockedHandsText: says what to do on each OS, and that Linux is not supported', () => {
  assert.match(blockedHandsText('darwin'), /Accessibility/);
  assert.match(blockedHandsText('win32'), /administrator/);
  assert.match(blockedHandsText('linux'), /macOS and Windows only/);
});
