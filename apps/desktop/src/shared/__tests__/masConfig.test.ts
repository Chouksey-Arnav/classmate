// The Mac App Store build config (build/mas.cjs) and its entitlements. These guard the two electron-builder 26.18
// traps (mas is deep-merged over mac, so the DMG's entitlements and hardened runtime leak in unless overridden) and
// keep the DMG/Windows config untouched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const desktop = join(import.meta.dirname, '..', '..', '..');
const require = createRequire(import.meta.url);
process.env.CLASSMATE_MAS_UNSIGNED = '1'; // config only: on a Mac, mas.cjs would otherwise ask for a profile
const pkg = JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8'));
const before = JSON.stringify(pkg.build);
const mas = require(join(desktop, 'build', 'mas.cjs'));
const plistKeys = (file: string) => [...readFileSync(join(desktop, file), 'utf8').replace(/<!--[\s\S]*?-->/g, '').matchAll(/<key>([^<]+)<\/key>/g)].map((m) => m[1]);

test('mas config: sandbox entitlements, never the DMG ones', () => {
  assert.equal(mas.mas.entitlements, 'build/entitlements.mas.plist');
  assert.equal(mas.mas.entitlementsInherit, 'build/entitlements.mas.inherit.plist');
  assert.equal(mas.mas.entitlementsLoginHelper, 'build/entitlements.mas.loginhelper.plist');
  assert.equal(mas.mas.hardenedRuntime, false);
  assert.equal(mas.mas.type, 'distribution');
});

test('mas config: stamps the build, targets the App Store, merges onnxruntime into a universal app', () => {
  assert.equal(mas.extraMetadata.classmateDistribution, 'mas');
  assert.equal(mas.extraMetadata.classmateSigning, undefined);
  assert.deepEqual(mas.mac.target, [{ target: 'mas', arch: ['universal'] }]);
  assert.match(mas.mac.x64ArchFiles, /onnxruntime-node\/bin\/napi-v6\/darwin\/arm64/);
  assert.equal(mas.appId, 'app.classmate.desktop');
  // The privacy explanations carry over from the DMG build.
  for (const k of ['NSMicrophoneUsageDescription', 'NSCameraUsageDescription', 'NSAppleEventsUsageDescription']) assert.equal(mas.mac.extendInfo[k], pkg.build.mac.extendInfo[k]);
});

test('mas config: leaves package.json build (DMG + Windows) exactly as it was', () => {
  assert.equal(JSON.stringify(pkg.build), before);
  assert.deepEqual(pkg.build.mac.entitlements, 'build/entitlements.mac.plist');
  assert.equal(pkg.build.extraMetadata, undefined);
  assert.deepEqual(pkg.build.mac.target, [{ target: 'dmg', arch: ['arm64', 'x64'] }]);
});

test('mas entitlements: sandboxed, minimal, no hardened-runtime or Apple Events keys', () => {
  const app = plistKeys('build/entitlements.mas.plist');
  assert.ok(app.includes('com.apple.security.app-sandbox'));
  assert.deepEqual(app.filter((k) => /\.cs\.|apple-events|temporary-exception/.test(k)), []);
  assert.deepEqual(app.sort(), [
    'com.apple.security.app-sandbox',
    'com.apple.security.device.audio-input',
    'com.apple.security.device.camera',
    'com.apple.security.files.user-selected.read-write',
    'com.apple.security.network.client',
    'com.apple.security.network.server',
  ]);
  // Apple: an inheriting helper carries exactly these two keys.
  assert.deepEqual(plistKeys('build/entitlements.mas.inherit.plist').sort(), ['com.apple.security.app-sandbox', 'com.apple.security.inherit']);
  assert.deepEqual(plistKeys('build/entitlements.mas.loginhelper.plist'), ['com.apple.security.app-sandbox']);
});

test('mas scripts: separate commands, existing ones untouched', () => {
  assert.match(pkg.scripts['dist:mas:dev'], /--mac mas-dev .*--config build\/mas\.cjs/);
  assert.match(pkg.scripts['dist:mas'], /--mac mas --universal .*--config build\/mas\.cjs/);
  // Signed App Store builds fetch (and hash-check) the built-in speech models first.
  assert.match(pkg.scripts['dist:mas'], /^node scripts\/fetch-store-models\.mts && /);
  assert.match(pkg.scripts['dist:mas:dev'], /^node scripts\/fetch-store-models\.mts && /);
  assert.equal(pkg.scripts['dist:mac'], 'npm run build && electron-builder --mac');
  assert.equal(pkg.scripts['dist:mac:unsigned'], 'npm run build && electron-builder --mac --publish never --config build/unsigned.cjs');
});
