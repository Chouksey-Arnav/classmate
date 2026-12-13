// Classmate account rules on the desktop side: what syncs, which local day a Pomodoro counts for, what usage report
// goes up. PURE MODULE (tested in __tests__/account.test.ts). The allow-lists themselves live in
// supabase/functions/api/rules.ts so the server and the app can never disagree about them.
import { cleanSettings, cleanUsage, type FocusSession, type UsageReport } from '../../../../supabase/functions/api/rules.ts';
import type { Settings } from './types.ts';
import type { UsageDay } from './effort.ts';

export { AGE_BANDS, GRADES, TERMS_VERSION, normEmail, isCode, type AgeBand, type Grade, type FocusSession } from '../../../../supabase/functions/api/rules.ts';

/** What this computer knows about the signed-in account (the token itself is in secrets.ts, never here). */
export type AccountInfo = {
  /** Kept on this computer only, to show "Signed in as …". The server never has it. */
  email: string;
  id: string;
  ageBand: string;
  plan: string;
  grade: string | null;
  focusGoalMin: number | null;
  /** Last 14 days of finished Pomodoro focus, from the server: [{day, minutes}]. */
  focus: { day: string; minutes: number }[];
  settingsRev: number;
  syncedAt: number;
};

/** The part of Settings that syncs between computers. Name, writing style, Google account etc. never do. */
export const syncedSettings = (s: Settings): Record<string, unknown> => cleanSettings(s);

/** Apply settings that came from the server: only allowed keys with valid values, never anything else. */
export function applySynced(s: Settings, remote: unknown): Settings {
  return { ...s, ...(cleanSettings(remote) as Partial<Settings>) };
}

/** Stable comparison key for the synced subset (key order can differ between a local and a server copy). */
export const syncKey = (o: Record<string, unknown>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));

/** The student's own calendar day, YYYY-MM-DD in local time (the server has no time zone for them, on purpose). */
export function localDay(at: number | Date = Date.now()): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Is this Pomodoro edge the end of a work block (as opposed to the end of a break)? Matches pomodoro.ts boundaries. */
export function isWorkEnd(p: { work: number; rest: number; rounds: number; startedAt: number }, at: number): boolean {
  const MIN = 60_000;
  for (let round = 1; round <= p.rounds; round++) {
    const end = p.startedAt + (round - 1) * (p.work + p.rest) * MIN + p.work * MIN;
    if (Math.abs(end - at) < 1000) return true;
  }
  return false;
}

export function focusSession(id: string, minutes: number, at: number = Date.now()): FocusSession {
  return { id, day: localDay(at), minutes: Math.max(1, Math.min(240, Math.round(minutes))) };
}

/** Today's numbers for the server: counts and tokens only, never what was asked. */
export function usageReport(u: UsageDay | null | undefined, autoRuns: number): UsageReport | null {
  if (!u) return null;
  return cleanUsage({ day: u.day, answers: u.answers, light: u.byGrade.light, standard: u.byGrade.standard, heavy: u.byGrade.heavy, tokens: u.tokens, autoRuns });
}

/** Plain words for the server's error codes. */
export function accountError(code: string, extra: { retryAfter?: number; triesLeft?: number | null } = {}): string {
  const mins = Math.max(1, Math.ceil((extra.retryAfter ?? 60) / 60));
  switch (code) {
    case 'bad_email': return 'That doesn’t look like an email address.';
    case 'too_soon': return `A code is already on its way. You can ask for a new one in ${extra.retryAfter ?? 45} seconds.`;
    case 'too_many': return `Too many tries. Wait ${mins} minute${mins === 1 ? '' : 's'} and try again.`;
    case 'wrong_code': return extra.triesLeft === 0 || extra.triesLeft == null ? 'That code isn’t right.' : `That code isn’t right. ${extra.triesLeft} ${extra.triesLeft === 1 ? 'try' : 'tries'} left.`;
    case 'too_many_tries': return 'Too many wrong codes. Ask for a new one.';
    case 'expired': return 'That code has expired. Ask for a new one.';
    case 'bad_age': return 'Pick your age range.';
    case 'must_agree': return 'You need to agree to the Terms and Privacy Policy to make an account.';
    case 'email_not_configured': return 'Sign-in emails aren’t set up on the server yet.';
    case 'email_failed': return 'We couldn’t send the email. Check the address and try again.';
    case 'signed_out': return 'You were signed out. Sign in again.';
    case 'offline': return 'Can’t reach Classmate’s server. Check your internet and try again.';
    case 'not_configured': return 'Accounts aren’t switched on in this version of Classmate yet.';
    default: return 'Something went wrong on our side. Try again in a minute.';
  }
}
