import { test } from 'node:test';
import assert from 'node:assert/strict';
import { awakeTop, contentMotion, passesThrough, pillMotion, TOP_GAP } from '../pillMotion.ts';

test('awakeTop: on a Mac the awake window starts at the very top, over the menu bar', () => {
  // Notched MacBook: 37 pt menu bar.
  assert.deepEqual(awakeTop({ platform: 'darwin', boundsY: 0, workY: 37 }), { windowY: 0, inset: 37 + TOP_GAP });
  // Second screen above the main one (negative y).
  assert.deepEqual(awakeTop({ platform: 'darwin', boundsY: -1080, workY: -1056 }), { windowY: -1080, inset: 24 + TOP_GAP });
});

test('awakeTop: Windows/Linux start at the work area (below a top taskbar), never over it', () => {
  assert.deepEqual(awakeTop({ platform: 'win32', boundsY: 0, workY: 0 }), { windowY: 0, inset: TOP_GAP });
  assert.deepEqual(awakeTop({ platform: 'win32', boundsY: 0, workY: 48 }), { windowY: 48, inset: TOP_GAP });
  // A Mac with the menu bar hidden (auto-hide): no strip to reach over.
  assert.deepEqual(awakeTop({ platform: 'darwin', boundsY: 0, workY: 0 }), { windowY: 0, inset: TOP_GAP });
});

test('passesThrough: only the menu-bar strip above the pill, only on a Mac', () => {
  const inset = 37 + TOP_GAP;
  assert.equal(passesThrough(0, inset, 'darwin'), true);
  assert.equal(passesThrough(36, inset, 'darwin'), true);
  assert.equal(passesThrough(37, inset, 'darwin'), false); // the gap and the pill take clicks
  assert.equal(passesThrough(60, inset, 'darwin'), false);
  assert.equal(passesThrough(0, TOP_GAP, 'darwin'), false); // resting / no menu bar
  assert.equal(passesThrough(0, inset, 'win32'), false);
});

test('pillMotion top: starts fully hidden above the window and comes back to the same place', () => {
  const inset = 43;
  const m = pillMotion('top-center', inset, false);
  assert.ok((m.initial.y as number) <= -(inset + 52), 'starts above the top edge, pill height included');
  assert.equal(m.exit.y, m.initial.y, 'folds back along the same path');
  assert.equal(m.animate.y, 0);
  assert.ok((m.initial.scaleX as number) < 1, 'starts narrow (about the notch)');
  assert.ok(m.exitMs >= 200 && m.exitMs <= 400, 'quick but visible');
});

test('pillMotion bottom: rises from below and sinks back', () => {
  const m = pillMotion('bottom-right', 6, false);
  assert.ok((m.initial.y as number) > 0);
  assert.ok((m.exit.y as number) > 0);
  assert.equal(m.exit.opacity, 0);
});

test('reduced motion: a plain fade, no travel or scale', () => {
  for (const p of ['top-center', 'bottom-center', 'bottom-right'] as const) {
    const m = pillMotion(p, 43, true);
    assert.equal('y' in m.initial, false);
    assert.equal('scaleX' in m.initial, false);
    assert.ok(m.exitMs <= 160);
  }
  assert.deepEqual(contentMotion(true).initial, { opacity: 1 });
});

test('contentMotion: words leave before the shape shrinks', () => {
  const c = contentMotion(false);
  const exitDur = (c.exit.transition as { duration: number }).duration;
  assert.ok(exitDur * 1000 < pillMotion('top-center', 43, false).exitMs / 2);
});
