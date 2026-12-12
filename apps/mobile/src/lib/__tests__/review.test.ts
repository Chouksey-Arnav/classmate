/// <reference types="node" />
// App Store review guards: each test pins a fix that keeps Classmate from being rejected. Read the failure message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { systemPrompt } from '../ai/prompts.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const client = read('../ai/client.ts');
const provider = read('../../../../web/src/lib/provider.ts');
const block = (src: string, name: string) => src.match(new RegExp(`export const ${name} =([\\s\\S]*?);\\n`))?.[1]?.replace(/\s+/g, ' ').trim();

test('safety: every mode carries the teen-safety rules and the 988 crisis line', () => {
  for (const mode of ['ask', 'learn', 'auto'] as const) {
    const p = systemPrompt(mode, { memories: [] });
    assert.ok(p.includes('SAFETY'), mode);
    assert.ok(p.includes('988'), `${mode}: crisis line missing`);
    assert.ok(/Never produce sexual content/.test(p), mode);
  }
});

test('safety: the phone (own key) and the server use the same Gemini filters and the same blocked message', () => {
  for (const name of ['SAFETY_SETTINGS', 'BLOCKED_REPLY']) {
    const a = block(client, name);
    const b = block(provider, name);
    assert.ok(a && b, `${name} missing in one copy`);
    assert.equal(a, b, `${name} drifted between apps/mobile/src/lib/ai/client.ts and apps/web/src/lib/provider.ts`);
  }
  assert.ok(/safetySettings: SAFETY_SETTINGS/.test(client) && /safetySettings: SAFETY_SETTINGS/.test(provider), 'filters not sent');
  assert.ok(block(client, 'SAFETY_SETTINGS')!.includes("HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE'"));
});

test('1.2: report reasons in the app are the ones the server accepts', () => {
  const app = read('../report.ts').match(/REPORT_REASONS = \[(.*?)\]/)![1];
  const server = read('../../../../web/src/app/api/report/route.ts').match(/new Set\(\[(.*?)\]\)/)![1];
  assert.equal(app.replace(/\s/g, ''), server.replace(/\s/g, ''));
});

test('5.1.2(i): nothing reaches the model before consent, and the consent card names the AI provider', () => {
  const chat = read('../useChat.ts');
  assert.ok(chat.indexOf('requestAiConsent()') > 0 && chat.indexOf('requestAiConsent()') < chat.indexOf('streamReply('), 'consent gate must come before streamReply');
  const card = read('../../components/Consent.tsx');
  for (const s of ['Gemini', 'Google', 'Fish Audio', 'Privacy Policy']) assert.ok(card.includes(s), s);
  const onboarding = read('../../app/onboarding.tsx');
  assert.ok(!/onSubmitEditing=\{\(\) => start\(true\)\}/.test(onboarding), 'pressing Return must never count as consent');
});

test('2.1: a release build refuses to ship without an https backend', () => {
  const require = createRequire(import.meta.url);
  const make = require('../../../app.config.js');
  const base = JSON.parse(read('../../../app.json')).expo;
  const env = { ...process.env };
  try {
    process.env.EAS_BUILD_PROFILE = 'production';
    delete process.env.EXPO_PUBLIC_API_URL;
    assert.throws(() => make({ config: base }));
    process.env.EXPO_PUBLIC_API_URL = 'http://localhost:3000';
    assert.throws(() => make({ config: base }));
    process.env.EXPO_PUBLIC_API_URL = 'https://api.example.com';
    assert.equal(make({ config: base }).extra.apiUrl, 'https://api.example.com');
  } finally {
    process.env = env;
  }
});

test('app.json: no mic, no background modes, no iPad layout to review, privacy manifest present', () => {
  const ios = JSON.parse(read('../../../app.json')).expo.ios;
  const json = read('../../../app.json');
  assert.equal(ios.supportsTablet, false);
  assert.equal(ios.infoPlist.ITSAppUsesNonExemptEncryption, false);
  assert.ok(!ios.infoPlist.UIBackgroundModes, 'no background modes are used');
  assert.ok(!/NSMicrophoneUsageDescription/.test(json));
  assert.equal(ios.privacyManifests.NSPrivacyTracking, false);
  assert.ok(ios.privacyManifests.NSPrivacyAccessedAPITypes.length >= 4);
});

test('3.1.1: the own-key and voice screens never pitch a key as unlocking more', () => {
  const key = read('../../app/key.tsx');
  assert.ok(!/no daily cap|Faster replies/i.test(key));
  assert.ok(!/s3-pro'/.test(read('../voice/fish.ts')), 'paid Fish model must stay removed');
});
