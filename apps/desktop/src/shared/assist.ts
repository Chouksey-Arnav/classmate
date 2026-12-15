// Rules behind Classmate's own helper tools (Auto mode's list_tasks, complete_task, remind_me with repeat,
// snooze_reminder, forget, start_focus, save_routine) and routines run with no model. PURE MODULE (unit-tested).
// The ideas come from desktop assistants in general (Jarvis-style "skills" and reminders); the code is Classmate's own.

export type Repeat = 'daily' | 'weekdays' | 'weekly';
type TaskLike = { id: string; title: string; done: boolean; at: number | null };
type MemLike = { id: string; text: string };

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));
const STOP = new Set(['the', 'my', 'a', 'an', 'to', 'for', 'of', 'on', 'in', 'and', 'that', 'this', 'task', 'reminder', 'about']);

/** The one item whose words include every word asked for, or null when none or several fit (never guess). */
function pickOne<T>(items: T[], text: (t: T) => string, asked: string): T | null {
  const want = words(asked);
  if (!want.length) return null;
  const exact = items.filter((i) => text(i).toLowerCase().trim() === asked.toLowerCase().trim());
  if (exact.length === 1) return exact[0];
  const hits = items.filter((i) => {
    const have = new Set(words(text(i)));
    return want.every((w) => have.has(w) || [...have].some((h) => h.startsWith(w) && w.length >= 4));
  });
  return hits.length === 1 ? hits[0] : null;
}

/** An open task by what the student or the model called it ("the bio essay"). */
export const findTask = <T extends TaskLike>(tasks: T[], asked: string) => pickOne(tasks.filter((t) => !t.done), (t) => t.title, asked);
/** A fact in Memory by what it's about ("my bio teacher"). */
export const findMemory = <T extends MemLike>(mems: T[], asked: string) => pickOne(mems, (m) => m.text, asked);

/** Open tasks as short lines for the model, soonest first, with ids it can hand back. */
export function taskLines(tasks: TaskLike[], fmt: (at: number) => string, max = 25): string {
  const open = tasks.filter((t) => !t.done).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)).slice(0, max);
  if (!open.length) return 'No open tasks.';
  return open.map((t) => `- ${t.title}${t.at ? ` (${fmt(t.at)})` : ''}`).join('\n');
}

/** "every day" / "weekdays" / "every Monday" → a repeat, or null. */
export function repeatFrom(said: string | undefined | null): Repeat | null {
  const t = String(said ?? '').toLowerCase();
  if (/\b(daily|every ?day|each day|every night|every morning|nightly)\b/.test(t)) return 'daily';
  if (/\b(weekdays?|every school ?day|school nights?|mon(?:day)?[- ]fri(?:day)?)\b/.test(t)) return 'weekdays';
  if (/\b(weekly|every week|each week|every (?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)\b/.test(t)) return 'weekly';
  return null;
}

/** When a repeating reminder comes back after it's done: same time of day, next day / school day / week, and never
 *  in the past (a reminder checked off three days late still comes back from today). */
export function nextRepeat(at: number, repeat: Repeat, now: number): number {
  const d = new Date(at);
  const step = () => d.setDate(d.getDate() + (repeat === 'weekly' ? 7 : 1));
  step();
  const ok = () => d.getTime() > now && (repeat !== 'weekdays' || (d.getDay() !== 0 && d.getDay() !== 6));
  for (let i = 0; i < 400 && !ok(); i++) step();
  return d.getTime();
}

/** A focus block the model asked for, made safe: 5–120 minutes of work, 1–8 rounds, a 5-minute break between. */
export function focusPlan(minutes: unknown, rounds: unknown): { work: number; rest: number; rounds: number } {
  const n = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);
  const r = n(rounds, 1, 8, 1);
  return { work: n(minutes, 5, 120, 25), rest: r > 1 ? 5 : 0, rounds: r };
}

// ---------- routines: one phrase → several opens and a focus block, replayed with no model ----------
export type RoutineStep = { open: string } | { focus: number };
export type Routine = { id: string; name: string; steps: RoutineStep[]; createdAt: number };

/** Clean a routine the model or the student wrote. Steps: "open Canvas", "open https://…", "focus 25". */
export function cleanRoutine(name: string, steps: string[]): { name: string; steps: RoutineStep[] } | { error: string } {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim().replace(/^["“]|["”]$/g, '').slice(0, 40);
  if (n.length < 3) return { error: 'Give the routine a short name, like “homework time”.' };
  const out: RoutineStep[] = [];
  for (const raw of (Array.isArray(steps) ? steps : []).slice(0, 8)) {
    const s = String(raw ?? '').trim();
    const f = /^(?:focus|pomodoro|timer)\s+(\d{1,3})\b/i.exec(s);
    if (f) { out.push({ focus: Math.min(120, Math.max(5, Number(f[1]))) }); continue; }
    const o = /^(?:open|go to|launch|start)\s+(.{2,200})$/i.exec(s);
    if (o) { out.push({ open: o[1].trim() }); continue; }
    return { error: `“${s.slice(0, 40)}” isn’t a step it can replay. Use “open <link, site or app>” or “focus <minutes>”.` };
  }
  if (!out.length) return { error: 'A routine needs at least one step.' };
  if (out.filter((x) => 'focus' in x).length > 1) return { error: 'One focus block per routine.' };
  return { name: n, steps: out };
}

/** The saved routine this line asks for ("homework time", "start homework time", "run my homework routine"). */
export function routineFor<T extends { name: string }>(text: string, routines: T[]): T | null {
  const t = text.toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:hey classmate,?\s*)?(?:please\s+)?(?:(?:start|run|do|begin|it's|its|it is)\s+)?(?:my\s+|the\s+)?/, '')
    .replace(/\s+routine$/, '').replace(/\s+please$/, '');
  return routines.find((r) => r.name.toLowerCase() === t) ?? null;
}

/** "Opened Canvas and Google Docs, focus 25 minutes" for the run log. */
export function routineLine(r: { name: string; steps: RoutineStep[] }): string {
  const opens = r.steps.flatMap((s) => ('open' in s ? [s.open] : []));
  const focus = r.steps.find((s): s is { focus: number } => 'focus' in s);
  const list = opens.length > 1 ? `${opens.slice(0, -1).join(', ')} and ${opens.at(-1)}` : opens[0] ?? '';
  return [list && `open ${list}`, focus && `focus ${focus.focus} minutes`].filter(Boolean).join(', then ');
}

const REPEAT_PHRASE = /\s*\b(?:(daily|every ?day|each day|nightly)|every (morning|night|evening|afternoon)|(weekdays?|every school ?day|on school nights|school nights?|mon(?:day)?[- ]fri(?:day)?)|(weekly|every week|each week)|every ((?:mon|tue|wed|thu|fri|sat|sun)[a-z]*))\b/i;

/** "study every day at 8pm" → { text: "study at 8pm", repeat: 'daily' }. The time words stay for the date reader;
 *  "every morning" with no clock time keeps "morning" so it still gets a time. */
export function splitRepeat(text: string): { text: string; repeat: Repeat | null } {
  const m = REPEAT_PHRASE.exec(text);
  if (!m) return { text, repeat: null };
  const hasClock = /\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\b\d{1,2}:\d{2}\b|\bnoon\b/i.test(text);
  const keep = m[2] && !hasClock ? ` ${m[2].toLowerCase() === 'night' ? 'tonight' : m[2].toLowerCase()}` : m[5] ? ` ${m[5]}` : '';
  const repeat: Repeat = m[1] || m[2] ? 'daily' : m[3] ? 'weekdays' : 'weekly';
  return { text: (text.slice(0, m.index) + keep + text.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim(), repeat };
}

/** A weekday reminder set for a Saturday or Sunday starts on Monday instead (same time). */
export function firstWeekday(at: number): number {
  const d = new Date(at);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d.getTime();
}
