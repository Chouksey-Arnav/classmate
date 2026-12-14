// Tests for the Dec 13 2026 speed + credits pass: grading requests, today's usage, notes the model can read,
// several tasks in one line, the <task> tag, Flash-Lite as the normal Gemini model, the slim prompt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addUsage, budgetFor, dayKey, gradeRequest, wantsDrawing } from '../effort.ts';
import { noteScore, notesForModel } from '../notes.ts';
import { splitTasks } from '../intents.ts';
import { actionsOf, stripActions } from '../actions.ts';
import { cleanPicks, GEMINI_DEFAULT_MODEL, GEMINI_DEFAULTS, jobFor } from '../geminiModels.ts';
import { desktopSystemBlocks, SAFETY } from '../prompts.ts';

test('effort: small questions are light, hard ones heavy, photos never light', () => {
  for (const q of ['thanks!', 'what is a mitochondria', 'define osmosis', '12 * 7', '15% of 80', 'who was napoleon', 'capital of peru?', 'hi'])
    assert.equal(gradeRequest(q, { mode: 'ask' }), 'light', q);
  for (const q of ['explain step by step how to solve 2x + 3 = 11', 'can you give me feedback on my essay intro', 'compare mitosis and meiosis', 'make me a study guide for unit 3', 'prove that sqrt 2 is irrational'])
    assert.equal(gradeRequest(q, { mode: 'ask' }), 'heavy', q);
  assert.equal(gradeRequest('why did the roman empire end up splitting into two halves after diocletian', { mode: 'ask' }), 'standard');
  assert.equal(gradeRequest('', { mode: 'ask', hasImage: true }), 'standard');
  assert.equal(gradeRequest('check my essay', { mode: 'learn', hasImage: true }), 'heavy');
  assert.equal(gradeRequest('what is this', { mode: 'learn' }), 'standard');
  assert.equal(gradeRequest('anything', { mode: 'quiz' }), 'heavy');
  assert.equal(gradeRequest('word '.repeat(90), { mode: 'ask' }), 'heavy');
});

test('effort: light spends least and gets the slim prompt only for quick answers', () => {
  const l = budgetFor('light', 'ask');
  const h = budgetFor('heavy', 'ask');
  assert.ok(l.maxTokens < budgetFor('standard', 'ask').maxTokens && budgetFor('standard', 'ask').maxTokens < h.maxTokens);
  assert.equal(l.thinking, 'minimal');
  assert.equal(h.thinking, 'high');
  assert.equal(l.slimPrompt, true);
  assert.equal(budgetFor('light', 'learn').slimPrompt, false);
});

test('effort: today’s usage adds up and starts over each day', () => {
  const d1 = new Date(2026, 11, 13, 10);
  let u = addUsage(null, { grade: 'light', model: 'gemini-3.5-flash-lite', tokens: 900 }, d1);
  u = addUsage(u, { grade: 'heavy', model: 'gemini-3.8-flash', tokens: 4000 }, d1);
  u = addUsage(u, { grade: 'light', model: 'gemini-3.5-flash-lite', tokens: NaN }, d1);
  assert.equal(u.day, dayKey(d1));
  assert.deepEqual([u.answers, u.byGrade.light, u.byGrade.heavy, u.tokens], [3, 2, 1, 4900]);
  assert.equal(u.byModel['gemini-3.5-flash-lite'], 900);
  const next = addUsage(u, { grade: 'standard', model: 'x', tokens: 10 }, new Date(2026, 11, 14, 9));
  assert.deepEqual([next.answers, next.tokens], [1, 10]);
  assert.equal(u.answers, 3, 'never mutates the old tally');
});

test('gemini: Flash-Lite is the normal model; hard questions, quizzes and Auto use Flash', () => {
  assert.equal(GEMINI_DEFAULT_MODEL, 'gemini-3.5-flash-lite');
  for (const j of ['quick', 'learn', 'vision'] as const) assert.equal(GEMINI_DEFAULTS[j], 'gemini-3.5-flash-lite');
  assert.equal(GEMINI_DEFAULTS.deep, 'gemini-3.8-flash');
  assert.equal(jobFor('ask', false, true), 'deep');
  assert.equal(jobFor('learn', true, false), 'vision');
  assert.equal(jobFor('learn', true, true), 'deep');
  assert.equal(jobFor('quiz', false, true), 'writing');
  assert.equal(jobFor('auto', false, true), 'auto');
  assert.equal(cleanPicks({ quick: 'gemini-3.8-flash' }).deep, 'gemini-3.8-flash', 'an old saved file gets the new job');
});

test('prompts: a light question gets the short prompt, still with SAFETY; notes reach the model', () => {
  const ctx = { memories: [], notes: ['"Bio: osmosis":\nWater moves to where there is more salt.'] };
  const slim = desktopSystemBlocks('ask', { ...ctx, slim: true });
  const full = desktopSystemBlocks('ask', ctx);
  assert.ok(slim.stable.length < full.stable.length / 2);
  assert.ok(slim.stable.includes(SAFETY));
  assert.ok(slim.stable.includes('<task>'));
  assert.ok(full.dynamic.includes('Bio: osmosis'));
  assert.ok(!desktopSystemBlocks('auto', ctx).dynamic.includes('Bio: osmosis'), 'Auto never gets notes it doesn’t need');
  assert.equal(desktopSystemBlocks('learn', { ...ctx, slim: true }).stable, desktopSystemBlocks('learn', ctx).stable, 'slim is only for quick answers');
});

test('notes: matching notes come with text, the rest as titles, all bounded', () => {
  const notes = [
    { title: 'Bio: osmosis and diffusion', body: 'Osmosis is water moving across a membrane.', updatedAt: 1 },
    { title: 'History: WW1 causes', body: 'Militarism, alliances, imperialism, nationalism.', updatedAt: 3 },
    { title: 'Math: quadratics', body: 'x = (-b ± sqrt(b^2 - 4ac)) / 2a', updatedAt: 2, pinned: true },
  ];
  assert.ok(noteScore(notes[0], 'what did my notes say about osmosis') >= 3);
  assert.equal(noteScore(notes[1], 'what is osmosis'), 0);
  const lines = notesForModel(notes, 'explain osmosis from my bio notes');
  assert.ok(lines[0].startsWith('"Bio: osmosis and diffusion"'));
  assert.ok(lines[1].startsWith('Other notes (titles only): "Math: quadratics"'), 'pinned first');
  assert.deepEqual(notesForModel([], 'x'), []);
  assert.ok(notesForModel([{ title: 'Long osmosis', body: 'osmosis '.repeat(2000), updatedAt: 1 }], 'osmosis')[0].length < 1700);
});

test('tasks: one line with several tasks becomes several; one task stays whole', () => {
  assert.deepEqual(splitTasks('bio essay MON'), ['bio essay MON']);
  assert.deepEqual(splitTasks('bio essay monday and read ch 4 friday'), ['bio essay monday', 'read ch 4 friday']);
  assert.deepEqual(splitTasks('bio essay MON, read ch 4 fri and study for the math test thurs'), ['bio essay MON', 'read ch 4 fri', 'study for the math test thurs']);
  assert.deepEqual(splitTasks('- essay\n- read ch 2\n- quiz prep'), ['essay', 'read ch 2', 'quiz prep']);
  assert.deepEqual(splitTasks('finish lab then email ms rao'), ['finish lab', 'email ms rao']);
  for (const one of ['read ch 4, 5 and 6 fri', 'math, bio and chem homework', 'read and annotate chapter 4', 'buy milk and eggs'])
    assert.deepEqual(splitTasks(one), [one], one);
  assert.deepEqual(splitTasks('   '), []);
});

test('actions: <task> tags become clean tasks and are never shown', () => {
  const reply = 'Added 3 tasks.<task>Write bio lab conclusion|mon</task><task>- Read history ch 4|fri 3pm</task><task>write bio lab conclusion|tue</task><task>Study for math test|</task>';
  assert.deepEqual(actionsOf(reply).tasks, [
    { title: 'Write bio lab conclusion', when: 'mon' },
    { title: 'Read history ch 4', when: 'fri 3pm' },
    { title: 'Study for math test', when: '' },
  ]);
  assert.equal(stripActions(reply), 'Added 3 tasks.');
  assert.equal(stripActions('Added.<tas', true), 'Added.');
  assert.equal(actionsOf('<task>x|y</task>'.repeat(20)).tasks.length, 1, 'duplicates dropped');
});

test('effort: asking for a picture never gets the light tier (it has no drawing rules and too little room)', () => {
  for (const q of ['draw the water cycle', 'flowchart of mitosis', 'graph y = x^2', 'diagram of a cell', 'plot sin x', 'mind map of ww1']) {
    assert.notEqual(gradeRequest(q, { mode: 'ask' }), 'light', q);
  }
  assert.equal(gradeRequest('what is a cell', { mode: 'ask' }), 'light');
});

test('budgetFor: a standard Ask question thinks at the lowest level, a drawing keeps a short think', () => {
  assert.equal(budgetFor('standard', 'ask').thinking, 'minimal');
  assert.equal(budgetFor('standard', 'ask', { draw: true }).thinking, 'low');
  assert.equal(budgetFor('standard', 'learn').thinking, 'low');
  assert.equal(budgetFor('heavy', 'ask').thinking, 'high');
});

test('wantsDrawing: picture requests, including the "Draw it" chip', () => {
  for (const t of ['Draw it', 'draw the water cycle', 'graph y = x^2', 'make a flowchart of mitosis']) assert.ok(wantsDrawing(t), t);
  for (const t of ['what is mitosis', 'thanks', '12% of 80']) assert.ok(!wantsDrawing(t), t);
  assert.equal(gradeRequest('Draw it'), 'standard');
});
