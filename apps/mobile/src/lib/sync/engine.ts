// Tasks + timer sync between the Mac, the iPhone and the web, one engine for all three apps. PURE MODULE: no React
// Native, Node, Electron or DOM imports (tested in src/lib/__tests__/sync.test.ts; the desktop and the web import it
// by relative path). The server side is supabase/migrations/*_classmate_sync.sql + functions/api (GET/POST /me/sync).
//
// How it stays correct without touching every screen that edits tasks:
//  * The engine diffs. It remembers a fingerprint of every task (and the timer) as last agreed with the server. A
//    task whose fingerprint changed was edited here; a remembered task that's gone was deleted here; anything new
//    was added here. So adding, ticking, editing and deleting anywhere in an app just works.
//  * Push first, then pull "everything since #cursor". A local edit made since the last sync always reaches the server
//    (stamped now) before remote changes are applied, so nothing typed here is lost to an older copy.
//  * Last write wins per task, by time. The server clamps future clocks, so a wrong clock can't win forever.
//  * After any write the server sends an empty ping (realtime.ts); the app calls sync() again. A slow poll and app
//    focus catch anything a dropped ping missed.

export type Source = 'you' | 'classmate' | 'auto' | 'classroom';
/** The shape every app maps its own task to and from. Times are epoch ms. */
export type WireTask = {
  id: string;
  title: string;
  at: number | null;
  dayOnly: boolean;
  done: boolean;
  doneAt: number | null;
  source: Source;
  /** Google Classroom `${courseId}/${courseWorkId}`, so two Macs don't import the same assignment twice. */
  ref: string | null;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;
};
/** The running timer: a Pomodoro, or a plain countdown (rounds 1, rest 0). null = no timer. */
export type WireTimer = { work: number; rest: number; rounds: number; startedAt: number; pausedAt: number | null; label: string | null };

/** What a device keeps between launches. Start with emptyMeta(). */
export type SyncMeta = {
  /** The server's sequence number this device has seen everything up to. */
  cursor: number;
  /** Task id → fingerprint as last agreed with the server. */
  known: Record<string, string>;
  /** Fingerprint of the timer as last agreed ('' = never synced). */
  timer: string;
  /** The secret Realtime channel for this account's pings. */
  channel: string | null;
};
export const emptyMeta = (): SyncMeta => ({ cursor: 0, known: {}, timer: '', channel: null });

export type PullResult = { seq: number; more?: boolean; reset?: boolean; channel?: string; tasks: WireTask[]; timer: { data: WireTimer | null; updatedAt: number } | null };
export type Transport = {
  pull(since: number): Promise<PullResult>;
  push(body: { tasks?: WireTask[]; timer?: { data: WireTimer | null; updatedAt: number } }): Promise<{ seq: number | null; applied: number }>;
};

/** An app's side: read what it has now, and apply what came from the server. */
export type Local = {
  tasks(): WireTask[];
  timer(): WireTimer | null;
  meta(): SyncMeta;
  /** Apply in one step: upsert these tasks (merging onto any local-only fields), remove these ids, set the timer if
   *  given (undefined = leave it), and save the new meta. */
  apply(change: { upsert: WireTask[]; remove: string[]; timer?: WireTimer | null; meta: SyncMeta }): void;
};

const BATCH = 100; // the server takes 64 KB a request; 100 tasks of 300 characters fit

/** What decides "changed": every synced field except the times we stamp. */
export function taskPrint(t: WireTask): string {
  return JSON.stringify([t.title, t.at ?? null, !!t.dayOnly, !!t.done, t.doneAt ?? null, t.source, t.ref ?? null]);
}
export function timerPrint(t: WireTimer | null): string {
  return t ? JSON.stringify([t.work, t.rest, t.rounds, t.startedAt, t.pausedAt ?? null, t.label ?? null]) : 'none';
}

/** The local edits to send: changed or new tasks, deleted ones (as tombstones), and the timer if it changed. */
export function outgoing(tasks: WireTask[], timer: WireTimer | null, meta: SyncMeta, now: number): { tasks: WireTask[]; timer?: { data: WireTimer | null; updatedAt: number } } {
  const out: WireTask[] = [];
  const here = new Set<string>();
  for (const t of tasks) {
    here.add(t.id);
    if (meta.known[t.id] !== taskPrint(t)) out.push({ ...t, deleted: false, updatedAt: Math.max(now, t.updatedAt || 0) });
  }
  for (const id of Object.keys(meta.known)) {
    if (!here.has(id)) out.push({ id, title: '', at: null, dayOnly: false, done: false, doneAt: null, source: 'you', ref: null, createdAt: now, updatedAt: now, deleted: true });
  }
  // A device that has never synced the timer doesn't push "no timer" over one that's running somewhere else.
  const tp = timerPrint(timer);
  const sendTimer = meta.timer ? tp !== meta.timer : timer !== null;
  return { tasks: out, ...(sendTimer ? { timer: { data: timer, updatedAt: now } } : {}) };
}

/** Fold a pull into the device. Returns what to apply. A `reset` pull replaces what this device thinks it synced.
 *  A local edit not yet sent (made while this sync was in flight) is never overwritten: it goes out next and wins. */
export function incoming(pull: PullResult, local: { tasks: WireTask[]; timer: WireTimer | null }, meta: SyncMeta): { upsert: WireTask[]; remove: string[]; timer?: WireTimer | null; meta: SyncMeta } {
  const known = pull.reset ? {} : { ...meta.known };
  const byId = new Map(local.tasks.map((t) => [t.id, t]));
  const unsent = (l: WireTask | undefined) => !!l && meta.known[l.id] !== undefined && meta.known[l.id] !== taskPrint(l);
  const upsert: WireTask[] = [];
  const remove: string[] = [];
  for (const r of pull.tasks) {
    const l = byId.get(r.id);
    if (unsent(l)) continue; // keep known as it was, so the local edit is still "changed" and is pushed next
    if (r.deleted) {
      delete known[r.id];
      if (l) remove.push(r.id);
      continue;
    }
    known[r.id] = taskPrint(r);
    if (!l || taskPrint(l) !== taskPrint(r)) upsert.push(r);
  }
  let timer: WireTimer | null | undefined;
  let timerKnown = meta.timer;
  const timerUnsent = meta.timer !== '' && timerPrint(local.timer) !== meta.timer;
  if (pull.timer && !timerUnsent) {
    timerKnown = timerPrint(pull.timer.data);
    if (timerPrint(local.timer) !== timerKnown) timer = pull.timer.data;
  }
  return { upsert, remove, ...(timer !== undefined ? { timer } : {}), meta: { cursor: pull.seq, known, timer: timerKnown, channel: pull.channel ?? meta.channel } };
}

export type SyncStatus = { state: 'idle' | 'syncing' | 'offline' | 'error'; lastSyncedAt: number | null; error?: string };

/**
 * One device's sync loop. sync() is safe to call any time, from anywhere (a ping, a timer, app focus, an edit):
 * calls overlap into one run plus at most one follow-up, so a burst of edits costs two round trips, not twenty.
 */
export class SyncEngine {
  private running: Promise<void> | null = null;
  private again = false;
  status: SyncStatus = { state: 'idle', lastSyncedAt: null };

  private transport: Transport;
  private local: Local;
  private opts: { now?: () => number; onStatus?: (s: SyncStatus) => void };
  constructor(transport: Transport, local: Local, opts: { now?: () => number; onStatus?: (s: SyncStatus) => void } = {}) {
    this.transport = transport;
    this.local = local;
    this.opts = opts;
  }

  private set(s: Partial<SyncStatus>) {
    this.status = { ...this.status, ...s };
    this.opts.onStatus?.(this.status);
  }

  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.once();
      } while (this.again);
    })().finally(() => (this.running = null));
    return this.running;
  }

  private async once(): Promise<void> {
    const now = this.opts.now ?? Date.now;
    this.set({ state: 'syncing' });
    try {
      // 1) Push what changed here, in batches. Each accepted batch is remembered at once, so a failure halfway
      //    through doesn't resend what already went.
      const out = outgoing(this.local.tasks(), this.local.timer(), this.local.meta(), now());
      for (let i = 0; i < Math.max(out.tasks.length, out.timer ? 1 : 0); i += BATCH) {
        const tasks = out.tasks.slice(i, i + BATCH);
        await this.transport.push({ tasks, ...(i === 0 && out.timer ? { timer: out.timer } : {}) });
        const m = this.local.meta();
        const known = { ...m.known };
        for (const t of tasks) {
          if (t.deleted) delete known[t.id];
          else known[t.id] = taskPrint(t);
        }
        this.local.apply({ upsert: [], remove: [], meta: { ...m, known, timer: i === 0 && out.timer ? timerPrint(out.timer.data) : m.timer } });
      }
      // 2) Pull everything since the cursor (our own pushes come back too; they match, so nothing changes).
      // On a `reset` (the server lost track of this device) what's here and not on the server is pushed again on the
      // next run rather than deleted: incoming() forgets what it knew, so those tasks look new.
      const pull = await this.transport.pull(this.local.meta().cursor);
      // More than one page waiting (a device away through lots of changes): `seq` is where this page stopped, so go again.
      if (pull.reset || pull.more) this.again = true;
      const change = incoming(pull, { tasks: this.local.tasks(), timer: this.local.timer() }, this.local.meta());
      this.local.apply(change);
      this.set({ state: 'idle', lastSyncedAt: now(), error: undefined });
    } catch (e) {
      const msg = (e as Error)?.message ?? String(e);
      this.set({ state: /offline|network|fetch|timed? ?out|abort/i.test(msg) ? 'offline' : 'error', error: msg });
      throw e;
    }
  }
}

/** Retry delay after failures in a row: 2 s, 4 s, 8 s … capped at 5 minutes, with jitter so devices don't stampede. */
export function backoff(failures: number, rand = Math.random): number {
  const base = Math.min(300_000, 2000 * 2 ** Math.max(0, failures - 1));
  return Math.round(base * (0.8 + rand() * 0.4));
}
