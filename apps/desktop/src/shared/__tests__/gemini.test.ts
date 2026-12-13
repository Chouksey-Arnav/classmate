// Auto mode on Gemini: every call must become the same computer action the Claude loop runs (so the same safety
// checks apply), on the right pixel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridToShot, SCREEN_TOOLS, toComputerActions, toGeminiSchema, trimScreenshots, turnIntent } from '../geminiActions.ts';
import { COMMITTING, needsStudent } from '../safety.ts';

test('gemini: the 0-999 grid lands on the screenshot, clamped to the screen', () => {
  assert.deepEqual(gridToShot(500, 500, 1920, 1080), [960, 540]);
  assert.deepEqual(gridToShot(0, 0, 1920, 1080), [0, 0]);
  assert.deepEqual(gridToShot(5000, -3, 1000, 1000), [999, 0]);
  assert.equal(gridToShot('x', 1, 10, 10), null);
});

test('gemini: clicks map to the Claude actions the "is this final?" gate watches', () => {
  const [a] = toComputerActions('click', { x: 100, y: 200 }, 1000, 1000);
  assert.deepEqual(a, { name: 'left_click', input: { coordinate: [100, 200] } });
  assert.equal(toComputerActions('click', { x: 1, y: 1, clicks: 2 }, 1000, 1000)[0].name, 'double_click');
  assert.equal(toComputerActions('click', { x: 1, y: 1, button: 'right' }, 1000, 1000)[0].name, 'right_click');
  for (const call of [['click', { x: 1, y: 1 }], ['press_keys', { keys: 'enter' }]] as const) {
    assert.ok(toComputerActions(call[0], call[1], 1000, 1000).some((x) => COMMITTING.has(x.name)), call[0]);
  }
});

test('gemini: type_text clicks into the field first and can press Enter', () => {
  const acts = toComputerActions('type_text', { text: 'Hello', x: 10, y: 10, press_enter: true }, 1000, 1000);
  assert.deepEqual(acts.map((a) => a.name), ['left_click', 'type', 'key']);
  assert.throws(() => toComputerActions('type_text', { text: '' }, 1000, 1000));
  assert.throws(() => toComputerActions('click', { x: 'a', y: 1 }, 1000, 1000));
  assert.throws(() => toComputerActions('rm_rf', {}, 1000, 1000));
});

test('gemini: scroll and wait are bounded', () => {
  const [s] = toComputerActions('scroll', { direction: 'down', amount: 999 }, 1000, 1000);
  assert.equal(s.input.scroll_amount, 15);
  const [w] = toComputerActions('wait', { seconds: 600 }, 1000, 1000);
  assert.equal(w.input.duration, 10);
});

test('gemini: tool schemas convert, and only the newest screenshots are kept (photos always)', () => {
  const g = toGeminiSchema({ type: 'object', properties: { a: { type: 'string', enum: ['x'] } }, required: ['a'], additionalProperties: false });
  assert.deepEqual(g, { type: 'OBJECT', required: ['a'], properties: { a: { type: 'STRING', enum: ['x'] } } });
  const photo = { inlineData: { data: 'p' } };
  const contents = [{ parts: [photo as Record<string, unknown>] }, ...[1, 2, 3, 4].map((i) => ({ parts: [{ inlineData: { data: String(i) } }] as Record<string, unknown>[] }))];
  trimScreenshots(contents, 2, new Set([photo]));
  assert.equal(contents[0].parts[0], photo);
  assert.ok('text' in contents[1].parts[0] && 'text' in contents[2].parts[0]);
  assert.ok('inlineData' in contents[3].parts[0] && 'inlineData' in contents[4].parts[0]);
});

test('gemini: a silent "click Turn in" still trips the ask-first gate; typed essay words do not', () => {
  assert.ok(SCREEN_TOOLS.every((t) => t.parameters.required?.includes('intent')));
  assert.ok(needsStudent(turnIntent('', [{ name: 'click', args: { x: 1, y: 1, intent: 'click Turn in' } }])));
  assert.ok(!needsStudent(turnIntent('', [{ name: 'type_text', args: { text: 'I will send my regards', intent: 'type answer 3' } }])));
});
