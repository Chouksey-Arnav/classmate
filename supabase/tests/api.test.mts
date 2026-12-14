// End-to-end test of the account API (functions/api/app.ts) against the real migrations in a local Postgres.
// Run: ./run.sh (needs Postgres 15+ binaries on PATH or in /usr/lib/postgresql/*/bin, and Node 22+).
import pg from 'pg';
import assert from 'node:assert/strict';
import { handle } from '../functions/api/app.ts';
const c = new pg.Client({ host: process.env.PGHOST ?? '/var/tmp/cmpg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: 'cm' });
await c.connect();
await c.query('truncate public.accounts, public.otp_codes, public.signup_tickets, public.rate_events cascade');
await c.query('set role service_role');
const rpcNow = async (fn: string, args: Record<string, unknown> = {}) => {
  const keys = Object.keys(args);
  const vals = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
  const named = keys.map((k, i) => `${k} => $${i + 1}`).join(', ');
  try {
    if (fn === 'cm_auth') return { data: (await c.query(`select * from public.cm_auth(${named})`, vals)).rows, error: null };
    return { data: (await c.query(`select public.${fn}(${named}) as r`, vals)).rows[0].r, error: null };
  } catch (e) { return { data: null, error: { message: (e as Error).message } }; }
};
// Like supabase-js's db.rpc(): a thenable builder, not a Promise (no .catch / .finally). The live API returned 500 on
// every wrong code because app.ts called .catch on it.
const rpc = (fn: string, args: Record<string, unknown> = {}) =>
  ({ then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => rpcNow(fn, args).then(ok, bad) }) as unknown as ReturnType<typeof rpcNow>;
let inbox: { to: string; subject: string }[] = [];
const mail = { configured: true, send: async (to: string, m: { subject: string }) => (inbox.push({ to, subject: m.subject }), true) };
const logs: string[] = [];
const deps = { rpc, mail, log: (m: string) => logs.push(m) };
const call = async (method: string, path: string, body?: unknown, token?: string, ip = '9.9.9.9') => {
  const r = await handle(new Request(`https://x.supabase.co/functions/v1/api${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) } }), deps);
  return { status: r.status, body: await r.json().catch(() => null) };
};
const codeOf = () => inbox.at(-1)!.subject.slice(0, 6);
const age = () => c.query("reset role; update public.otp_codes set created_at = now() - interval '1 minute'; set role service_role");

let r = await call('POST', '/auth/start', { email: 'not an email' }); assert.equal(r.status, 400);
r = await call('POST', '/auth/start', { email: ' New.Student@School.org ' }); assert.equal(r.status, 200); assert.equal(inbox.at(-1)!.to, 'new.student@school.org');
r = await call('POST', '/auth/start', { email: 'new.student@school.org' }); assert.equal(r.status, 429); assert.equal(r.body.error, 'too_soon');
r = await call('POST', '/auth/verify', { email: 'new.student@school.org', code: '12345', platform: 'mac' }); assert.equal(r.body.error, 'wrong_code');
r = await call('POST', '/auth/verify', { email: 'new.student@school.org', code: codeOf(), platform: 'mac', version: '0.1.0' }); assert.ok(r.body.signupTicket, JSON.stringify(r.body));
const ticket = r.body.signupTicket;
r = await call('POST', '/auth/signup', { ticket, ageBand: '12', agree: true, platform: 'mac' }); assert.equal(r.body.error, 'bad_age');
r = await call('POST', '/auth/signup', { ticket, ageBand: '13-17', agree: false, platform: 'mac' }); assert.equal(r.body.error, 'must_agree');
r = await call('POST', '/auth/signup', { ticket, ageBand: '13-17', agree: true, platform: 'mac', version: '0.1.0' }); assert.equal(r.status, 200); assert.ok(r.body.token);
assert.equal(r.body.me.account.ageBand, '13-17');
const tok = r.body.token as string;
r = await call('GET', '/me', undefined, tok); assert.equal(r.status, 200);
r = await call('GET', '/me', undefined, tok.slice(0, -1) + (tok.endsWith('A') ? 'B' : 'A')); assert.equal(r.status, 401);
r = await call('GET', '/me'); assert.equal(r.status, 401);
r = await call('PATCH', '/me/profile', { grade: '11', focusGoalMin: 120 }, tok); assert.equal(r.body.profile.grade, '11');
r = await call('PATCH', '/me/profile', { grade: 'senior' }, tok); assert.equal(r.status, 400);
r = await call('PATCH', '/me/profile', { focusGoalMin: 90 }, tok); assert.equal(r.body.profile.grade, '11'); assert.equal(r.body.profile.focusGoalMin, 90);
// settings: personal or unknown keys are dropped server-side
r = await call('PUT', '/me/settings', { data: { sounds: false, name: 'Arnav', writingStyle: 'x', calendarAccount: 'a@b.com', speechRate: 9, pomodoro: { work: 50, rest: 10, rounds: 3 } }, baseRev: 0 }, tok);
assert.equal(r.status, 200); assert.deepEqual(r.body.data, { sounds: false, pomodoro: { work: 50, rest: 10, rounds: 3 } });
r = await call('PUT', '/me/settings', { data: { sounds: true }, baseRev: 0 }, tok); assert.equal(r.status, 409); assert.equal(r.body.rev, 1);
// focus: idempotent
const day = new Date().toISOString().slice(0, 10);
const s1 = { id: crypto.randomUUID(), day, minutes: 25 };
r = await call('POST', '/me/focus', { sessions: [s1, s1, { id: 'nope', day, minutes: 25 }, { id: crypto.randomUUID(), day, minutes: 999 }] }, tok); assert.equal(r.body.added, 1);
r = await call('POST', '/me/focus', { sessions: [s1] }, tok); assert.equal(r.body.added, 0);
r = await call('POST', '/me/usage', { day, answers: 4, light: 2, standard: 2, heavy: 0, tokens: 900, autoRuns: 1 }, tok); assert.equal(r.status, 200);
r = await call('POST', '/me/usage', { day, answers: -1 }, tok); assert.equal(r.status, 400);
r = await call('GET', '/me', undefined, tok); assert.deepEqual(r.body.focus, [{ day, minutes: 25 }]);
// second device signs in (existing account → token straight away)
await age();
r = await call('POST', '/auth/start', { email: 'new.student@school.org' }, undefined, '8.8.8.8'); assert.equal(r.status, 200);
r = await call('POST', '/auth/verify', { email: 'NEW.student@school.org', code: codeOf(), platform: 'web' }, undefined, '8.8.8.8'); assert.ok(r.body.token);
const web = r.body.token as string;
r = await call('GET', '/me/devices', undefined, tok); assert.equal(r.body.devices.length, 2);
const webId = r.body.devices.find((d: { current: boolean }) => !d.current).id;
r = await call('DELETE', `/me/devices/${webId}`, undefined, tok); assert.equal(r.body.ok, true);
r = await call('GET', '/me', undefined, web); assert.equal(r.status, 401, 'revoked device is signed out');
// ---------- sync: tasks + timer between devices ----------
await age();
r = await call('POST', '/auth/start', { email: 'new.student@school.org' }, undefined, '5.5.5.5'); assert.equal(r.status, 200);
r = await call('POST', '/auth/verify', { email: 'new.student@school.org', code: codeOf(), platform: 'web' }, undefined, '5.5.5.5'); const web2 = r.body.token as string; assert.ok(web2);
const now = Date.now();
const t1 = { id: 'mac1task01', title: 'Finish bio essay', at: now + 86400000, dayOnly: true, done: false, source: 'you', createdAt: now, updatedAt: now };
r = await call('GET', '/me/sync?since=0', undefined, tok); assert.equal(r.status, 200); assert.deepEqual(r.body.tasks, []); assert.match(r.body.channel, /^[0-9a-f]{32}$/);
const channel = r.body.channel;
r = await call('POST', '/me/sync', { tasks: [t1, { id: 'x', title: 'bad id', updatedAt: now }, { id: 'emptytitle1', title: '  ', updatedAt: now }], timer: { data: { work: 25, rest: 5, rounds: 4, startedAt: now, label: 'Bio' }, updatedAt: now } }, tok);
assert.equal(r.status, 200); assert.equal(r.body.applied, 2, 'one task + the timer'); const seq1 = r.body.seq;
const pings = await c.query('reset role; select * from realtime.sent').then((x: any) => x[1].rows); await c.query('set role service_role');
assert.equal(pings.length, 1); assert.equal(pings[0].topic, `cm-sync-${channel}`); assert.equal(pings[0].private, false); assert.deepEqual(Object.keys(pings[0].payload), ['seq'], 'the ping carries no data');
// the web signs in and sees both
r = await call('GET', '/me/sync?since=0', undefined, web2); assert.equal(r.body.tasks.length, 1); assert.equal(r.body.tasks[0].title, 'Finish bio essay'); assert.equal(r.body.timer.data.label, 'Bio');
// an older copy loses; a newer one wins; a future clock is clamped to the server's
r = await call('POST', '/me/sync', { tasks: [{ ...t1, title: 'old title', updatedAt: now - 5000 }] }, web2); assert.equal(r.body.applied, 0);
r = await call('POST', '/me/sync', { tasks: [{ ...t1, done: true, doneAt: now + 1000, updatedAt: now + 1000 }] }, web2); assert.equal(r.body.applied, 1);
r = await call('POST', '/me/sync', { tasks: [{ ...t1, title: 'from the future', updatedAt: now + 10 * 365 * 86400000 }] }, web2); assert.equal(r.body.applied, 1);
await new Promise((res) => setTimeout(res, 5));
r = await call('POST', '/me/sync', { tasks: [{ ...t1, title: 'a minute later', done: true, updatedAt: Date.now() + 60000 }] }, tok); assert.equal(r.body.applied, 1, 'the far-future write was clamped to the server clock, so a later edit still wins');
// the Mac pulls only what changed since its cursor
r = await call('GET', `/me/sync?since=${seq1}`, undefined, tok); assert.equal(r.body.tasks.length, 1); assert.equal(r.body.tasks[0].title, 'a minute later'); assert.equal(r.body.tasks[0].done, true); assert.equal(r.body.timer, null);
// delete → tombstone with no words, seen by a device with a cursor, hidden from a new device
r = await call('POST', '/me/sync', { tasks: [{ id: t1.id, deleted: true, updatedAt: Date.now() + 1 }] }, tok); assert.equal(r.body.applied, 1);
r = await call('GET', `/me/sync?since=${seq1}`, undefined, web2); const tomb = r.body.tasks.find((t: any) => t.id === t1.id); assert.equal(tomb.deleted, true); assert.equal(tomb.title, '');
r = await call('GET', '/me/sync?since=0', undefined, web2); assert.equal(r.body.tasks.length, 0);
// timer stopped on the phone → null everywhere
r = await call('POST', '/me/sync', { timer: { data: null, updatedAt: Date.now() + 2 } }, web2); assert.equal(r.body.applied, 1);
r = await call('GET', '/me/sync?since=0', undefined, tok); assert.equal(r.body.timer.data, null);
// a cursor from the future (restored server) starts over
r = await call('GET', '/me/sync?since=999999', undefined, tok); assert.equal(r.body.reset, true);
// pages: a device that was away while 6000 rows changed gets 5000, a cursor at the last one and more = true, then the
// other 1000; before, it got 5000 and the account's latest seq, skipping 1000 rows for good
{
  r = await call('GET', '/me/sync?since=0', undefined, tok); const before = r.body.seq as number; assert.equal(r.body.more, false);
  await c.query(`reset role;
    insert into public.sync_tasks (account_id, id, title, created_at, updated_at, deleted, seq)
      select a.id, 'bulk' || lpad(g::text, 6, '0'), '', 1, 1, true, a.sync_seq + g from public.accounts a, generate_series(1, 6000) g;
    update public.accounts set sync_seq = sync_seq + 6000;
    set role service_role`);
  r = await call('GET', `/me/sync?since=${before}`, undefined, tok);
  assert.equal(r.body.tasks.length, 5000); assert.equal(r.body.more, true); assert.equal(r.body.seq, before + 5000);
  r = await call('GET', `/me/sync?since=${r.body.seq}`, undefined, tok);
  assert.equal(r.body.tasks.length, 1000); assert.equal(r.body.more, false); assert.equal(r.body.seq, before + 6000);
  assert.equal(r.body.tasks.at(-1).id, 'bulk006000');
  await c.query("reset role; delete from public.sync_tasks where id like 'bulk%'; set role service_role");
}
r = await call('GET', '/me/sync', undefined); assert.equal(r.status, 401);
// iPhone sign-ins are a platform
await age();
r = await call('POST', '/auth/start', { email: 'new.student@school.org' }, undefined, '6.6.6.6'); assert.equal(r.status, 200);
r = await call('POST', '/auth/verify', { email: 'new.student@school.org', code: '000000', platform: 'ios' }, undefined, '6.6.6.6'); assert.equal(r.body.error, 'wrong_code');
r = await call('POST', '/auth/verify', { email: 'new.student@school.org', code: codeOf(), platform: 'ios', version: '1.0.0' }, undefined, '6.6.6.6'); assert.ok(r.body.token, JSON.stringify(r.body));
const phone = r.body.token as string;
r = await call('GET', '/me/sync?since=0', undefined, phone); assert.equal(r.status, 200);
r = await call('POST', '/auth/signout', undefined, phone); assert.equal(r.body.ok, true);

r = await call('GET', '/me/export', undefined, tok); assert.equal(r.status, 200);
const exported = JSON.stringify(r.body);
assert.ok(!/school\.org|email/i.test(exported), 'export holds no email');
assert.ok(Array.isArray(r.body.signInLog) && r.body.signInLog.length > 0, 'export has the sign-in log');
assert.equal(r.body.focusSessions.length, 1); assert.equal(r.body.usage[0].answers, 4);
r = await call('POST', '/auth/signout', undefined, tok); assert.equal(r.body.ok, true);
r = await call('GET', '/me', undefined, tok); assert.equal(r.status, 401);
// the auth log: what happened and on which platform, never an email or IP
const log = await c.query("reset role; select kind, platform from public.auth_events order by id").then((x: any) => x[1].rows); await c.query('set role service_role');
const kinds = log.map((e: any) => e.kind);
for (const k of ['code_sent', 'code_wrong', 'signup', 'signin', 'device_removed', 'signout']) assert.ok(kinds.includes(k), `logged ${k}: ${kinds}`);
assert.deepEqual(log.find((e: any) => e.kind === 'signup'), { kind: 'signup', platform: 'mac' });
assert.ok(log.some((e: any) => e.kind === 'signin' && e.platform === 'ios'));
assert.ok(log.some((e: any) => e.kind === 'code_wrong' && e.platform === 'ios'));
// sign back in, then delete
await age();
await call('POST', '/auth/start', { email: 'new.student@school.org' });
r = await call('POST', '/auth/verify', { email: 'new.student@school.org', code: codeOf(), platform: 'windows' }); const t3 = r.body.token;
r = await call('DELETE', '/me', { confirm: 'nope' }, t3); assert.equal(r.status, 400);
r = await call('DELETE', '/me', { confirm: 'DELETE' }, t3); assert.equal(r.body.ok, true);
r = await call('GET', '/me', undefined, t3); assert.equal(r.status, 401);
const left = await c.query('reset role; select (select count(*) from public.accounts) a, (select count(*) from public.sessions) s, (select count(*) from public.focus_sessions) f').then((x: any) => x[1]);
assert.deepEqual(left.rows[0], { a: '0', s: '0', f: '0' });
const after = await c.query("select (select count(*) from public.sync_tasks) t, (select count(*) from public.sync_timer) tm, (select count(*) from public.auth_events where account_id is not null) linked, (select count(*) from public.auth_events where kind = 'account_deleted') del");
assert.deepEqual(after.rows[0], { t: '0', tm: '0', linked: '0', del: '1' }, 'delete removes tasks, timer and unlinks the log');
// rate limit per IP across many addresses
await c.query("set role postgres; truncate public.rate_events, public.otp_codes; set role service_role");
let blocked = 0; for (let i = 0; i < 25; i++) { const x = await call('POST', '/auth/start', { email: `s${i}@x.org` }, undefined, '7.7.7.7'); if (x.status === 429) blocked++; }
assert.equal(blocked, 5, `IP limit: ${blocked}`);
// mail not configured / body too large / unknown route
r = await handle(new Request('https://x/functions/v1/api/auth/start', { method: 'POST', body: JSON.stringify({ email: 'a@b.org' }) }), { ...deps, mail: { configured: false, send: async () => true } }); assert.equal(r.status, 503);
r = await call('POST', '/auth/start', { email: 'a@b.org', pad: 'x'.repeat(70_000) }); assert.equal(r.status, 413);
r = await call('GET', '/nope'); assert.equal(r.status, 401);
await c.query('reset role');
const dump = (await c.query("select (select json_agg(r) from public.rate_events r)::text || (select json_agg(o) from public.otp_codes o)::text as t")).rows[0].t as string;
assert.ok(dump.length > 200, 'dump has data');
const all = dump;
assert.ok(!/x\.org|7\.7\.7\.7/.test(all), 'no plain emails or IPs stored');
assert.deepEqual(logs, []);
console.log('API integration: all checks passed');
await c.end();
