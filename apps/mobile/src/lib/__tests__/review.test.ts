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

// ---------- The App Store build: Tasks + Focus only (Dec 19) ----------
import { readdirSync, statSync } from 'node:fs';
import { boundaries } from '../plan/pomodoro.ts';
import { quickTimes, routeFor, routeFromData } from '../plan/route.ts';

const appDir = new URL('../../app/', import.meta.url);
const walk = (dir: URL, base = ''): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(new URL(f, dir)).isDirectory() ? walk(new URL(`${f}/`, dir), `${base}${f}/`) : [`${base}${f}`]));
const routes = walk(appDir).sort();
const shipped = routes.map((r) => read(`../../app/${r}`)).join('\n');

test('2.3.1: the only screens are Tasks, Focus, onboarding, settings and account (no hidden or half-built features)', () => {
  assert.deepEqual(routes, ['(tabs)/_layout.tsx', '(tabs)/focus.tsx', '(tabs)/index.tsx', '_layout.tsx', 'account.tsx', 'onboarding.tsx', 'settings.tsx']);
});

test('2.3.1: shipped screens never import or advertise the parked AI, camera or voice features', () => {
  for (const bad of ['/later/', 'useChat', 'ai/client', 'consentGate', 'voice/session', 'expo-camera', "variant={seenLaunch ? 'signature' : 'launch'}"]) {
    assert.ok(!shipped.includes(bad), `a shipped screen mentions ${bad}`);
  }
  assert.ok(!/\b(Gemini|ChatGPT|Claude|snap a worksheet|Auto mode|Learn mode)\b/.test(shipped), 'shipped copy names a feature this build does not have');
  assert.ok(/variant="signature"/.test(read('../../app/_layout.tsx')), 'only the logo intro: the launch intro shows Camera Vision');
});

test('2.5.2 / 4.0: no unused native modules or purpose strings ship (camera, mic, speech)', () => {
  const pkg = JSON.parse(read('../../../package.json'));
  for (const m of ['expo-camera', 'expo-image-manipulator', 'expo-audio', 'expo-speech', 'expo-clipboard']) assert.ok(!pkg.dependencies[m], `${m} is still a dependency`);
  const json = read('../../../app.json');
  for (const s of ['NSCameraUsageDescription', 'cameraPermission', 'NSMicrophoneUsageDescription', 'LSApplicationQueriesSchemes', 'NSPrivacyCollectedDataTypePhotosorVideos']) assert.ok(!json.includes(s), s);
});

test('2.1: a release build refuses to ship without an https site for the privacy policy', () => {
  const require = createRequire(import.meta.url);
  const make = require('../../../app.config.js');
  const base = JSON.parse(read('../../../app.json')).expo;
  const env = { ...process.env };
  try {
    process.env.EAS_BUILD_PROFILE = 'production';
    delete process.env.EXPO_PUBLIC_SITE_URL;
    assert.throws(() => make({ config: base }));
    process.env.EXPO_PUBLIC_SITE_URL = 'http://localhost:3000';
    assert.throws(() => make({ config: base }));
    process.env.EXPO_PUBLIC_SITE_URL = 'https://classmate.example';
    assert.equal(make({ config: base }).extra.siteUrl, 'https://classmate.example');
    process.env.EAS_BUILD_PROFILE = 'development';
    delete process.env.EXPO_PUBLIC_SITE_URL;
    assert.doesNotThrow(() => make({ config: base }));
  } finally {
    process.env = env;
  }
});

test('app.json: no background modes, no iPad layout to review, privacy manifest matches what an account syncs', () => {
  const ios = JSON.parse(read('../../../app.json')).expo.ios;
  assert.equal(ios.supportsTablet, false);
  assert.equal(ios.infoPlist.ITSAppUsesNonExemptEncryption, false);
  assert.ok(!ios.infoPlist.UIBackgroundModes, 'no background modes are used (timers are scheduled notifications)');
  assert.equal(ios.privacyManifests.NSPrivacyTracking, false);
  assert.ok(ios.privacyManifests.NSPrivacyAccessedAPITypes.length >= 4);
  const collected = ios.privacyManifests.NSPrivacyCollectedDataTypes.map((d: { NSPrivacyCollectedDataType: string }) => d.NSPrivacyCollectedDataType).sort();
  assert.deepEqual(collected, ['NSPrivacyCollectedDataTypeEmailAddress', 'NSPrivacyCollectedDataTypeOtherUserContent', 'NSPrivacyCollectedDataTypeUserID']);
});

test('5.1.1(i) + (v): privacy policy, support and account deletion are reachable in the app', () => {
  const settings = read('../../app/settings.tsx');
  for (const s of ['privacyUrl()', 'supportUrl()', 'termsUrl()', "router.push('/account')"]) assert.ok(settings.includes(s), s);
  assert.ok(/deleteAccount\(\)/.test(read('../../app/account.tsx')), 'Delete account must stay in the app');
  assert.ok(!/requestPermissionsAsync|ensurePermission/.test(read('../../app/onboarding.tsx')), 'notifications are asked for when first needed, not at launch');
});

test('notifications: a tap opens the right tab (Focus for timers, Tasks for reminders)', () => {
  const p = { work: 25, rest: 5, rounds: 2, startedAt: 0 };
  for (const b of boundaries(p, -1)) assert.equal(routeFor(b.title), '/focus', b.title);
  assert.equal(routeFor('⏱ Time’s up'), '/focus');
  assert.equal(routeFor('⏰ Submit English'), '/');
  assert.equal(routeFor('📤 Turn in essay'), '/');
  assert.equal(routeFor('⏰ Focus on bio'), '/', 'a task named “Focus…” is still a reminder');
  assert.equal(routeFromData({ route: '/focus' }), '/focus');
  assert.equal(routeFromData({ route: 'https://evil.example' }), '/');
  assert.equal(routeFromData(null), '/');
});

test('quick reminder times are in the future and on the minute', () => {
  const now = new Date(2026, 11, 19, 21, 30);
  const t = quickTimes(now);
  assert.deepEqual(t.map((x) => x.label), ['In 1 hour', 'Tomorrow at 8 AM'], 'tonight at 8 has passed at 9:30 PM');
  for (const x of t) assert.ok(x.at > now.getTime() && x.at % 60_000 === 0);
});
