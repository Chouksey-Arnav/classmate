import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desktopSystemBlocks } from '../prompts.ts';

// The Mac App Store copy has no hands (shared/distribution.ts pointerKeyboard). If its prompt still offered Auto
// mode or the <keys>/<type>/<do> tags, the model would promise jobs the app refuses.
const ctx = { memories: [] };

test('noHands prompt: no hands tags and no Auto offers, in full and slim prompts', () => {
  for (const mode of ['ask', 'learn'] as const) {
    for (const slim of [false, true]) {
      const { stable } = desktopSystemBlocks(mode, { ...ctx, slim, noHands: true });
      for (const tag of ['<keys>', '<type>', '<do>', '<auto>', 'YOUR HANDS']) assert.ok(!stable.includes(tag), `${mode} slim=${slim}: ${tag}`);
      assert.ok(stable.includes('THIS VERSION HAS NO HANDS'), `${mode} slim=${slim}`);
      assert.ok(stable.includes('<open>'), 'opening pages and apps still works');
    }
  }
});

test('noHands prompt: the direct download keeps its hands', () => {
  const { stable } = desktopSystemBlocks('ask', ctx);
  for (const tag of ['<keys>', '<type>', '<do>', '<auto>', 'YOUR HANDS']) assert.ok(stable.includes(tag), tag);
  assert.ok(!stable.includes('THIS VERSION HAS NO HANDS'));
});
