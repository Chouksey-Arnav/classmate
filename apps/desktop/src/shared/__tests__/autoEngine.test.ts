import test from 'node:test';
import assert from 'node:assert/strict';
import { autoEngine, steerKind } from '../autoEngine.ts';

test('autoEngine: the student\'s own Gemini key, never a server or built-in key', () => {
  assert.equal(autoEngine({ autoProvider: 'gemini', gemini18: true }, { anthropic: false, gemini: true }), 'gemini');
  // A Claude key is used only when they picked Claude.
  assert.equal(autoEngine({ autoProvider: 'gemini', gemini18: true }, { anthropic: true, gemini: true }), 'gemini');
  assert.equal(autoEngine({ autoProvider: 'claude' }, { anthropic: true, gemini: false }), 'claude');
  assert.equal(autoEngine({ autoProvider: 'claude', gemini18: true }, { anthropic: false, gemini: true }), 'gemini');
});

test('autoEngine: no usable Gemini key is null (the app says where to add one)', () => {
  assert.equal(autoEngine({}, { anthropic: false, gemini: false }), null);
  assert.equal(autoEngine({ gemini18: false }, { anthropic: false, gemini: true }), null);
  assert.equal(autoEngine({ autoProvider: 'gemini' }, { anthropic: true, gemini: false }), null);
});

test('steerKind: progress questions vs things to take into account', () => {
  for (const t of ['what are you doing?', "how's it going", 'are you done yet', 'status']) assert.equal(steerKind(t), 'status', t);
  for (const t of ['use my Canvas tab instead', 'skip question 4', 'also save the rubric']) assert.equal(steerKind(t), 'steer', t);
});

test('parseDesktopIntent: "on auto, …" and "in auto mode …" start Auto with the job', async () => {
  const { parseDesktopIntent } = await import('../intents.ts');
  assert.deepEqual(parseDesktopIntent('on auto, open google docs and make a new doc'), { kind: 'auto', task: 'open google docs and make a new doc', direct: true });
  assert.deepEqual(parseDesktopIntent('in auto mode finish my bio worksheet'), { kind: 'auto', task: 'finish my bio worksheet', direct: true });
  assert.equal(parseDesktopIntent('what is auto mode').kind, 'ask');
});
