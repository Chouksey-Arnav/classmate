// School mail → assignments and teachers, all on this computer (shared/gmail.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignmentFrom, dueFrom, isSchoolMail, readSchoolMail, teacherFrom, type MailMeta } from '../gmail.ts';

const now = new Date(2026, 11, 15, 10, 0); // Tue Dec 15 2026, 10:00
const mail = (p: Partial<MailMeta>): MailMeta => ({ id: 'm1', from: 'Someone <a@b.com>', subject: '', snippet: '', date: now.getTime(), ...p });

test('a Classroom "new assignment" mail becomes a task with its due date', () => {
  const a = assignmentFrom(mail({ from: 'Ms. Ortiz (Classroom) <no-reply@classroom.google.com>', subject: 'New assignment: "Cell respiration lab report"', snippet: 'Due Friday, 11:59 PM' }), now);
  assert.equal(a?.title, 'Cell respiration lab report');
  assert.ok(a?.at);
  assert.equal(new Date(a!.at!).getDay(), 5);
});

test('a teacher email about homework due tomorrow', () => {
  const a = assignmentFrom(mail({ from: 'Mr. Chen <chen@lincoln.k12.ca.us>', subject: 'Essay draft due tomorrow', snippet: 'Please bring a printed copy' }), now);
  assert.equal(a?.title, 'Essay draft due tomorrow');
  assert.equal(new Date(a!.at!).getDate(), 16);
});

test('grades, comments, receipts and random mail are not tasks', () => {
  assert.equal(assignmentFrom(mail({ from: 'no-reply@classroom.google.com', subject: 'Graded: "Lab report"' }), now), null);
  assert.equal(assignmentFrom(mail({ from: 'no-reply@classroom.google.com', subject: 'New private comment on "Essay"' }), now), null);
  assert.equal(assignmentFrom(mail({ from: 'Amazon <ship@amazon.com>', subject: 'Your order is due to arrive Friday' }), now), null);
  assert.equal(isSchoolMail(mail({ from: 'Spotify <no-reply@spotify.com>', subject: 'New music Friday' })), false);
});

test('due dates people write', () => {
  const oct = new Date(dueFrom('due Oct 30', now)!.at);
  assert.equal(oct.getMonth(), 9);
  assert.equal(oct.getFullYear(), 2027); // October is long past in December: next year's
  assert.equal(new Date(dueFrom('due 12/18', now)!.at).getDate(), 18);
  assert.ok(dueFrom('Due by tomorrow at 8am', now));
  assert.equal(dueFrom('no date here', now), null);
});

test('teachers only with a title, and only from school mail', () => {
  assert.equal(teacherFrom(mail({ from: 'Ms. Ortiz (Classroom) <no-reply@classroom.google.com>' })), 'Ms. Ortiz');
  assert.equal(teacherFrom(mail({ from: 'Dr Patel <patel@state.edu>' })), 'Dr. Patel');
  assert.equal(teacherFrom(mail({ from: 'Jake Miller <jake@gmail.com>' })), null);
  assert.equal(teacherFrom(mail({ from: 'Mr. Smith <deals@store.com>' })), null);
});

test('a batch skips mail already read and the same assignment twice', () => {
  const batch = [
    mail({ id: 'a', from: 'no-reply@classroom.google.com', subject: 'New assignment: "Unit 4 worksheet"' }),
    mail({ id: 'b', from: 'no-reply@classroom.google.com', subject: 'Due tomorrow: "Unit 4 worksheet"' }),
    mail({ id: 'c', from: 'no-reply@classroom.google.com', subject: 'New assignment: "Poem analysis"' }),
  ];
  const r = readSchoolMail(batch, new Set(['c']), now);
  assert.deepEqual(r.assignments.map((x) => x.title), ['Unit 4 worksheet']);
});
