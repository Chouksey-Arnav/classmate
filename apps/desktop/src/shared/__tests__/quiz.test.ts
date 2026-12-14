// Quiz mode (fair answer key, validation) and the Tasks ⇄ Google Calendar two-way merge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerKey, balanceQuiz, letterCounts, longestRun, parseQuizDraft, parseQuizReply, positional, predictable, quizScore, reviewNote, rng, type Quiz, type QuizQuestion } from '../quiz.ts';
import { actionsOf, stripActions } from '../actions.ts';
import { desktopSystemPrompt } from '../prompts.ts';
import { DONE_MARK, eventForTask, localDate, mergeRemote, readSummary, todaysTasks } from '../taskSync.ts';
import type { Task } from '../types.ts';

const q = (i: number, answer = 0): QuizQuestion => ({ q: `Question number ${i}?`, choices: [`right ${i}`, `wrong a ${i}`, `wrong b ${i}`, `wrong c ${i}`], answer, explain: 'because' });

test('quiz key: as even as possible for every quiz length, across many seeds', () => {
  for (let n = 1; n <= 20; n++) {
    for (let seed = 1; seed <= 60; seed++) {
      const k = answerKey(n, rng(seed * 7919 + n));
      assert.equal(k.length, n);
      const c = letterCounts(k);
      assert.ok(Math.max(...c) - Math.min(...c) <= 1, `n=${n} seed=${seed} counts=${c}`);
    }
  }
});

test('quiz key: no run of 3 and no gameable pattern once there are 4+ questions', () => {
  for (let n = 4; n <= 20; n++) {
    for (let seed = 1; seed <= 60; seed++) {
      const k = answerKey(n, rng(seed * 104729 + n));
      assert.ok(longestRun(k) <= 2, `run in ${k}`);
      assert.ok(!predictable(k), `pattern in ${k}`);
    }
  }
});

test('quiz key: positions really vary between quizzes (not one fixed order)', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) seen.add(answerKey(8, rng(seed)).join(''));
  assert.ok(seen.size >= 35, `only ${seen.size} distinct keys`);
  // Over many quizzes, each letter is right about a quarter of the time.
  const total = [0, 0, 0, 0];
  for (let seed = 1; seed <= 500; seed++) answerKey(10, rng(seed)).forEach((x) => total[x]++);
  for (const t of total) assert.ok(Math.abs(t / 5000 - 0.25) < 0.02, `skewed: ${total}`);
});

test('predictable: catches cycles and straight walks, allows a fair order', () => {
  assert.ok(predictable([0, 1, 2, 3, 0, 1, 2, 3]));
  assert.ok(predictable([1, 2, 1, 2, 1, 2]));
  assert.ok(predictable([2, 0, 1, 2, 3, 1])); // A B C D in a row inside
  assert.ok(predictable([3, 2, 1, 0, 2, 0]));
  assert.ok(!predictable([2, 0, 3, 1, 1, 3, 0, 2]));
});

test('balanceQuiz: moves the right answer with its text, keeps every choice, follows the key', () => {
  // A model that always puts the answer at B.
  const qs: QuizQuestion[] = Array.from({ length: 10 }, (_, i) => ({ q: `Question ${i}?`, choices: [`wrong a ${i}`, `right ${i}`, `wrong b ${i}`, `wrong c ${i}`], answer: 1, explain: '' }));
  const out = balanceQuiz(qs, rng(42));
  out.forEach((x, i) => {
    assert.equal(x.choices[x.answer], `right ${i}`);
    assert.deepEqual([...x.choices].sort(), [...qs[i].choices].sort());
  });
  const c = letterCounts(out.map((x) => x.answer));
  assert.ok(Math.max(...c) - Math.min(...c) <= 1, `counts ${c}`);
});

test('parseQuizReply: a good quiz parses; letters, prefixes and fences are tolerated', () => {
  const text = '```json\n' + JSON.stringify({ ok: true, title: 'Cell respiration', level: 'AP Bio', questions: [
    { q: 'Where does glycolysis happen?', choices: ['A) Cytoplasm', 'B) Mitochondrial matrix', 'C) Inner membrane', 'D) Nucleus'], answer: 'A', explain: 'It needs no organelle.' },
    q(2), q(3), q(4),
  ] }) + '\n```';
  const r = parseQuizReply(text);
  assert.ok(r && r.ok);
  if (!r || !r.ok) return;
  assert.equal(r.questions.length, 4);
  assert.deepEqual(r.questions[0].choices, ['Cytoplasm', 'Mitochondrial matrix', 'Inner membrane', 'Nucleus']);
  assert.equal(r.questions[0].answer, 0);
});

test('parseQuizReply: drops broken questions and refuses a quiz that is too thin', () => {
  const bad = [
    { q: 'Three choices only?', choices: ['a', 'b', 'c'], answer: 0 },
    { q: 'Duplicate choices here?', choices: ['a', 'A', 'b', 'c'], answer: 0 },
    { q: 'Answer out of range?', choices: ['a', 'b', 'c', 'd'], answer: 4 },
    { q: 'Which are mammals here?', choices: ['Whale', 'Bat', 'Both A and B', 'Shark'], answer: 2 },
    { q: 'Pick the best one here?', choices: ['x', 'y', 'z', 'All of the above'], answer: 3 },
  ];
  assert.equal(parseQuizReply(JSON.stringify({ ok: true, questions: [...bad, q(1), q(2)] })), null);
  const r = parseQuizReply(JSON.stringify({ ok: true, questions: [...bad, q(1), q(2), q(3), q(3)] }));
  assert.ok(r && r.ok && r.questions.length === 3, 'keeps 3 good ones, drops the repeat');
  assert.ok(positional(['None of these', 'a', 'b', 'c']));
  assert.ok(!positional(['Abovegound pool', 'a', 'b', 'c']));
});

test('parseQuizReply: "not enough to go on" comes back as a question (and an optional study guide)', () => {
  const r = parseQuizReply('{"ok":false,"ask":"Which unit is your test on?","studyGuide":"## Cells\\n- …"}');
  assert.deepEqual(r, { ok: false, ask: 'Which unit is your test on?', studyGuide: '## Cells\n- …' });
  assert.equal(parseQuizReply('Sorry, I can’t.'), null);
});

test('<quiz> tag: needs a topic AND a level; count is clamped; tag is never shown or spoken', () => {
  const t = 'Building your quiz. <quiz>{"topic":"Unit 3 cellular respiration","level":"AP Biology","count":40}</quiz>';
  const a = actionsOf(t);
  assert.deepEqual(a.quiz, { topic: 'Unit 3 cellular respiration', level: 'AP Biology', count: 20, focus: undefined });
  assert.equal(stripActions(t).trim(), 'Building your quiz.');
  assert.equal(actionsOf('<quiz>{"topic":"science"}</quiz>').quiz, null);
  assert.equal(actionsOf('<quiz>not json</quiz>').quiz, null);
  assert.equal(stripActions('Sure <quiz>{"to', true), 'Sure ');
});

test('prompts: chat knows when NOT to quiz; quiz writer gets the fairness and difficulty rules', () => {
  const ask = desktopSystemPrompt('ask', { memories: [] });
  assert.match(ask, /<quiz>/);
  assert.match(ask, /do NOT add the tag/);
  const w = desktopSystemPrompt('quiz', { memories: [] });
  assert.match(w, /"ok":false/);
  assert.match(w, /all of the above/);
  assert.match(w, /70-80%/);
  const auto = desktopSystemPrompt('auto', { memories: [], schoolLinks: ['Canvas — https://school.instructure.com'] });
  assert.match(auto, /Main points/);
  assert.match(auto, /submit it yourself/);
  assert.match(auto, /school\.instructure\.com/);
  assert.doesNotMatch(desktopSystemPrompt('ask', { memories: [], schoolLinks: ['Canvas — https://x.edu'] }), /x\.edu/);
});

test('quizScore and reviewNote', () => {
  const quiz: Quiz = { id: 'z', title: 'T', topic: 't', level: 'AP Bio', createdAt: 0, status: 'ready', questions: [q(1, 0), q(2, 1), q(3, 2)], picks: [0, 3, null] };
  assert.deepEqual(quizScore(quiz), { answered: 2, right: 1, total: 3 });
  const n = reviewNote(quiz);
  assert.match(n, /Score: 1\/3/);
  assert.match(n, /You picked D: wrong c 2/);
  assert.match(n, /Answer B: wrong a 2/);
});

// ---------- two-way calendar sync ----------
const task = (over: Partial<Task> = {}): Task => ({ id: 't1', title: 'Lab report', at: new Date(2026, 11, 14, 16, 0).getTime(), done: false, createdAt: 0, source: 'you', ...over });

test('eventForTask: timed → 30 min event; day-only → all-day; done → ✓ and grey', () => {
  const e = eventForTask(task(), 'America/New_York');
  assert.equal(e.summary, 'Lab report');
  assert.equal(Date.parse(e.end.dateTime!) - Date.parse(e.start.dateTime!), 30 * 60_000);
  assert.equal(e.extendedProperties.private.classmateTaskId, 't1');
  assert.equal(e.colorId, null);
  const d = eventForTask(task({ dayOnly: true, done: true }), 'UTC');
  assert.deepEqual(d.start, { date: '2026-12-14' });
  assert.deepEqual(d.end, { date: '2026-12-15' });
  assert.equal(d.summary, `${DONE_MARK}Lab report`);
  assert.equal(d.colorId, '8');
});

test('readSummary: every common way of marking done', () => {
  for (const s of ['✓ Lab report', '✔Lab report', '[x] Lab report', 'Done: Lab report', 'done - Lab report', '✅ Lab report']) assert.deepEqual(readSummary(s), { done: true, title: 'Lab report' }, s);
  assert.deepEqual(readSummary('Donuts with Sam'), { done: false, title: 'Donuts with Sam' });
});

test('mergeRemote: checked off in Calendar → done in Classmate; unchanged event → nothing', () => {
  const t = task({ calendarEventId: 'e1', calendarSynced: Date.parse('2026-12-13T10:00:00Z') });
  const start = { dateTime: new Date(t.at!).toISOString() };
  assert.deepEqual(mergeRemote(t, { id: 'e1', status: 'confirmed', summary: 'Lab report', start, updated: '2026-12-13T10:00:00Z' }), { kind: 'none' });
  const m = mergeRemote(t, { id: 'e1', status: 'confirmed', summary: '✓ Lab report', start, updated: '2026-12-13T11:00:00Z' }, 123);
  assert.equal(m.kind, 'patch');
  if (m.kind !== 'patch') return;
  assert.equal(m.patch.done, true);
  assert.equal(m.patch.doneAt, 123);
  assert.equal(m.patch.title, undefined);
  assert.equal(m.patch.at, undefined);
  assert.equal(m.patch.calendarSynced, Date.parse('2026-12-13T11:00:00Z'));
});

test('mergeRemote: moved later re-arms the reminder; renamed; deleted unlinks (task kept)', () => {
  const now = new Date(2026, 11, 13, 9).getTime();
  const t = task({ calendarEventId: 'e1', calendarSynced: 1, remindedAt: 5 });
  const later = new Date(2026, 11, 15, 18).getTime();
  const m = mergeRemote(t, { id: 'e1', status: 'confirmed', summary: 'Lab report final', start: { dateTime: new Date(later).toISOString() }, updated: '2026-12-13T12:00:00Z' }, now);
  assert.ok(m.kind === 'patch' && m.patch.at === later && m.patch.title === 'Lab report final' && 'remindedAt' in m.patch && m.patch.remindedAt === undefined);
  const allDay = mergeRemote(t, { id: 'e1', status: 'confirmed', summary: 'Lab report', start: { date: '2026-12-16' }, updated: '2026-12-13T12:00:00Z' }, now);
  assert.ok(allDay.kind === 'patch' && allDay.patch.dayOnly === true && allDay.patch.at === new Date(2026, 11, 16, 8).getTime());
  assert.deepEqual(mergeRemote(t, { id: 'e1', status: 'cancelled', updated: '2026-12-13T12:00:00Z' }), { kind: 'unlink' });
});

test('todaysTasks: due today or undated, open, not already on the calendar', () => {
  const now = new Date(2026, 11, 14, 9).getTime();
  const list = [task({ id: 'a' }), task({ id: 'b', at: null }), task({ id: 'c', done: true }), task({ id: 'd', calendarEventId: 'x' }), task({ id: 'e', at: new Date(2026, 11, 20).getTime() })];
  assert.deepEqual(todaysTasks(list, now).map((t) => t.id), ['a', 'b']);
  assert.equal(localDate(now), '2026-12-14');
});

// ---------- the Classmate server's copy of the quiz writer ----------
import { readFileSync } from 'node:fs';
import { QUIZ_WRITER, SAFETY, quizRequest } from '../prompts.ts';

test('server quiz prompt: byte-identical to the desktop QUIZ_WRITER and SAFETY (no drift)', () => {
  const web = readFileSync(new URL('../../../../web/src/lib/quizPrompt.ts', import.meta.url), 'utf8');
  const literal = (name: string) => web.match(new RegExp(`export const ${name} = \`([\\s\\S]*?)\`;`))?.[1];
  assert.equal(literal('QUIZ_WRITER'), QUIZ_WRITER);
  assert.equal(literal('SAFETY'), SAFETY);
});

test('quizRequest: fits the Classmate server’s 8,000-character turn, newest study material kept', () => {
  const material = 'old stuff. '.repeat(2000) + 'NEWEST LINE';
  const t = quizRequest({ topic: 'Cell respiration', level: 'AP Bio', count: 8 }, material, true, 7_800);
  assert.ok(t.length <= 7_800, `turn is ${t.length}`);
  assert.ok(t.startsWith(QUIZ_WRITER));
  assert.match(t, /NEWEST LINE$/);
  // Own key (Claude/Gemini): no rules in the turn, material up to 12,000.
  const own = quizRequest({ topic: 'x y', level: 'AP Bio', count: 8 }, material);
  assert.ok(!own.includes('MODE: quiz writer') && own.length > 12_000 && own.length < 12_400);
});

test('calendar sync: tasks from other devices link to an existing event instead of making a second one', async () => {
  const { adoptable, calendarFieldsChanged } = await import('../taskSync.ts');
  assert.equal(adoptable({ calendarEventId: undefined }, { status: 'confirmed', taskId: 't1' }), true);
  assert.equal(adoptable({ calendarEventId: 'e1' }, { status: 'confirmed', taskId: 't1' }), false, 'already linked');
  assert.equal(adoptable({ calendarEventId: undefined }, { status: 'cancelled', taskId: 't1' }), false, 'deleted in Calendar stays off');
  const t = { title: 'Essay', at: 1000, dayOnly: undefined, done: false };
  assert.equal(calendarFieldsChanged(t, { ...t }), false);
  assert.equal(calendarFieldsChanged(t, { ...t, done: true }), true);
  assert.equal(calendarFieldsChanged(t, { ...t, at: 2000 }), true);
  assert.equal(calendarFieldsChanged(t, { ...t, title: 'Essay draft' }), true);
  assert.equal(calendarFieldsChanged(undefined, t), true, 'a brand new task');
});
