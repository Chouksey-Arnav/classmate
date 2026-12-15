// Dec 15 2026: "Hey Classmate" must pick up the question and answer it. Real Whisper transcripts of a wake turn that
// used to be thrown away (or answered as something else), checked end to end: wake turn → command → what Classmate does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmsWakeEarly, wakeTurnOutcome } from '../wakePhrase.ts';
import { parseDesktopIntent } from '../intents.ts';
import { cleanTranscript } from '../vad.ts';

const turn = (whisper: string) => wakeTurnOutcome(cleanTranscript(whisper));
const asked = (whisper: string) => {
  const t = turn(whisper);
  assert.equal(t.kind, 'command', `${whisper} → ${t.kind}`);
  return t.kind === 'command' ? t.text : '';
};

test('wake: the question is kept when Whisper drops the comma, the "hey", or splits the name', () => {
  assert.equal(asked('Classmate what is the capital of France'), 'what is the capital of France');
  assert.equal(asked('Classmate explain the krebs cycle'), 'explain the krebs cycle');
  assert.equal(asked('A classmate, what is a mole in chemistry?'), 'what is a mole in chemistry?');
  assert.equal(asked('Eh classmate how do plants breathe'), 'how do plants breathe');
  assert.equal(asked('Hey Class, mate. Who wrote Hamlet?'), 'Who wrote Hamlet?');
  assert.equal(asked('Hey Klassmate, what is osmosis?'), 'what is osmosis?');
  assert.equal(asked('Hey, Classmate. What causes the seasons?'), 'What causes the seasons?');
  assert.equal(asked('Hey classmate what is the derivative of x squared'), 'what is the derivative of x squared');
});

test('wake: the early check (before the pill shows) accepts the same forms', () => {
  for (const t of ['Classmate what is', 'A classmate,', 'Hey Class, mate.', 'Hey Klassmate']) assert.ok(confirmsWakeEarly(t), t);
});

test('wake: talk about a classmate still never wakes it', () => {
  for (const t of ['I asked a classmate about it yesterday.', 'My classmate said the test is friday.', 'Classmate said hi.', 'Classmates are annoying.', 'a classmate of mine is sick', 'The classmate who sits next to me']) {
    assert.equal(turn(t).kind, 'dismiss', t);
  }
});

test('wake: Whisper filler in the pause after "Hey Classmate." means keep listening, not a question', () => {
  for (const t of ['Hey Classmate. Thank you.', 'Hey Classmate. Thanks for watching!', 'Hey Classmate. you', 'Hey Classmate. Bye.', 'Hey Classmate.', 'Hey Classmate, are you listening?']) {
    assert.equal(turn(t).kind, 'listen', t);
  }
  // A real thank-you with a question after it is a question.
  assert.equal(asked('Hey Classmate, thank you, and what is a gene?'), 'thank you, and what is a gene?');
});

test('wake: questions after the wake word are answered, not turned into actions', () => {
  for (const q of [
    'what is photosynthesis?',
    'remind me what a noun is',
    'remind me how to find the slope of a line',
    'can you remind me the difference between mitosis and meiosis',
    "what's the difference between open and closed circulatory systems?",
    'how do I open a jar?',
    'what does open source mean?',
    'show me how to factor x squared minus 4',
    'tell me about World War 2',
    'I asked a classmate and they said 42, is that right?',
  ]) {
    assert.equal(parseDesktopIntent(asked(`Hey Classmate, ${q}`)).kind, 'ask', q);
  }
});

test('wake: real reminders and commands still work', () => {
  assert.equal(parseDesktopIntent('remind me to study for bio at 5pm').kind, 'reminder');
  assert.equal(parseDesktopIntent('remind me in 20 minutes to take a break').kind, 'reminder');
  assert.equal(parseDesktopIntent(asked('Okay, Classmate, open Chrome.')).kind, 'open');
  assert.equal(parseDesktopIntent(asked('Hey Classmate, stop.')).kind, 'stop');
  assert.equal(parseDesktopIntent(asked('Hey Classmate, add finish my essay to my tasks')).kind, 'addTask');
});

test('wake: a question said while "Hey Classmate." was being checked is counted, not waited for', async () => {
  const { endpointFromHeld, stepEndpoint, DEFAULT_ENDPOINT } = await import('../vad.ts');
  const c = (n: number, rms: number) => Array.from({ length: n }, () => ({ rms, ms: 128 }));
  // 0.4 s quiet, a 1.5 s question, then 1.3 s quiet: all heard before the new turn starts.
  const done = endpointFromHeld([...c(3, 0.002), ...c(12, 0.1), ...c(10, 0.002)], 10_000, 0.004);
  assert.equal(done.ep.heardSpeech, true);
  assert.equal(done.leadS, 0);
  assert.equal(stepEndpoint(done.ep, 0.002, 128, 10_128, DEFAULT_ENDPOINT), 'done'); // ends at once, then transcribed
  // Still talking when the turn starts: keeps listening.
  const mid = endpointFromHeld([...c(3, 0.002), ...c(8, 0.1)], 10_000, 0.004);
  assert.equal(stepEndpoint(mid.ep, 0.1, 128, 10_128, DEFAULT_ENDPOINT), 'listening');
  // Nothing said yet: the "never started" clock runs from now, not from the held audio.
  const quiet = endpointFromHeld(c(40, 0.002), 10_000, 0.004);
  assert.equal(quiet.ep.heardSpeech, false);
  assert.equal(quiet.ep.startedAt, 10_000);
  assert.ok(Math.abs(quiet.leadS - 40 * 0.128) < 1e-9);
  assert.equal(stepEndpoint(quiet.ep, 0.002, 128, 10_128, DEFAULT_ENDPOINT), 'listening');
});
