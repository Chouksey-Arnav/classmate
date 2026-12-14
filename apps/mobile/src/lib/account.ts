// The Classmate account on the iPhone: sign in with an emailed code, and keep tasks + the timer the same as on the
// Mac and the web. Talks straight to the account API (supabase/functions/api; a native app has no CORS to worry about).
// The session token lives in the iPhone Keychain (this device only), never in AsyncStorage, never in logs.
//
// What the server gets: tasks (title, time, done) and the running timer, plus "an iPhone signed in at …". Never your
// name, chats, memory, links or keys: those stay on this phone.
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { cancel, scheduleIfAllowed } from './notify.ts';
import { nudge } from './plan/actions.ts';
import { boundaries } from './plan/pomodoro.ts';
import { actions, getState, subscribe, type Task } from './store.ts';
import { emptyMeta, outgoing, SyncEngine, type Local, type PullResult, type SyncMeta } from './sync/engine.ts';
import { syncable, taskToWire, timerToWire, wireOntoTask, wireToPomodoro } from './sync/mapping.ts';
import { listenForChanges, type Pinger, type WSCtor } from './sync/realtime.ts';

/** The live account API (public address, not a secret). EXPO_PUBLIC_ACCOUNT_API_URL overrides it for staging. */
const DEFAULT_API = 'https://fswtipaajefyxgqdbfop.supabase.co/functions/v1/api';
export function accountApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_ACCOUNT_API_URL;
  const fromConfig = (Constants.expoConfig?.extra as { accountApiUrl?: string } | undefined)?.accountApiUrl;
  return (fromEnv || fromConfig || DEFAULT_API).replace(/\/+$/, '');
}

const TOKEN = 'classmate.account.token';
const keychain = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const getToken = () => SecureStore.getItemAsync(TOKEN, keychain).catch(() => null);

export class AccountError extends Error {}

/** Plain words for the server's error codes (the same wording as the Mac app). */
export function accountMessage(code: string, extra: { retryAfter?: number; triesLeft?: number | null } = {}): string {
  const mins = Math.max(1, Math.ceil((extra.retryAfter ?? 60) / 60));
  switch (code) {
    case 'bad_email': return 'That doesn’t look like an email address.';
    case 'too_soon': return `A code is already on its way. You can ask for a new one in ${extra.retryAfter ?? 45} seconds.`;
    case 'too_many': return `Too many tries. Wait ${mins} minute${mins === 1 ? '' : 's'} and try again.`;
    case 'wrong_code': return extra.triesLeft ? `That code isn’t right. ${extra.triesLeft} ${extra.triesLeft === 1 ? 'try' : 'tries'} left.` : 'That code isn’t right.';
    case 'too_many_tries': return 'Too many wrong codes. Ask for a new one.';
    case 'expired': return 'That code has expired. Ask for a new one.';
    case 'bad_age': return 'Pick your age range.';
    case 'must_agree': return 'You need to agree to the Terms and Privacy Policy to make an account.';
    case 'email_not_configured': return 'Sign-in emails aren’t set up on the server yet.';
    case 'email_failed': return 'We couldn’t send the email. Check the address and try again.';
    case 'signed_out': return 'You were signed out. Sign in again.';
    case 'offline': return 'Can’t reach Classmate. Check your internet and try again.';
    default: return 'Something went wrong on our side. Try again in a minute.';
  }
}

async function api(method: string, path: string, body?: unknown, withToken = true): Promise<{ status: number; body: Record<string, any> }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (withToken) {
    const t = await getToken();
    if (!t) return { status: 401, body: { error: 'signed_out' } };
    headers.authorization = `Bearer ${t}`;
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20_000);
  let r: Response;
  try {
    r = await fetch(`${accountApiUrl()}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal });
  } catch {
    throw new AccountError(accountMessage('offline'));
  } finally {
    clearTimeout(timer);
  }
  const json = (await r.json().catch(() => ({}))) as Record<string, any>;
  // The session was ended elsewhere (signed out from the Mac, account deleted): stop here too.
  if (r.status === 401 && withToken) void forget();
  return { status: r.status, body: json };
}
function fail(r: { body: Record<string, any> }): never {
  throw new AccountError(accountMessage(String(r.body.error ?? ''), { retryAfter: r.body.retryAfter, triesLeft: r.body.triesLeft }));
}

// ---------- sign in / sign up ----------
export async function sendCode(email: string): Promise<void> {
  const r = await api('POST', '/auth/start', { email: email.trim() }, false);
  if (r.status !== 200) fail(r);
}

/** {done} when signed in, or {ticket} when the email is new and the sign-up step (age + terms) comes next. */
export async function verifyCode(email: string, code: string): Promise<{ done: true } | { ticket: string }> {
  const r = await api('POST', '/auth/verify', { email: email.trim(), code: code.replace(/\D/g, ''), platform: 'ios', version: Constants.expoConfig?.version ?? null }, false);
  if (r.status !== 200) fail(r);
  if (typeof r.body.signupTicket === 'string') return { ticket: r.body.signupTicket };
  await signedIn(email, r.body.token, r.body.me);
  return { done: true };
}

export async function finishSignUp(email: string, ticket: string, ageBand: '13-17' | '18+', agree: boolean): Promise<void> {
  const r = await api('POST', '/auth/signup', { ticket, ageBand, agree, platform: 'ios', version: Constants.expoConfig?.version ?? null }, false);
  if (r.status !== 200) fail(r);
  await signedIn(email, r.body.token, r.body.me);
}

async function signedIn(email: string, token: unknown, me: Record<string, any> | undefined) {
  if (typeof token !== 'string' || !token) throw new AccountError(accountMessage(''));
  await SecureStore.setItemAsync(TOKEN, token, keychain);
  actions.setAccount({ email: email.trim().toLowerCase(), id: String(me?.account?.id ?? ''), ageBand: String(me?.account?.ageBand ?? '') });
  // Signing in merges: tasks already on this phone go up, the account's come down. Nothing is deleted.
  actions.applySync({ syncMeta: emptyMeta() });
  startSync();
}

async function forget() {
  stopSync();
  await SecureStore.deleteItemAsync(TOKEN, keychain).catch(() => {});
  actions.setAccount(null);
}

/** Sign out on this phone. Your tasks stay here; they just stop following the account. */
export async function signOut(): Promise<void> {
  await api('POST', '/auth/signout').catch(() => undefined); // offline: still sign out here
  await forget();
}

/** Deletes the account and everything the server holds for it, on every device (App Store 5.1.1(v)). */
export async function deleteAccount(): Promise<void> {
  const r = await api('DELETE', '/me', { confirm: 'DELETE' });
  if (r.status !== 200 && r.status !== 204) fail(r);
  await forget();
}

// ---------- devices + export (the controls the privacy policy promises on the iPhone too) ----------
export type Device = { id: string; platform: string; appVersion: string | null; lastUsedAt: string; current: boolean };
export async function listDevices(): Promise<Device[]> {
  const r = await api('GET', '/me/devices');
  if (r.status !== 200) fail(r);
  return Array.isArray(r.body.devices) ? (r.body.devices as Device[]) : [];
}
export async function removeDevice(id: string): Promise<void> {
  const r = await api('DELETE', `/me/devices/${encodeURIComponent(id)}`);
  if (r.status !== 200) fail(r);
}
/** Everything the server holds for the account, as JSON text (shared through the iOS share sheet). */
export async function exportAccount(): Promise<string> {
  const r = await api('GET', '/me/export');
  if (r.status !== 200) fail(r);
  return JSON.stringify(r.body, null, 2);
}

// ---------- sync ----------
let engine: SyncEngine | null = null;
let pinger: Pinger | null = null;
let pingKey = '';
let realtime: { url: string; key: string } | null | undefined;
let failures = 0;
let retry: ReturnType<typeof setTimeout> | null = null;
let poll: ReturnType<typeof setInterval> | null = null;
let soon: ReturnType<typeof setTimeout> | null = null;
let unsubs: (() => void)[] = [];

const local: Local = {
  tasks: () => getState().tasks.filter(syncable).map(taskToWire),
  timer: () => timerToWire(getState().pomodoro, getState().timer),
  meta: () => getState().syncMeta ?? emptyMeta(),
  apply: (c) => {
    const s = getState();
    const patch: Parameters<typeof actions.applySync>[0] = { syncMeta: c.meta };
    const toRing: Task[] = [];
    const toCancel: (string | null | undefined)[] = [];
    if (c.upsert.length || c.remove.length) {
      const byId = new Map(s.tasks.map((t) => [t.id, t]));
      for (const w of c.upsert) {
        const prev = byId.get(w.id);
        const { task, rescheduled } = wireOntoTask(w, prev);
        if (rescheduled) {
          toCancel.push(prev?.notifId);
          task.notifId = null;
          if (!task.done && task.at) toRing.push(task as Task);
        }
        byId.set(w.id, task as Task);
      }
      for (const id of c.remove) {
        toCancel.push(byId.get(id)?.notifId);
        byId.delete(id);
      }
      patch.tasks = [...byId.values()];
    }
    let ringTimer = false;
    if (c.timer !== undefined) {
      toCancel.push(...(s.pomodoro?.notifIds ?? []), s.timer?.notifId);
      patch.pomodoro = c.timer ? { ...wireToPomodoro(c.timer), notifIds: [] } : null;
      patch.timer = null;
      ringTimer = !!c.timer && !c.timer.pausedAt;
    }
    actions.applySync(patch);
    // Notifications after the store is consistent; their ids don't sync, so setting them never triggers a push.
    void (async () => {
      await cancel(toCancel);
      for (const t of toRing) {
        const n = nudge(t.title);
        const id = await scheduleIfAllowed(t.at!, n.title, n.body);
        if (id) actions.patchTask(t.id, { notifId: id });
      }
      const p = getState().pomodoro;
      if (ringTimer && p) {
        const ids = (await Promise.all(boundaries(p, Date.now()).map((b) => scheduleIfAllowed(b.at, b.title, b.body)))).filter((x): x is string => !!x);
        if (getState().pomodoro === p) actions.setPomodoro({ ...p, notifIds: ids });
      }
    })();
  },
};

async function run() {
  const e = engine;
  if (!e) return;
  try {
    await e.sync();
    if (engine !== e) return;
    failures = 0;
    listen();
  } catch {
    if (engine !== e) return; // stopped while it ran: no retry for an account that's gone
    failures++;
    if (retry) clearTimeout(retry);
    retry = setTimeout(() => ((retry = null), void run()), Math.min(300_000, 2000 * 2 ** Math.min(failures, 8)));
  }
}
function later(ms: number) {
  if (soon) return;
  soon = setTimeout(() => ((soon = null), void run()), ms);
}

function listen() {
  const ch = getState().syncMeta?.channel;
  const WS = (globalThis as { WebSocket?: WSCtor }).WebSocket;
  if (!ch || !realtime || !WS) return; // no live pings: app focus and the 5-minute check still keep it in step
  const key = `${realtime.url}|${ch}`;
  if (pinger && pingKey === key) return;
  pinger?.stop();
  pingKey = key;
  pinger = listenForChanges({ ...realtime, channel: ch, WebSocket: WS, onPing: () => later(150) });
}

/** Start syncing if this phone is signed in. Safe to call more than once (on launch and after signing in). */
export function startSync() {
  if (engine || !getState().account) return;
  // Fenced: once this engine is stopped (sign out, a 401, another account signing in), a request still in flight
  // must not touch the store, or it would write the old account's tasks and cursor under the new one.
  const mine = () => engine === me;
  const stale = () => new Error('sync stopped');
  const me: SyncEngine = new SyncEngine(
    {
      pull: async (since) => {
        if (!mine()) throw stale();
        const r = await api('GET', `/me/sync?since=${since}`);
        if (!mine()) throw stale();
        if (r.status !== 200) throw new Error(`sync pull ${r.status}`);
        return r.body as PullResult;
      },
      push: async (b) => {
        if (!mine()) throw stale();
        const r = await api('POST', '/me/sync', b);
        if (!mine()) throw stale();
        if (r.status !== 200) throw new Error(`sync push ${r.status}`);
        return r.body as { seq: number | null; applied: number };
      },
    },
    { ...local, apply: (c) => mine() && local.apply(c) },
    { onStatus: (st) => mine() && actions.setSyncState({ state: st.state, lastSyncedAt: st.lastSyncedAt ?? getState().sync.lastSyncedAt }) },
  );
  engine = me;
  if (realtime === undefined) {
    void api('GET', '/config', undefined, false)
      .then((r) => {
        const rt = r.body.realtime;
        realtime = rt && typeof rt.url === 'string' && /^wss:\/\//.test(rt.url) && typeof rt.key === 'string' ? { url: rt.url, key: rt.key } : null;
        listen();
      })
      .catch(() => (realtime = undefined));
  }
  // A local edit → sync 0.8 s after the first change of a burst (only if the diff says something changed).
  let pending: ReturnType<typeof setTimeout> | null = null;
  unsubs.push(
    subscribe(() => {
      if (!engine || pending) return;
      pending = setTimeout(() => {
        pending = null;
        const out = outgoing(local.tasks(), local.timer(), local.meta(), Date.now());
        if (out.tasks.length || out.timer) void run();
      }, 800);
    }),
  );
  const app = AppState.addEventListener('change', (st) => {
    if (st === 'active') {
      later(300);
      pinger === null && listen();
    } else if (st === 'background') {
      // iOS freezes the socket in the background anyway; close it cleanly and rejoin on the way back.
      pinger?.stop();
      pinger = null;
      pingKey = '';
    }
  });
  unsubs.push(() => app.remove());
  poll = setInterval(() => AppState.currentState === 'active' && void run(), 5 * 60_000);
  void run();
}

export function stopSync() {
  engine = null;
  pinger?.stop();
  pinger = null;
  pingKey = '';
  for (const u of unsubs) u();
  unsubs = [];
  if (poll) clearInterval(poll);
  if (retry) clearTimeout(retry);
  if (soon) clearTimeout(soon);
  poll = retry = soon = null;
  failures = 0;
}

/** Ask now (pull-to-refresh, the Sync now button). */
export const syncNow = () => run();

/** On launch: if a token is in the Keychain and the store says signed in, start. If they disagree, sign out cleanly. */
export async function resumeAccount() {
  const token = await getToken();
  if (token && getState().account) return startSync();
  if (getState().account || getState().syncMeta) actions.setAccount(null);
}

export type { SyncMeta };
