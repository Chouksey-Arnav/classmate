import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consentKey, consentText, declinedText, needsConsent } from '../aiConsent.ts';

test('aiConsent: the App Store copy asks once per AI service; the direct download never asks', () => {
  assert.equal(needsConsent('mas', undefined, 'gemini'), true);
  assert.equal(needsConsent('mas', { gemini: 1 }, 'gemini'), false);
  assert.equal(needsConsent('mas', { gemini: 1 }, 'claude'), true, 'a yes to one service is not a yes to another');
  for (const p of ['gemini', 'claude', 'classmate'] as const) assert.equal(needsConsent('direct', undefined, p), false);
});

test('aiConsent: the question names who gets it and what goes, and says nothing goes before yes', () => {
  const names = { gemini: /Google Gemini/, claude: /Anthropic Claude/, classmate: /Classmate’s server[\s\S]*Google Gemini/ } as const;
  for (const p of ['gemini', 'claude', 'classmate'] as const) {
    const t = consentText(p, { host: 'api.classmate.example', official: true });
    assert.match(t.message, { gemini: /Google Gemini/, claude: /Anthropic Claude/, classmate: /Classmate’s server/ }[p]);
    assert.match(t.detail, names[p]);
    for (const what of ['what you ask', 'photo or screenshot', 'first name', 'tasks', 'notes', 'memories', 'calendar']) assert.ok(t.detail.includes(what), `${p}: ${what}`);
    assert.match(t.detail, /Nothing is sent until you say yes/);
    assert.match(declinedText(p), /^Nothing was sent\./);
  }
});

test('aiConsent: a yes for one Classmate server is not a yes for another, and only ours is called Classmate’s', () => {
  const ours = { host: 'askclassmate.app', official: true };
  const other = { host: 'evil.example', official: false };
  const given = { [consentKey('classmate', ours)]: 1 };
  assert.equal(needsConsent('mas', given, 'classmate', ours), false);
  assert.equal(needsConsent('mas', given, 'classmate', other), true, 'changing the server address asks again');
  const t = consentText('classmate', other);
  assert.match(t.message, /the server at evil\.example/);
  assert.ok(!/Classmate’s server/.test(t.message + t.detail), 'never claims a custom server is ours');
  assert.ok(!/Gemini/.test(t.detail), 'no promise about what a server we don’t run does');
  assert.match(declinedText('classmate', other), /evil\.example/);
});
