// The zero-model open lane for Auto mode (shared/openLane.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchLink, openedLine, openLane } from '../openLane.ts';

const links = [
  { name: 'Bio Canvas', url: 'https://school.instructure.com/courses/12' },
  { name: 'Math textbook', url: 'https://pearson.com/book/88' },
  { name: 'Math worksheet', url: 'https://docs.google.com/document/d/AbC' },
];
const apps = (n: string) => ['spotify', 'garageband', 'find my'].includes(n);

test('a known site opens with no model and nothing left over', () => {
  const r = openLane('hey classmate can you open google classroom please', links, apps);
  assert.deepEqual(r?.opens.map((o) => o.label), ['Google Classroom']);
  assert.equal(r?.rest, '');
});

test('several opens, then the job that is left for the model', () => {
  const r = openLane('Open Classroom and Quizlet, then find my bio worksheet and do question 3', links, apps);
  assert.deepEqual(r?.opens.map((o) => o.label), ['Google Classroom', 'Quizlet']);
  assert.equal(r?.rest, 'find my bio worksheet, then do question 3');
});

test('a saved link by its name, with the real address', () => {
  const r = openLane('pull up my bio canvas', links, apps);
  assert.equal(r?.opens[0].target, 'https://school.instructure.com/courses/12');
  assert.equal(r?.opens[0].kind, 'link');
});

test('web addresses keep their case and dots', () => {
  const r = openLane('open https://docs.google.com/document/d/AbCdEf/edit and summarize it', links, apps);
  assert.equal(r?.opens[0].target, 'https://docs.google.com/document/d/AbCdEf/edit');
  assert.equal(r?.rest, 'summarize it');
  assert.equal(openLane('go to wikipedia.org', links, apps)?.opens[0].target, 'https://wikipedia.org');
});

test('an installed app opens by name, but a later part never fuzzy-matches an app', () => {
  assert.equal(openLane('open garageband', links, apps)?.opens[0].kind, 'app');
  const r = openLane('open classroom and find my notes', links, apps);
  assert.deepEqual(r?.opens.map((o) => o.label), ['Google Classroom']);
  assert.equal(r?.rest, 'find my notes');
});

test('anything it is not sure of goes to the model', () => {
  assert.equal(openLane('open my essay', links, apps), null); // which essay? the model looks
  assert.equal(openLane('write my essay', links, apps), null);
  assert.equal(openLane('open math', links, apps), null); // two saved links say math
  assert.equal(openLane('open youtube in safari', links, apps), null);
  assert.equal(openLane('open ~/Documents/bio.pdf', links, apps), null);
});

test('a link match needs every word said, never the other way round', () => {
  assert.equal(matchLink('math homework', links), null);
  assert.equal(matchLink('math textbook', links)?.url, 'https://pearson.com/book/88');
});

test('the done line lists what opened', () => {
  assert.equal(openedLine([{ target: 'a', kind: 'site', label: 'Google Classroom' }, { target: 'b', kind: 'site', label: 'Quizlet' }]), 'Opened Google Classroom and Quizlet');
});
