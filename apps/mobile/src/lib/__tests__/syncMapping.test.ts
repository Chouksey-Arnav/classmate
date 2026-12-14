/// <reference types="node" />
// The iPhone's tasks/timers ⇄ the sync wire shape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyMeta, outgoing, taskPrint } from '../sync/engine.ts';
import { forgetLocally, syncable, taskToWire, timerToWire, wireOntoTask, wireToPomodoro, type PhoneTask } from '../sync/mapping.ts';

const task = (p: Partial<PhoneTask> = {}): PhoneTask => ({ id: 'abc123xyz', title: 'Bio test', at: 1_000, done: false, source: 'you', createdAt: 10, notifId: 'n1', minutes: 30, ...p });

test('a phone task goes out with only the synced fields', () => {
  const w = taskToWire(task({ ref: 'nope' }));
  assert.equal(w.ref, null, 'a ref that is not Classroom ids never leaves');
  assert.equal((w as Record<string, unknown>).notifId, undefined);
  assert.equal((w as Record<string, unknown>).minutes, undefined);
  assert.equal(taskToWire(task({ done: false, doneAt: 5 })).doneAt, null, 'doneAt only for finished tasks');
});

test('a task from the Mac keeps the phone-only fields and says when to re-ring', () => {
  const local = task();
  const same = wireOntoTask({ ...taskToWire(local), updatedAt: 2 }, local);
  assert.equal(same.rescheduled, false);
  assert.equal(same.task.minutes, 30);
  assert.equal(same.task.notifId, 'n1');
  const moved = wireOntoTask({ ...taskToWire(local), at: 2_000 }, local);
  assert.equal(moved.rescheduled, true);
  const fresh = wireOntoTask({ ...taskToWire(local), id: 'brandnew1', source: 'classroom', ref: '1/2' }, undefined);
  assert.equal(fresh.rescheduled, true);
  assert.equal(fresh.task.source, 'classroom');
  assert.equal(fresh.task.notifId, null);
});

test('short legacy ids stay on the phone', () => {
  assert.equal(syncable(task({ id: 'ab' })), false);
  assert.equal(syncable(task()), true);
});

test('a one-shot timer travels as a one-round Pomodoro; a Pomodoro wins over it', () => {
  const t = timerToWire(null, { endsAt: 600_000 + 50, minutes: 10 });
  assert.deepEqual(t, { work: 10, rest: 0, rounds: 1, startedAt: 50, pausedAt: null, label: null });
  const p = timerToWire({ work: 25, rest: 5, rounds: 4, startedAt: 1, label: 'Bio' }, { endsAt: 9, minutes: 1 });
  assert.equal(p?.work, 25);
  assert.deepEqual(wireToPomodoro(p!), { work: 25, rest: 5, rounds: 4, startedAt: 1, label: 'Bio' });
  assert.equal(timerToWire(null, null), null);
});

test('tidying finished tasks on the phone is not a delete everywhere', () => {
  const t = task({ done: true });
  const meta = { ...emptyMeta(), known: { [t.id]: taskPrint(taskToWire(t)) } };
  // Without forgetting, a task missing here is sent as a delete:
  assert.equal(outgoing([], null, meta, 5).tasks[0]?.deleted, true);
  const tidy = { ...meta, known: forgetLocally(meta.known, [t.id]) };
  assert.equal(outgoing([], null, tidy, 5).tasks.length, 0);
});
