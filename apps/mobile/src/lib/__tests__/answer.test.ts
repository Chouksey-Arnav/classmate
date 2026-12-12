/// <reference types="node" />
// Straight to the answer: no narrated reasoning on screen, sloppy diagram JSON still draws, heavier requests route right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractRich, loosen, plainText, stripNarration, visibleWhileStreaming } from '../ai/rich.ts';
import { chooseTier } from '../ai/route.ts';

test('leading process narration is dropped, the answer stays', () => {
  assert.equal(stripNarration("Okay, so the student wants to know about mitosis. I'll start by explaining the phases.\n\nMitosis splits one cell into two."), 'Mitosis splits one cell into two.');
  assert.equal(stripNarration("Sure, I'll explain. Mitosis is how a cell divides."), 'Mitosis is how a cell divides.');
  assert.equal(stripNarration('The user is asking about photosynthesis. Let me think about it. Photosynthesis turns light into sugar.'), 'Photosynthesis turns light into sugar.');
  assert.equal(stripNarration('**Thinking:** they need the formula.\n\nArea = pi r^2.'), 'Area = pi r^2.');
});

test('real answers are never touched', () => {
  for (const s of ["Okay, I'll ping you in 10.", 'So mitosis is cell division.', 'Mitosis is cell division. I’ll start with prophase.', 'Let me know if you want more.', 'Sure thing!', 'Right triangles have one 90° angle.']) {
    assert.equal(stripNarration(s), s);
  }
  // A reply that is only narration is shown rather than nothing.
  assert.equal(stripNarration("I'll start by explaining."), "I'll start by explaining.");
});

test('while streaming, narration never flashes on screen', () => {
  for (const partial of ['Ok', 'Okay, so', 'The stu', 'The student wants to', "I'll start by"]) assert.equal(visibleWhileStreaming(partial), '', partial);
  assert.equal(visibleWhileStreaming('Mitosis is'), 'Mitosis is');
  assert.equal(visibleWhileStreaming('Sure thing <remem'), 'Sure thing');
  assert.equal(visibleWhileStreaming('Okay, so the student wants X.\n\nMitosis is'), 'Mitosis is');
});

test('Python-style JSON from fast models is repaired, never evaluated', () => {
  assert.equal(loosen("{'type': 'flow', steps: ['a', 'b',], cycle: True}"), '{"type": "flow", "steps": ["a", "b"], "cycle": true}');
  assert.equal(loosen('{x: alert(1)}'), null);
  const r = extractRich("Here.<visual>{'type':'cycle','steps':['Evaporation','Condensation','Rain']}</visual>");
  assert.equal(r.visuals[0]?.type, 'flow');
});

test('math and quiz cards validate', () => {
  const r = extractRich(
    'Solve it like this.<visual>{"type":"math","steps":[{"eq":"2x + 3 = 11","note":"start"},{"eq":"2x = 8"},{"eq":"x = 4","note":"divide by 2"}]}</visual>' +
      '<visual>{"type":"quiz","questions":[{"q":"What is 2+2?","options":["3","4"],"answer":"4","explain":"Count it."},{"q":"Bad","options":["a","b"],"answer":7}]}</visual>',
  );
  assert.equal(r.visuals.length, 2);
  const [math, quiz] = r.visuals as any[];
  assert.equal(math.steps.length, 3);
  assert.deepEqual(math.steps[1], { eq: '2x = 8' });
  assert.equal(quiz.questions.length, 1, 'a question whose answer is not an option is dropped');
  assert.equal(quiz.questions[0].answer, 1, 'an answer given as text becomes its index');
  assert.equal(plainText(r.visible), 'Solve it like this.');
});

test('diagram and quiz requests never go to the tiny fast tier', () => {
  assert.equal(chooseTier({ text: 'quiz me on cells' }), 'smart');
  assert.equal(chooseTier({ text: 'draw the water cycle' }), 'smart');
  assert.equal(chooseTier({ text: 'define osmosis' }), 'fast');
  assert.equal(chooseTier({ text: 'thanks' }), 'fast');
});
