/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent, normalize } from '../intents.ts';
import { looksSensitive, redact } from '../guardrails.ts';
import { chooseTier } from '../ai/route.ts';
import { extractMemories, visibleWhileStreaming } from '../ai/memoryTags.ts';
import { findApp, findQuickLink } from '../apps.ts';

test('normalize strips wake word and politeness', () => {
  assert.equal(normalize('Hey Classmate, can you open Claude please'), 'open Claude');
  assert.equal(normalize('classmate: take picture'), 'take picture');
});

test('curly quotes from phone keyboards parse like straight ones', () => {
  assert.equal(normalize('I’m stuck'), "I'm stuck");
  assert.equal(parseIntent('Hey Classmate, what’s on my schedule').kind, parseIntent("Hey Classmate, what's on my schedule").kind);
});

test('camera intents', () => {
  for (const s of ['Classmate, take picture', 'take a photo', 'snap this', 'open camera', 'scan my worksheet']) {
    assert.deepEqual(parseIntent(s), { kind: 'camera' }, s);
  }
});

test('open intents', () => {
  assert.deepEqual(parseIntent('Hey Classmate, open Claude'), { kind: 'open', target: 'Claude' });
  assert.deepEqual(parseIntent('open my TED Talk'), { kind: 'open', target: 'TED Talk' });
  assert.deepEqual(parseIntent('launch the spotify app'), { kind: 'open', target: 'spotify' });
});

test('save link intents', () => {
  assert.deepEqual(parseIntent('Hey classmate, save this exact document link as my TED Talk'), {
    kind: 'saveLink',
    name: 'TED Talk',
    url: null,
  });
  assert.deepEqual(parseIntent('save https://docs.google.com/document/d/abc as English essay'), {
    kind: 'saveLink',
    name: 'English essay',
    url: 'https://docs.google.com/document/d/abc',
  });
});

test('remember / forget / ask', () => {
  assert.deepEqual(parseIntent('remember that my social studies teacher is Mr. Garver'), {
    kind: 'remember',
    fact: 'my social studies teacher is Mr. Garver',
  });
  assert.deepEqual(parseIntent('forget Mr. Garver'), { kind: 'forget', query: 'Mr. Garver' });
  assert.equal(parseIntent('what is osmosis?').kind, 'ask');
  // "open-ended" questions must not be mistaken for app launches
  assert.equal(parseIntent('what does open circulatory system mean').kind, 'ask');
});

test('guardrails catch secrets, allow normal facts', () => {
  assert.ok(looksSensitive('my canvas password is hunter2'));
  assert.ok(looksSensitive('pwd: abc123'));
  assert.ok(looksSensitive('the verification code they texted me'));
  assert.ok(looksSensitive('key AIzaSyA1234567890abcdefghijklmnop'));
  assert.ok(!looksSensitive('my social studies teacher is Mr. Garver'));
  assert.ok(!looksSensitive('I go to WCBS and use Canvas'));
  assert.ok(!redact('my password is hunter2').includes('hunter2'));
});

test('tier routing: simple → fast, real work → smart', () => {
  assert.equal(chooseTier({ text: 'define photosynthesis' }), 'fast');
  assert.equal(chooseTier({ text: "what's a covalent bond?" }), 'fast');
  assert.equal(chooseTier({ text: 'explain why the Treaty of Versailles led to WW2 step by step' }), 'smart');
  assert.equal(chooseTier({ text: 'hi', hasImage: true }), 'smart');
});

test('memory tags are stripped and extracted', () => {
  const r = extractMemories('Got it!\n<remember>Social studies teacher: Mr. Garver</remember>\nAnything else?');
  assert.deepEqual(r.memories, ['Social studies teacher: Mr. Garver']);
  assert.equal(r.visible, 'Got it!\n\nAnything else?');
  assert.equal(visibleWhileStreaming('Sure thing <remem'), 'Sure thing');
  assert.equal(visibleWhileStreaming('Sure <remember>half'), 'Sure');
  assert.equal(visibleWhileStreaming('a <remember>x</remember> b'), 'a  b');
  assert.equal(visibleWhileStreaming('5 < 6'), '5 < 6');
});

test('app + quick link matching', () => {
  assert.equal(findApp('Claude')?.web, 'https://claude.ai');
  assert.equal(findApp('flappy'), undefined);
  const links = [
    { name: 'TED Talk', url: 'https://docs.google.com/1' },
    { name: 'Bio lab report', url: 'https://docs.google.com/2' },
  ];
  assert.equal(findQuickLink('ted talk', links)?.url, 'https://docs.google.com/1');
  assert.equal(findQuickLink('my TED Talk doc', links)?.url, 'https://docs.google.com/1');
  assert.equal(findQuickLink('bio lab', links)?.url, 'https://docs.google.com/2');
  assert.equal(findQuickLink('math', links), undefined);
});

test('plan intents resolve on-device, before app launches', () => {
  assert.equal(parseIntent('start a pomodoro').kind, 'pomodoro'); // not "open/start <app>"
  assert.deepEqual(parseIntent('Hey Classmate, pomodoro 50/10'), { kind: 'pomodoro', config: { work: 50, rest: 10, rounds: 4 } });
  assert.deepEqual(parseIntent('set a 10 minute timer'), { kind: 'timer', minutes: 10 });
  for (const s of ['open my schedule', 'show my plan', "what's due", 'open my reminders']) assert.equal(parseIntent(s).kind, 'schedule', s);
  assert.deepEqual(parseIntent('remind me at 9 to submit English'), { kind: 'reminder', text: 'remind me at 9 to submit English' });
  assert.deepEqual(parseIntent('add bio test friday to my schedule'), { kind: 'reminder', text: 'bio test friday' });
  assert.equal(parseIntent('open Claude').kind, 'open');
  assert.equal(parseIntent('how do I focus better when tired').kind, 'ask');
});

test('tier: auto mode always thinks deep', () => {
  assert.equal(chooseTier({ text: 'define osmosis', mode: 'auto' }), 'deep');
  assert.equal(chooseTier({ text: 'define osmosis', mode: 'ask' }), 'fast');
});
