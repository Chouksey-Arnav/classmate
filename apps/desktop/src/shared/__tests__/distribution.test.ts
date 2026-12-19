import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAPABILITIES, capabilities, capability, channelFrom, unavailableLines } from '../distribution.ts';

test('distribution: the Mac App Store build is detected from Electron or the build stamp', () => {
  assert.equal(channelFrom({ mas: false }), 'direct');
  assert.equal(channelFrom({ mas: undefined }), 'direct');
  assert.equal(channelFrom({ mas: true }), 'mas');
  assert.equal(channelFrom({ mas: false, stamped: 'mas' }), 'mas'); // stamped by build/mas.cjs
  assert.equal(channelFrom({ mas: false, stamped: 'something-else' }), 'direct');
});

test('distribution: nothing can turn a Mac App Store build back into a direct build', () => {
  // The env override only exists to preview the App Store limits on a normal build. It must never re-enable the DMG
  // updater (or anything else) inside a sandboxed copy.
  assert.equal(channelFrom({ mas: true, env: 'direct' }), 'mas');
  assert.equal(channelFrom({ mas: false, stamped: 'mas', env: 'direct' }), 'mas');
  assert.equal(channelFrom({ mas: false, env: 'mas' }), 'mas');
  assert.equal(channelFrom({ mas: false, env: 'MAS' }), 'direct'); // exact value only
});

test('distribution: the direct download keeps every capability', () => {
  for (const cap of CAPABILITIES) assert.equal(capability('direct', cap).state, 'available', cap);
});

test('distribution: App Store build refuses what Apple forbids, with a reason and a source', () => {
  for (const cap of ['selfUpdate', 'permissionReset', 'browserAddress', 'pageAccessibility', 'focusProbe', 'pointerKeyboard', 'modifierTaps'] as const) {
    const c = capability('mas', cap);
    assert.equal(c.state, 'unavailable', cap);
    assert.ok(c.state === 'unavailable' && c.reason.length > 20 && c.source.length > 10, cap);
  }
  // The updater must name the App Store, so the student knows where updates come from.
  const u = capability('mas', 'selfUpdate');
  assert.ok(u.state === 'unavailable' && /App Store/.test(u.reason));
});

test('distribution: App Store build marks what only a real sandboxed Mac can prove as unverified, never available', () => {
  for (const cap of ['screenCapture', 'openApps', 'nativeSpeech'] as const) {
    assert.equal(capability('mas', cap).state, 'unverified', cap);
  }
  // Login at startup is allowed in the sandbox, but only with the student's consent (2.4.5(iii)): default off.
  const login = capability('mas', 'openAtLoginByDefault');
  assert.equal(login.state, 'unavailable');
  assert.equal(capability('direct', 'openAtLoginByDefault').state, 'available');
});

test('distribution: the App Store copy has no hands, and says so without pointing elsewhere', () => {
  // Decided Dec 19, 2026: nothing in the App Store copy moves the mouse, presses keys or types into other apps.
  const p = capability('mas', 'pointerKeyboard');
  assert.ok(p.state === 'unavailable' && p.userFacing && /Auto mode/.test(p.reason));
  // "The full version is elsewhere" can read as a lite version to App Review (2.2): no download pointer in the app.
  for (const l of unavailableLines('mas')) assert.ok(!/download|website|classmate\.app/i.test(l), l);
  // Lines for features that only existed inside Auto would confuse: they stay out of Settings.
  const lines = unavailableLines('mas');
  assert.ok(!lines.some((l) => /looks at the screen|saved passwords/.test(l)));
  assert.ok(lines.some((l) => /⌘V/.test(l)));
  assert.deepEqual(unavailableLines('direct'), []);
});

test('distribution: every capability is described for both channels', () => {
  const all = capabilities('mas');
  assert.deepEqual(Object.keys(all).sort(), [...CAPABILITIES].sort());
  assert.deepEqual(Object.keys(capabilities('direct')).sort(), [...CAPABILITIES].sort());
});

test('distribution: the student-facing list names only features that are really missing', () => {
  assert.deepEqual(unavailableLines('direct'), []);
  const lines = unavailableLines('mas');
  // Internal defaults (login item) are not features to list; user-facing gaps are.
  assert.ok(lines.length >= 3);
  assert.ok(lines.every((l) => !/login/i.test(l)));
  assert.ok(lines.some((l) => /App Store/.test(l)));
});
