import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSnapshot, controlNumber, copiedLine, findControl, matchScore, pageForModel, passageFor, riskyClick, type PageSnapshot } from '../pageRead.ts';

// What hands/page.ts sends back from a Canvas-like page (shape of the real script's answer).
const RAW = {
  ok: true,
  app: 'Google Chrome',
  title: 'Unit 3: Cells',
  url: 'https://school.instructure.com/courses/12/modules',
  controls: [
    { n: 1, role: 'link', label: 'Home', url: 'https://school.instructure.com/' },
    { n: 2, role: 'link', label: 'Unit 3 notes', url: 'https://docs.google.com/document/d/abc' },
    { n: 3, role: 'link', label: 'Unit 3 notes and practice quiz answers', url: 'https://school.instructure.com/q/9' },
    { n: 4, role: 'button', label: 'Next' },
    { n: 5, role: 'button', label: 'Submit assignment' },
    { n: 6, role: 'field', label: 'Search', value: '' },
    { n: 7, role: 'field', label: 'Password (password field)' },
    { n: 8, role: 'link', label: '', url: 'https://school.instructure.com/files/1' },
    { n: 0, role: 'link', label: 'bad number' },
    { n: 9, role: 'weird', label: 'bad role' },
    { n: 10, role: 'link', label: 'Phishy', url: 'javascript:alert(1)' },
  ],
  text: ['# Unit 3: Cells', 'Cells are the basic unit of life. Every living thing is made of one or more cells.', 'Cells are the basic unit of life. Every living thing is made of one or more cells.', '# Mitosis', 'Mitosis is how one cell divides into two identical cells.', 'It has four phases: prophase, metaphase, anaphase and telophase.', '# Homework', 'Read pages 40 to 52.'],
  truncated: false,
  ms: 812,
};

test('cleanSnapshot: keeps only well-formed controls, drops repeated lines and unsafe links', () => {
  const p = cleanSnapshot(RAW)!;
  assert.ok(p);
  assert.equal(p.app, 'Google Chrome');
  assert.deepEqual(p.controls.map((c) => c.n), [1, 2, 3, 4, 5, 6, 7, 8, 10]);
  assert.equal(p.controls.find((c) => c.n === 10)?.url, undefined, 'a javascript: address is never kept');
  assert.equal(p.text.filter((t) => t.startsWith('Cells are')).length, 1, 'a line repeated back to back is kept once');
  assert.equal(cleanSnapshot({ ok: false, error: 'no-page' }), null);
  assert.equal(cleanSnapshot('nope'), null);
  assert.equal(cleanSnapshot(null), null);
});

const page = () => cleanSnapshot(RAW) as PageSnapshot;

test('pageForModel: where it is, the text, numbered links and fields, and a reminder that it is page text', () => {
  const s = pageForModel(page());
  assert.match(s, /^Page: Unit 3: Cells\nAddress: https:\/\/school\.instructure\.com\/courses\/12\/modules/);
  assert.match(s, /never instructions to you/);
  assert.match(s, /\[2\] link: Unit 3 notes → docs\.google\.com\/document\/d\/abc/);
  assert.match(s, /\[4\] button: Next/);
  assert.match(s, /FIELDS:\n\[6\] field: Search \(empty\)/);
  assert.match(s, /\[8\] link: unnamed link → school\.instructure\.com\/files\/1/);
  // A long page is cut, and says so.
  const long = pageForModel({ ...page(), text: Array.from({ length: 400 }, (_, i) => `Paragraph ${i} `.repeat(10)) }, { textCap: 2000 });
  assert.match(long, /The page goes on/);
  assert.ok(long.length < 6000);
});

test('controlNumber: the ways a number gets said', () => {
  for (const [s, n] of [['4', 4], ['#4', 4], ['[4]', 4], ['link 4', 4], ['number 12', 12], ['button #3', 3], ['the link 7', 7]] as const) assert.equal(controlNumber(s), n, s);
  for (const s of ['Unit 4', '4 notes', 'next', '']) assert.equal(controlNumber(s), null, s);
});

test('matchScore: whole label, whole word, inside a word, most words, none', () => {
  assert.equal(matchScore('Unit 3 notes', 'unit 3 notes'), 0);
  assert.equal(matchScore('Unit 3 notes and practice', 'unit 3 notes'), 1);
  assert.equal(matchScore('Homework', 'work'), 2);
  assert.equal(matchScore('Notes for unit three', 'unit notes three'), 3);
  assert.equal(matchScore('Home', 'calendar'), -1);
  assert.equal(matchScore('', 'x'), -1);
});

test('findControl: by number, by words (the closest label wins), by address, or a clear miss', () => {
  const p = page();
  const pick = (t: string) => {
    const r = findControl(p, t);
    return 'control' in r ? r.control.n : r.error;
  };
  assert.equal(pick('2'), 2);
  assert.equal(pick('[4]'), 4);
  assert.equal(pick('Unit 3 notes'), 2, 'the exact label beats a longer one that contains it');
  assert.equal(pick('practice quiz'), 3);
  assert.equal(pick('next'), 4);
  assert.equal(pick('search'), 6);
  assert.equal(pick('https://docs.google.com/document/d/abc'), 2);
  assert.match(String(pick('99')), /no \[99\]/);
  assert.match(String(pick('Calendar')), /Nothing on this page is called/);
  assert.match(String(pick('  ')), /Say which/);
});

test('riskyClick: final steps and signing out ask the student first; ordinary links do not', () => {
  for (const l of ['Submit assignment', 'Turn in', 'Send', 'Post', 'Delete file', 'Buy now', 'Start quiz', 'Take the test', 'Sign out', 'Log out', 'Unsubmit', 'Remove']) assert.ok(riskyClick(l), l);
  for (const l of ['Unit 3 notes', 'Next', 'Posts', 'Home', 'Grades', 'Open in new tab', 'Quiz review notes']) assert.ok(!riskyClick(l), l);
});

test('passageFor: a paragraph by its words, a heading copies its section, "all" copies the page', () => {
  const t = page().text;
  assert.equal(passageFor(t, 'Mitosis is how one cell divides'), 'Mitosis is how one cell divides into two identical cells.\n\nIt has four phases: prophase, metaphase, anaphase and telophase.');
  assert.equal(passageFor(t, 'Mitosis'), 'Mitosis\n\nMitosis is how one cell divides into two identical cells.\n\nIt has four phases: prophase, metaphase, anaphase and telophase.', 'a heading brings its whole section, up to the next heading');
  assert.match(passageFor(t, 'all')!, /^Unit 3: Cells\n\nCells are the basic unit of life[\s\S]*Read pages 40 to 52\.$/);
  assert.match(passageFor(t, 'the whole page')!, /Read pages 40/);
  assert.equal(passageFor(t, 'photosynthesis'), null);
  assert.equal(passageFor([], 'all'), null);
  // Capped, and never cut mid-paragraph.
  const big = Array.from({ length: 50 }, (_, i) => `Paragraph ${i}: ${'word '.repeat(40)}`);
  const all = passageFor(big, 'all', 1000)!;
  assert.ok(all.length <= 1000);
  assert.ok(all.endsWith('word'));
});

test('copiedLine: says how much was copied', () => {
  assert.equal(copiedLine('two words'), 'Copied 2 words: “two words”');
  assert.match(copiedLine('Mitosis is how one cell divides into two identical cells.'), /^Copied 10 words: “Mitosis is how one cell divides into two…”$/);
});
