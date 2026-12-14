'use client';
// Tasks + the timer on the web, and their sync with the account (the same engine as the Mac and the iPhone:
// apps/mobile/src/lib/sync/engine.ts, copied in at build time by scripts/copy-shared.mjs).
//
// Signed out: everything stays in this browser's storage. Signed in: the same tasks and timer as every other device,
// pushed 0.8 s after an edit, pulled the moment another device pings (realtime.ts), when the tab comes back, and every
// minute while it's open. Signing out (or being signed out from another device) clears them from this browser, so a
// school or library computer doesn't keep someone's list for the next person. They stay on the account.
import { useSyncExternalStore } from 'react';
import { emptyMeta, SyncEngine, backoff, type Local, type PullResult, type Source, type SyncMeta, type WireTask, type WireTimer } from '@/lib/shared/engine';
import { listenForChanges, type Pinger, type WSCtor } from '@/lib/shared/realtime';

export type Task = {
  id: string;
  title: string;
  done: boolean;
  /** Due time (epoch ms). With dayOnly, only the day counts (stored at 8:00 local, like the apps). */
  at: number | null;
  dayOnly: boolean;
  createdAt: number;
  doneAt?: number;
  source: Source;
  ref: string | null;
};
export type Timer = {
  work: number;
  rest: number;
  rounds: number;
  startedAt: number;
  pausedAt?: number;
  label?: string | null;
  /** Work blocks already counted toward focus time (this browser only). */
  counted?: number;
};
type State = { tasks: Task[]; timer: Timer | null; meta: SyncMeta };

const K = { tasks: 'classmate.tasks.v1', timer: 'classmate.timer.v1', meta: 'classmate.syncMeta.v1' };
const DAY_ONLY_HOUR = 8;
const MIN = 60_000;

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full or blocked: this visit still works */
  }
}

/** "2026-12-18" → 8:00 that day, local time. */
export const dayToAt = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, DAY_ONLY_HOUR).getTime();
};
const ID = /^[A-Za-z0-9_-]{6,64}$/;
/** Tasks saved before sync had `due: "YYYY-MM-DD"`; bring them (and anything malformed) into today's shape. */
function upgrade(raw: unknown): Task[] {
  if (!Array.isArray(raw)) return [];
  const out: Task[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    if (!r || typeof r.id !== 'string' || !ID.test(r.id) || typeof r.title !== 'string') continue;
    const legacyDue = typeof r.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.due) ? r.due : null;
    out.push({
      id: r.id,
      title: r.title.slice(0, 300),
      done: !!r.done,
      at: typeof r.at === 'number' ? r.at : legacyDue ? dayToAt(legacyDue) : null,
      dayOnly: typeof r.at === 'number' ? !!r.dayOnly : !!legacyDue,
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
      ...(typeof r.doneAt === 'number' ? { doneAt: r.doneAt } : {}),
      source: (['you', 'classmate', 'auto', 'classroom'] as const).includes(r.source as Source) ? (r.source as Source) : 'you',
      ref: typeof r.ref === 'string' ? r.ref : null,
    });
  }
  return out;
}
const loadState = (): State => ({ tasks: upgrade(read(K.tasks, [])), timer: read<Timer | null>(K.timer, null), meta: read<SyncMeta>(K.meta, emptyMeta()) });

let state: State = typeof window === 'undefined' ? { tasks: [], timer: null, meta: emptyMeta() } : loadState();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function set(next: Partial<State>, opts: { kick?: boolean } = {}) {
  state = { ...state, ...next };
  if (next.tasks) write(K.tasks, state.tasks);
  if ('timer' in next) write(K.timer, state.timer);
  if (next.meta) write(K.meta, state.meta);
  emit();
  if (opts.kick !== false) kick();
}

if (typeof window !== 'undefined') {
  // Another tab changed them: show the same thing here.
  window.addEventListener('storage', (e) => {
    if (e.key === K.tasks || e.key === K.timer || e.key === K.meta) {
      state = loadState();
      emit();
    }
  });
}

export function useStudy(): State {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => state,
    () => state,
  );
}
export const setTasks = (fn: (t: Task[]) => Task[]) => set({ tasks: fn(state.tasks) });
/** Timer edits that other devices should see (start, pause, resume, stop). */
export const setTimer = (t: Timer | null) => set({ timer: t });
/** Only this browser's bookkeeping (counted blocks): no sync. */
export const markCounted = (counted: number) => state.timer && set({ timer: { ...state.timer, counted } }, { kick: false });

// ---------- wire mapping ----------
const toWire = (t: Task): WireTask => ({ id: t.id, title: t.title, at: t.at, dayOnly: t.dayOnly, done: t.done, doneAt: t.doneAt ?? null, source: t.source, ref: t.ref, createdAt: t.createdAt, updatedAt: 0, deleted: false });
const timerToWire = (t: Timer | null): WireTimer | null => (t ? { work: t.work, rest: t.rest, rounds: t.rounds, startedAt: t.startedAt, pausedAt: t.pausedAt ?? null, label: t.label ?? null } : null);

/** How many work blocks have finished by `now` (the same edges as the Mac's scheduler). */
export function workDone(p: { work: number; rest: number; rounds: number; startedAt: number; pausedAt?: number | null }, now: number): number {
  let n = 0;
  for (let round = 1; round <= p.rounds; round++) if (p.startedAt + ((round - 1) * (p.work + p.rest) + p.work) * MIN <= (p.pausedAt ?? now)) n++;
  return n;
}

const local: Local = {
  tasks: () => state.tasks.map(toWire),
  timer: () => timerToWire(state.timer),
  meta: () => state.meta,
  apply: (c) => {
    const next: Partial<State> = { meta: c.meta };
    if (c.upsert.length || c.remove.length) {
      const byId = new Map(state.tasks.map((t) => [t.id, t]));
      for (const w of c.upsert) byId.set(w.id, { id: w.id, title: w.title, done: w.done, at: w.at, dayOnly: w.dayOnly, createdAt: w.createdAt, ...(w.doneAt ? { doneAt: w.doneAt } : {}), source: w.source, ref: w.ref });
      for (const id of c.remove) byId.delete(id);
      next.tasks = [...byId.values()];
    }
    if (c.timer !== undefined) {
      // A timer from another device: blocks it already finished were counted there.
      next.timer = c.timer ? { ...c.timer, pausedAt: c.timer.pausedAt ?? undefined, counted: workDone(c.timer, Date.now()) } : null;
    }
    set(next, { kick: false });
  },
};

// ---------- the sync loop ----------
type Call = (method: string, path: string, body?: unknown) => Promise<Record<string, unknown>>;
let engine: SyncEngine | null = null;
let pinger: Pinger | null = null;
let pingChannel = '';
let realtime: { url: string; key: string } | null = null;
let debounce: number | null = null;
let poll: number | null = null;
let retry: number | null = null;
let failures = 0;
let detach: (() => void) | null = null;

function kick(ms = 800) {
  if (!engine || debounce) return;
  debounce = window.setTimeout(() => {
    debounce = null;
    void run();
  }, ms);
}
async function run() {
  const e = engine;
  if (!e) return;
  try {
    await e.sync();
    failures = 0;
    listen();
  } catch (err) {
    if ((err as { status?: number }).status === 401) return; // onSignedOut already cleared everything
    if (!engine || retry) return;
    failures++;
    retry = window.setTimeout(() => ((retry = null), void run()), backoff(failures));
  }
}
function listen() {
  const ch = state.meta.channel;
  if (!realtime || !ch || (pinger && pingChannel === ch)) return;
  pinger?.stop();
  pingChannel = ch;
  pinger = listenForChanges({ url: realtime.url, key: realtime.key, channel: ch, WebSocket: window.WebSocket as unknown as WSCtor, onPing: () => kick(150) });
}

/** Start syncing (signed in). `call` is the page's /api/account client; it throws with `.status` on HTTP errors. */
export function startSync(call: Call, onSignedOut: () => void) {
  if (engine) return;
  const guard = async <T,>(p: Promise<T>): Promise<T> => {
    try {
      return await p;
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        stopSync({ clear: true });
        onSignedOut();
      }
      throw e;
    }
  };
  engine = new SyncEngine(
    {
      pull: (since) => guard(call('GET', `me/sync?since=${since}`)) as Promise<PullResult>,
      push: (body) => guard(call('POST', 'me/sync', body)) as Promise<{ seq: number | null; applied: number }>,
    },
    local,
  );
  void call('GET', 'config')
    .then((c) => {
      const r = c.realtime as { url?: unknown; key?: unknown } | null;
      if (r && typeof r.url === 'string' && /^wss:\/\/[^\s/]+\.supabase\.co\//.test(r.url) && typeof r.key === 'string') {
        realtime = { url: r.url, key: r.key };
        listen();
      }
    })
    .catch(() => {});
  const again = () => document.visibilityState === 'visible' && kick(100);
  document.addEventListener('visibilitychange', again);
  window.addEventListener('online', again);
  poll = window.setInterval(again, 60_000);
  detach = () => {
    document.removeEventListener('visibilitychange', again);
    window.removeEventListener('online', again);
  };
  void run();
}

/** Stop syncing. `clear` also removes the account's tasks and timer from this browser (sign out). */
export function stopSync(opts: { clear?: boolean } = {}) {
  engine = null;
  pinger?.stop();
  pinger = null;
  pingChannel = '';
  for (const t of [debounce, retry]) if (t) window.clearTimeout(t);
  if (poll) window.clearInterval(poll);
  debounce = retry = poll = null;
  detach?.();
  detach = null;
  if (opts.clear) set({ tasks: [], timer: null, meta: emptyMeta() }, { kick: false });
}

/** The same id the Mac gives a finished focus block, so the account counts a synced block once, not per device. */
export async function focusId(startedAt: number, endAt: number): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`classmate-focus:${startedAt}:${Math.round(endAt / 1000)}`)));
  const h = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
