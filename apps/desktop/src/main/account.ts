// The Classmate account on this computer: sign in / sign up with an emailed code, then keep the few things that
// sync (switches, Pomodoro focus time, today's usage counts) in step with the server (supabase/functions/api).
//
// What stays here and never goes up: name, writing style, notes, tasks, memories, school, classes, Google account,
// logins, API keys, questions and answers. The allow-list is supabase/functions/api/rules.ts.
// The session token is in secrets.ts ("account:token"); State.account holds only what the pages show.
// Offline is normal: anything that fails to send waits in State.accountQueue and goes on the next try.
import { randomUUID } from 'node:crypto';
import { app } from 'electron';
import { writeFile } from 'node:fs/promises';
import { accountError, applySynced, focusSession, localDay, syncedSettings, syncKey, usageReport, type AccountInfo, type FocusSession } from '../shared/account.ts';
import { getSecret, setSecret } from './secrets.ts';
import { getState, onChange, update } from './store.ts';
import { adoptRemoteTimer } from './scheduler.ts';
import { focusId, startSync, stopSync, watchForSync } from './sync.ts';

declare const __CLASSMATE_API__: string;
/** The account API. Baked in at build time (CLASSMATE_API_URL); an env var of the same name overrides it in dev. */
export const apiUrl = (): string => {
  const env = process.env.CLASSMATE_API_URL ?? '';
  const u = /^https:\/\/[^\s/]+/.test(env) || (!app.isPackaged && /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(env)) ? env : __CLASSMATE_API__;
  return (u ?? '').replace(/\/+$/, '');
};
export const accountsConfigured = () => !!apiUrl();

const TOKEN = 'account:token';
const platform = () => (process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux');

export class AccountError extends Error {
  code: string;
  constructor(code: string, extra: { retryAfter?: number; triesLeft?: number | null } = {}) {
    super(accountError(code, extra));
    this.code = code;
  }
}

type Res = { status: number; body: Record<string, any> };
async function api(method: string, path: string, body?: unknown, auth = true): Promise<Res> {
  if (!accountsConfigured()) throw new AccountError('not_configured');
  const token = auth ? getSecret(TOKEN) : null;
  if (auth && !token) throw new AccountError('signed_out');
  let r: Response;
  try {
    r = await fetch(`${apiUrl()}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new AccountError('offline');
  }
  const json = (await r.json().catch(() => ({}))) as Record<string, any>;
  if (r.status === 401 && auth) {
    await forget(); // the session was revoked (signed out on another device) or expired
    throw new AccountError('signed_out');
  }
  return { status: r.status, body: json };
}
const fail = (res: Res): never => {
  throw new AccountError(String(res.body.error ?? 'server'), { retryAfter: res.body.retryAfter, triesLeft: res.body.triesLeft });
};

/** Forget the account on this computer (token and what the pages show). Notes, tasks and settings stay. */
async function forget() {
  stopSync();
  await setSecret(TOKEN, null);
  update((s) => {
    s.account = null;
    s.accountQueue = [];
  });
}

type Me = { account: { id: string; ageBand: string; plan: string }; profile: { grade: string | null; focusGoalMin: number | null }; settings: { data: unknown; rev: number }; focus: { day: string; minutes: number }[] };
let lastSynced = ''; // syncKey of the settings the server has

function remember(email: string, me: Me) {
  update((s) => {
    s.account = {
      email,
      id: me.account.id,
      ageBand: me.account.ageBand,
      plan: me.account.plan,
      grade: me.profile.grade,
      focusGoalMin: me.profile.focusGoalMin,
      focus: me.focus ?? [],
      settingsRev: me.settings.rev,
      syncedAt: Date.now(),
    } satisfies AccountInfo;
  });
}

/** After signing in: a brand-new account takes this computer's settings; an existing one gives its settings to this
 * computer (so a new laptop picks up how the student set Classmate up). */
async function signedIn(email: string, token: string, me: Me) {
  await setSecret(TOKEN, token);
  remember(email, me);
  if (me.settings.rev > 0) {
    update((s) => void (s.settings = applySynced(s.settings, me.settings.data)));
    lastSynced = syncKey(syncedSettings(getState().settings));
  } else {
    lastSynced = '';
    void pushSettings();
  }
  void flushQueue();
  void pushUsage();
  void beginSync();
}

/** The Realtime address for "something changed" pings, from GET /config (asked once per launch). */
let realtime: { url: string; key: string } | null | undefined;
async function beginSync() {
  if (realtime === undefined) {
    try {
      const r = await api('GET', '/config', undefined, false);
      const rt = r.body.realtime;
      realtime = rt && typeof rt.url === 'string' && /^wss:\/\//.test(rt.url) && typeof rt.key === 'string' ? { url: rt.url, key: rt.key } : null;
    } catch {
      realtime = undefined; // offline: ask again next time; sync still polls
    }
  }
  watchForSync();
  startSync(api, { realtime: realtime ?? null, timerApplied: adoptRemoteTimer });
}

// ---------- sign in / sign up ----------
export async function startSignIn(email: string): Promise<void> {
  const r = await api('POST', '/auth/start', { email }, false);
  if (r.status !== 200) fail(r);
}

/** Returns {done} when signed in, or {ticket} when this email is new and needs the sign-up step. */
export async function verifyCode(email: string, code: string): Promise<{ done: true } | { ticket: string }> {
  const r = await api('POST', '/auth/verify', { email, code: code.replace(/\D/g, ''), platform: platform(), version: app.getVersion() }, false);
  if (r.status !== 200) fail(r);
  if (r.body.signupTicket) return { ticket: r.body.signupTicket };
  await signedIn(email.trim().toLowerCase(), r.body.token, r.body.me);
  return { done: true };
}

export async function finishSignUp(email: string, ticket: string, ageBand: string, agree: boolean): Promise<void> {
  const r = await api('POST', '/auth/signup', { ticket, ageBand, agree, platform: platform(), version: app.getVersion() }, false);
  if (r.status !== 200) fail(r);
  await signedIn(email.trim().toLowerCase(), r.body.token, r.body.me);
}

export async function signOut(): Promise<void> {
  if (getSecret(TOKEN)) await api('POST', '/auth/signout').catch(() => undefined); // offline: still sign out here
  await forget();
}

// ---------- profile, devices, export, delete ----------
export async function refreshAccount(): Promise<void> {
  const a = getState().account;
  if (!a || !getSecret(TOKEN)) return;
  const r = await api('GET', '/me');
  if (r.status !== 200) fail(r);
  remember(a.email, r.body as Me);
}

export async function setProfile(p: { grade?: string | null; focusGoalMin?: number | null }): Promise<void> {
  const a = getState().account;
  const r = await api('PATCH', '/me/profile', p);
  if (r.status !== 200) fail(r);
  if (a) remember(a.email, r.body as Me);
}

export async function devices(): Promise<{ id: string; platform: string; appVersion: string | null; createdAt: string; lastUsedAt: string; current: boolean }[]> {
  const r = await api('GET', '/me/devices');
  if (r.status !== 200) fail(r);
  return r.body.devices ?? [];
}

export async function revokeDevice(id: string): Promise<void> {
  const r = await api('DELETE', `/me/devices/${encodeURIComponent(id)}`);
  if (r.status !== 200) fail(r);
}

export async function exportAccount(file: string): Promise<void> {
  const r = await api('GET', '/me/export');
  if (r.status !== 200) fail(r);
  await writeFile(file, JSON.stringify(r.body, null, 2));
}

export async function deleteAccount(): Promise<void> {
  const r = await api('DELETE', '/me', { confirm: 'DELETE' });
  if (r.status !== 200) fail(r);
  await forget();
}

// ---------- sync ----------
let settingsTimer: NodeJS.Timeout | null = null;
let usageTimer: NodeJS.Timeout | null = null;
let lastUsage = '';

async function pushSettings(): Promise<void> {
  const s = getState();
  if (!s.account || !getSecret(TOKEN)) return;
  const data = syncedSettings(s.settings);
  const key = syncKey(data);
  if (key === lastSynced) return;
  try {
    const r = await api('PUT', '/me/settings', { data, baseRev: s.account.settingsRev });
    if (r.status === 409) {
      // Changed on another computer since this one last looked: the newer copy wins here too.
      update((st) => {
        st.settings = applySynced(st.settings, r.body.data);
        if (st.account) st.account.settingsRev = r.body.rev;
      });
      lastSynced = syncKey(syncedSettings(getState().settings));
      return;
    }
    if (r.status !== 200) return;
    lastSynced = key;
    update((st) => void (st.account && (st.account.settingsRev = r.body.rev)));
  } catch {
    /* offline or signed out: the next change (or the next launch) tries again */
  }
}

async function pushUsage(): Promise<void> {
  const s = getState();
  if (!s.account || !getSecret(TOKEN)) return;
  const today = localDay();
  const autoRuns = s.runs.filter((r) => r.mode === 'auto' && localDay(r.startedAt) === today).length;
  const report = usageReport(s.usage?.day === today ? s.usage : null, autoRuns);
  if (!report) return;
  const key = JSON.stringify(report);
  if (key === lastUsage) return;
  try {
    const r = await api('POST', '/me/usage', report);
    if (r.status === 200) lastUsage = key;
  } catch {
    /* next time */
  }
}

let flushing = false;
async function flushQueue(): Promise<void> {
  const q = getState().accountQueue ?? [];
  if (flushing || !q.length || !getState().account || !getSecret(TOKEN)) return;
  flushing = true;
  try {
    const batch = q.slice(0, 50);
    const r = await api('POST', '/me/focus', { sessions: batch });
    if (r.status === 200) {
      const sent = new Set(batch.map((b) => b.id));
      update((s) => void (s.accountQueue = (s.accountQueue ?? []).filter((b) => !sent.has(b.id))));
      void refreshAccount().catch(() => undefined);
    }
  } catch {
    /* offline: kept for later */
  } finally {
    flushing = false;
  }
}

/** A Pomodoro work block finished: counted for a signed-in student (signed out, nothing is kept or sent). */
export function recordFocus(minutes: number, startedAt?: number, endAt?: number) {
  if (!getState().account) return;
  // Same block on two devices (a synced timer) → same id → the server counts it once.
  const s: FocusSession = focusSession(startedAt && endAt ? focusId(startedAt, endAt) : randomUUID(), minutes, endAt);
  update((st) => void (st.accountQueue = [...(st.accountQueue ?? []), s].slice(-500)));
  void flushQueue();
}

export function startAccountSync() {
  if (getState().account && !getSecret(TOKEN)) update((s) => void (s.account = null)); // token lost: show signed out
  onChange((s) => {
    if (!s.account) return;
    if (syncKey(syncedSettings(s.settings)) !== lastSynced) {
      if (settingsTimer) clearTimeout(settingsTimer);
      settingsTimer = setTimeout(() => void pushSettings(), 2000);
    }
    if (!usageTimer) usageTimer = setTimeout(() => ((usageTimer = null), void pushUsage()), 60_000);
  });
  // On launch, and every 15 minutes: pick up changes made on other computers, send anything that waited.
  const round = async () => {
    if (!getState().account) return;
    try {
      const before = getState().account!.settingsRev;
      const r = await api('GET', '/me');
      if (r.status === 200) {
        const me = r.body as Me;
        remember(getState().account!.email, me);
        if (me.settings.rev > before) {
          update((s) => void (s.settings = applySynced(s.settings, me.settings.data)));
          lastSynced = syncKey(syncedSettings(getState().settings));
        }
      }
    } catch {
      /* offline */
    }
    void pushSettings();
    void flushQueue();
    void pushUsage();
  };
  if (getState().account && getSecret(TOKEN)) void beginSync();
  setTimeout(() => void round(), 5000);
  setInterval(() => void round(), 15 * 60_000);
}
