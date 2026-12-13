// Tests for the Dec 13 2026 pass: voice endpointing, transcript cleanup, notes, task due dates, Auto scope.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanTranscript, DEFAULT_ENDPOINT, isSpeech, newEndpoint, normalise, rms, stepEndpoint, to16k } from '../vad.ts';
import { actionsOf, stripActions } from '../actions.ts';
import { parseDesktopIntent as p } from '../intents.ts';
import { desktopSystemPrompt } from '../prompts.ts';
import { parseWhen } from '../../../../mobile/src/lib/plan/when.ts';

/** Run a sequence of [rms, ms] chunks through the endpointer; return the verdict and when it came. */
function run(chunks: [number, number][]) {
  const st = newEndpoint(0, 0.004);
  let t = 0;
  for (const [r, ms] of chunks) {
    t += ms;
    const v = stepEndpoint(st, r, ms, t, DEFAULT_ENDPOINT);
    if (v !== 'listening') return { v, t };
  }
  return { v: 'listening', t };
}
const rep = (n: number, c: [number, number]) => Array.from({ length: n }, () => c);

test('vad: a pause mid-question does not end the turn; a real silence does', () => {
  // 1 s talking, 0.8 s thinking pause, 1 s talking, then silence.
  const r = run([...rep(12, [0.08, 85]), ...rep(9, [0.002, 85]), ...rep(12, [0.08, 85]), ...rep(40, [0.002, 85])]);
  assert.equal(r.v, 'done');
  const speechEnd = 33 * 85;
  assert.ok(r.t >= speechEnd + DEFAULT_ENDPOINT.silenceMs && r.t < speechEnd + DEFAULT_ENDPOINT.silenceMs + 200, `ended at ${r.t}`);
});

test('vad: never talking gives up; talking past 30 s is capped', () => {
  assert.equal(run(rep(100, [0.002, 85])).v, 'no-speech');
  assert.equal(run(rep(400, [0.1, 85])).v, 'max');
});

test('vad: a lone click or "um" is not a finished question', () => {
  const r = run([[0.2, 85], ...rep(30, [0.002, 85])]);
  assert.equal(r.v, 'listening'); // 85 ms of sound is under minSpeechMs, so it keeps waiting (then no-speech)
});

test('vad: speech threshold follows a noisy room', () => {
  assert.equal(isSpeech(0.03, 0.004), true);
  assert.equal(isSpeech(0.03, 0.02), false); // a fan at 0.02 shouldn't count as talking at 0.03
  assert.equal(isSpeech(0.005, 0.001), false); // absolute floor
});

test('vad: resample to 16 kHz and normalise quiet audio', () => {
  const a = new Float32Array(48000).fill(0.1);
  const out = to16k([a.subarray(0, 24000), a.subarray(24000)], 48000);
  assert.equal(out.length, 16000);
  assert.ok(Math.abs(out[100] - 0.1) < 1e-6);
  const loud = normalise(new Float32Array([0.05, -0.1, 0.02]));
  assert.ok(Math.abs(Math.max(...loud.map(Math.abs)) - 0.9) < 1e-6);
  assert.ok(Math.abs(rms(new Float32Array([1, -1])) - 1) < 1e-9);
});

test('transcript: drops Whisper silence hallucinations and markers, keeps real speech', () => {
  assert.equal(cleanTranscript(' Thank you.'), '');
  assert.equal(cleanTranscript('[BLANK_AUDIO]'), '');
  assert.equal(cleanTranscript('(music) you'), '');
  assert.equal(cleanTranscript(' What is the derivative of x squared? [BLANK_AUDIO]'), 'What is the derivative of x squared?');
  assert.equal(cleanTranscript('Thank you for explaining, what is mitosis?'), 'Thank you for explaining, what is mitosis?');
});

test('notes: the model can save a note; the tag is never shown', () => {
  const t = 'Mitosis makes two identical cells.<note>Mitosis|**Two identical cells.**\n- Prophase\n- Metaphase</note>';
  assert.deepEqual(actionsOf(t).notes, [{ title: 'Mitosis', body: '**Two identical cells.**\n- Prophase\n- Metaphase' }]);
  assert.equal(stripActions(t), 'Mitosis makes two identical cells.');
  assert.equal(stripActions('Saved.<no', true), 'Saved.');
  assert.deepEqual(actionsOf('<note>no body</note>').notes, []);
});

test('notes: quick note by voice or typing', () => {
  assert.deepEqual(p('note: quiz moved to friday'), { kind: 'note', text: 'quiz moved to friday' });
  assert.deepEqual(p('make a note that the lab is due monday'), { kind: 'note', text: 'the lab is due monday' });
  assert.deepEqual(p('jot down chapter 5 pages 80-95'), { kind: 'note', text: 'chapter 5 pages 80-95' });
  assert.equal(p('open my notes').kind, 'notes');
  assert.equal(p('take care of my history reading notes while I shower').kind, 'auto');
});

test('tasks: "MON" next to a task makes it due Monday; times work too', () => {
  const sat = new Date(2026, 11, 12, 10, 0); // Saturday Dec 12 2026, 10:00
  const a = parseWhen('Finish essay MON', sat);
  assert.equal(a.title, 'Finish essay');
  assert.equal(new Date(a.at!).getDay(), 1);
  assert.equal(a.dayOnly, true);
  const b = parseWhen('bio worksheet fri 3pm', sat);
  assert.equal(b.title, 'bio worksheet');
  assert.equal(new Date(b.at!).getDay(), 5);
  assert.equal(new Date(b.at!).getHours(), 15);
  assert.equal(b.dayOnly, false);
  const c = parseWhen('read ch 4 tmrw 7:30pm', sat);
  assert.equal(new Date(c.at!).getDate(), 13);
  assert.equal(new Date(c.at!).getMinutes(), 30);
});

test('auto prompt: finishes the work by default, prep-only when chosen, never submits', () => {
  const finish = desktopSystemPrompt('auto', { memories: [] });
  assert.match(finish, /FINISH IT/);
  assert.match(finish, /never press submit/);
  assert.match(finish, /save_note/);
  const prep = desktopSystemPrompt('auto', { memories: [], autoScope: 'prep' });
  assert.match(prep, /PREP ONLY/);
  assert.doesNotMatch(prep, /SCOPE_LINE/);
});

test('intents: study sessions and focus blocks start the Pomodoro setup', () => {
  for (const t of ['start a study session', 'let’s do a study block', "let's do a focus block", 'start a pomodoro', 'pomodoro timer', 'begin a focus session']) {
    assert.equal(p(t.replace('’', "'")).kind, 'pomodoroSetup', t);
  }
  assert.notEqual(p('what is a study session').kind, 'pomodoroSetup');
});
