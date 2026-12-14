// Tasks + the running timer, the same on this computer, the iPhone and the web (signed in to the same account).
// The engine is shared with the other apps (apps/mobile/src/lib/sync/engine.ts); this file only maps the desktop's
// Task / PomodoroState to the wire shape and back, and decides when to sync:
//  * a ping from the server (realtime.ts: something changed on another device) → within a second;
//  * a task or the timer changed here → after 0.8 s (a burst of edits is one round trip);
//  * every 5 minutes, and when the app wakes from sleep, in case a ping was missed.
// Signed out: nothing is sent and nothing is kept for sync. Signing in merges: what's here and what's on the account
// both end up on every device.
import { createHash } from 'node:crypto';
import { powerMonitor } from 'electron';
import { emptyMeta, outgoing, SyncEngine, type Local, type PullResult, type SyncMeta, type WireTask, type WireTimer } from '../../../mobile/src/lib/sync/engine.ts';
import { listenForChanges, type Pinger, type WSCtor } from '../../../mobile/src/lib/sync/realtime.ts';
import type { PomodoroState, Task } from '../shared/types.ts';
import { calendarFieldsChanged } from '../shared/taskSync.ts';
import { getState, onChange, update } from './store.ts';

type Api = (method: string, path: string, body?: unknown) => Promise<{ status: number; body: Record<string, any> }>;

const CLASSROOM_REF = /^[0-9]{1,24}\/[0-9]{1,24}$/;
export function taskToWire(t: Task): WireTask {
  return {
    id: t.id,
    title: t.title,
    at: t.at ?? null,
    dayOnly: !!t.dayOnly,
    done: !!t.done,
    doneAt: t.doneAt ?? null,
    source: t.source,
    ref: t.classroomKey && CLASSROOM_REF.test(t.classroomKey) ? t.classroomKey : null,
    createdAt: t.createdAt,
    updatedAt: 0,
    deleted: false,
  };
}
export const timerToWire = (p: PomodoroState | null): WireTimer | null =>
  p ? { work: p.work, rest: p.rest, rounds: p.rounds, startedAt: p.startedAt, pausedAt: p.pausedAt ?? null, label: p.label ?? null } : null;

/** A task from another device onto this one: synced fields replaced, this computer's own fields (Calendar link,
 *  Classroom state, "already reminded") kept. */
export function wireOntoTask(w: WireTask, local: Task | undefined, now: number): Task {
  const base: Task = local ?? { id: w.id, title: w.title, at: null, done: false, createdAt: w.createdAt, source: w.source };
  const next: Task = { ...base, title: w.title, at: w.at, dayOnly: w.dayOnly || undefined, done: w.done, doneAt: w.doneAt ?? undefined, source: w.source };
  if (w.ref) next.classroomKey = w.ref;
  // A new due time rings again here; one that's already past never rings on arrival (it rang on the device it was
  // added on, or it's an old task).
  if (!local || local.at !== w.at) next.remindedAt = w.at !== null && w.at <= now ? now : undefined;
  return next;
}

let engine: SyncEngine | null = null;
let pinger: Pinger | null = null;
let pingKey = '';
let checkTimer: NodeJS.Timeout | null = null;
let failures = 0;
let retryTimer: NodeJS.Timeout | null = null;
let onTimerApplied: (() => void) | null = null;
/** Told which tasks another device changed or removed, after they're applied here (main/index.ts wires it to the
 *  Google Calendar sync, so an edit on the iPhone moves the event on this computer's calendar too). */
let onRemoteTasks: ((changed: string[], removed: { id: string; eventId?: string }[]) => void) | null = null;
export const setRemoteTaskHook = (fn: typeof onRemoteTasks) => void (onRemoteTasks = fn);

const local: Local = {
  tasks: () => getState().tasks.map(taskToWire),
  timer: () => timerToWire(getState().pomodoro),
  meta: () => getState().syncMeta ?? emptyMeta(),
  apply: (c) => {
    const changed: string[] = [];
    const removed: { id: string; eventId?: string }[] = [];
    update((s) => {
      const now = Date.now();
      if (c.upsert.length || c.remove.length) {
        const byId = new Map(s.tasks.map((t) => [t.id, t]));
        for (const w of c.upsert) {
          const before = byId.get(w.id);
          const next = wireOntoTask(w, before, now);
          if (calendarFieldsChanged(before, next)) changed.push(w.id);
          byId.set(w.id, next);
        }
        for (const id of c.remove) {
          const gone = byId.get(id);
          if (gone) removed.push({ id, eventId: gone.calendarEventId });
          byId.delete(id);
        }
        s.tasks = [...byId.values()];
      }
      if (c.timer !== undefined) {
        const prev = s.pomodoro;
        s.pomodoro = c.timer ? { ...c.timer, pausedAt: c.timer.pausedAt ?? undefined, label: c.timer.label ?? undefined, float: prev?.float ?? s.settings.pomodoroFloat === 'float' } : null;
        queueMicrotask(() => onTimerApplied?.());
      }
      s.syncMeta = c.meta;
    });
    if (changed.length || removed.length) queueMicrotask(() => onRemoteTasks?.(changed, removed));
  },
};

function schedule(ms: number) {
  if (checkTimer) return;
  checkTimer = setTimeout(() => {
    checkTimer = null;
    void run();
  }, ms);
}

async function run() {
  if (!engine) return;
  try {
    await engine.sync();
    failures = 0;
    listen();
  } catch {
    failures++;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => ((retryTimer = null), void run()), Math.min(300_000, 2000 * 2 ** Math.min(failures, 8)));
  }
}

let realtimeConfig: { url: string; key: string } | null = null;
function listen() {
  const ch = getState().syncMeta?.channel;
  const WS = (globalThis as { WebSocket?: WSCtor }).WebSocket;
  if (!ch || !realtimeConfig || !WS) return; // no live pings: the 5-minute check still keeps it in step
  const key = `${realtimeConfig.url}|${ch}`;
  if (pinger && pingKey === key) return;
  pinger?.stop();
  pingKey = key;
  pinger = listenForChanges({ ...realtimeConfig, channel: ch, WebSocket: WS, onPing: () => schedule(150) });
}

/** Start syncing for the signed-in account. Called on launch (if signed in) and right after signing in. */
export function startSync(api: Api, opts: { realtime: { url: string; key: string } | null; timerApplied: () => void }) {
  realtimeConfig = opts.realtime;
  onTimerApplied = opts.timerApplied;
  engine = new SyncEngine(
    {
      pull: async (since) => {
        const r = await api('GET', `/me/sync?since=${since}`);
        if (r.status !== 200) throw new Error(`sync pull ${r.status}`);
        return r.body as PullResult;
      },
      push: async (b) => {
        const r = await api('POST', '/me/sync', b);
        if (r.status !== 200) throw new Error(`sync push ${r.status}`);
        return r.body as { seq: number | null; applied: number };
      },
    },
    local,
  );
  void run();
}

/** Signed out (or the account was deleted): stop, and forget what was synced. Tasks stay on this computer. */
export function stopSync() {
  engine = null;
  pinger?.stop();
  pinger = null;
  pingKey = '';
  if (getState().syncMeta) update((s) => void (s.syncMeta = undefined));
}

let wired = false;
/** Watch for local edits and the clock. Once per app run. */
export function watchForSync() {
  if (wired) return;
  wired = true;
  let pending: NodeJS.Timeout | null = null;
  onChange(() => {
    if (!engine || pending) return;
    // Look 0.8 s after the first change of a burst: a full diff of a few hundred tasks costs well under a millisecond.
    pending = setTimeout(() => {
      pending = null;
      const out = outgoing(local.tasks(), local.timer(), local.meta(), Date.now());
      if (out.tasks.length || out.timer) void run();
    }, 800);
  });
  setInterval(() => void run(), 5 * 60_000);
  powerMonitor.on('resume', () => schedule(1500));
}

/** The same Pomodoro block finished on two devices counts once: its id comes from the timer and the block's end. */
export function focusId(startedAt: number, endAt: number): string {
  const h = createHash('sha256').update(`classmate-focus:${startedAt}:${Math.round(endAt / 1000)}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export type { SyncMeta };
