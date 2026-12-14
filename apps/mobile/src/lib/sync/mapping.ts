// The iPhone's tasks and timers ⇄ the sync wire shape (engine.ts). PURE MODULE (tested in __tests__/sync.test.ts).
//
// The phone has two kinds of clock: a Pomodoro and a one-shot timer ("10 min, I'm showering"). The wire has one
// timer, so a one-shot timer travels as a one-round Pomodoro with no break, and comes back as a Pomodoro (the phone
// shows and rings it the same way). If both run here, the Pomodoro is the one that syncs.
import type { WireTask, WireTimer } from './engine.ts';

export type PhoneTask = {
  id: string;
  title: string;
  at: number | null;
  minutes?: number;
  dayOnly?: boolean;
  done: boolean;
  doneAt?: number | null;
  source: WireTask['source'];
  ref?: string | null;
  notifId?: string | null;
  createdAt: number;
};
export type PhonePomodoro = { work: number; rest: number; rounds: number; startedAt: number; pausedAt?: number; label?: string };
export type PhoneTimer = { endsAt: number; minutes: number };

const ID = /^[A-Za-z0-9_-]{6,64}$/;
const REF = /^[0-9]{1,24}\/[0-9]{1,24}$/;

/** Tasks whose id the server would refuse (very old builds made shorter ids) never sync; they stay on the phone. */
export const syncable = (t: PhoneTask) => ID.test(t.id);

export function taskToWire(t: PhoneTask): WireTask {
  return {
    id: t.id,
    title: t.title.slice(0, 300),
    at: t.at ?? null,
    dayOnly: !!t.dayOnly,
    done: !!t.done,
    doneAt: t.done ? (t.doneAt ?? null) : null,
    source: t.source,
    ref: t.ref && REF.test(t.ref) ? t.ref : null,
    createdAt: t.createdAt,
    updatedAt: 0,
    deleted: false,
  };
}

/** A task from another device onto the phone: synced fields replaced, the phone's own (block length, the scheduled
 *  notification) kept. `rescheduled` says whether its reminder needs to be set again. */
export function wireOntoTask(w: WireTask, local: PhoneTask | undefined): { task: PhoneTask; rescheduled: boolean } {
  const task: PhoneTask = {
    ...(local ?? { id: w.id, notifId: null }),
    id: w.id,
    title: w.title,
    at: w.at,
    dayOnly: w.dayOnly || undefined,
    done: w.done,
    doneAt: w.doneAt,
    source: w.source,
    ref: w.ref,
    createdAt: local ? Math.min(local.createdAt, w.createdAt) : w.createdAt,
  };
  const rescheduled = !local || local.at !== w.at || local.done !== w.done || local.title !== w.title;
  return { task, rescheduled };
}

export function timerToWire(p: PhonePomodoro | null, t: PhoneTimer | null): WireTimer | null {
  if (p) return { work: p.work, rest: p.rest, rounds: p.rounds, startedAt: p.startedAt, pausedAt: p.pausedAt ?? null, label: p.label ?? null };
  if (t) return { work: t.minutes, rest: 0, rounds: 1, startedAt: t.endsAt - t.minutes * 60_000, pausedAt: null, label: null };
  return null;
}

export function wireToPomodoro(w: WireTimer): PhonePomodoro {
  return { work: w.work, rest: w.rest, rounds: w.rounds, startedAt: w.startedAt, ...(w.pausedAt != null ? { pausedAt: w.pausedAt } : {}), ...(w.label ? { label: w.label } : {}) };
}

/** The phone tidies finished tasks after a day. That's a local tidy, not a delete: forget them in the sync memory too,
 *  so the next sync doesn't delete them from the Mac. */
export function forgetLocally(known: Record<string, string>, removedIds: string[]): Record<string, string> {
  if (!removedIds.length) return known;
  const next = { ...known };
  for (const id of removedIds) delete next[id];
  return next;
}
