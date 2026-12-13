// Google Classroom, read-only, on the same Google sign-in as Calendar (scopes in calendar.ts CLASSROOM_SCOPES).
// Every sync: classes, teachers, the unit each class is on, assignments + the student's own submission state,
// recent announcements and materials. The merge rules (what becomes a task, turned in → checked off, …) are in
// shared/classroom.ts, which also says what Google does NOT allow (turning work in from an outside app).

import { formatWhen } from '../../../mobile/src/lib/plan/when.ts';
import { classroomDue, currentUnit, planClassroomSync, schoolLines, unitNote, type ClassCourse, type ClassWork, type SubmissionState } from '../shared/classroom.ts';
import { calendarConnected, classroomGranted, connectCalendar, googleToken } from './calendar.ts';
import { getState, id, update } from './store.ts';

const API = 'https://classroom.googleapis.com/v1';
type Json = Record<string, any>;

async function get(path: string, params: Record<string, string> = {}): Promise<Json> {
  const u = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const res = await fetch(u, { headers: { authorization: `Bearer ${await googleToken()}` } }).catch(() => null);
  if (!res) throw new Error('Can’t reach Google Classroom. Are you online?');
  if (res.status === 403) throw new Error('Google Classroom said no. Your school may block outside apps from Classroom: ask your school’s IT team to allow Classmate.');
  if (!res.ok) throw new Error(`Google Classroom error (${res.status}).`);
  return res.json() as Promise<Json>;
}

/** Every page of a list (capped: a class with hundreds of old posts doesn't need them all). */
async function list(path: string, key: string, params: Record<string, string> = {}, maxPages = 3): Promise<Json[]> {
  const out: Json[] = [];
  let pageToken = '';
  for (let i = 0; i < maxPages; i++) {
    const r = await get(path, { ...params, ...(pageToken ? { pageToken } : {}) });
    out.push(...((r[key] as Json[] | undefined) ?? []));
    pageToken = r.nextPageToken ?? '';
    if (!pageToken) break;
  }
  return out;
}

const ms = (iso?: string) => (iso ? Date.parse(iso) || 0 : 0);
let running: Promise<string> | null = null;

/** Pull everything and merge it in. Returns a one-line summary for the student. */
export function syncClassroom(): Promise<string> {
  running ??= doSync().finally(() => (running = null));
  return running;
}

async function doSync(): Promise<string> {
  if (!classroomGranted()) throw new Error('Google Classroom isn’t connected. Connect it in Settings → Integrations.');
  const now = Date.now();
  const rawCourses = await list('/courses', 'courses', { studentId: 'me', courseStates: 'ACTIVE', pageSize: '50' }, 2);
  const courses: ClassCourse[] = [];
  const works: ClassWork[] = [];
  const fetched = new Set<string>();
  const notes: { title: string; body: string }[] = [];
  const errors: string[] = [];

  for (const c of rawCourses) {
    try {
      const [teachers, topics, cw, subs, ann, mats] = await Promise.all([
        list(`/courses/${c.id}/teachers`, 'teachers', { pageSize: '10' }, 1).catch(() => []),
        list(`/courses/${c.id}/topics`, 'topic', { pageSize: '50' }, 1).catch(() => []),
        list(`/courses/${c.id}/courseWork`, 'courseWork', { pageSize: '50', orderBy: 'updateTime desc' }, 2),
        list(`/courses/${c.id}/courseWork/-/studentSubmissions`, 'studentSubmissions', { userId: 'me', pageSize: '100' }, 2),
        list(`/courses/${c.id}/announcements`, 'announcements', { pageSize: '10', orderBy: 'updateTime desc' }, 1).catch(() => []),
        list(`/courses/${c.id}/courseWorkMaterials`, 'courseWorkMaterial', { pageSize: '20', orderBy: 'updateTime desc' }, 1).catch(() => []),
      ]);
      const topicName = new Map(topics.map((t) => [String(t.topicId), String(t.name ?? '')]));
      const stateOf = new Map(subs.map((s) => [String(s.courseWorkId), { state: (s.state ?? 'NEW') as SubmissionState, late: !!s.late }]));
      const posts: Parameters<typeof unitNote>[1] = [];
      for (const w of cw) {
        if (w.state && w.state !== 'PUBLISHED') continue;
        const { due, dayOnly } = classroomDue(w.dueDate, w.dueTime);
        const sub = stateOf.get(String(w.id));
        const topic = w.topicId ? topicName.get(String(w.topicId)) : undefined;
        works.push({
          key: `${c.id}/${w.id}`,
          courseId: String(c.id),
          title: String(w.title ?? 'Assignment').slice(0, 120),
          due,
          dayOnly,
          link: String(w.alternateLink ?? c.alternateLink ?? 'https://classroom.google.com'),
          state: sub?.state ?? 'NEW',
          late: sub?.late,
          topic,
          createdAt: ms(w.creationTime),
          type: w.workType,
          points: typeof w.maxPoints === 'number' ? w.maxPoints : undefined,
          description: typeof w.description === 'string' ? w.description.slice(0, 600) : undefined,
        });
        posts.push({ title: String(w.title ?? 'Assignment'), text: w.description, topic, at: ms(w.updateTime ?? w.creationTime), link: w.alternateLink, kind: 'assignment' });
      }
      for (const m of mats) posts.push({ title: String(m.title ?? 'Material'), text: m.description, topic: m.topicId ? topicName.get(String(m.topicId)) : undefined, at: ms(m.updateTime ?? m.creationTime), link: m.alternateLink, kind: 'material' });
      for (const a of ann) posts.push({ title: String(a.text ?? '').split('\n')[0].slice(0, 80) || 'Announcement', text: String(a.text ?? '').split('\n').slice(1).join(' '), at: ms(a.updateTime ?? a.creationTime), link: a.alternateLink, kind: 'announcement' });
      const course: ClassCourse = {
        id: String(c.id),
        name: String(c.name ?? 'Class'),
        section: c.section || undefined,
        room: c.room || undefined,
        teachers: teachers.map((t) => String(t.profile?.name?.fullName ?? '')).filter(Boolean),
        link: String(c.alternateLink ?? 'https://classroom.google.com'),
        unit: currentUnit(posts.filter((p) => p.kind !== 'announcement')),
      };
      courses.push(course);
      fetched.add(course.id);
      const note = unitNote(course, posts);
      if (note) notes.push(note);
    } catch (e) {
      errors.push(`${c.name}: ${(e as Error).message}`);
    }
  }

  const plan = planClassroomSync(getState().tasks, works, courses, fetched, now);
  update((s) => {
    for (const t of plan.add) s.tasks.unshift({ ...t, id: id(), createdAt: now });
    for (const u of plan.update) {
      const t = s.tasks.find((x) => x.id === u.id);
      if (t) Object.assign(t, u.patch);
    }
    if (plan.remove.length) s.tasks = s.tasks.filter((t) => !plan.remove.includes(t.id));
    s.school = { courses, works, syncedAt: now, ...(errors.length ? { error: errors.join(' · ').slice(0, 300) } : {}) };
    // One note per class for the unit it's on, kept up to date (same title = same note), so the student and the
    // model both have the unit's assignments, materials and announcements in one place.
    for (const n of notes) {
      const existing = s.notes.find((x) => x.title === n.title && x.source === 'classmate');
      if (existing) {
        if (existing.body !== n.body) Object.assign(existing, { body: n.body, updatedAt: now });
      } else s.notes.unshift({ id: id(), title: n.title, body: n.body, createdAt: now, updatedAt: now, source: 'classmate', importance: 5 });
    }
  });
  const added = plan.add.length, done = plan.update.filter((u) => u.patch.done === true).length;
  return `Synced ${courses.length} class${courses.length === 1 ? '' : 'es'} from Google Classroom${added ? `, ${added} new assignment${added === 1 ? '' : 's'} in Tasks` : ''}${done ? `, ${done} turned in and checked off` : ''}.${errors.length ? ` Some classes didn’t load: ${errors[0]}` : ''}`;
}

/** Ask for Classroom access (adds it to the existing Google sign-in), then sync. */
export async function connectClassroom(): Promise<string> {
  await connectCalendar(true);
  if (!classroomGranted()) throw new Error('Google didn’t give Classroom access. Try again and tick every Classroom box on Google’s page.');
  update((s) => void (s.settings.classroomSync = true));
  return syncClassroom();
}

/** What the model knows about their classes (empty when Classroom isn't on). */
export function schoolContext(): { lines: string[]; links: string[] } {
  const s = getState();
  if (!s.school || !s.settings.classroomSync || !calendarConnected()) return { lines: [], links: [] };
  const now = new Date();
  return {
    lines: schoolLines(s.school.courses, s.school.works, now.getTime(), (t) => formatWhen(t, now)),
    links: s.school.courses.map((c) => `${c.name}${c.teachers[0] ? ` (${c.teachers[0]})` : ''} on Google Classroom — ${c.link}`),
  };
}

/** Background sync: every 30 minutes, on wake, quietly. */
export function startClassroomSync() {
  const tick = () => {
    const s = getState().settings;
    if (s.classroomSync && classroomGranted()) void syncClassroom().catch((e: Error) => update((st) => void (st.school = st.school ? { ...st.school, error: e.message } : null)));
  };
  setTimeout(tick, 15_000);
  setInterval(tick, 30 * 60_000);
  return tick;
}
