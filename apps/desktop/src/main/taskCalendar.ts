// Tasks ⇄ Google Calendar, the network half. Rules (what wins, what ✓ means) are in shared/taskSync.ts.
// Push: every task change Classmate makes goes out right away, one request at a time per task (so "add" then a quick
// "check off" can't create two events). Pull: every 2 minutes, on wake and when a Classmate window gets focus.
// Never throws to the caller: Calendar being offline must not break checking off a task. A push that fails (offline,
// Google hiccup) is remembered and retried on every pull until it goes through.

import { adoptable, eventForTask, mergeRemote, syncable, todaysTasks } from '../shared/taskSync.ts';
import { calendarConnected, deleteTaskEvent, listTaskEvents, putTaskEvent } from './calendar.ts';
import { reschedule } from './scheduler.ts';
import { getState, update } from './store.ts';

const on = () => calendarConnected() && getState().settings.calendarTasks !== false;
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const queues = new Map<string, Promise<boolean>>();
/** Tasks whose last push failed: retried on every pull. */
const failed = new Set<string>();
let lastError = '';
export const taskSyncError = () => lastError;

/** Runs one Calendar operation for a task after any earlier one for the same task. Resolves true if it worked. */
function queued(taskId: string, job: () => Promise<void>): Promise<boolean> {
  const run = (queues.get(taskId) ?? Promise.resolve(true))
    .then(job)
    .then(() => (failed.delete(taskId), true))
    .catch((e: Error) => ((lastError = e.message), failed.add(taskId), false));
  queues.set(taskId, run);
  void run.finally(() => queues.get(taskId) === run && queues.delete(taskId));
  return run;
}

/** Create or update the task's event, then store its id. If the task was deleted while the request was in flight,
 *  delete the event it just made, so nothing is left orphaned on the calendar. */
async function putAndLink(taskId: string) {
  const t = getState().tasks.find((x) => x.id === taskId);
  if (!t || !syncable(t)) return;
  const r = await putTaskEvent(eventForTask(t, tz()), t.calendarEventId);
  if (!getState().tasks.some((x) => x.id === taskId)) {
    if (r !== 'gone') await deleteTaskEvent(r.id);
    return;
  }
  update((s) => {
    const x = s.tasks.find((y) => y.id === taskId);
    if (!x) return;
    // 'gone' = deleted in Calendar since we last looked: they took it off on purpose, so don't put it back.
    if (r === 'gone') (x.calendarEventId = undefined), (x.calendarSynced = undefined);
    else (x.calendarEventId = r.id), (x.calendarSynced = r.updated);
  });
}

/** Mirror one task's current state to its event (create, update, or nothing if it has no day/time yet). */
export function pushTask(taskId: string): Promise<boolean> {
  if (!on()) return Promise.resolve(true);
  return queued(taskId, () => putAndLink(taskId));
}

/** The task was deleted in Classmate: take its event off the calendar too. Queued behind any create still in flight
 *  (that one deletes its own new event when it sees the task is gone). */
export function removeTaskEvent(taskId: string, eventId: string | undefined): Promise<boolean> {
  failed.delete(taskId);
  if (!calendarConnected()) return Promise.resolve(true);
  return queued(taskId, async () => {
    if (eventId) await deleteTaskEvent(eventId);
  }).then((ok) => (failed.delete(taskId), ok)); // nothing left to retry for a deleted task
}

let pulling: Promise<number> | null = null;
/** Apply what changed in Calendar. Returns how many tasks changed. */
export function pullTasks(): Promise<number> {
  if (!on()) return Promise.resolve(0);
  pulling ??= (async () => {
    try {
      // First, anything that didn't go out last time (e.g. we were offline).
      for (const tid of [...failed]) if (!getState().tasks.some((t) => t.id === tid)) failed.delete(tid);
      await Promise.all([...failed].map((tid) => pushTask(tid)));
      const events = await listTaskEvents();
      let changed = 0;
      for (const e of events) {
        const t = getState().tasks.find((x) => x.id === e.taskId);
        if (t && adoptable(t, e) && !queues.has(t.id)) {
          // Already on this calendar (put there from another device): link it and bring it in line with the task,
          // which is the newer copy, instead of making a second event.
          update((s) => {
            const x = s.tasks.find((y) => y.id === t.id);
            if (x && !x.calendarEventId) (x.calendarEventId = e.id), (x.calendarSynced = Date.parse(e.updated) || 0);
          });
          void pushTask(t.id);
          continue;
        }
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
      if (!failed.size) lastError = '';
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
  // "Add today" is an explicit ask: it works even if automatic sync is off. Each push reports its own result.
  const results = await Promise.all(list.map((t) => queued(t.id, () => putAndLink(t.id))));
  reschedule();
  const bad = results.filter((ok) => !ok).length;
  if (bad) throw new Error(`${bad === list.length ? 'Couldn’t add them' : `Added ${list.length - bad}, but ${bad} didn’t go through`}: ${lastError}. ${on() ? 'Classmate will keep trying.' : 'Try again in a moment.'}`);
  return `Added ${list.length} task${list.length === 1 ? '' : 's'} to Google Calendar for today.`;
}

/** Tasks changed or removed on another device (account sync, main/sync.ts): keep this computer's Calendar events in
 *  step. Changed tasks already on the calendar are pushed; removed ones take their event off; new ones go on after a
 *  pull, so an event another computer already made is linked rather than duplicated. */
export function tasksChangedElsewhere(changed: string[], removed: { id: string; eventId?: string }[]) {
  if (!calendarConnected()) return;
  for (const r of removed) if (r.eventId) void removeTaskEvent(r.id, r.eventId);
  // A task removed before this computer linked its event (another computer made it) has no event id here: find its
  // event by the task id Classmate stamps on every event, so it doesn't stay on the calendar.
  const unlinked = new Set(removed.filter((r) => !r.eventId).map((r) => r.id));
  if (unlinked.size)
    void listTaskEvents()
      .then((events) => {
        for (const e of events) if (e.taskId && unlinked.has(e.taskId) && e.status !== 'cancelled') void removeTaskEvent(e.taskId, e.id);
      })
      .catch(() => {});
  if (!on()) return;
  for (const id of changed) if (getState().tasks.find((t) => t.id === id)?.calendarEventId) void pushTask(id);
  void pullTasks().then(pushAllPending);
}
