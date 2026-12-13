// Google Classroom ⇄ Classmate. PURE MODULE (unit-tested); the network calls are in src/main/classroom.ts.
//
// What it does, and what Google lets it do (be honest in the UI about the second part):
//   Classroom → Classmate
//     - every class, its teacher(s), its link, and the unit (Classroom "topic") it's on right now
//     - every assignment that's still open becomes a task, due when Classroom says, with a link straight to it
//     - turned in (or returned) on Classroom → checked off here; unsubmitted on Classroom → back on the list
//     - due date or title changed by the teacher → the task follows; assignment deleted → its open task goes
//   Classmate → Classroom
//     - Google's Classroom API does NOT let an outside app turn in work, or change a student's submission, for an
//       assignment that app didn't create. So checking a task off here never marks it done on Classroom; the task
//       says so ("still turn it in on Classroom"). That is a Google rule, not something we can code around.
// Classroom gives due dates and times in UTC.

import type { Task } from './types.ts';

export type SubmissionState = 'NEW' | 'CREATED' | 'TURNED_IN' | 'RETURNED' | 'RECLAIMED_BY_STUDENT' | 'STATE_UNSPECIFIED';

export type ClassCourse = {
  id: string;
  name: string;
  section?: string;
  /** Teacher names, as Classroom shows them. */
  teachers: string[];
  link: string;
  /** The unit it's on now: the Classroom topic of the newest posts. */
  unit?: string;
  /** Room, period, etc. */
  room?: string;
};

export type ClassWork = {
  /** `${courseId}/${courseWorkId}` */
  key: string;
  courseId: string;
  title: string;
  /** Epoch ms, or null when there's no due date. */
  due: number | null;
  /** Due on a day with no time. */
  dayOnly: boolean;
  link: string;
  state: SubmissionState;
  late?: boolean;
  topic?: string;
  createdAt: number;
  type?: string;
  points?: number;
  description?: string;
};

/** Classroom's { dueDate: {year, month, day}, dueTime: {hours, minutes} } in UTC → epoch ms. */
export function classroomDue(date?: { year?: number; month?: number; day?: number }, time?: { hours?: number; minutes?: number }): { due: number | null; dayOnly: boolean } {
  if (!date?.year || !date.month || !date.day) return { due: null, dayOnly: false };
  if (!time || (time.hours === undefined && time.minutes === undefined)) {
    // A date with no time: that day, locally (shown as "due Fri", reminder at 8am like any day-only task).
    return { due: new Date(date.year, date.month - 1, date.day).getTime(), dayOnly: true };
  }
  return { due: Date.UTC(date.year, date.month - 1, date.day, time.hours ?? 0, time.minutes ?? 0), dayOnly: false };
}

const DAY = 86_400_000;
const isDone = (s: SubmissionState) => s === 'TURNED_IN' || s === 'RETURNED';

/** Worth a task? Open work that's due from a week ago onwards, or undated work posted in the last 3 weeks. */
export function wantsTask(w: ClassWork, now: number): boolean {
  if (isDone(w.state)) return false;
  if (w.due !== null) return w.due >= now - 7 * DAY;
  return w.createdAt >= now - 21 * DAY;
}

export const taskTitle = (w: ClassWork, courses: ClassCourse[]) => {
  const c = courses.find((x) => x.id === w.courseId);
  return `${c ? `${shortCourse(c.name)}: ` : ''}${w.title}`.slice(0, 140);
};
/** "AP Biology - Period 3 (2026-27)" → "AP Biology". Teachers name classes in creative ways; keep the useful part. */
export function shortCourse(name: string): string {
  const cut = name.split(/\s+[-–—|]\s+|\s*\(/)[0].trim();
  return (cut || name).slice(0, 40);
}

export type ClassroomPlan = {
  add: Omit<Task, 'id' | 'createdAt'>[];
  update: { id: string; patch: Partial<Task> }[];
  remove: string[];
};

/**
 * Merge what Classroom says into the task list. `fetchedCourses`: the courses whose coursework was read in full this
 * time; only their missing assignments count as deleted (a course that failed to load must not wipe its tasks).
 */
export function planClassroomSync(tasks: Task[], works: ClassWork[], courses: ClassCourse[], fetchedCourses: Set<string>, now: number): ClassroomPlan {
  const plan: ClassroomPlan = { add: [], update: [], remove: [] };
  const byKey = new Map(tasks.filter((t) => t.classroomKey).map((t) => [t.classroomKey!, t]));
  const seen = new Set<string>();
  for (const w of works) {
    seen.add(w.key);
    const t = byKey.get(w.key);
    if (!t) {
      if (wantsTask(w, now)) {
        plan.add.push({ title: taskTitle(w, courses), at: w.due, ...(w.dayOnly ? { dayOnly: true } : {}), done: false, source: 'classroom', classroomKey: w.key, classroomLink: w.link, classroomState: w.state, classroomTitle: w.title, classroomDue: w.due });
      }
      continue;
    }
    const patch: Partial<Task> = {};
    // The teacher changed it on Classroom (not the student here): follow. A student's own rename or reschedule of the
    // task stays until the teacher changes that field again.
    if (t.classroomTitle !== w.title) Object.assign(patch, { title: taskTitle(w, courses), classroomTitle: w.title });
    if ((t.classroomDue ?? null) !== w.due) {
      Object.assign(patch, { at: w.due, dayOnly: w.dayOnly || undefined, classroomDue: w.due });
      patch.remindedAt = undefined; // the reminder follows the new due date
    }
    if (t.classroomLink !== w.link) patch.classroomLink = w.link;
    if (t.classroomState !== w.state) patch.classroomState = w.state;
    // Turned in on Classroom → done here. Unsubmitted on Classroom after we'd checked it off for that → open again.
    // A task the student checked off by hand stays checked: they may have handed it in on paper.
    if (isDone(w.state) && !t.done) Object.assign(patch, { done: true, doneAt: now, doneBy: 'classroom' as const });
    if (!isDone(w.state) && t.done && t.doneBy === 'classroom') Object.assign(patch, { done: false, doneAt: undefined, doneBy: undefined });
    if (Object.keys(patch).length) plan.update.push({ id: t.id, patch });
  }
  for (const t of tasks) {
    if (!t.classroomKey || seen.has(t.classroomKey) || t.done) continue;
    const courseId = t.classroomKey.split('/')[0];
    if (fetchedCourses.has(courseId)) plan.remove.push(t.id); // the teacher deleted it
  }
  return plan;
}

/** The unit a class is on: the topic of its newest posts (assignments, materials), if they use topics. */
export function currentUnit(posts: { topic?: string; at: number }[]): string | undefined {
  const withTopic = posts.filter((p) => p.topic).sort((a, b) => b.at - a.at);
  return withTopic[0]?.topic;
}

/** For the model: who they learn from and what's open. Short, one line per class. */
export function schoolLines(courses: ClassCourse[], works: ClassWork[], now: number, fmt: (ms: number) => string): string[] {
  return courses.slice(0, 12).map((c) => {
    const open = works
      .filter((w) => w.courseId === c.id && !isDone(w.state) && (w.due === null ? w.createdAt >= now - 21 * DAY : w.due >= now - 2 * DAY))
      .sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity))
      .slice(0, 3)
      .map((w) => `${w.title}${w.due ? ` (due ${fmt(w.due)})` : ''}${w.due && w.due < now ? ' LATE' : ''}`);
    const who = c.teachers.length ? ` · teacher: ${c.teachers.slice(0, 2).join(', ')}` : '';
    return `${c.name}${c.section ? ` (${c.section})` : ''}${who}${c.unit ? ` · unit now: ${c.unit}` : ''}${open.length ? ` · open: ${open.join('; ')}` : ''} · ${c.link}`;
  });
}

/** The unit's notes, written from what the teacher posted (no AI, no tokens): the student and the model both read it. */
export function unitNote(c: ClassCourse, posts: { title: string; text?: string; topic?: string; at: number; link?: string; kind: 'assignment' | 'material' | 'announcement' }[]): { title: string; body: string } | null {
  if (!c.unit) return null;
  const inUnit = posts.filter((p) => p.topic === c.unit || (p.kind === 'announcement' && p.at >= Date.now() - 14 * DAY)).sort((a, b) => b.at - a.at).slice(0, 15);
  if (!inUnit.length) return null;
  const line = (p: (typeof inUnit)[number]) => {
    const t = (p.text ?? '').replace(/\s+/g, ' ').trim();
    const what = p.kind === 'assignment' ? 'Assignment' : p.kind === 'material' ? 'Material' : 'Announcement';
    return `- **${what}: ${p.title}**${t ? `: ${t.slice(0, 220)}${t.length > 220 ? '…' : ''}` : ''}${p.link ? ` ([open](${p.link}))` : ''}`;
  };
  const teacher = c.teachers.length ? `Teacher: ${c.teachers.join(', ')}\n\n` : '';
  return { title: `Unit: ${shortCourse(c.name)}, ${c.unit}`.slice(0, 80), body: `${teacher}From Google Classroom, newest first.\n\n${inUnit.map(line).join('\n')}` };
}
