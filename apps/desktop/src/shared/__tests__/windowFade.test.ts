import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fadeFrame } from '../windowFade.ts';

test('fadeFrame: fully shown at the start, gone at the end', () => {
  assert.deepEqual(fadeFrame(0, 8), { opacity: 1, dy: 0, end: false });
  const last = fadeFrame(1, 8);
  assert.equal(last.opacity, 0);
  assert.equal(last.dy, 8);
  assert.equal(last.end, true);
});

test('fadeFrame: only ever gets fainter and lower', () => {
  let prev = fadeFrame(0, 8);
  for (let i = 1; i <= 20; i++) {
    const f = fadeFrame(i / 20, 8);
    assert.ok(f.opacity <= prev.opacity && f.dy >= prev.dy, `frame ${i}`);
    prev = f;
  }
});

test('fadeFrame: eases in (still mostly visible a quarter of the way through)', () => {
  assert.ok(fadeFrame(0.25, 8).opacity > 0.85);
});

test('fadeFrame: bad or out-of-range time never leaves a window half shown', () => {
  assert.equal(fadeFrame(5, 8).end, true);
  assert.equal(fadeFrame(Number.NaN, 8).end, true);
  assert.equal(fadeFrame(-1, 8).opacity, 1);
});
