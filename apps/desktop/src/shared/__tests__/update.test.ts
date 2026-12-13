import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assetUrl, cannotUpdateFrom, isNewer, parseManifest, parseVersion } from '../update.ts';

const sha = 'a'.repeat(64);

test('update: version comparison', () => {
  assert.deepEqual(parseVersion('v0.1.12'), [0, 1, 12]);
  assert.equal(parseVersion('0.1'), null);
  assert.equal(parseVersion('0.1.0-beta'), null);
  assert.equal(isNewer('0.1.12', '0.1.0'), true);
  assert.equal(isNewer('0.1.10', '0.1.9'), true); // numeric, not string compare
  assert.equal(isNewer('0.2.0', '0.1.99'), true);
  assert.equal(isNewer('0.1.0', '0.1.0'), false);
  assert.equal(isNewer('0.1.3', '0.1.4'), false); // never downgrade
  assert.equal(isNewer('garbage', '0.1.0'), false);
  assert.equal(isNewer('9.9.9', 'garbage'), false);
});

test('update: manifest validation rejects anything off', () => {
  const ok = { version: '0.1.7', notes: 'n', mac: { arm64: { file: 'Classmate-mac-arm64.dmg', sha256: sha, size: 1000 } } };
  const m = parseManifest(ok);
  assert.ok(m);
  assert.equal(assetUrl('o/r', m, m.mac.arm64!), 'https://github.com/o/r/releases/download/desktop-v0.1.7/Classmate-mac-arm64.dmg');
  assert.equal(parseManifest(null), null);
  assert.equal(parseManifest({ ...ok, version: '1.0' }), null);
  assert.equal(parseManifest({ ...ok, mac: {} }), null);
  // wrong arch in file name, path traversal, bad hash, absurd size
  assert.equal(parseManifest({ ...ok, mac: { arm64: { ...ok.mac.arm64, file: 'Classmate-mac-x64.dmg' } } }), null);
  assert.equal(parseManifest({ ...ok, mac: { arm64: { ...ok.mac.arm64, file: '../evil.dmg' } } }), null);
  assert.equal(parseManifest({ ...ok, mac: { arm64: { ...ok.mac.arm64, sha256: 'xyz' } } }), null);
  assert.equal(parseManifest({ ...ok, mac: { arm64: { ...ok.mac.arm64, size: 9e9 } } }), null);
});

test('update: refuses to self-replace from the DMG or a translocated copy', () => {
  assert.equal(cannotUpdateFrom('/Applications/Classmate.app'), null);
  assert.equal(cannotUpdateFrom('/Users/me/Applications/Classmate.app'), null);
  assert.ok(cannotUpdateFrom('/Volumes/Classmate/Classmate.app'));
  assert.ok(cannotUpdateFrom('/private/var/folders/x/AppTranslocation/ABC/d/Classmate.app'));
  assert.ok(cannotUpdateFrom('/usr/local/bin'));
});
