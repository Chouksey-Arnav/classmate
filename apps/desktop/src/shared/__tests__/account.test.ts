// Classmate accounts: what may leave this computer, and the small rules around sign-in and focus time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountError, applySynced, isWorkEnd, localDay, syncedSettings, syncKey, usageReport } from '../account.ts';
import { cleanFocus, cleanSettings, cleanUsage, codeEmail, normEmail, SYNCED_SETTINGS } from '../../../../../supabase/functions/api/rules.ts';
import { boundaries } from '../../../../mobile/src/lib/plan/pomodoro.ts';
import type { Settings } from '../types.ts';

// A full Settings object with personal values in every free-text and Google field.
const personal = {
  name: 'Arnav', writingStyle: 'short and casual, I go to Wake HS', googleClientId: 'x.apps.googleusercontent.com', calendarAccount: 'me@school.org',
  googleScopes: 'calendar classroom', fishVoice: 'abc', systemVoice: 'Samantha', backendUrl: 'https://x', summonShortcut: 'Alt+Space',
} as const;
const settings = {
  ...personal, provider: 'gemini', model: 'm', quickModel: 'm', fastReplies: true, wakeWord: true, speakReplies: true, sounds: true, soundVolume: 0.6, soundPicks: {},
  pomodoro: { work: 50, rest: 10, rounds: 3 }, briefingDefault: 'ask', onboarded: true, gemini18: true, onboardingStep: 0, introSeen: true, openAtLogin: true,
  showOrb: true, voice: 'system', speechRate: 1, autoLook: true, suggestAuto: true, orbPlacement: 'bottom-right', pomodoroFloat: 'ask', autoNotes: false,
  autoScope: 'finish', doneDays: 1, accurateVoice: true, launchAnimation: true, calendarTasks: true, classroomSync: true, geminiModels: {}, autoProvider: 'gemini', classmateVoice: 'unasked', classmateVoiceModel: 'parakeet-v2', voiceShortcut: 'Alt+Shift+D', stopShortcut: 'Alt+Shift+Escape', tasksShortcut: 'Alt+Shift+T',
  layoutVersion: 4, browsersAsked: true, aiConsent: { gemini: 1 },
} as unknown as Settings;

test('account: no personal setting ever syncs (allow-list, not block-list)', () => {
  const up = syncedSettings(settings);
  for (const k of Object.keys(personal)) assert.equal(k in up, false, `${k} must stay on this computer`);
  // and nothing free-text at all: every synced value is a boolean, a number, a short enum, or the pomodoro numbers
  for (const [k, v] of Object.entries(up)) {
    if (k === 'pomodoro') continue;
    assert.ok(typeof v === 'boolean' || typeof v === 'number' || (typeof v === 'string' && v.length <= 16), `${k}=${String(v)}`);
  }
  assert.deepEqual(up.pomodoro, { work: 50, rest: 10, rounds: 3 });
  // the age answer (gemini18), onboarding state and per-computer things stay local
  for (const k of ['gemini18', 'onboarded', 'openAtLogin', 'showOrb', 'browsersAsked', 'classroomSync', 'geminiModels', 'aiConsent', 'autoScope']) assert.equal(k in up, false, k);
});

test('account: a server copy can only change allowed keys, with valid values', () => {
  const next = applySynced(settings, { name: 'Hacker', sounds: false, speechRate: 99, voice: 'robot', pomodoro: { work: 25, rest: 5, rounds: 4, extra: 1 }, doneDays: 3 });
  assert.equal(next.name, 'Arnav');
  assert.equal(next.sounds, false);
  assert.equal(next.speechRate, 1);
  assert.equal(next.voice, 'system');
  assert.deepEqual(next.pomodoro, { work: 50, rest: 10, rounds: 3 });
  assert.equal(next.doneDays, 3);
  assert.deepEqual(cleanSettings(null), {});
  assert.deepEqual(cleanSettings([1, 2]), {});
  assert.equal(syncKey({ a: 1, b: 2 }), syncKey({ b: 2, a: 1 }));
  assert.ok(Object.keys(SYNCED_SETTINGS).every((k) => k in settings), 'every synced key is a real setting');
});

test('account: email addresses are normalised and checked', () => {
  assert.equal(normEmail('  Student@School.ORG '), 'student@school.org');
  for (const bad of ['', 'a@b', 'no at sign', 'a b@c.org', '<x@y.org>', 'x@-y.org', 'x@y.org.', 42, null, `${'a'.repeat(250)}@b.org`]) assert.equal(normEmail(bad), null, String(bad));
});

test('account: focus time counts only finished work blocks, once each', () => {
  const p = { work: 25, rest: 5, rounds: 3, startedAt: 1_000_000 };
  const edges = boundaries(p, 0);
  const ends = edges.filter((b) => isWorkEnd(p, b.at));
  assert.equal(ends.length, 3, 'three work blocks end');
  assert.equal(edges.length - ends.length, 2, 'the two break-ends are not focus time');
  const id = '0b7e6a2c-6f0e-4c8e-9a3b-1c2d3e4f5a6b';
  assert.deepEqual(cleanFocus([{ id, day: '2026-12-13', minutes: 25 }, { id: 'x', day: '2026-12-13', minutes: 25 }, { id, day: '13/12/2026', minutes: 25 }, { id, day: '2026-12-13', minutes: 0 }]), [{ id, day: '2026-12-13', minutes: 25 }]);
  assert.equal(localDay(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('account: usage report is counts only', () => {
  const r = usageReport({ day: '2026-12-13', answers: 5, byGrade: { light: 3, standard: 2, heavy: 0 }, tokens: 1200, byModel: { 'gemini-x': 1200 } }, 1);
  assert.deepEqual(r, { day: '2026-12-13', answers: 5, light: 3, standard: 2, heavy: 0, tokens: 1200, autoRuns: 1 });
  assert.equal(usageReport(null, 0), null);
  assert.equal(cleanUsage({ day: '2026-12-13', answers: -1, light: 0, standard: 0, heavy: 0, tokens: 0, autoRuns: 0 }), null);
});

test('account: the code email has the code, no links, and plain words', () => {
  const m = codeEmail('042913');
  assert.ok(m.subject.startsWith('042913'));
  assert.ok(m.text.includes('042913') && m.html.includes('042913'));
  assert.equal(/https?:\/\//.test(m.html + m.text), false, 'no links: a sign-in link is what phishing copies');
});

test('account: errors read as plain sentences', () => {
  assert.match(accountError('wrong_code', { triesLeft: 2 }), /2 tries left/);
  assert.match(accountError('wrong_code', { triesLeft: 1 }), /1 try left/);
  assert.match(accountError('too_many', { retryAfter: 3600 }), /60 minutes/);
  assert.match(accountError('whatever'), /Try again/);
});
