// Plan actions with side effects (store + local notifications). The parsing they rely on is pure and tested.
import { cancel, scheduleAt } from '../notify.ts';
import { actions, getState, type Task } from '../store.ts';
import { boundaries, pause, resume, type Pomodoro } from './pomodoro.ts';
import { formatWhen, parseWhen } from './when.ts';

/** The nudge copy matters: "stop" and "submit" reminders should actually make a tired student act. */
export function nudge(title: string): { title: string; body: string } {
  if (/\b(stop|wrap up|bed|sleep)\b/i.test(title)) return { title: `⏰ ${title}`, body: 'Wrap it up. Save your work, submit what’s due, and call it a night.' };
  if (/\b(submit|turn in|due)\b/i.test(title)) return { title: `📤 ${title}`, body: 'Open it, give it one last look, and hit submit.' };
  return { title: `⏰ ${title}`, body: 'Classmate reminder. Tap to open your plan.' };
}

async function remindFor(t: Pick<Task, 'title' | 'at'>) {
  if (!t.at) return null;
  const n = nudge(t.title);
  return scheduleAt(t.at, n.title, n.body);
}

/** "bio test fri 8am", "remind me at 9 to stop". Returns the reply Classmate shows. */
export async function addFromText(text: string, source: Task['source'] = 'you'): Promise<string> {
  const p = parseWhen(text, new Date());
  if (!p.title) return 'What should I remind you about? Try “remind me at 9 to submit English”.';
  const task = actions.addTask({ title: p.title, at: p.at, dayOnly: p.dayOnly, source });
  const notifId = await remindFor(task);
  actions.patchTask(task.id, { notifId });
  if (!p.at) return `Added “${p.title}” to your plan. Want a time on it? Say “${p.title} at 7”.`;
  const when = formatWhen(p.at, new Date());
  return notifId ? `Got it: “${p.title}”, ${when}. I’ll ping you.` : `Added “${p.title}” for ${when}. Turn on notifications in iOS Settings so I can ping you.`;
}

export async function addBlocks(blocks: { title: string; at: number; minutes: number }[]): Promise<string> {
  let pinged = 0;
  for (const b of blocks) {
    const task = actions.addTask({ title: b.title, at: b.at, minutes: b.minutes, source: 'auto' });
    const notifId = await scheduleAt(b.at, `▶ ${b.title}`, `${b.minutes} min block. Start now.`);
    if (notifId) pinged++;
    actions.patchTask(task.id, { notifId });
  }
  const total = blocks.reduce((n, b) => n + b.minutes, 0);
  const head = `Added ${blocks.length} blocks (${total} min) to your plan, starting ${formatWhen(blocks[0].at, new Date())}.`;
  return pinged ? `${head} I’ll ping you at each one.` : `${head} Turn on notifications in iOS Settings so I can ping you.`;
}

export async function toggleDone(t: Task) {
  if (!t.done) await cancel([t.notifId]);
  actions.patchTask(t.id, { done: !t.done, notifId: t.done ? await remindFor(t) : null });
}

export async function removeTask(t: Task) {
  await cancel([t.notifId]);
  actions.removeTask(t.id);
}

// ---------- Pomodoro ----------
async function scheduleAll(p: Pomodoro) {
  const ids = await Promise.all(boundaries(p, Date.now()).map((b) => scheduleAt(b.at, b.title, b.body)));
  return ids.filter((x): x is string => !!x);
}

export async function startPomodoro(cfg: Omit<Pomodoro, 'startedAt'>): Promise<string> {
  await stopPomodoro();
  const p: Pomodoro = { ...cfg, startedAt: Date.now() };
  actions.setPomodoro({ ...p, notifIds: await scheduleAll(p) });
  return `Focus on: ${cfg.work} min work, ${cfg.rest} min break, ${cfg.rounds} rounds. Phone face down. I’ll call the breaks.`;
}

export async function pausePomodoro() {
  const cur = getState().pomodoro;
  if (!cur || cur.pausedAt) return;
  await cancel(cur.notifIds);
  actions.setPomodoro({ ...pause(cur, Date.now()), notifIds: [] });
}

export async function resumePomodoro() {
  const cur = getState().pomodoro;
  if (!cur?.pausedAt) return;
  const p = resume(cur, Date.now());
  actions.setPomodoro({ ...p, notifIds: await scheduleAll(p) });
}

export async function stopPomodoro() {
  const cur = getState().pomodoro;
  if (cur) await cancel(cur.notifIds);
  actions.setPomodoro(null);
}

// ---------- One-shot timer ("I'm showering, 10 min") ----------
export async function startTimer(minutes: number): Promise<string> {
  await stopTimer();
  const endsAt = Date.now() + minutes * 60_000;
  const notifId = await scheduleAt(endsAt, '⏱ Time’s up', `${minutes} minutes are up. Your plan is waiting in Classmate.`);
  actions.setTimer({ endsAt, minutes, notifId });
  return `Timer set: ${minutes} min. I’ll ping you at ${formatWhen(endsAt, new Date()).replace(/^Today /, '')}.`;
}

export async function stopTimer() {
  const t = getState().timer;
  if (t) await cancel([t.notifId]);
  actions.setTimer(null);
}
