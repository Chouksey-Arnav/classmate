// Classmate's helper tools: task/memory matching, repeats, focus limits, routines (shared/assist.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRoutine, findMemory, findTask, focusPlan, nextRepeat, repeatFrom, routineFor, routineLine } from '../assist.ts';

const tasks = [
  { id: '1', title: 'Bio essay draft', done: false, at: null },
  { id: '2', title: 'Bio lab report', done: false, at: null },
  { id: '3', title: 'Spanish vocab quiz', done: false, at: null },
  { id: '4', title: 'Math worksheet', done: true, at: null },
];

test('finds one task by its words, never guesses between two', () => {
  assert.equal(findTask(tasks, 'the bio essay')?.id, '1');
  assert.equal(findTask(tasks, 'spanish vocab')?.id, '3');
  assert.equal(findTask(tasks, 'bio'), null); // two bio tasks
  assert.equal(findTask(tasks, 'math worksheet'), null); // already done
  assert.equal(findTask(tasks, ''), null);
});

test('finds a memory by subject', () => {
  const mems = [{ id: 'a', text: 'Bio teacher: Ms. Ortiz' }, { id: 'b', text: 'Grade: 10' }];
  assert.equal(findMemory(mems, 'my bio teacher')?.id, 'a');
  assert.equal(findMemory(mems, 'chem teacher'), null);
});

test('repeats: words, and the next time is never in the past', () => {
  assert.equal(repeatFrom('every day'), 'daily');
  assert.equal(repeatFrom('school nights'), 'weekdays');
  assert.equal(repeatFrom('every Monday'), 'weekly');
  assert.equal(repeatFrom('once'), null);
  const fri = new Date(2026, 11, 18, 19, 0).getTime(); // Fri 7pm
  const mon = new Date(nextRepeat(fri, 'weekdays', fri));
  assert.equal(mon.getDay(), 1);
  assert.equal(mon.getHours(), 19);
  const old = new Date(2026, 11, 1, 8, 0).getTime();
  const now = new Date(2026, 11, 15, 12, 0).getTime();
  const next = nextRepeat(old, 'daily', now);
  assert.ok(next > now && next - now < 86_400_000);
});

test('focus blocks stay within sane limits', () => {
  assert.deepEqual(focusPlan(25, 1), { work: 25, rest: 0, rounds: 1 });
  assert.deepEqual(focusPlan(500, 20), { work: 120, rest: 5, rounds: 8 });
  assert.deepEqual(focusPlan('x', undefined), { work: 25, rest: 0, rounds: 1 });
});

test('routines: clean, match the phrase, describe', () => {
  const r = cleanRoutine('Homework time', ['open Canvas', 'open https://docs.google.com', 'focus 25']);
  assert.ok(!('error' in r));
  if ('error' in r) return;
  assert.equal(r.steps.length, 3);
  assert.equal(routineLine(r), 'open Canvas and https://docs.google.com, then focus 25 minutes');
  assert.ok('error' in cleanRoutine('x', ['open Canvas']));
  assert.ok('error' in cleanRoutine('Study', ['submit my essay']));
  assert.ok('error' in cleanRoutine('Study', ['focus 25', 'focus 30']));
  const saved = [{ name: 'Homework time' }];
  assert.ok(routineFor('homework time', saved));
  assert.ok(routineFor('Start homework time.', saved));
  assert.ok(routineFor('run my homework time routine', saved));
  assert.equal(routineFor('homework time is too long', saved), null);
});

test('repeat words come out of the title before the date is read', async () => {
  const { splitRepeat, firstWeekday } = await import('../assist.ts');
  assert.deepEqual(splitRepeat('study every day at 8pm'), { text: 'study at 8pm', repeat: 'daily' });
  assert.deepEqual(splitRepeat('take meds every morning 7am'), { text: 'take meds 7am', repeat: 'daily' });
  assert.deepEqual(splitRepeat('stretch every morning'), { text: 'stretch morning', repeat: 'daily' });
  assert.deepEqual(splitRepeat('spanish practice weekdays 4pm'), { text: 'spanish practice 4pm', repeat: 'weekdays' });
  assert.deepEqual(splitRepeat('piano every monday 5pm'), { text: 'piano monday 5pm', repeat: 'weekly' });
  assert.deepEqual(splitRepeat('bio essay fri'), { text: 'bio essay fri', repeat: null });
  const sat = new Date(2026, 11, 19, 16, 0).getTime();
  assert.equal(new Date(firstWeekday(sat)).getDay(), 1);
});
