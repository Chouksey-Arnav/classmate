// Tasks ⇄ Google Calendar, two ways. PURE MODULE (unit-tested); the network calls are in src/main/calendar.ts.
// A task with a time becomes a Calendar event Classmate owns (tagged in the event's private properties). Classmate
// pushes every change it makes; every few minutes it pulls the events back and applies what changed in Calendar:
//   - check off in Classmate → the event's name gets "✓ " and turns grey; uncheck → back to normal
//   - put ✓ (or "done:") at the start of the event's name in Calendar → checked off in Classmate, and back
//   - move or rename the event in Calendar → the task moves / is renamed (and its reminder follows)
//   - delete the event in Calendar → the task stays in Classmate, just no longer on your calendar
// Google Calendar events have no checkbox of their own; the ✓ prefix is the check mark both sides understand.

import type { Task } from './types.ts';

export const DONE_MARK = '✓ ';
const DONE_PREFIX = /^\s*(?:✓|✔|☑|✅|\[x\]|done\s*[:\-–—])\s*/i;
/** Google Calendar's "Graphite" colour, for finished tasks. */
export const DONE_COLOR = '8';
export const TASK_MINUTES = 30;

export type TaskEventBody = {
  summary: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  colorId: string | null;
  extendedProperties: { private: Record<string, string> };
  source: { title: string; url: string };
};

/** The event as Google returns it, reduced to what sync needs. */
export type RemoteEvent = {
  id: string;
  status: string;
  summary?: string;
  start?: { dateTime?: string; date?: string };
  updated: string;
  taskId?: string;
};

/** "YYYY-MM-DD" in local time. */
export function localDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Local midnight of "YYYY-MM-DD". */
export const fromLocalDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
};

/** A task can go on the calendar only once it has a day or a time. */
export const syncable = (t: Task) => typeof t.at === 'number' && Number.isFinite(t.at);

export function eventForTask(t: Task, tz: string): TaskEventBody {
  const at = t.at!;
  const timing = t.dayOnly
    ? { start: { date: localDate(at) }, end: { date: localDate(new Date(at).setDate(new Date(at).getDate() + 1)) } }
    : { start: { dateTime: new Date(at).toISOString(), timeZone: tz }, end: { dateTime: new Date(at + TASK_MINUTES * 60_000).toISOString(), timeZone: tz } };
  return {
    summary: (t.done ? DONE_MARK : '') + t.title,
    ...timing,
    colorId: t.done ? DONE_COLOR : null,
    extendedProperties: { private: { classmate: 'task', classmateTaskId: t.id } },
    source: { title: 'Classmate', url: 'https://classmate.app' },
  };
}

export function readSummary(summary: string | undefined): { done: boolean; title: string } {
  const s = (summary ?? '').trim();
  const done = DONE_PREFIX.test(s);
  return { done, title: (done ? s.replace(DONE_PREFIX, '') : s).trim() };
}

export type Merge = { kind: 'none' } | { kind: 'unlink' } | { kind: 'patch'; patch: Partial<Task> };

/** What a pulled event means for its task. Only acts when the event changed since Classmate last saw it. */
export function mergeRemote(t: Task, e: RemoteEvent, now = Date.now()): Merge {
  if (e.status === 'cancelled') return { kind: 'unlink' };
  const updated = Date.parse(e.updated);
  if (!Number.isFinite(updated) || updated <= (t.calendarSynced ?? 0)) return { kind: 'none' };
  const patch: Partial<Task> = { calendarSynced: updated };
  const { done, title } = readSummary(e.summary);
  if (title && title !== t.title) patch.title = title.slice(0, 200);
  if (done !== t.done) {
    patch.done = done;
    patch.doneAt = done ? now : undefined;
  }
  let at: number | null = null;
  let dayOnly = false;
  if (e.start?.dateTime) at = Date.parse(e.start.dateTime);
  else if (e.start?.date) {
    // All-day: due that day; the reminder rings at 8 AM (same rule as "essay MON").
    at = fromLocalDate(e.start.date) + 8 * 3_600_000;
    dayOnly = true;
  }
  if (at !== null && Number.isFinite(at) && (at !== t.at || dayOnly !== !!t.dayOnly)) {
    patch.at = at;
    patch.dayOnly = dayOnly || undefined;
    if (at > now) patch.remindedAt = undefined; // moved later: remind again at the new time
  }
  return { kind: 'patch', patch };
}

/** Today's open tasks for "Add today to Calendar": anything due today, plus undated ones (given today, all day). */
export function todaysTasks(tasks: Task[], now = Date.now()): Task[] {
  const today = localDate(now);
  return tasks.filter((t) => !t.done && !t.calendarEventId && (t.at === null || localDate(t.at) === today));
}

/** A task that came from another device (the iPhone, the web, another computer) has no Calendar link here yet. If
 *  Classmate already put it on this Google calendar from elsewhere, link that event instead of making a second one. */
export const adoptable = (t: Pick<Task, 'calendarEventId'>, e: Pick<RemoteEvent, 'status' | 'taskId'>) =>
  !t.calendarEventId && e.status !== 'cancelled' && !!e.taskId;

/** Whether a change that arrived from another device needs this computer's Calendar event updated. */
export const calendarFieldsChanged = (a: Pick<Task, 'title' | 'at' | 'dayOnly' | 'done'> | undefined, b: Pick<Task, 'title' | 'at' | 'dayOnly' | 'done'>) =>
  !a || a.title !== b.title || a.at !== b.at || !!a.dayOnly !== !!b.dayOnly || !!a.done !== !!b.done;
