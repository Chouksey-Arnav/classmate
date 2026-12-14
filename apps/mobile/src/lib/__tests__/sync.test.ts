/// <reference types="node" />
// The sync engine, with two (or three) devices talking to an in-memory server that follows the same rules as
// supabase/migrations/*_classmate_sync.sql (seq per account, last write wins by time, clamped clocks, tombstones).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyMeta, incoming, outgoing, SyncEngine, taskPrint, type Local, type PullResult, type SyncMeta, type Transport, type WireTask, type WireTimer } from '../sync/engine.ts';

class Server {
  seq = 0;
  tasks = new Map<string, WireTask & { seq: number }>();
  timer: { data: WireTimer | null; updatedAt: number; seq: number } | null = null;
  clock = 1_000_000;
  pings = 0;
  transport(): Transport {
    return {
      pull: async (since) => ({
        seq: this.seq,
        channel: 'abc',
        tasks: [...this.tasks.values()].filter((t) => t.seq > since && (since > 0 || !t.deleted)).sort((a, b) => a.seq - b.seq).map(({ seq: _s, ...t }) => t),
        timer: this.timer && (since === 0 || this.timer.seq > since) ? { data: this.timer.data, updatedAt: this.timer.updatedAt } : null,
      }),
      push: async (b) => {
        let n = 0;
        for (const t of b.tasks ?? []) {
          const ts = Math.min(t.updatedAt, this.clock);
          const cur = this.tasks.get(t.id);
          if (cur && cur.updatedAt >= ts) continue;
          this.tasks.set(t.id, { ...t, title: t.deleted ? '' : t.title, updatedAt: ts, seq: ++this.seq });
          n++;
        }
        if (b.timer) {
          const ts = Math.min(b.timer.updatedAt, this.clock);
          if (!this.timer || this.timer.updatedAt < ts) (this.timer = { data: b.timer.data, updatedAt: ts, seq: ++this.seq }), n++;
        }
        if (n) this.pings++;
        return { seq: this.seq, applied: n };
      },
    };
  }
}

/** A device: its own task list (with a local-only field, like the Mac's reminder time) and its own clock. */
class Device implements Local {
  list: (WireTask & { localOnly?: string })[] = [];
  t: WireTimer | null = null;
  m: SyncMeta = emptyMeta();
  engine: SyncEngine;
  server: Server;
  constructor(server: Server, clockSkew = 0) {
    this.server = server;
    this.engine = new SyncEngine(server.transport(), this, { now: () => server.clock + clockSkew });
  }
  tasks() {
    return this.list.map(({ localOnly: _l, ...t }) => t);
  }
  timer() {
    return this.t;
  }
  meta() {
    return this.m;
  }
  apply(c: { upsert: WireTask[]; remove: string[]; timer?: WireTimer | null; meta: SyncMeta }) {
    for (const u of c.upsert) {
      const i = this.list.findIndex((x) => x.id === u.id);
      if (i >= 0) this.list[i] = { ...this.list[i], ...u };
      else this.list.push({ ...u });
    }
    this.list = this.list.filter((x) => !c.remove.includes(x.id));
    if (c.timer !== undefined) this.t = c.timer;
    this.m = c.meta;
  }
  add(id: string, title: string) {
    this.list.push({ id, title, at: null, dayOnly: false, done: false, doneAt: null, source: 'you', ref: null, createdAt: this.server.clock, updatedAt: 0, deleted: false });
  }
  titles() {
    return this.list.map((t) => `${t.title}${t.done ? ' ✓' : ''}`).sort();
  }
}

const tick = (s: Server, ms = 1000) => (s.clock += ms);

test('sync: a task added on the Mac shows on the phone and the web; edits and deletes follow', async () => {
  const s = new Server();
  const mac = new Device(s), phone = new Device(s), web = new Device(s);
  mac.add('task000001', 'Finish bio essay');
  await mac.engine.sync();
  await phone.engine.sync();
  await web.engine.sync();
  assert.deepEqual(phone.titles(), ['Finish bio essay']);
  assert.deepEqual(web.titles(), ['Finish bio essay']);

  tick(s);
  phone.list[0].done = true; // ticked off on the phone
  await phone.engine.sync();
  await mac.engine.sync();
  assert.deepEqual(mac.titles(), ['Finish bio essay ✓']);

  tick(s);
  web.list = []; // deleted on the web
  await web.engine.sync();
  await mac.engine.sync();
  await phone.engine.sync();
  assert.deepEqual(mac.titles(), []);
  assert.deepEqual(phone.titles(), []);
  assert.equal(s.tasks.get('task000001')!.title, '', 'a tombstone keeps no words');
});

test('sync: nothing changed → nothing sent; a second sync is a no-op', async () => {
  const s = new Server();
  const mac = new Device(s);
  mac.add('task000001', 'Read chapter 4');
  await mac.engine.sync();
  const seq = s.seq;
  await mac.engine.sync();
  assert.equal(s.seq, seq);
  assert.deepEqual(outgoing(mac.tasks(), mac.timer(), mac.meta(), s.clock), { tasks: [] });
});

test('sync: local-only fields survive a remote edit (the Mac keeps its reminder state)', async () => {
  const s = new Server();
  const mac = new Device(s), phone = new Device(s);
  mac.add('task000001', 'Lab report');
  mac.list[0].localOnly = 'reminded';
  await mac.engine.sync();
  await phone.engine.sync();
  tick(s);
  phone.list[0].title = 'Lab report (final)';
  await phone.engine.sync();
  await mac.engine.sync();
  assert.equal(mac.list[0].title, 'Lab report (final)');
  assert.equal(mac.list[0].localOnly, 'reminded');
});

test('sync: the later edit wins; a clock years ahead can’t win forever', async () => {
  const s = new Server();
  const mac = new Device(s), phone = new Device(s, 10 * 365 * 86400000); // the phone's clock is a decade ahead
  mac.add('task000001', 'Essay');
  await mac.engine.sync();
  await phone.engine.sync();
  tick(s);
  phone.list[0].title = 'Essay (phone)';
  await phone.engine.sync();
  tick(s);
  mac.list.find((t) => t.id === 'task000001')!.title = 'Essay (mac, later)';
  await mac.engine.sync();
  await phone.engine.sync();
  assert.equal(phone.list[0].title, 'Essay (mac, later)');
});

test('sync: an edit made while a sync is in flight is not overwritten by the pull', async () => {
  const s = new Server();
  const mac = new Device(s), phone = new Device(s);
  mac.add('task000001', 'Math HW');
  await mac.engine.sync();
  await phone.engine.sync();
  tick(s);
  phone.list[0].title = 'Math HW p. 40'; // the phone changes it on the server
  await phone.engine.sync();
  // The Mac edits after its push went out but before the pull lands.
  const pull = s.transport().pull;
  const t = mac.engine as unknown as { transport: Transport };
  t.transport = { ...s.transport(), pull: async (since) => ((mac.list[0].title = 'Math HW (mac)'), pull(since)) };
  tick(s);
  await mac.engine.sync();
  assert.equal(mac.list[0].title, 'Math HW (mac)', 'the in-flight edit stays');
  t.transport = s.transport();
  tick(s);
  await mac.engine.sync();
  await phone.engine.sync();
  assert.equal(phone.list[0].title, 'Math HW (mac)', 'and wins on the next sync');
});

test('sync: the timer started on the Mac runs on the phone; pause and stop follow', async () => {
  const s = new Server();
  const mac = new Device(s), phone = new Device(s);
  await mac.engine.sync();
  await phone.engine.sync();
  mac.t = { work: 25, rest: 5, rounds: 4, startedAt: s.clock, pausedAt: null, label: 'Bio' };
  tick(s);
  await mac.engine.sync();
  await phone.engine.sync();
  assert.deepEqual(phone.t, mac.t);
  tick(s);
  phone.t = { ...phone.t!, pausedAt: s.clock };
  await phone.engine.sync();
  await mac.engine.sync();
  assert.equal(mac.t!.pausedAt, s.clock);
  tick(s);
  mac.t = null;
  await mac.engine.sync();
  await phone.engine.sync();
  assert.equal(phone.t, null);
});

test('sync: a new device never stops a timer running elsewhere just by signing in', async () => {
  const s = new Server();
  const mac = new Device(s);
  mac.t = { work: 10, rest: 0, rounds: 1, startedAt: s.clock, pausedAt: null, label: 'Timer' };
  await mac.engine.sync();
  const web = new Device(s); // no timer here, never synced
  tick(s);
  await web.engine.sync();
  assert.equal(web.t?.work, 10);
  assert.equal(s.timer!.data?.work, 10);
});

test('sync: tasks the server never had (a reset) are sent again, not deleted', async () => {
  const s = new Server();
  const mac = new Device(s);
  mac.add('task000001', 'Kept');
  await mac.engine.sync();
  const fresh = new Server(); // the server was restored from an old backup
  fresh.clock = s.clock;
  (mac.engine as unknown as { transport: Transport }).transport = { ...fresh.transport(), pull: async (since) => ({ ...(await fresh.transport().pull(since)), reset: since > fresh.seq }) as PullResult };
  mac.m = { ...mac.m, cursor: 999 };
  await mac.engine.sync();
  assert.deepEqual(mac.titles(), ['Kept']);
  assert.equal(fresh.tasks.get('task000001')?.title, 'Kept');
});

test('sync: a device that missed many changes pulls page after page in one sync, skipping none', async () => {
  const s = new Server();
  const mac = new Device(s);
  const phone = new Device(s);
  await phone.engine.sync();
  for (let i = 0; i < 25; i++) mac.add(`task${String(i).padStart(6, '0')}`, `Task ${i}`);
  await mac.engine.sync();
  // The server's rule (cm_sync_pull): a full page reports the seq of its last row and more = true.
  const tr = s.transport();
  let pulls = 0;
  (phone.engine as unknown as { transport: Transport }).transport = {
    ...tr,
    pull: async (since) => {
      pulls++;
      const all = await tr.pull(since);
      if (all.tasks.length <= 10) return { ...all, more: false };
      const page = all.tasks.slice(0, 10);
      return { ...all, tasks: page, more: true, seq: s.tasks.get(page.at(-1)!.id)!.seq } as PullResult;
    },
  };
  await phone.engine.sync();
  assert.equal(phone.list.length, 25);
  assert.equal(pulls, 3);
  assert.equal(phone.m.cursor, s.seq);
});

test('sync: a big first sync goes up in batches the server accepts', async () => {
  const s = new Server();
  const mac = new Device(s);
  for (let i = 0; i < 250; i++) mac.add(`task${String(i).padStart(6, '0')}`, `Task ${i}`);
  let pushes = 0;
  const tr = s.transport();
  (mac.engine as unknown as { transport: Transport }).transport = { ...tr, push: async (b) => (pushes++, assert.ok((b.tasks?.length ?? 0) <= 100), tr.push(b)) };
  await mac.engine.sync();
  assert.equal(pushes, 3);
  assert.equal(s.tasks.size, 250);
});

test('sync: overlapping sync() calls collapse into one run plus one follow-up', async () => {
  const s = new Server();
  const mac = new Device(s);
  let pulls = 0;
  const tr = s.transport();
  (mac.engine as unknown as { transport: Transport }).transport = { ...tr, pull: async (n) => (pulls++, tr.pull(n)) };
  await Promise.all([mac.engine.sync(), mac.engine.sync(), mac.engine.sync(), mac.engine.sync()]);
  assert.equal(pulls, 2);
});

test('sync: incoming ignores what this device already has', () => {
  const t: WireTask = { id: 'task000001', title: 'A', at: null, dayOnly: false, done: false, doneAt: null, source: 'you', ref: null, createdAt: 1, updatedAt: 2, deleted: false };
  const meta = { ...emptyMeta(), known: { [t.id]: taskPrint(t) } };
  const r = incoming({ seq: 5, tasks: [t], timer: null }, { tasks: [t], timer: null }, meta);
  assert.deepEqual(r.upsert, []);
  assert.equal(r.meta.cursor, 5);
});
