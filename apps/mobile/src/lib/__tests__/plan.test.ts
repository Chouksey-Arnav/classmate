/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatWhen, parseWhen } from '../plan/when.ts';
import { boundaries, parsePomodoro, parseTimer, pause, phaseAt, resume } from '../plan/pomodoro.ts';

// Wednesday 2026-12-09, 4:00 PM local.
const NOW = new Date(2026, 11, 9, 16, 0, 0);
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m, 0).getTime();

test('relative times', () => {
  assert.deepEqual(parseWhen('call mom in 20 min', NOW), { title: 'call mom', at: NOW.getTime() + 20 * 60_000, dayOnly: false });
  assert.equal(parseWhen('remind me in an hour to stretch', NOW).at, NOW.getTime() + 3_600_000);
  assert.equal(parseWhen('remind me in an hour to stretch', NOW).title, 'stretch');
  assert.equal(parseWhen('in half an hour check oven', NOW).at, NOW.getTime() + 1_800_000);
});

test('clock times pick the next sensible occurrence', () => {
  // 4pm now: "at 9" means 9pm tonight, not 9am tomorrow.
  assert.equal(parseWhen('remind me at 9 to stop and submit', NOW).at, at(9, 21));
  assert.equal(parseWhen('remind me at 9 to stop and submit', NOW).title, 'stop and submit');
  assert.equal(parseWhen('stop working at 9pm', NOW).at, at(9, 21));
  assert.equal(parseWhen('stop working at 9pm', NOW).title, 'stop working');
  // 3pm already passed today → tomorrow 3pm.
  assert.equal(parseWhen('practice 3pm', NOW).at, at(10, 15));
  assert.equal(parseWhen('submit essay tomorrow 11:59pm', NOW).at, at(10, 23, 59));
  assert.equal(parseWhen('submit essay tomorrow 11:59pm', NOW).title, 'submit essay');
});

test('days', () => {
  const r = parseWhen('bio test friday', NOW);
  assert.deepEqual(r, { title: 'bio test', at: at(11, 8), dayOnly: true });
  assert.equal(parseWhen('bio test fri 8am', NOW).at, at(11, 8));
  assert.equal(parseWhen('english essay due mon', NOW).title, 'english essay');
  assert.equal(parseWhen('english essay due mon', NOW).at, at(14, 8));
  assert.equal(parseWhen('call grandma tonight', NOW).at, at(9, 20));
  // same weekday with "next" → a week out
  assert.equal(parseWhen('club meeting next wednesday 3pm', NOW).at, at(16, 15));
});

test('numbers that are not times stay in the title', () => {
  const r = parseWhen('read chapter 5', NOW);
  assert.deepEqual(r, { title: 'read chapter 5', at: null, dayOnly: false });
  assert.equal(parseWhen('do problems 1-20 at 7', NOW).title, 'do problems 1-20');
  assert.equal(parseWhen('do problems 1-20 at 7', NOW).at, at(9, 19));
});

test('formatWhen', () => {
  assert.equal(formatWhen(at(9, 21), NOW), 'Today 9:00 PM');
  assert.equal(formatWhen(at(10, 8, 5), NOW), 'Tomorrow 8:05 AM');
  assert.equal(formatWhen(at(11, 12), NOW), 'Fri 12:00 PM');
});

test('pomodoro parsing', () => {
  assert.deepEqual(parsePomodoro('start a pomodoro'), { work: 25, rest: 5, rounds: 4 });
  assert.deepEqual(parsePomodoro('pomodoro 50/10'), { work: 50, rest: 10, rounds: 4 });
  assert.deepEqual(parsePomodoro('focus 45 min'), { work: 45, rest: 9, rounds: 4 });
  assert.deepEqual(parsePomodoro('study session 30 minutes, 5 minute break, 3 rounds'), { work: 30, rest: 5, rounds: 3 });
  assert.equal(parsePomodoro('what is a pomegranate'), null);
  assert.equal(parsePomodoro('how do I focus better'), null);
});

test('timer parsing', () => {
  assert.equal(parseTimer('set a 10 minute timer'), 10);
  assert.equal(parseTimer("I'm taking a shower, timer 15 min"), 15);
  assert.equal(parseTimer('timer for an hour'), 60);
  assert.equal(parseTimer('what time is it'), null);
});

test('pomodoro phases, pause and notifications', () => {
  const p = { work: 25, rest: 5, rounds: 2, startedAt: 0 };
  assert.deepEqual(phaseAt(p, 60_000), { phase: 'work', round: 1, remainingMs: 24 * 60_000, endsAt: 25 * 60_000 });
  assert.equal(phaseAt(p, 26 * 60_000).phase, 'rest');
  assert.equal(phaseAt(p, 31 * 60_000).round, 2);
  assert.equal(phaseAt(p, 56 * 60_000).phase, 'done'); // no break after the last round
  // Paused for 10 minutes: the clock doesn't move.
  const paused = pause(p, 10 * 60_000);
  assert.equal(phaseAt(paused, 20 * 60_000).remainingMs, 15 * 60_000);
  const resumed = resume(paused, 20 * 60_000);
  assert.equal(phaseAt(resumed, 20 * 60_000).remainingMs, 15 * 60_000);
  const b = boundaries(p, 0);
  assert.deepEqual(b.map((x) => x.at / 60_000), [25, 30, 55]);
  assert.match(b[2].title, /done/i);
  assert.equal(boundaries(p, 26 * 60_000).length, 2);
});

test('timers: spoken numbers, alarms, and never seconds', async () => {
  const { parseTimer, digitsForTime } = await import('../plan/pomodoro.ts');
  assert.equal(parseTimer('set a timer for ten minutes'), 10);
  assert.equal(parseTimer('set a forty-five minute timer'), 45);
  assert.equal(parseTimer('timer for an hour and a half'), 90);
  assert.equal(parseTimer('set an alarm for 20 minutes'), 20);
  assert.equal(parseTimer('set an alarm for 7am'), null);
  assert.equal(parseTimer('timer for 30 seconds'), null);
  assert.equal(digitsForTime('call one friend'), 'call one friend');
  assert.equal(digitsForTime('a couple of minutes'), '2 minutes');
});
