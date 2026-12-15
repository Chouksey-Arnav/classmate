// Reminders and Pomodoro. Times are stored as timestamps, so everything survives a restart; on launch anything
// overdue fires once. Each fire: OS notification + Classmate's inbox + the presence card + a chime + speech.

import { Notification } from 'electron';
import { boundaries, phaseAt } from '../../../mobile/src/lib/plan/pomodoro.ts';
import type { Task } from '../shared/types.ts';
import { isWorkEnd } from '../shared/account.ts';
import { getState, id, update } from './store.ts';

type Emit = {
  reminder(task: Task): void;
  pomodoro(title: string, body: string): void;
  /** A work block ran to its end (not stopped early): its minutes count as focus time. */
  focusDone?(minutes: number, startedAt: number, endAt: number): void;
  notify(title: string, body: string, onClick: () => void): void;
  /** A repeating reminder just rang: queue its next time, so it comes back even if it's never checked off. */
  repeatFired?(task: Task): void;
};

let timer: NodeJS.Timeout | null = null;
let emit: Emit;

export function startScheduler(e: Emit) {
  emit = e;
  reschedule();
}

export function reschedule() {
  if (timer) clearTimeout(timer);
  const now = Date.now();
  const s = getState();
  const due: number[] = [];
  for (const t of s.tasks) if (!t.done && t.at && !t.remindedAt) due.push(t.at);
  // A paused timer has no next edge: nothing rings until it's resumed.
  if (s.pomodoro && !s.pomodoro.pausedAt) for (const b of boundaries(s.pomodoro, now)) due.push(b.at);
  const next = Math.min(...due, now + 60_000);
  timer = setTimeout(tick, Math.max(250, Math.min(next - now, 60_000)));
}

let lastPomodoroEdge = 0;
function tick() {
  const now = Date.now();
  const s = getState();
  for (const t of s.tasks) {
    if (!t.done && t.at && !t.remindedAt && t.at <= now + 500) {
      update((st) => {
        const x = st.tasks.find((y) => y.id === t.id);
        if (x) x.remindedAt = now;
        st.inbox.unshift({ id: id(), kind: 'reminder', title: t.title, body: 'Do it now, then check it off.', at: now, read: false, ref: t.id });
      });
      emit.reminder(t);
      if (t.repeat) emit.repeatFired?.(t);
      emit.notify('Classmate reminder', `${t.title}. Do it now, then tell me when it’s checked off.`, () => emit.reminder(t));
    }
  }
  if (s.pomodoro && !s.pomodoro.pausedAt) {
    const edges = boundaries({ ...s.pomodoro, startedAt: s.pomodoro.startedAt }, lastPomodoroEdge || now - 2_000).filter((b) => b.at <= now + 500);
    for (const b of edges) {
      if (b.at <= lastPomodoroEdge) continue;
      lastPomodoroEdge = b.at;
      if (isWorkEnd(s.pomodoro, b.at)) emit.focusDone?.(s.pomodoro.work, s.pomodoro.startedAt, b.at);
      emit.pomodoro(b.title, b.body);
      emit.notify(b.title, b.body, () => emit.pomodoro(b.title, b.body));
    }
    if (phaseAt(s.pomodoro, now).phase === 'done') update((st) => void (st.pomodoro = null));
  }
  reschedule();
}

export function startPomodoro(work: number, rest: number, rounds: number, label?: string, saveAsDefault = false, float = false) {
  lastPomodoroEdge = Date.now();
  update((s) => {
    s.pomodoro = { work, rest, rounds, startedAt: Date.now(), label, float };
    if (saveAsDefault) s.settings.pomodoro = { work, rest, rounds };
  });
  reschedule();
}

/** A timer started (or paused, resumed, stopped) on another device arrived: ring only edges from now on, never the
 *  ones that already passed on the other device. */
export function adoptRemoteTimer() {
  lastPomodoroEdge = Date.now();
  reschedule();
}

export function stopPomodoro() {
  update((s) => void (s.pomodoro = null));
  reschedule();
}

export function osNotify(title: string, body: string, onClick: () => void) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: true }); // Classmate plays its own chime
  n.on('click', onClick);
  n.show();
}
