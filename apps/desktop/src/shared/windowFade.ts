// One frame of a window fading out (main/fade.ts plays it). Pure, tested in __tests__/windowFade.test.ts.
// Ease-in: it starts slowly, so the first frames read as "on its way out" rather than a flicker, and is gone fast.

export const FADE_FPS = 60;

/** t: 0 → 1 through the fade (clamped). dy: how far it has sunk, of `drop`. end: last frame. */
export function fadeFrame(t: number, drop: number): { opacity: number; dy: number; end: boolean } {
  const k = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 1;
  const e = k * k * (3 - 2 * k) * 0.35 + k * k * 0.65; // smoothstep blended with ease-in
  return { opacity: Math.max(0, 1 - e), dy: drop * e, end: k >= 1 };
}
