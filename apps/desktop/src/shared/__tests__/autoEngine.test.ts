import test from 'node:test';
import assert from 'node:assert/strict';
import { autoEngine, steerKind } from '../autoEngine.ts';

test('autoEngine: the pick in Settings wins when its key is there', () => {
  assert.equal(autoEngine({ autoProvider: 'claude' }, { anthropic: true, gemini: true }), 'claude');
  assert.equal(autoEngine({ autoProvider: 'gemini', gemini18: true }, { anthropic: true, gemini: true }), 'gemini');
});

test('autoEngine: falls back to the key the student has instead of failing', () => {
  // The default pick is Gemini: a student with only a Claude key used to get "needs your Gemini key".
  assert.equal(autoEngine({ autoProvider: 'gemini' }, { anthropic: true, gemini: false }), 'claude');
  assert.equal(autoEngine({ autoProvider: 'claude', gemini18: true }, { anthropic: false, gemini: true }), 'gemini');
});

test('autoEngine: Gemini needs the 18+ confirmation; no key at all is null', () => {
  assert.equal(autoEngine({ autoProvider: 'gemini', gemini18: false }, { anthropic: false, gemini: true }), null);
  assert.equal(autoEngine({}, { anthropic: false, gemini: false }), null);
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

test('autoEngine: with no key of their own, Auto runs through the Classmate account', () => {
  assert.equal(autoEngine({ autoProvider: 'gemini' }, { anthropic: false, gemini: false, server: true }), 'classmate');
  // Their own key always comes first, so the server is only used when they have none.
  assert.equal(autoEngine({ autoProvider: 'gemini' }, { anthropic: true, gemini: false, server: true }), 'claude');
  assert.equal(autoEngine({ autoProvider: 'gemini', gemini18: true }, { anthropic: false, gemini: true, server: true }), 'gemini');
  // A Gemini key without the 18+ confirmation is skipped, not a dead end.
  assert.equal(autoEngine({ autoProvider: 'gemini', gemini18: false }, { anthropic: false, gemini: true, server: true }), 'classmate');
  assert.equal(autoEngine({}, { anthropic: false, gemini: false, server: false }), null);
});
