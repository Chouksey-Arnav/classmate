// End-to-end test of the account API (functions/api/app.ts) against the real migrations in a local Postgres.
// Run: ./run.sh (needs Postgres 15+ binaries on PATH or in /usr/lib/postgresql/*/bin, and Node 22+).
import pg from 'pg';
import assert from 'node:assert/strict';
import { handle } from '../functions/api/app.ts';
const c = new pg.Client({ host: process.env.PGHOST ?? '/var/tmp/cmpg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: 'cm' });
await c.connect();
await c.query('truncate public.accounts, public.otp_codes, public.signup_tickets, public.rate_events cascade');
await c.query('set role service_role');
const rpc = async (fn: string, args: Record<string, unknown> = {}) => {
  const keys = Object.keys(args);
  const vals = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
  const named = keys.map((k, i) => `${k} => $${i + 1}`).join(', ');
  try {
    if (fn === 'cm_auth') return { data: (await c.query(`select * from public.cm_auth(${named})`, vals)).rows, error: null };
    return { data: (await c.query(`select public.${fn}(${named}) as r`, vals)).rows[0].r, error: null };
  } catch (e) { return { data: null, error: { message: (e as Error).message } }; }
};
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
r = await call('GET', '/me/export', undefined, tok); assert.equal(r.status, 200);
const exported = JSON.stringify(r.body);
assert.ok(!/school\.org|email/i.test(exported), 'export holds no email');
assert.equal(r.body.focusSessions.length, 1); assert.equal(r.body.usage[0].answers, 4);
r = await call('POST', '/auth/signout', undefined, tok); assert.equal(r.body.ok, true);
r = await call('GET', '/me', undefined, tok); assert.equal(r.status, 401);
// sign back in, then delete
await age();
await call('POST', '/auth/start', { email: 'new.student@school.org' });
r = await call('POST', '/auth/verify', { email: 'new.student@school.org', code: codeOf(), platform: 'windows' }); const t3 = r.body.token;
r = await call('DELETE', '/me', { confirm: 'nope' }, t3); assert.equal(r.status, 400);
r = await call('DELETE', '/me', { confirm: 'DELETE' }, t3); assert.equal(r.body.ok, true);
r = await call('GET', '/me', undefined, t3); assert.equal(r.status, 401);
const left = await c.query('reset role; select (select count(*) from public.accounts) a, (select count(*) from public.sessions) s, (select count(*) from public.focus_sessions) f').then((x: any) => x[1]);
assert.deepEqual(left.rows[0], { a: '0', s: '0', f: '0' });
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
