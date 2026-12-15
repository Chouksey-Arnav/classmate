// Gmail, read-only, on the same Google sign-in as Calendar (scope in calendar.ts GMAIL_SCOPES). Every sync: the last
// two weeks of mail (no promotions or social), only the subject, sender, date and Google's short snippet of each new
// message; never bodies or attachments. Rules (what's an assignment, who's a teacher) are in shared/gmail.ts and run
// here, on this computer: no mail goes to the AI or to Classmate's server, so reading it costs no credits.
import { GMAIL_QUERY, readSchoolMail, type MailMeta } from '../shared/gmail.ts';
import type { Task } from '../shared/types.ts';
import { connectCalendar, gmailGranted, googleToken } from './calendar.ts';
import { addMemory } from './memory.ts';
import { getState, id, update } from './store.ts';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
type Json = Record<string, any>;

async function get(path: string, params: [string, string][] = []): Promise<Json> {
  const u = new URL(`${API}${path}`);
  for (const [k, v] of params) u.searchParams.append(k, v);
  const res = await fetch(u, { headers: { authorization: `Bearer ${await googleToken()}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res) throw new Error('Can’t reach Gmail. Are you online?');
  if (res.status === 401 || res.status === 403) throw new Error('Gmail said no. Connect it again in Settings → Integrations. A school account may block outside apps.');
  if (!res.ok) throw new Error(`Gmail error (${res.status}).`);
  return res.json() as Promise<Json>;
}

const header = (m: Json, name: string) => String((m.payload?.headers as Json[] | undefined)?.find((h) => String(h.name).toLowerCase() === name)?.value ?? '');

/** Read a few at a time: Gmail allows plenty, but a burst of 40 at once trips its per-second limit. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

export type GmailDeps = { addTask: (task: Task) => void };
let deps: GmailDeps | null = null;
let running: Promise<string> | null = null;

/** Pull new school mail and turn it into tasks and teacher facts. Returns a one-line summary for the student. */
export function syncGmail(): Promise<string> {
  running ??= doSync().finally(() => (running = null));
  return running;
}

async function doSync(): Promise<string> {
  if (!gmailGranted()) throw new Error('Gmail isn’t connected. Connect it in Settings → Integrations.');
  const listed = await get('/messages', [['q', GMAIL_QUERY], ['maxResults', '60']]);
  const seen = new Set(getState().gmail?.seen ?? []);
  const fresh = ((listed.messages as Json[] | undefined) ?? []).map((m) => String(m.id)).filter((x) => !seen.has(x)).slice(0, 40);
  const mail = (await pool(fresh, 6, (mid) => get(`/messages/${mid}`, [['format', 'metadata'], ['metadataHeaders', 'Subject'], ['metadataHeaders', 'From'], ['metadataHeaders', 'Date']]).catch(() => null)))
    .filter((m): m is Json => !!m)
    .map((m): MailMeta => ({ id: String(m.id), from: header(m, 'from'), subject: header(m, 'subject'), snippet: String(m.snippet ?? '').slice(0, 300), date: Number(m.internalDate) || Date.now() }));
  const now = new Date();
  const { assignments, teachers } = readSchoolMail(mail, seen, now);
  // Already in Tasks (typed by the student, or from Classroom): don't add it twice.
  const have = new Set(getState().tasks.flatMap((t) => [t.title.toLowerCase(), (t.classroomTitle ?? '').toLowerCase()]).filter(Boolean));
  const taken = new Set(getState().tasks.map((t) => t.gmailId).filter(Boolean));
  let added = 0;
  for (const a of assignments) {
    if (have.has(a.title.toLowerCase()) || taken.has(a.gmailId)) continue;
    if (a.at && a.at < now.getTime() - 86_400_000) continue; // already past: not worth a reminder now
    deps?.addTask({ id: id(), title: a.title, at: a.at, dayOnly: a.dayOnly || undefined, done: false, createdAt: Date.now(), source: 'classmate', gmailId: a.gmailId });
    added++;
  }
  let learned = 0;
  // No "subject:" form here: each teacher is their own fact (a shared subject would make each replace the last).
  const known = getState().memories.map((m) => m.text.toLowerCase());
  for (const t of teachers) {
    if (known.some((k) => k.includes(t.toLowerCase()))) continue; // already in Memory, e.g. "Bio teacher: Ms. Ortiz"
    if (addMemory(`${t} is one of your teachers (emails you)`, 'gmail') === 'Remembered.') learned++;
  }
  update((s) => {
    const all = [...mail.map((m) => m.id), ...(s.gmail?.seen ?? [])];
    s.gmail = { seen: [...new Set(all)].slice(0, 500), syncedAt: Date.now(), added: (s.gmail?.added ?? 0) + added };
  });
  if (!added && !learned) return mail.length ? `Read ${mail.length} new email${mail.length === 1 ? '' : 's'}. Nothing new to do.` : 'No new email since last time.';
  return `From Gmail: ${added ? `${added} new assignment${added === 1 ? '' : 's'} in Tasks` : ''}${added && learned ? ', ' : ''}${learned ? `${learned} teacher${learned === 1 ? '' : 's'} in Memory` : ''}.`;
}

/** Ask for read-only Gmail access (added to the existing Google sign-in), then sync once. */
export async function connectGmail(): Promise<string> {
  await connectCalendar('gmail');
  if (!gmailGranted()) throw new Error('Google didn’t give Gmail access. Try again and tick the Gmail box on Google’s page.');
  update((s) => void (s.settings.gmailSync = true));
  return syncGmail();
}

/** Stop reading Gmail. Google keeps the grant until the student removes it at myaccount.google.com/permissions. */
export function stopGmail() {
  update((s) => void ((s.settings.gmailSync = false), (s.gmail = { seen: s.gmail?.seen ?? [], syncedAt: 0, added: 0 })));
}

/** Background sync: every 30 minutes, quietly. Errors are kept for Settings → Integrations. */
export function startGmailSync(d: GmailDeps) {
  deps = d;
  const tick = () => {
    if (getState().settings.gmailSync && gmailGranted()) void syncGmail().catch((e: Error) => update((s) => void (s.gmail = { seen: s.gmail?.seen ?? [], syncedAt: s.gmail?.syncedAt ?? 0, added: s.gmail?.added ?? 0, error: e.message })));
  };
  setTimeout(tick, 25_000);
  setInterval(tick, 30 * 60_000);
  return tick;
}
