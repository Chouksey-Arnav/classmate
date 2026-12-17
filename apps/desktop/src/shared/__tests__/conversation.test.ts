import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convoResting, QUIET_LISTENS, saysGoodbye, shouldRelisten, type ConvoView } from '../conversation.ts';
import { parseDesktopIntent } from '../intents.ts';

const idle: ConvoView = { on: true, quiet: 0, speaking: false, busy: false, capturing: false, transcribing: false, wake: 'armed', blocked: false };

test('shouldRelisten: the mic opens again once the answer has been said, and not before', () => {
  assert.equal(shouldRelisten(idle), true);
  assert.equal(shouldRelisten({ ...idle, wake: 'ready' }), true, 'no wake word set up: the mic button state works too');
  assert.equal(shouldRelisten({ ...idle, on: false }), false, 'no conversation going');
  assert.equal(shouldRelisten({ ...idle, speaking: true }), false, 'still talking: it would hear itself');
  assert.equal(shouldRelisten({ ...idle, busy: true }), false, 'the answer is still coming');
  assert.equal(shouldRelisten({ ...idle, capturing: true }), false, 'already listening');
  assert.equal(shouldRelisten({ ...idle, transcribing: true }), false);
  assert.equal(shouldRelisten({ ...idle, blocked: true }), false, 'a card, the camera or the typing box owns the next words');
  for (const w of ['off', 'loading', 'error', 'capturing']) assert.equal(shouldRelisten({ ...idle, wake: w }), false, w);
});

test('a long quiet stretch rests the mic but keeps the conversation (and the pill) open', () => {
  assert.equal(shouldRelisten({ ...idle, quiet: QUIET_LISTENS - 1 }), true);
  assert.equal(shouldRelisten({ ...idle, quiet: QUIET_LISTENS }), false);
  assert.equal(convoResting(true, QUIET_LISTENS), true);
  assert.equal(convoResting(true, 2), false);
  assert.equal(convoResting(false, 99), false);
  // About a minute and a half of silence at ~6.5 s a listen.
  assert.ok(QUIET_LISTENS * 6.5 >= 60 && QUIET_LISTENS * 6.5 <= 120);
});

test('saysGoodbye: the whole thing said is a goodbye, not a question with "bye" in it', () => {
  for (const s of ['bye', 'Bye!', 'okay thanks bye', 'thank you, goodbye', "that's all", "That's all for now.", "I'm done", 'stop listening', 'you can stop listening', 'see you later', 'good night', 'Hey Classmate, bye', 'no more questions', 'exit']) {
    assert.ok(saysGoodbye(s), s);
  }
  for (const s of ['how do I say bye in French', 'what is a goodbye letter', "that's all I know about mitosis, what else", 'explain the end of the cold war', 'close the camera', 'open my notes']) {
    assert.ok(!saysGoodbye(s), s);
  }
});

test('stop: the ways people tell a running Auto job to stop, with or without "Hey Classmate"', () => {
  for (const s of ['stop', 'Stop.', 'okay stop', 'ok, stop', 'stop it', 'stop that', 'stop working', 'stop the run', 'stop the job', 'stop auto mode', 'stop auto', 'please stop', 'just stop now', 'stop right now', 'cancel', 'never mind', "that's enough", 'turn off auto mode', 'exit auto mode', 'end auto mode', 'pause auto']) {
    assert.equal(parseDesktopIntent(s).kind, 'stop', s);
  }
  // Still questions or other things: not a stop.
  for (const s of ['stop the music', 'how do I stop a nosebleed', 'what stops a chain reaction']) assert.notEqual(parseDesktopIntent(s).kind, 'stop', s);
  assert.equal(parseDesktopIntent('stop the timer').kind, 'timerControl', 'the timer still has its own stop');
});
