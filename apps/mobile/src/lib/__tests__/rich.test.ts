/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeParagraphs, extractRich, plainText, segments, stepsToBlocks, toVisual, visibleWhileStreaming } from '../ai/rich.ts';

test('a valid visual is extracted and hidden from the text', () => {
  const r = extractRich(
    'Photosynthesis turns light into sugar.\n<visual>{"type":"flow","title":"Photosynthesis","steps":["Light hits chlorophyll","Water splits","ATP + NADPH","Calvin cycle makes glucose"]}</visual>\nWhich step trips you up?',
  );
  assert.equal(plainText(r.visible), 'Photosynthesis turns light into sugar.\n\nWhich step trips you up?');
  assert.equal(r.visuals.length, 1);
  assert.equal(r.visuals[0].type, 'flow');
  // The diagram stays where the model put it: between the answer and the follow-up question.
  assert.deepEqual(segments(r.visible), [{ text: 'Photosynthesis turns light into sugar.' }, { visual: 0 }, { text: 'Which step trips you up?' }]);
});

test('fenced JSON and trailing commas are tolerated; junk is dropped without breaking the answer', () => {
  const ok = extractRich('<visual>```json\n{"type":"table","columns":["Mitosis","Meiosis"],"rows":[["2 cells","4 cells"],],}\n```</visual>');
  assert.equal(ok.visuals[0]?.type, 'table');
  const bad = extractRich('Answer.<visual>{not json</visual>');
  assert.deepEqual(bad.visuals, []);
  assert.equal(bad.visible, 'Answer.');
  assert.deepEqual(segments(bad.visible), [{ text: 'Answer.' }]);
  assert.equal(toVisual({ type: 'flow', steps: ['only one'] }), null);
  assert.equal(toVisual({ type: 'script', code: 'alert(1)' }), null);
});

test('table rows must match the columns', () => {
  const v = toVisual({ type: 'compare', columns: ['A', 'B'], rows: [['1', '2'], ['short']] });
  assert.deepEqual(v, { type: 'table', title: undefined, columns: ['A', 'B'], rows: [['1', '2']] });
});

test('choices become one-tap answers', () => {
  const r = extractRich('How long do you have?\n<choices>10 min | 25 min | 1 hour</choices>');
  assert.deepEqual(r.choices, ['10 min', '25 min', '1 hour']);
  assert.equal(r.visible, 'How long do you have?');
});

test('streaming never flashes tags or half-written JSON', () => {
  assert.equal(visibleWhileStreaming('Here you go <vis'), 'Here you go');
  assert.equal(visibleWhileStreaming('Here you go <visual>{"type":"fl'), 'Here you go');
  assert.equal(visibleWhileStreaming('A <visual>{}</visual> B <cho'), 'A  B');
  assert.equal(visibleWhileStreaming('x < y and 5 < 6'), 'x < y and 5 < 6');
});

test('repeated paragraphs are removed (the "explains it twice" bug)', () => {
  const p = 'Osmosis is water moving across a membrane toward more solute.';
  assert.equal(dedupeParagraphs(`${p}\n\nExample: a raisin in water.\n\n${p}`), `${p}\n\nExample: a raisin in water.`);
  assert.equal(dedupeParagraphs('Nice.\n\nNice.'), 'Nice.\n\nNice.');
});

test('plan steps become back-to-back schedule blocks', () => {
  const v = toVisual({ type: 'steps', items: [{ text: 'Outline', minutes: 15 }, { text: 'Draft intro', minutes: 20 }, 'Rest'] })!;
  assert.deepEqual(stepsToBlocks(v, 0), [
    { title: 'Outline', at: 0, minutes: 15 },
    { title: 'Draft intro', at: 15 * 60_000, minutes: 20 },
  ]);
});
