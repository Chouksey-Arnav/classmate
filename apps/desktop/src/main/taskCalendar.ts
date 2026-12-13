// Tasks ⇄ Google Calendar, the network half. Rules (what wins, what ✓ means) are in shared/taskSync.ts.
// Push: every task change Classmate makes goes out right away, one request at a time per task (so "add" then a quick
// "check off" can't create two events). Pull: every 2 minutes, on wake and when a Classmate window gets focus.
// Never throws to the caller: Calendar being offline must not break checking off a task.

import { eventForTask, mergeRemote, syncable, todaysTasks } from '../shared/taskSync.ts';
import { calendarConnected, deleteTaskEvent, listTaskEvents, putTaskEvent } from './calendar.ts';
import { reschedule } from './scheduler.ts';
import { getState, update } from './store.ts';

const on = () => calendarConnected() && getState().settings.calendarTasks !== false;
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const queues = new Map<string, Promise<unknown>>();
let lastError = '';
export const taskSyncError = () => lastError;

function queued(taskId: string, job: () => Promise<void>): Promise<void> {
  const run = (queues.get(taskId) ?? Promise.resolve())
    .then(job)
    .then(() => void (lastError = ''))
    .catch((e: Error) => void (lastError = e.message));
  queues.set(taskId, run);
  void run.finally(() => queues.get(taskId) === run && queues.delete(taskId));
  return run;
}

/** Mirror one task's current state to its event (create, update, or nothing if it has no day/time yet). */
export function pushTask(taskId: string): Promise<void> {
  if (!on()) return Promise.resolve();
  return queued(taskId, async () => {
    const t = getState().tasks.find((x) => x.id === taskId);
    if (!t || !syncable(t)) return;
    const r = await putTaskEvent(eventForTask(t, tz()), t.calendarEventId);
    // Deleted in Calendar since we last looked: they took it off on purpose, so don't put it back.
    if (r === 'gone') return void update((s) => {
      const x = s.tasks.find((y) => y.id === taskId);
      if (x) (x.calendarEventId = undefined), (x.calendarSynced = undefined);
    });
    update((s) => {
      const x = s.tasks.find((y) => y.id === taskId);
      if (x) (x.calendarEventId = r.id), (x.calendarSynced = r.updated);
    });
  });
}

/** The task was deleted in Classmate: take its event off the calendar too. */
export function removeTaskEvent(taskId: string, eventId: string | undefined): Promise<void> {
  if (!eventId || !calendarConnected()) return Promise.resolve();
  return queued(taskId, () => deleteTaskEvent(eventId));
}

let pulling: Promise<number> | null = null;
/** Apply what changed in Calendar. Returns how many tasks changed. */
export function pullTasks(): Promise<number> {
  if (!on()) return Promise.resolve(0);
  pulling ??= (async () => {
    try {
      const events = await listTaskEvents();
      let changed = 0;
      for (const e of events) {
        const t = getState().tasks.find((x) => x.id === e.taskId);
        if (!t || t.calendarEventId !== e.id || queues.has(t.id)) continue; // ours is in flight: it wins this round
        const m = mergeRemote(t, e);
        if (m.kind === 'none') continue;
        changed++;
        update((s) => {
          const x = s.tasks.find((y) => y.id === t.id);
          if (!x) return;
          if (m.kind === 'unlink') (x.calendarEventId = undefined), (x.calendarSynced = undefined);
          else Object.assign(x, m.patch);
        });
      }
      if (changed) reschedule();
      lastError = '';
      return changed;
    } catch (err) {
      lastError = (err as Error).message;
      return 0;
    } finally {
      pulling = null;
    }
  })();
  return pulling;
}

/** Open tasks with a day or time that aren't on the calendar yet (from today on). Run after connecting / turning sync on. */
export async function pushAllPending(): Promise<number> {
  if (!on()) return 0;
  const today = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
  const list = getState().tasks.filter((t) => !t.done && !t.calendarEventId && syncable(t) && t.at! >= today);
  await Promise.all(list.map((t) => pushTask(t.id)));
  return list.length;
}

/** "Add today to Google Calendar": today's tasks go on, and ones with no day get today (all day). */
export async function pushToday(): Promise<string> {
  if (!calendarConnected()) throw new Error('Connect Google Calendar first: Settings → Integrations.');
  const list = todaysTasks(getState().tasks);
  if (!list.length) return 'Everything for today is already on your calendar.';
  const eight = new Date(new Date().setHours(8, 0, 0, 0)).getTime();
  update((s) => {
    for (const t of s.tasks) if (list.some((x) => x.id === t.id) && t.at === null) (t.at = eight), (t.dayOnly = true);
  });
  // "Add today" is an explicit ask: it works even if automatic sync is off.
  await Promise.all(
    list.map((t) =>
      queued(t.id, async () => {
        const cur = getState().tasks.find((x) => x.id === t.id);
        if (!cur) return;
        const r = await putTaskEvent(eventForTask(cur, tz()), cur.calendarEventId);
        if (r === 'gone') return;
        update((s) => {
          const x = s.tasks.find((y) => y.id === t.id);
          if (x) (x.calendarEventId = r.id), (x.calendarSynced = r.updated);
        });
      }),
    ),
  );
  reschedule();
  if (lastError) throw new Error(lastError);
  return `Added ${list.length} task${list.length === 1 ? '' : 's'} to Google Calendar for today.`;
}
