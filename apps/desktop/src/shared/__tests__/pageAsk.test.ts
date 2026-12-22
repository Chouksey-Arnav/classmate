import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageAsk, pickControl } from '../pageAsk.ts';
import type { PageSnapshot } from '../pageRead.ts';

const PAGE: PageSnapshot = {
  app: 'Google Chrome',
  title: 'Unit 3: Cells',
  url: 'https://school.instructure.com/courses/12/modules',
  controls: [
    { n: 1, role: 'link', label: 'Home', url: 'https://school.instructure.com/' },
    { n: 2, role: 'link', label: 'Unit 3 notes', url: 'https://docs.google.com/document/d/abc' },
    { n: 3, role: 'link', label: 'Unit 3 notes and practice quiz answers', url: 'https://school.instructure.com/q/9' },
    { n: 4, role: 'button', label: 'Next' },
    { n: 5, role: 'button', label: 'Submit assignment' },
    { n: 6, role: 'field', label: 'Search' },
    { n: 7, role: 'button', label: 'Reply' },
    { n: 8, role: 'button', label: 'Reply' },
    { n: 9, role: 'link', label: 'Read more', url: 'https://docs.google.com/document/d/abc' },
    { n: 10, role: 'link', label: '', url: 'https://school.instructure.com/files/1' },
  ],
  text: ['# Unit 3'],
  truncated: false,
  ms: 100,
};

test('pageAsk: clicks by words, with or without "link"/"button"', () => {
  assert.deepEqual(pageAsk('click on Unit 3 notes'), { kind: 'click', target: 'Unit 3 notes' });
  assert.deepEqual(pageAsk('Hey Classmate, can you click the Unit 3 notes link please'), { kind: 'click', target: 'Unit 3 notes', role: 'link' });
  assert.deepEqual(pageAsk('open the Unit 3 notes link'), { kind: 'click', target: 'Unit 3 notes', role: 'link' });
  assert.deepEqual(pageAsk('press the Next button'), { kind: 'click', target: 'Next', role: 'button' });
  assert.deepEqual(pageAsk('click the link that says "Unit 3 notes"'), { kind: 'click', target: 'Unit 3 notes', role: 'link' });
  assert.deepEqual(pageAsk('go to Unit 3 notes on this page'), { kind: 'click', target: 'Unit 3 notes' });
  assert.deepEqual(pageAsk('tap Next.'), { kind: 'click', target: 'Next' });
});

test('pageAsk: by place', () => {
  assert.deepEqual(pageAsk('open the second link'), { kind: 'click', target: 'the second link', role: 'link', ordinal: 2 });
  assert.deepEqual(pageAsk('click the first result'), { kind: 'click', target: 'the first result', role: 'link', ordinal: 1 });
  assert.deepEqual(pageAsk('click the last button'), { kind: 'click', target: 'the last button', role: 'button', ordinal: -1 });
  assert.deepEqual(pageAsk('click link 3'), { kind: 'click', target: 'link 3', role: 'link', ordinal: 3 });
});

test('pageAsk: leaves websites, apps, vague words and browser chores to the other lanes', () => {
  assert.equal(pageAsk('open youtube'), null);
  assert.equal(pageAsk('go to google.com'), null);
  assert.equal(pageAsk('open spotify and play my liked songs'), null);
  assert.equal(pageAsk('click it'), null);
  assert.equal(pageAsk('click on the screen'), null);
  assert.equal(pageAsk('click the back button'), null);
  assert.equal(pageAsk('what is mitosis'), null);
  assert.equal(pageAsk('copy that'), null);
});

test('pageAsk: copying', () => {
  assert.deepEqual(pageAsk('copy everything on this page'), { kind: 'copy', what: 'all' });
  assert.deepEqual(pageAsk('copy the whole page'), { kind: 'copy', what: 'all' });
  assert.deepEqual(pageAsk('copy the paragraph about mitosis'), { kind: 'copy', what: 'mitosis' });
  assert.deepEqual(pageAsk('copy the homework section from this page'), { kind: 'copy', what: 'homework section' });
  assert.equal(pageAsk('copy my notes'), null, 'no page hint: could be anything, the model decides');
});

test('pickControl: one clear match is pressed; a loose or doubled one goes to the model', () => {
  const p = (t: string) => pickControl(PAGE, pageAsk(t) as Extract<NonNullable<ReturnType<typeof pageAsk>>, { kind: 'click' }>);
  assert.equal((p('click Unit 3 notes') as { control: { n: number } }).control.n, 2, 'the exact label beats the longer one');
  assert.equal((p('press the Next button') as { control: { n: number } }).control.n, 4);
  assert.equal((p('open the second link') as { control: { n: number } }).control.n, 2);
  assert.equal((p('click the last link') as { control: { n: number } }).control.n, 10);
  assert.ok('unsure' in p('click Reply'), 'two different Reply buttons');
  assert.ok('none' in p('click Biology'));
  assert.ok('unsure' in p('click unit notes practice'), 'only most of the words: not sure enough to press');
  assert.ok('none' in p('click the ninth button'));
  assert.ok('none' in p('click Search'), 'a field is not something to click by name here');
});

test('pageAsk: keys, two-step jobs and "select all" are not page clicks', () => {
  assert.equal(pageAsk('press enter'), null);
  assert.equal(pageAsk('hit cmd+t'), null);
  assert.equal(pageAsk('press the space bar'), null);
  assert.equal(pageAsk('select all'), null);
  assert.equal(pageAsk('choose the best answer'), null);
  assert.equal(pageAsk('click Next and then submit it'), null);
  assert.deepEqual(pageAsk('select the Unit 3 notes link'), { kind: 'click', target: 'Unit 3 notes', role: 'link' });
});

test('pageAsk: typing the student’s own short words into a named box, never an answer', () => {
  assert.deepEqual(pageAsk('type photosynthesis into the search box'), { kind: 'type', text: 'photosynthesis', field: 'search' });
  assert.deepEqual(pageAsk('Hey Classmate, type "cell division" in the Search bar please'), { kind: 'type', text: 'cell division', field: 'Search' });
  assert.deepEqual(pageAsk('enter 42 in the quantity field'), { kind: 'type', text: '42', field: 'quantity' });
  assert.equal(pageAsk('type my answer into the response box'), null);
  assert.equal(pageAsk('type the essay in the text box'), null);
  assert.equal(pageAsk(`type ${'word '.repeat(30)}into the search box`), null);
  assert.equal(pageAsk('type hello'), null); // no box named: the chat's own <type>
});

test('pickField: finds the box by name, skips password fields, asks when two match', async () => {
  const { pickField } = await import('../pageAsk.ts');
  assert.equal((pickField(PAGE, { kind: 'type', text: 'x', field: 'search' }) as { control: { n: number } }).control.n, 6);
  const two: PageSnapshot = { ...PAGE, controls: [{ n: 1, role: 'field', label: 'Email' }, { n: 2, role: 'field', label: 'Email' }, { n: 3, role: 'field', label: 'Password (password field)', secret: true }] };
  assert.ok('unsure' in pickField(two, { kind: 'type', text: 'x', field: 'email' }));
  assert.ok('none' in pickField(two, { kind: 'type', text: 'x', field: 'password' }));
  // One box on the page: used for "search" only when it has no name.
  const lone = (label: string): PageSnapshot => ({ ...PAGE, controls: [{ n: 1, role: 'field', label }] });
  assert.ok('control' in pickField(lone(''), { kind: 'type', text: 'x', field: 'search' }));
  assert.ok('none' in pickField(lone('Email'), { kind: 'type', text: 'x', field: 'search' }));
});
