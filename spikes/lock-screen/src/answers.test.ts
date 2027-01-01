import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addAnswer, addOpen, EMPTY, verdict, type Answer } from './answers.ts';

const a = (p: Partial<Answer> = {}): Answer => ({ key: 'n1|add', label: 'Biology', action: 'add', text: 'read ch 12', savedAt: 100_000, askedBy: 'run1', savedBy: 'run2', ...p });

test('saved long before opening, in a new run: passes as fully closed', () => {
  const v = verdict(a(), [10_000, 130_000]);
  assert.equal(v.ok, true);
  assert.match(v.line, /fully closed.*30s/);
});
test('same run that asked: passes, but only as background', () => assert.match(verdict(a({ savedBy: 'run1' }), [10_000, 130_000]).line, /in the background/));
test('saved right after the app opened: fails (iOS held it until then)', () => assert.equal(verdict(a(), [10_000, 99_500]).ok, false));
test('frozen in the background and saved only on reopening: fails too', () => assert.equal(verdict(a({ savedBy: 'run1' }), [10_000, 99_500, 500_000]).ok, false));
test('saved just before the app finished opening: fails', () => assert.equal(verdict(a(), [10_000, 101_000]).ok, false));
test('a fail stays a fail after the app is opened again later', () => assert.equal(verdict(a(), [10_000, 99_500, 500_000]).ok, false));
test('not opened since: no verdict yet', () => assert.equal(verdict(a(), [10_000]).ok, null));
test('tapping the notification is not an answer', () => assert.equal(verdict(a({ action: 'tap' }), [99_999]).ok, null));
test('the same answer delivered twice is kept once; two questions are both kept', () => {
  let s = addAnswer(EMPTY, a());
  s = addAnswer(addAnswer(s, a({ savedAt: 200_000 })), a({ key: 'n2|add' }));
  assert.deepEqual(s.answers.map((x) => x.key), ['n1|add', 'n2|add']);
  assert.equal(addOpen(s, 5).answers.length, 2);
});
