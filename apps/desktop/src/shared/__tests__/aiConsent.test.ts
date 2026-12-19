import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consentText, declinedText, needsConsent } from '../aiConsent.ts';

test('aiConsent: the App Store copy asks once per AI service; the direct download never asks', () => {
  assert.equal(needsConsent('mas', undefined, 'gemini'), true);
  assert.equal(needsConsent('mas', { gemini: 1 }, 'gemini'), false);
  assert.equal(needsConsent('mas', { gemini: 1 }, 'claude'), true, 'a yes to one service is not a yes to another');
  for (const p of ['gemini', 'claude', 'classmate'] as const) assert.equal(needsConsent('direct', undefined, p), false);
});

test('aiConsent: the question names who gets it and what goes, and says nothing goes before yes', () => {
  const names = { gemini: /Google Gemini/, claude: /Anthropic Claude/, classmate: /Classmate’s server[\s\S]*Google Gemini/ } as const;
  for (const p of ['gemini', 'claude', 'classmate'] as const) {
    const t = consentText(p);
    assert.match(t.message, { gemini: /Google Gemini/, claude: /Anthropic Claude/, classmate: /Classmate’s server/ }[p]);
    assert.match(t.detail, names[p]);
    for (const what of ['what you ask', 'photo or screenshot', 'first name', 'tasks', 'notes', 'memories', 'calendar']) assert.ok(t.detail.includes(what), `${p}: ${what}`);
    assert.match(t.detail, /Nothing is sent until you say yes/);
    assert.match(declinedText(p), /^Nothing was sent\./);
  }
});
