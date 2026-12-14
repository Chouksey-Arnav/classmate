// The Classmate account API: sign in / sign up with an emailed code, profile, synced settings, Pomodoro focus time,
// usage, devices, export, delete. Runtime-free: index.ts gives it the database (service-role RPC) and the mailer,
// tests give it fakes or a local Postgres. Every route answers JSON. No route ever logs or returns an email address.
//
//   POST /auth/start    {email}                                  → {ok}            (always, unless rate-limited)
//   POST /auth/verify   {email, code, platform, version}         → {token, me} | {signupTicket}
//   POST /auth/signup   {ticket, ageBand, agree, platform, version} → {token, me}
//   POST /auth/signout                                          → {ok}
//   GET  /me                                                     → {account, profile, settings, focus}
//   PATCH /me/profile   {grade?, focusGoalMin?}
//   PUT  /me/settings   {data, baseRev}                          → {rev, data} | 409 {rev, data}
//   POST /me/focus      {sessions: [{id, day, minutes}]}
//   POST /me/usage      {day, answers, light, standard, heavy, tokens, autoRuns}
//   POST /me/answer                                              → {used, limit} | 429 {error: "daily_limit", used, limit}
//                       (called by apps/web /api/chat before each answer on Classmate's model key; the server's own count)
//   GET  /me/devices    DELETE /me/devices/:id
//   GET  /me/export     DELETE /me {confirm: "DELETE"}
//   GET  /me/sync?since=N                                        → {seq, reset, channel, tasks, timer}
//   POST /me/sync       {tasks?: [...], timer?: {data, updatedAt}}  → {seq, applied}
//   GET  /config                                                 → {termsVersion, minDesktopVersion, realtime}
import { cleanFocus, cleanSettings, cleanTasks, cleanTimerChange, cleanUsage, cleanVersion, codeEmail, isAgeBand, isCode, isGrade, isPlatform, normEmail, TERMS_VERSION } from './rules.ts';

export type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
export type Mailer = { configured: boolean; send(to: string, mail: { subject: string; text: string; html: string }): Promise<boolean> };
export type Deps = { rpc: Rpc; mail: Mailer; log?: (msg: string) => void; realtime?: { url: string; key: string } | null };

const MAX_BODY = 64 * 1024;
const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
const err = (status: number, error: string, more: Record<string, unknown> = {}) => json(status, { error, ...more });

class HttpError extends Error {
  status: number;
  code: string;
  more: Record<string, unknown>;
  constructor(status: number, code: string, more: Record<string, unknown> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.more = more;
  }
}

async function call<T>(deps: Deps, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await deps.rpc(fn, args);
  if (error) {
    deps.log?.(`rpc ${fn} failed: ${error.message}`);
    throw new HttpError(500, 'server');
  }
  return data as T;
}

async function body(req: Request): Promise<Record<string, unknown>> {
  if (req.method === 'GET' || req.method === 'HEAD') return {};
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_BODY) throw new HttpError(413, 'too_large');
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'too_large');
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
    return v;
  } catch {
    throw new HttpError(400, 'bad_json');
  }
}

/** The caller's IP, for rate limits only (stored as a fingerprint, deleted after a day). A trusted proxy (the web
 * app's server) may pass the student's IP along if it proves itself with the shared PROXY_KEY. */
export function clientIp(req: Request, proxyKey?: string): string {
  const fromProxy = req.headers.get('x-classmate-client-ip');
  if (proxyKey && fromProxy && req.headers.get('x-classmate-proxy-key') === proxyKey) return fromProxy.slice(0, 64);
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim().slice(0, 64) || 'unknown';
}

type Authed = { account: string; session: string };
async function auth(req: Request, deps: Deps): Promise<Authed> {
  const m = /^Bearer (cm_[A-Za-z0-9_-]{40,60})$/.exec(req.headers.get('authorization') ?? '');
  if (!m) throw new HttpError(401, 'signed_out');
  const rows = await call<{ account_id: string; session_id: string }[]>(deps, 'cm_auth', { p_token: m[1] });
  const r = Array.isArray(rows) ? rows[0] : null;
  if (!r?.account_id) throw new HttpError(401, 'signed_out');
  return { account: r.account_id, session: r.session_id };
}

const RETRY: Record<string, number> = { too_soon: 429, too_many: 429 };

/** The auth log (auth_events): what happened and on which platform, never who by email or from which IP.
 *  A log that can't be written never fails the sign-in itself. */
async function authLog(deps: Deps, kind: string, platform: string | null) {
  const { error } = await deps.rpc('cm_log', { p_kind: kind, p_platform: platform }).catch((e: Error) => ({ error: { message: e.message } }));
  if (error) deps.log?.(`auth log ${kind} failed: ${error.message}`);
}

export async function handle(req: Request, deps: Deps, opts: { proxyKey?: string } = {}): Promise<Response> {
  try {
    const url = new URL(req.url);
    // Supabase serves this function under /functions/v1/api/…; locally it may be /api/… or bare.
    const path = url.pathname.replace(/^\/functions\/v1/, '').replace(/^\/api(?=\/|$)/, '').replace(/\/+$/, '') || '/';
    const route = `${req.method} ${path}`;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204 }); // no CORS: browsers never call this directly

    if (route === 'GET /config') {
      const c = (await call<Record<string, unknown>>(deps, 'cm_config')) ?? {};
      // The Realtime address + publishable key (public by design) for the "something changed" pings.
      return json(200, { termsVersion: TERMS_VERSION, minDesktopVersion: c.min_desktop_version ?? null, realtime: deps.realtime ?? null });
    }

    if (route === 'POST /auth/start') {
      const b = await body(req);
      const email = normEmail(b.email);
      if (!email) return err(400, 'bad_email');
      if (!deps.mail.configured) return err(503, 'email_not_configured');
      const r = await call<{ ok?: boolean; code?: string; error?: string; retry_after?: number }>(deps, 'cm_otp_start', { p_email: email, p_ip: clientIp(req, opts.proxyKey) });
      if (r.error) {
        await authLog(deps, 'rate_limited', null);
        return err(RETRY[r.error] ?? 400, r.error, { retryAfter: r.retry_after ?? 60 });
      }
      const sent = await deps.mail.send(email, codeEmail(r.code!));
      if (!sent) return err(502, 'email_failed');
      return json(200, { ok: true });
    }

    if (route === 'POST /auth/verify') {
      const b = await body(req);
      const email = normEmail(b.email);
      if (!email) return err(400, 'bad_email');
      if (!isCode(b.code)) return err(400, 'wrong_code', { triesLeft: null });
      const platform = isPlatform(b.platform) ? b.platform : null;
      if (!platform) return err(400, 'bad_platform');
      const r = await call<{ token?: string; account_id?: string; signup_ticket?: string; error?: string; tries_left?: number }>(deps, 'cm_otp_verify', {
        p_email: email, p_code: b.code, p_ip: clientIp(req, opts.proxyKey), p_platform: platform, p_version: cleanVersion(b.version),
      });
      if (r.error) {
        const kind = { wrong_code: 'code_wrong', expired: 'code_expired', too_many_tries: 'code_locked', too_many: 'rate_limited' }[r.error];
        if (kind) await authLog(deps, kind, platform);
        return err(r.error === 'too_many' ? 429 : 400, r.error, r.tries_left !== undefined ? { triesLeft: r.tries_left } : {});
      }
      if (r.signup_ticket) return json(200, { signupTicket: r.signup_ticket });
      return json(200, { token: r.token, me: await call(deps, 'cm_me', { p_account: r.account_id }) });
    }

    if (route === 'POST /auth/signup') {
      const b = await body(req);
      if (typeof b.ticket !== 'string' || !/^cm_[A-Za-z0-9_-]{40,60}$/.test(b.ticket)) return err(400, 'expired');
      // Under 13 is refused before this (COPPA: we'd need verified parental consent to collect anything).
      if (!isAgeBand(b.ageBand)) return err(400, 'bad_age');
      if (b.agree !== true) return err(400, 'must_agree');
      if (!isPlatform(b.platform)) return err(400, 'bad_platform');
      const r = await call<{ token?: string; account_id?: string; error?: string }>(deps, 'cm_signup', {
        p_ticket: b.ticket, p_age_band: b.ageBand, p_terms: TERMS_VERSION, p_platform: b.platform, p_version: cleanVersion(b.version),
      });
      if (r.error) return err(400, r.error);
      return json(200, { token: r.token, me: await call(deps, 'cm_me', { p_account: r.account_id }) });
    }

    // ---------- everything below needs a session ----------
    const a = await auth(req, deps);

    if (route === 'POST /auth/signout') {
      await call(deps, 'cm_signout', { p_session: a.session });
      return json(200, { ok: true });
    }
    if (route === 'GET /me') return json(200, await call(deps, 'cm_me', { p_account: a.account }));

    if (route === 'PATCH /me/profile') {
      const b = await body(req);
      const setGrade = 'grade' in b;
      const setGoal = 'focusGoalMin' in b;
      if (setGrade && b.grade !== null && !isGrade(b.grade)) return err(400, 'bad_grade');
      if (setGoal && b.focusGoalMin !== null && !(Number.isInteger(b.focusGoalMin) && (b.focusGoalMin as number) >= 0 && (b.focusGoalMin as number) <= 600)) return err(400, 'bad_goal');
      await call(deps, 'cm_profile_put', { p_account: a.account, p_grade: setGrade ? b.grade : null, p_set_grade: setGrade, p_goal: setGoal ? b.focusGoalMin : null, p_set_goal: setGoal });
      return json(200, await call(deps, 'cm_me', { p_account: a.account }));
    }

    if (route === 'PUT /me/settings') {
      const b = await body(req);
      const baseRev = Number.isInteger(b.baseRev) ? (b.baseRev as number) : null;
      const r = await call<{ conflict?: boolean; rev: number; data: unknown }>(deps, 'cm_settings_put', { p_account: a.account, p_data: cleanSettings(b.data), p_base_rev: baseRev });
      return json(r.conflict ? 409 : 200, { rev: r.rev, data: r.data });
    }

    if (route === 'POST /me/focus') {
      const b = await body(req);
      const sessions = cleanFocus(b.sessions);
      const added = sessions.length ? await call<number>(deps, 'cm_focus_add', { p_account: a.account, p_sessions: sessions }) : 0;
      return json(200, { added });
    }

    if (route === 'POST /me/usage') {
      const u = cleanUsage(await body(req));
      if (!u) return err(400, 'bad_usage');
      await call(deps, 'cm_usage_put', { p_account: a.account, p_day: u.day, p_answers: u.answers, p_light: u.light, p_standard: u.standard, p_heavy: u.heavy, p_tokens: u.tokens, p_auto: u.autoRuns });
      return json(200, { ok: true });
    }

    if (route === 'POST /me/answer') {
      const r = await call<{ ok: boolean; used: number; limit: number }>(deps, 'cm_answer_take', { p_account: a.account });
      if (!r?.ok) return err(429, 'daily_limit', { used: r?.used ?? 0, limit: r?.limit ?? 0 });
      return json(200, { used: r.used, limit: r.limit });
    }

    if (route === 'GET /me/sync') {
      const since = Number(new URL(req.url).searchParams.get('since') ?? 0);
      return json(200, await call(deps, 'cm_sync_pull', { p_account: a.account, p_since: Number.isSafeInteger(since) && since >= 0 ? since : 0 }));
    }
    if (route === 'POST /me/sync') {
      const b = await body(req);
      const tasks = cleanTasks(b.tasks);
      const timer = cleanTimerChange(b.timer);
      if (!tasks.length && !timer) return json(200, { seq: null, applied: 0 });
      return json(200, await call(deps, 'cm_sync_push', { p_account: a.account, p_tasks: tasks, p_timer: timer }));
    }

    if (route === 'GET /me/devices') return json(200, { devices: await call(deps, 'cm_devices', { p_account: a.account, p_current: a.session }) });
    const dev = /^DELETE \/me\/devices\/([0-9a-f-]{36})$/i.exec(route);
    if (dev) return json(200, { ok: await call<boolean>(deps, 'cm_device_revoke', { p_account: a.account, p_session: dev[1] }) });

    if (route === 'GET /me/export') return json(200, await call(deps, 'cm_export', { p_account: a.account }), { 'content-disposition': 'attachment; filename="classmate-account.json"' });

    if (route === 'DELETE /me') {
      const b = await body(req);
      if (b.confirm !== 'DELETE') return err(400, 'confirm');
      await call(deps, 'cm_account_delete', { p_account: a.account });
      return json(200, { ok: true });
    }

    return err(404, 'not_found');
  } catch (e) {
    if (e instanceof HttpError) return err(e.status, e.code, e.more);
    deps.log?.(`unhandled: ${(e as Error)?.message ?? e}`);
    return err(500, 'server');
  }
}
