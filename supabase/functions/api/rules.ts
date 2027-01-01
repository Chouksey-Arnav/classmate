// What a Classmate account may hold, checked the same way on the server (functions/api) and in the desktop app
// (apps/desktop imports this file by relative path; tested in apps/desktop/src/shared/__tests__/account.test.ts).
// PURE MODULE: no Deno, Node, Electron or DOM APIs.
//
// The rule: the server keeps switches and numbers, plus the student's TASKS and running TIMER so they're the same on
// every device (Dec 14: the one deliberate exception, asked for by the student and stated in the privacy policy).
// Everything else free-text (name, writing style, school, classes, notes, memories, questions) and anything that
// identifies a Google account stays on the device. Settings sync is an allow-list, not a block-list: a new setting is
// NOT synced until it's added here.

export const TERMS_VERSION = '2026-12-13';
export const AGE_BANDS = ['13-17', '18+'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];
export const GRADES = ['6', '7', '8', '9', '10', '11', '12', 'college', 'other'] as const;
export type Grade = (typeof GRADES)[number];
export const PLATFORMS = ['mac', 'windows', 'linux', 'web', 'ios'] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Lower-cased, trimmed address, or null if it isn't one. Deliberately simple: the code email is the real check. */
export function normEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const e = raw.trim().toLowerCase();
  if (e.length < 6 || e.length > 254) return null;
  return /^[^\s@"'<>(),;:\\]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(e) ? e : null;
}

export const isCode = (c: unknown): c is string => typeof c === 'string' && /^[0-9]{6}$/.test(c);
export const isPlatform = (p: unknown): p is Platform => typeof p === 'string' && (PLATFORMS as readonly string[]).includes(p);
export const isAgeBand = (a: unknown): a is AgeBand => typeof a === 'string' && (AGE_BANDS as readonly string[]).includes(a);
export const isGrade = (g: unknown): g is Grade => typeof g === 'string' && (GRADES as readonly string[]).includes(g);
export const cleanVersion = (v: unknown) => (typeof v === 'string' && /^[0-9A-Za-z.+-]{1,32}$/.test(v) ? v : null);
/** YYYY-MM-DD, the student's own local day (the server has no time zone for them, on purpose). */
export const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

type Check = (v: unknown) => boolean;
const bool: Check = (v) => typeof v === 'boolean';
const num = (lo: number, hi: number): Check => (v) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const oneOf = (...xs: string[]): Check => (v) => typeof v === 'string' && xs.includes(v);

/** Settings that sync between a student's computers. Switches and numbers only. `autoScope` (what Auto does with
 *  homework) is left out on purpose: an older copy or an old account would switch it back to "finish". */
export const SYNCED_SETTINGS: Record<string, Check> = {
  speakReplies: bool,
  sounds: bool,
  soundVolume: num(0, 1),
  wakeWord: bool,
  accurateVoice: bool,
  fastReplies: bool,
  voice: oneOf('fish', 'system'),
  speechRate: num(0.8, 1.3),
  autoLook: bool,
  suggestAuto: bool,
  orbPlacement: oneOf('top-center', 'bottom-center', 'bottom-right'),
  pomodoroFloat: oneOf('ask', 'float', 'background'),
  autoNotes: bool,
  briefingDefault: oneOf('ask', 'always', 'never'),
  doneDays: num(1, 7),
  launchAnimation: bool,
  calendarTasks: bool,
  autoProvider: oneOf('claude', 'gemini'),
  classmateVoice: oneOf('off', 'on'),
  classmateVoiceModel: oneOf('parakeet-v2', 'parakeet-v3'),
  provider: oneOf('claude', 'gemini', 'classmate'),
  pomodoro: (v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    const p = v as Record<string, unknown>;
    return Object.keys(p).length === 3 && num(5, 180)(p.work) && num(1, 60)(p.rest) && num(1, 12)(p.rounds);
  },
};

/** Only the allowed keys with valid values; everything else is dropped silently. */
export function cleanSettings(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, ok] of Object.entries(SYNCED_SETTINGS)) {
    const v = (raw as Record<string, unknown>)[k];
    if (v !== undefined && ok(v)) out[k] = v;
  }
  return out;
}

export type FocusSession = { id: string; day: string; minutes: number };
/** A finished Pomodoro work block: a client-made id (so a retry is never counted twice), the local day, minutes. */
export function cleanFocus(raw: unknown): FocusSession[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 50)
    .filter((s): s is FocusSession => !!s && typeof s === 'object' && isUuid((s as FocusSession).id) && isDay((s as FocusSession).day) && Number.isInteger((s as FocusSession).minutes) && (s as FocusSession).minutes >= 1 && (s as FocusSession).minutes <= 240)
    .map((s) => ({ id: s.id.toLowerCase(), day: s.day, minutes: s.minutes }));
}

export type UsageReport = { day: string; answers: number; light: number; standard: number; heavy: number; tokens: number; autoRuns: number };
export function cleanUsage(raw: unknown): UsageReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const u = raw as Record<string, unknown>;
  const n = (k: string, hi: number) => (Number.isInteger(u[k]) && (u[k] as number) >= 0 && (u[k] as number) <= hi ? (u[k] as number) : null);
  const vals = { answers: n('answers', 100_000), light: n('light', 100_000), standard: n('standard', 100_000), heavy: n('heavy', 100_000), tokens: n('tokens', 1e11), autoRuns: n('autoRuns', 10_000) };
  if (!isDay(u.day) || Object.values(vals).some((v) => v === null)) return null;
  return { day: u.day, ...(vals as Record<keyof typeof vals, number>) };
}

// ---------- tasks + timer sync ----------
export type SyncTask = {
  id: string; title: string; at: number | null; dayOnly: boolean; done: boolean; doneAt: number | null;
  source: 'you' | 'classmate' | 'auto' | 'classroom'; ref: string | null; createdAt: number; updatedAt: number; deleted: boolean;
};
/** The running timer: a Pomodoro, or a plain countdown (rounds 1, rest 0). Times are epoch ms. */
export type SyncTimer = { work: number; rest: number; rounds: number; startedAt: number; pausedAt: number | null; label: string | null };

export const isTaskId = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(s);
const isMs = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 8.64e15;
const SOURCES = ['you', 'classmate', 'auto', 'classroom'] as const;
/** Control characters out, whitespace squeezed, 300 characters at most. */
export const cleanTitle = (t: unknown) => (typeof t === 'string' ? t.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) : '');

/** One task as a device sent it → the stored shape, or null if it can't be stored. */
export function cleanTask(raw: unknown): SyncTask | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const t = raw as Record<string, unknown>;
  if (!isTaskId(t.id) || !isMs(t.updatedAt)) return null;
  const deleted = t.deleted === true;
  const title = cleanTitle(t.title);
  if (!deleted && !title) return null;
  return {
    id: t.id,
    title: deleted ? '' : title, // a deleted task keeps no words on the server
    at: deleted ? null : isMs(t.at) ? t.at : null,
    dayOnly: !deleted && t.dayOnly === true,
    done: !deleted && t.done === true,
    doneAt: !deleted && isMs(t.doneAt) ? t.doneAt : null,
    source: (SOURCES as readonly string[]).includes(t.source as string) ? (t.source as SyncTask['source']) : 'you',
    ref: !deleted && typeof t.ref === 'string' && /^[0-9]{1,24}\/[0-9]{1,24}$/.test(t.ref) ? t.ref : null,
    createdAt: isMs(t.createdAt) ? t.createdAt : t.updatedAt,
    updatedAt: t.updatedAt,
    deleted,
  };
}
export function cleanTasks(raw: unknown): SyncTask[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SyncTask[] = [];
  for (const r of raw.slice(0, 500)) {
    const t = cleanTask(r);
    if (t && !seen.has(t.id)) (seen.add(t.id), out.push(t));
  }
  return out;
}

/** A timer value: null = no timer running. Anything malformed is also null (treated as "stopped"). */
export function cleanTimer(raw: unknown): SyncTimer | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  const int = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  if (!int(p.work, 1, 600) || !int(p.rest, 0, 60) || !int(p.rounds, 1, 12) || !isMs(p.startedAt)) return null;
  return {
    work: Math.round(p.work as number), rest: Math.round(p.rest as number), rounds: Math.round(p.rounds as number),
    startedAt: p.startedAt as number, pausedAt: isMs(p.pausedAt) ? (p.pausedAt as number) : null,
    label: typeof p.label === 'string' && p.label.trim() ? cleanTitle(p.label).slice(0, 60) : null,
  };
}
/** {data, updatedAt} → the timer change to store, or null when there's no (valid) timer change in the request. */
export function cleanTimerChange(raw: unknown): { data: SyncTimer | null; updatedAt: number } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  if (!isMs(c.updatedAt)) return null;
  return { data: cleanTimer(c.data), updatedAt: c.updatedAt };
}

/** The code email. Plain words; no links (a link-in-email sign-in is what phishing copies). */
export function codeEmail(code: string): { subject: string; text: string; html: string } {
  const text = `Your Classmate code is ${code}\n\nType it into Classmate to sign in. It works for 10 minutes.\n\nDidn't ask for this? Ignore this email. Nobody can sign in without the code.\n`;
  const html = `<!doctype html><html><body style="margin:0;padding:32px;background:#fafaf8;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#101214"><div style="max-width:420px;margin:0 auto;background:#fff;border:1px solid #e7e5e0;border-radius:16px;padding:28px"><div style="font-size:15px;font-weight:600;margin-bottom:18px">Classmate</div><div style="font-size:14px;color:#55585c;margin-bottom:8px">Your sign-in code</div><div style="font-size:34px;font-weight:700;letter-spacing:6px;margin-bottom:18px">${code}</div><div style="font-size:13.5px;line-height:1.55;color:#55585c">Type it into Classmate to sign in. It works for 10 minutes.<br><br>Didn’t ask for this? Ignore this email. Nobody can sign in without the code.</div></div></body></html>`;
  return { subject: `${code} is your Classmate code`, text, html };
}
