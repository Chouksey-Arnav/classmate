// Google Calendar. Sign-in is Google's installed-app flow: the system browser opens Google's consent page, Google
// redirects to a one-shot server on 127.0.0.1, and the code is exchanged with PKCE. Classmate never sees the
// Google password. The refresh token is encrypted by the OS (secrets.ts); the access token lives in memory only.
// Scope: calendar.events (read the student's events, add study blocks they ask for, and mirror their tasks two ways:
// shared/taskSync.ts). Classroom (read-only) and Gmail (read-only) are each asked for only when the student connects them.

import { shell } from 'electron';
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { RemoteEvent, TaskEventBody } from '../shared/taskSync.ts';
import { getSecret, setSecret } from './secrets.ts';
import { getState, update } from './store.ts';

declare const __GOOGLE_CLIENT_SECRET__: string;

const SCOPES = ['https://www.googleapis.com/auth/calendar.events', 'openid', 'email'];
/** Read-only Classroom: classes, teachers, units (topics), assignments + the student's own submission state, posts
 *  and materials. Asked only when the student connects Classroom (a separate button): school Google accounts often
 *  block Classroom access for outside apps, and that must never take Calendar down with it. */
export const CLASSROOM_SCOPES = [
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
  'https://www.googleapis.com/auth/classroom.rosters.readonly',
  'https://www.googleapis.com/auth/classroom.announcements.readonly',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
  'https://www.googleapis.com/auth/classroom.topics.readonly',
];
/** Read-only Gmail: list messages and read their subject, sender, date and snippet (main/gmail.ts). Never sends,
 *  changes or deletes mail. Asked only when the student connects Gmail (its own button). */
export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];
export const gmailGranted = () => calendarConnected() && getState().settings.googleScopes.includes('gmail.readonly');
export const classroomGranted = () => calendarConnected() && getState().settings.googleScopes.includes('classroom.coursework.me.readonly');
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';
const REFRESH = 'google:refresh';
const CLIENT_SECRET = 'google:clientSecret';

export type CalEvent = { id: string; title: string; start: number; end: number; allDay: boolean; location?: string; link?: string };

let access: { token: string; until: number } | null = null;
let cache: { at: number; events: CalEvent[] } | null = null;
let pending: Server | null = null;

const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const clientId = () => getState().settings.googleClientId.trim();
const clientSecret = () => getSecret(CLIENT_SECRET) ?? __GOOGLE_CLIENT_SECRET__;

export const calendarConfigured = () => !!clientId();
export const calendarConnected = () => !!getSecret(REFRESH);

/** Opens Google's sign-in in the browser and waits (up to 3 minutes) for the student to finish. */
/** extra: true = also Classroom, 'gmail' = also Gmail (read-only). Scopes already granted stay (include_granted_scopes). */
export async function connectCalendar(withClassroom: boolean | 'gmail' = false): Promise<string> {
  const what = withClassroom === 'gmail' ? 'Gmail' : withClassroom ? 'Google Classroom' : 'Calendar';
  if (!clientId()) throw new Error('Google Calendar isn’t set up in this build yet. Add a Google OAuth client ID in Settings → Integrations.');
  pending?.close();
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  const state = b64url(randomBytes(16));

  const { code, redirect } = await new Promise<{ code: string; redirect: string }>((resolve, reject) => {
    const server = createServer((req, res) => {
      const u = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (u.pathname !== '/callback') return void res.writeHead(404).end();
      const ok = u.searchParams.get('state') === state && u.searchParams.get('code');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(ok ? `${what} connected. You can close this tab and go back to Classmate.` : 'That didn’t work. Go back to Classmate and try again.'));
      server.close();
      pending = null;
      if (ok) resolve({ code: u.searchParams.get('code')!, redirect: `http://127.0.0.1:${(server.address() as AddressInfo | null)?.port ?? port}/callback` });
      else reject(new Error(u.searchParams.get('error') === 'access_denied' ? (withClassroom === 'gmail' ? 'You didn’t allow Gmail access. Classmate only reads it, and only on this computer.' : withClassroom ? 'Classroom access wasn’t allowed. If you allowed it, your school may block outside apps from Classroom: ask your school’s IT team to allow Classmate.' : 'You didn’t allow Calendar access.') : 'Google sign-in didn’t finish.'));
    });
    let port = 0;
    server.listen(0, '127.0.0.1', () => {
      port = (server.address() as AddressInfo).port;
      const url = new URL(AUTH);
      url.search = new URLSearchParams({
        client_id: clientId(),
        redirect_uri: `http://127.0.0.1:${port}/callback`,
        response_type: 'code',
        scope: (withClassroom === 'gmail' ? [...SCOPES, ...GMAIL_SCOPES] : withClassroom ? [...SCOPES, ...CLASSROOM_SCOPES] : SCOPES).join(' '),
        include_granted_scopes: 'true',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state,
        access_type: 'offline',
        prompt: 'consent',
      }).toString();
      void shell.openExternal(url.toString());
    });
    pending = server;
    setTimeout(() => {
      if (pending === server) {
        server.close();
        pending = null;
        // Google's own "Access blocked: Classmate has not completed the Google verification process" page (Error 403
        // access_denied, the Google project is in Testing and this account isn't a test user) never redirects here,
        // so a wait that runs out is usually that page.
        reject(new Error('Google sign-in didn’t finish. If Google said “Access blocked”, Classmate’s Google sign-in is still in testing and your Google account isn’t on its list yet.'));
      }
    }, 180_000);
  });

  const tok = await tokenRequest({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect });
  if (!tok.refresh_token) throw new Error('Google didn’t return a long-lived sign-in. Remove Classmate at myaccount.google.com → Security → Third-party access, then connect again.');
  await setSecret(REFRESH, tok.refresh_token);
  access = { token: tok.access_token, until: Date.now() + (tok.expires_in - 60) * 1000 };
  const email = emailFromIdToken(tok.id_token) ?? 'Google account';
  update((s) => {
    s.settings.calendarAccount = email;
    s.settings.googleScopes = tok.scope ?? SCOPES.join(' ');
  });
  cache = null;
  return email;
}

export async function disconnectCalendar() {
  const rt = getSecret(REFRESH);
  if (rt) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(rt)}`, { method: 'POST' }).catch(() => {});
  await setSecret(REFRESH, null);
  access = null;
  cache = null;
  update((s) => {
    s.settings.calendarAccount = '';
    s.settings.googleScopes = '';
  });
}

export async function setGoogleClient(id: string, secret: string | null) {
  update((s) => void (s.settings.googleClientId = id.trim()));
  if (secret !== null) await setSecret(CLIENT_SECRET, secret.trim() || null);
}

async function tokenRequest(body: Record<string, string>): Promise<{ access_token: string; expires_in: number; refresh_token?: string; id_token?: string; scope?: string }> {
  const params = new URLSearchParams({ client_id: clientId(), ...body });
  const sec = clientSecret();
  if (sec) params.set('client_secret', sec);
  const res = await fetch(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: params }).catch(() => null);
  if (!res) throw new Error('Can’t reach Google. Are you online?');
  const json = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) {
    if (json.error === 'invalid_grant') {
      await setSecret(REFRESH, null);
      update((s) => void (s.settings.calendarAccount = ''));
      throw new Error('Your Google Calendar sign-in expired. Connect it again in Settings → Integrations.');
    }
    throw new Error(`Google said no (${json.error_description ?? json.error ?? res.status}).`);
  }
  return json as never;
}

/** A fresh Google access token (Calendar, and Classroom when granted). */
export async function googleToken(): Promise<string> {
  if (access && access.until > Date.now()) return access.token;
  const rt = getSecret(REFRESH);
  if (!rt) throw new Error('Google Calendar isn’t connected. Connect it in Settings → Integrations.');
  const tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: rt });
  access = { token: tok.access_token, until: Date.now() + (tok.expires_in - 60) * 1000 };
  return access.token;
}

export class CalendarHttpError extends Error {
  constructor(public status: number) {
    super(`Google Calendar error (${status}).`);
  }
}

async function api(path: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${await googleToken()}`, 'content-type': 'application/json' } }).catch(() => null);
  if (!res) throw new Error('Can’t reach Google Calendar. Are you online?');
  if (res.status === 401) access = null;
  if (!res.ok) throw new CalendarHttpError(res.status);
  return res.status === 204 ? null : res.json();
}

// ---------- tasks on the calendar (two-way; the merge rules are in shared/taskSync.ts) ----------

/** Creates the task's event, or updates it. Returns the event id and its `updated` time. A missing event (deleted in
 *  Calendar since) is created again only when `recreate` is set; otherwise the caller unlinks the task. */
export async function putTaskEvent(body: TaskEventBody, eventId?: string): Promise<{ id: string; updated: number } | 'gone'> {
  if (eventId) {
    try {
      const j = await api(`/calendars/primary/events/${encodeURIComponent(eventId)}`, { method: 'PATCH', body: JSON.stringify(body) });
      cache = null;
      return { id: j.id, updated: Date.parse(j.updated) };
    } catch (e) {
      if (e instanceof CalendarHttpError && (e.status === 404 || e.status === 410)) return 'gone';
      throw e;
    }
  }
  const j = await api('/calendars/primary/events', { method: 'POST', body: JSON.stringify(body) });
  cache = null;
  return { id: j.id, updated: Date.parse(j.updated) };
}

export async function deleteTaskEvent(eventId: string) {
  try {
    await api(`/calendars/primary/events/${encodeURIComponent(eventId)}`, { method: 'DELETE' });
  } catch (e) {
    if (!(e instanceof CalendarHttpError && (e.status === 404 || e.status === 410))) throw e;
  }
  cache = null;
}

/** Every task event Classmate made (last 60 days onward), deleted ones included so a delete in Calendar is seen. */
export async function listTaskEvents(): Promise<RemoteEvent[]> {
  const out: RemoteEvent[] = [];
  let page = '';
  for (let i = 0; i < 5; i++) {
    const q = new URLSearchParams({ privateExtendedProperty: 'classmate=task', showDeleted: 'true', singleEvents: 'true', maxResults: '250', timeMin: new Date(Date.now() - 60 * 86_400_000).toISOString() });
    if (page) q.set('pageToken', page);
    const j = await api(`/calendars/primary/events?${q}`);
    for (const e of j.items ?? []) out.push({ id: e.id, status: e.status, summary: e.summary, start: e.start, updated: e.updated, taskId: e.extendedProperties?.private?.classmateTaskId });
    page = j.nextPageToken ?? '';
    if (!page) break;
  }
  return out;
}

/** The next `days` days of the primary calendar. Cached for 5 minutes; never throws (empty when not connected). */
export async function upcomingEvents(days = 7, fresh = false): Promise<CalEvent[]> {
  if (!calendarConnected()) return [];
  if (!fresh && cache && Date.now() - cache.at < 5 * 60_000) return cache.events;
  try {
    const now = new Date();
    const q = new URLSearchParams({ timeMin: now.toISOString(), timeMax: new Date(now.getTime() + days * 86_400_000).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '40' });
    const json = await api(`/calendars/primary/events?${q}`);
    const events: CalEvent[] = (json.items ?? [])
      // Tasks Classmate put there are already in the model's task list: don't count them twice.
      .filter((e: any) => e.status !== 'cancelled' && e.extendedProperties?.private?.classmate !== 'task')
      .map((e: any) => {
        const allDay = !!e.start?.date;
        return {
          id: e.id,
          title: e.summary || '(no title)',
          start: Date.parse(e.start?.dateTime ?? e.start?.date),
          end: Date.parse(e.end?.dateTime ?? e.end?.date),
          allDay,
          location: e.location,
          link: e.htmlLink,
        };
      });
    cache = { at: Date.now(), events };
    return events;
  } catch {
    return cache?.events ?? [];
  }
}

/** Adds an event. `start` is local time ("2026-12-14T16:00") or ISO with an offset. */
export async function addEvent(title: string, start: string, minutes: number): Promise<CalEvent> {
  const s = new Date(start);
  if (Number.isNaN(s.getTime())) throw new Error('That time doesn’t look right.');
  const e = new Date(s.getTime() + minutes * 60_000);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const json = await api('/calendars/primary/events', { method: 'POST', body: JSON.stringify({ summary: title, start: { dateTime: s.toISOString(), timeZone: tz }, end: { dateTime: e.toISOString(), timeZone: tz }, source: { title: 'Classmate', url: 'https://classmate.app' } }) });
  cache = null;
  return { id: json.id, title, start: s.getTime(), end: e.getTime(), allDay: false, link: json.htmlLink };
}

/** For the model: "Mon 4:00 PM – Bio study group" lines. */
export function describeEvents(events: CalEvent[]): string[] {
  return events.slice(0, 12).map((e) => {
    const d = new Date(e.start);
    const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return e.allDay ? `${day} (all day) · ${e.title}` : `${day} ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} · ${e.title}`;
  });
}

function emailFromIdToken(idToken?: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(idToken!.split('.')[1], 'base64url').toString('utf8'));
    return typeof payload.email === 'string' ? payload.email : null;
  } catch {
    return null;
  }
}

const page = (msg: string) =>
  `<!doctype html><meta charset="utf-8"><title>Classmate</title><body style="font:15px -apple-system,Segoe UI,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#fafaf7;color:#1d2125"><div style="text-align:center"><div style="font-weight:600;font-size:18px;margin-bottom:6px">Classmate</div>${msg}</div>`;

/** What's already fetched, without waiting (for building the model's context synchronously). Refreshes in the background. */
export function cachedEventLines(): string[] {
  if (!calendarConnected()) return [];
  if (!cache || Date.now() - cache.at > 5 * 60_000) void upcomingEvents();
  return describeEvents(cache?.events ?? []);
}
