// Tests for drawings, Google Classroom sync rules, the notes-length answer, and the new prompt rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classroomDue, currentUnit, planClassroomSync, schoolLines, shortCourse, unitNote, wantsTask, type ClassCourse, type ClassWork } from '../classroom.ts';
import { notesLengthFrom } from '../importance.ts';
import { desktopSystemPrompt } from '../prompts.ts';
import type { Task } from '../types.ts';
import { extractRich, toVisual } from '../../../../mobile/src/lib/ai/rich.ts';
import { pathOf, sketchLabels, sketchToSvg, toSketch } from '../../../../mobile/src/lib/ai/sketch.ts';

// ---------- drawings ----------
const plant = {
  type: 'sketch',
  title: 'Photosynthesis',
  shapes: [
    { kind: 'circle', x: 350, y: 40, r: 22, color: 'yellow', fill: true },
    { kind: 'line', points: [[200, 222], [200, 120]], color: 'green' },
    { kind: 'shape', points: [[200, 160], [150, 130], [120, 145]], color: 'leaf' },
    { kind: 'label', x: 300, y: 20, text: 'Sunlight', to: [330, 30] },
  ],
};

test('a drawing in a reply is validated and kept in place', () => {
  const r = extractRich(`Plants make food from light. <visual>${JSON.stringify(plant)}</visual> That's it.`);
  assert.equal(r.visuals.length, 1);
  const v = r.visuals[0];
  assert.equal(v.type, 'sketch');
  if (v.type !== 'sketch') return;
  assert.equal(v.shapes.length, 4);
  assert.deepEqual(sketchLabels(v), ['Sunlight']);
});

test('drawings: unknown shapes are dropped, numbers clamped, short keys accepted', () => {
  const s = toSketch({ shapes: [{ k: 'circle', x: 9999, y: -500, r: 5000, c: 'green' }, { kind: 'script', code: 'alert(1)' }, { k: 'text', x: 10, y: 10, t: 'Hi' }] });
  assert.ok(s);
  assert.equal(s!.shapes.length, 2);
  const c = s!.shapes[0];
  assert.equal(c.kind, 'circle');
  if (c.kind === 'circle') {
    assert.ok(c.x <= 420 && c.y >= -20 && c.r <= 200);
    assert.equal(c.color, 'green');
  }
});

test('drawings: a caption alone or a single shape is not a picture', () => {
  assert.equal(toSketch({ shapes: [{ kind: 'text', x: 1, y: 1, text: 'a' }, { kind: 'label', x: 1, y: 1, text: 'b' }] }), null);
  assert.equal(toSketch({ shapes: [{ kind: 'circle', x: 1, y: 1, r: 4 }] }), null);
  assert.equal(toVisual({ type: 'sketch', shapes: 'nope' }), null);
});

test('drawings: the saved SVG escapes text and holds no model markup', () => {
  const s = toSketch({ shapes: [{ kind: 'circle', x: 10, y: 10, r: 4 }, { kind: 'label', x: 50, y: 50, text: '<script>x</script>" onload="y' }] })!;
  const svg = sketchToSvg(s);
  assert.ok(!svg.includes('<script>'));
  assert.ok(!svg.includes('" onload="'));
  assert.ok(svg.includes('&lt;script&gt;'));
});

test('drawings: curves pass through their points, closed shapes close', () => {
  const d = pathOf([[0, 0], [10, 10], [20, 0]], 'curve');
  assert.ok(d.startsWith('M0 0') && d.endsWith('20 0'));
  assert.ok(pathOf([[0, 0], [10, 10], [20, 0]], 'shape').endsWith('Z'));
});

// ---------- Google Classroom ----------
const NOW = Date.UTC(2026, 11, 13, 18, 0);
const course: ClassCourse = { id: 'c1', name: 'AP Biology - Period 3', teachers: ['Ms. Rao'], link: 'https://classroom.google.com/c/c1', unit: 'Cell respiration' };
const work = (over: Partial<ClassWork> = {}): ClassWork => ({ key: 'c1/w1', courseId: 'c1', title: 'Lab report', due: NOW + 2 * 86_400_000, dayOnly: false, link: 'https://classroom.google.com/c/c1/a/w1', state: 'CREATED', createdAt: NOW - 86_400_000, ...over });
const task = (over: Partial<Task> = {}): Task => ({ id: 't1', title: 'AP Biology: Lab report', at: work().due, done: false, createdAt: NOW, source: 'classroom', classroomKey: 'c1/w1', classroomTitle: 'Lab report', classroomDue: work().due, classroomState: 'CREATED', classroomLink: work().link, ...over });

test('classroom: due dates are UTC; a date alone is that local day', () => {
  assert.equal(classroomDue({ year: 2026, month: 12, day: 15 }, { hours: 4, minutes: 59 }).due, Date.UTC(2026, 11, 15, 4, 59));
  const d = classroomDue({ year: 2026, month: 12, day: 15 });
  assert.equal(d.dayOnly, true);
  assert.equal(new Date(d.due!).getDate(), 15);
  assert.deepEqual(classroomDue(undefined), { due: null, dayOnly: false });
});

test('classroom: open work becomes a task, turned-in and old work does not', () => {
  assert.equal(wantsTask(work(), NOW), true);
  assert.equal(wantsTask(work({ state: 'TURNED_IN' }), NOW), false);
  assert.equal(wantsTask(work({ due: NOW - 30 * 86_400_000 }), NOW), false);
  const plan = planClassroomSync([], [work()], [course], new Set(['c1']), NOW);
  assert.equal(plan.add.length, 1);
  assert.equal(plan.add[0].title, 'AP Biology: Lab report');
  assert.equal(plan.add[0].source, 'classroom');
});

test('classroom: turned in there checks it off here; unsubmitting reopens only what sync closed', () => {
  let plan = planClassroomSync([task()], [work({ state: 'TURNED_IN' })], [course], new Set(['c1']), NOW);
  assert.equal(plan.update[0].patch.done, true);
  assert.equal(plan.update[0].patch.doneBy, 'classroom');
  plan = planClassroomSync([task({ done: true, doneBy: 'classroom', classroomState: 'TURNED_IN' })], [work({ state: 'RECLAIMED_BY_STUDENT' })], [course], new Set(['c1']), NOW);
  assert.equal(plan.update[0].patch.done, false);
  // Checked off by hand (handed in on paper): Classroom saying "not turned in" doesn't undo the student.
  plan = planClassroomSync([task({ done: true })], [work()], [course], new Set(['c1']), NOW);
  assert.equal(plan.update.some((u) => u.patch.done === false), false);
});

test('classroom: the teacher moving a due date moves the task; the student moving it sticks', () => {
  const later = NOW + 5 * 86_400_000;
  let plan = planClassroomSync([task()], [work({ due: later })], [course], new Set(['c1']), NOW);
  assert.equal(plan.update[0].patch.at, later);
  plan = planClassroomSync([task({ at: NOW + 86_400_000 })], [work()], [course], new Set(['c1']), NOW);
  assert.equal(plan.update.length, 0);
});

test('classroom: a deleted assignment removes its open task, but not when the class failed to load', () => {
  assert.deepEqual(planClassroomSync([task()], [], [course], new Set(['c1']), NOW).remove, ['t1']);
  assert.deepEqual(planClassroomSync([task()], [], [course], new Set(), NOW).remove, []);
  assert.deepEqual(planClassroomSync([task({ done: true })], [], [course], new Set(['c1']), NOW).remove, []);
});

test('classroom: unit, short names, and what the model is told', () => {
  assert.equal(currentUnit([{ topic: 'Unit 2', at: 1 }, { topic: 'Unit 3', at: 5 }, { at: 9 }]), 'Unit 3');
  assert.equal(shortCourse('AP Biology - Period 3'), 'AP Biology');
  assert.equal(shortCourse('English 10 (Smith)'), 'English 10');
  const [line] = schoolLines([course], [work()], NOW, () => 'Tue');
  assert.match(line, /Ms\. Rao/);
  assert.match(line, /unit now: Cell respiration/);
  assert.match(line, /Lab report \(due Tue\)/);
  assert.match(line, /classroom\.google\.com\/c\/c1/);
});

test('classroom: a unit note is built from what the teacher posted', () => {
  const n = unitNote(course, [{ title: 'Glycolysis slides', topic: 'Cell respiration', at: NOW, kind: 'material' }, { title: 'Old unit', topic: 'Cells', at: NOW, kind: 'material' }]);
  assert.ok(n);
  assert.match(n!.title, /AP Biology, Cell respiration/);
  assert.match(n!.body, /Glycolysis slides/);
  assert.ok(!n!.body.includes('Old unit'));
});

// ---------- notes after an assignment ----------
test('notes length: a plain yes means short; longer only when asked', () => {
  assert.equal(notesLengthFrom('yes'), 3);
  assert.equal(notesLengthFrom('sure, keep it short'), 3);
  assert.equal(notesLengthFrom('medium please'), 6);
  assert.equal(notesLengthFrom('give me the full study sheet'), 9);
  assert.equal(notesLengthFrom('no thanks'), null);
  assert.equal(notesLengthFrom('what time is it'), null);
});

// ---------- prompt ----------
test('prompt: draws visual topics on its own, asks about tests and teacher work', () => {
  const p = desktopSystemPrompt('learn', { memories: [] });
  assert.match(p, /DRAWINGS:/);
  assert.match(p, /"type":"sketch"/);
  assert.match(p, /prepping for a test, quiz or graded assignment/);
  assert.match(p, /Did your teacher give you anything for this/);
  const withClasses = desktopSystemPrompt('ask', { memories: [], classes: ['AP Biology · teacher: Ms. Rao'] });
  assert.match(withClasses, /from Google Classroom/);
});
