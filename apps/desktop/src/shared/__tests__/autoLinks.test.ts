// Tests for the Dec 14 2026 Auto pass: a text-only turn never ends the job; pasted links are sorted and named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lastQuestion, MAX_NUDGES, textOnlyTurn } from '../agentTurn.ts';
import { isSchoolUrl, nameFromUrl, sortPastedLinks } from '../pasteLinks.ts';
import { desktopSystemPrompt } from '../prompts.ts';

test('a plan with no action is sent back to work, not returned as the summary', () => {
  const r = textOnlyTurn('I’ll open Google Classroom, find the essay, and write it in a new doc.', 0);
  assert.equal(r.kind, 'nudge');
});

test('asking for the link goes to the student instead of ending the run', () => {
  for (const t of ['I need the link to your assignment. Can you paste it?', 'Which class is this for?', 'Please paste the link to the doc.', 'I’ll need your Canvas link']) {
    const r = textOnlyTurn(t, 0);
    assert.equal(r.kind, 'ask', t);
  }
});

test('handing the job back gets a firmer nudge, and the run only ends after the nudges run out', () => {
  const t = 'You’ll need to open Google Docs and write the essay yourself.';
  const r = textOnlyTurn(t, 0);
  assert.equal(r.kind, 'nudge');
  assert.match((r as { message: string }).message, /Don’t hand the job back/);
  assert.equal(textOnlyTurn(t, MAX_NUDGES).kind, 'end');
});

test('lastQuestion keeps the question and the sentence before it', () => {
  assert.equal(lastQuestion('I found three essays. They are all due Friday. Which one should I start with?'), 'They are all due Friday. Which one should I start with?');
});

test('one paste: every link, named from its line, school sites marked, duplicates dropped', () => {
  const dump = `My classes:
- AP Bio – Ms. Rao: https://classroom.google.com/c/MTIz
- History (Mr. Diaz) https://myschool.instructure.com/courses/42
Essay doc https://docs.google.com/document/d/abc/edit
https://www.khanacademy.org/math/algebra
again: https://classroom.google.com/c/MTIz
spotify https://open.spotify.com/playlist/1, and www.quizlet.com/123/set.`;
  const { links, facts } = sortPastedLinks(dump);
  assert.deepEqual(links.map((l) => l.name), ['AP Bio – Ms. Rao', 'History (Mr. Diaz)', 'Essay doc', 'Khan Academy', 'spotify', 'Quizlet']);
  assert.equal(links.length, 6);
  assert.deepEqual(links.map((l) => l.school), [true, true, true, true, false, true]);
  assert.equal(links[5].url, 'https://www.quizlet.com/123/set');
  assert.ok(facts.includes('AP Bio teacher: Ms. Rao'), facts.join(' | '));
  assert.ok(facts.includes('History teacher: Mr. Diaz'), facts.join(' | '));
});

test('links with no words get a sensible name; non-web text is ignored', () => {
  assert.equal(nameFromUrl('https://docs.google.com/spreadsheets/d/x'), 'Google Sheet');
  assert.equal(nameFromUrl('https://lincoln.k12.ca.us/bell'), 'School site');
  assert.equal(nameFromUrl('https://www.nytimes.com/a'), 'Nytimes');
  assert.equal(isSchoolUrl('https://www.nytimes.com/a'), false);
  assert.deepEqual(sortPastedLinks('no links here, just words. javascript:alert(1)').links, []);
});

test('two links named the same get numbered', () => {
  const { links } = sortPastedLinks('https://docs.google.com/document/d/1\nhttps://docs.google.com/document/d/2');
  assert.deepEqual(links.map((l) => l.name), ['Google Doc', 'Google Doc 2']);
});

test('Auto is told to get the link first, learn as it goes, and never hand the job back', () => {
  const p = desktopSystemPrompt('auto', { memories: [] });
  assert.match(p, /GET WHAT YOU NEED FIRST/);
  assert.match(p, /call remember/);
  // By default the job is the setup (shared/autoScope.ts); with "Finish it for me" it's the whole thing.
  assert.match(p, /do every setup step yourself and don't hand those back/);
  assert.match(desktopSystemPrompt('auto', { memories: [], autoScope: 'finish' }), /NEVER HAND THE JOB BACK/);
});

// ---------- Classmate Voice shortcuts: double taps ----------
import { clashes, recordShortcut, shortcutHowTo, shortcutLabel, TapDetector, validAccelerator, type Mod, type TapEvent } from '../accelerator.ts';

function play(events: [string, number][]): Mod[] {
  const d = new TapDetector();
  const hits: Mod[] = [];
  for (const [e, t] of events) {
    const [kind, mod] = e.split(' ');
    const ev = (kind === 'key' ? { kind: 'key', t } : { kind, mod, t }) as TapEvent;
    const h = d.feed(ev);
    if (h) hits.push(h);
  }
  return hits;
}

test('Shift tapped twice quickly is a double tap', () => {
  assert.deepEqual(play([['down Shift', 0], ['up Shift', 90], ['down Shift', 250], ['up Shift', 330]]), ['Shift']);
});

test('typing capitals, Shift-selecting and slow taps are not double taps', () => {
  // "HI": Shift+H, Shift+I
  assert.deepEqual(play([['down Shift', 0], ['key', 60], ['up Shift', 120], ['down Shift', 200], ['key', 240], ['up Shift', 300]]), []);
  // holding Shift (selecting text with the arrows) then tapping
  assert.deepEqual(play([['down Shift', 0], ['up Shift', 900], ['down Shift', 1000], ['up Shift', 1080]]), []);
  // two taps too far apart
  assert.deepEqual(play([['down Shift', 0], ['up Shift', 80], ['down Shift', 900], ['up Shift', 980]]), []);
  // ⌘⇧ combo
  assert.deepEqual(play([['down Command', 0], ['down Shift', 30], ['up Shift', 90], ['up Command', 120], ['down Shift', 200], ['up Shift', 260]]), []);
  // a key between the taps breaks it
  assert.deepEqual(play([['down Shift', 0], ['up Shift', 80], ['key', 150], ['down Shift', 250], ['up Shift', 320]]), []);
});

test('three taps fire once, four fire twice', () => {
  const tap = (t: number): [string, number][] => [['down Shift', t], ['up Shift', t + 70]];
  assert.equal(play([...tap(0), ...tap(200), ...tap(400)]).length, 1);
  assert.equal(play([...tap(0), ...tap(200), ...tap(400), ...tap(600)]).length, 2);
});

test('double-tap shortcuts validate, label and clash like any other', () => {
  assert.ok(validAccelerator('DoubleTap:Shift'));
  assert.ok(!validAccelerator('DoubleTap:Space'));
  assert.equal(shortcutLabel('DoubleTap:Shift', true), '⇧ ⇧');
  assert.equal(shortcutLabel('DoubleTap:Control', false), 'Ctrl Ctrl');
  assert.equal(shortcutHowTo('DoubleTap:Shift', true), 'Tap ⇧ Shift twice');
  assert.equal(shortcutHowTo('DoubleTap:Alt', false), 'Tap Alt twice');
  assert.equal(shortcutHowTo('Alt+Shift+Space', true), 'Press ⌥⇧Space');
  assert.equal(clashes('summonShortcut', 'DoubleTap:Shift', { summonShortcut: 'Alt+Shift+Space', voiceShortcut: 'DoubleTap:Shift', stopShortcut: '', tasksShortcut: '' }), 'voiceShortcut');
  // combos still record as before
  assert.deepEqual(recordShortcut({ key: 'k', code: 'KeyK', metaKey: false, ctrlKey: true, altKey: true, shiftKey: false }, false), { ok: true, accelerator: 'Control+Alt+K' });
});
