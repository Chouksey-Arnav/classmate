import { clamp, ease } from './maths.js';
import { GAP, MOMENTS, TAKE, TAKE_END } from './timing.js';

// Turns the page's scroll into a place in the scene. You scroll, it flies there at its own pace, and when you let go between two
// moments it takes you on to the next, so you always come to rest in front of something finished. It also runs the words and the
// filming key. It doesn't know how the picture is made: stage.js draws it live, and where a browser can't do that, still
// pictures fade into each other on the same scroll.
export function startRide(root, { still } = {}) {
  const section = root.querySelector('.lp-story'), caps = [...root.querySelectorAll('[data-stop]')], dots = [...root.querySelectorAll('[data-go]')], last = MOMENTS - 1, stop = new AbortController(), on = (el, type, run) => el.addEventListener(type, run, { passive: true, signal: stop.signal });
  let where = -1, speed = 0, film = -1, touching = false, quiet = 0, rest = 0, shown = -1, paused = false;
  const goal = () => clamp(-section.getBoundingClientRect().top / innerHeight / GAP, 0, last), topOf = (k) => scrollY + section.getBoundingClientRect().top + k * GAP * innerHeight;
  const settle = () => {
    const s = goal(), r = section.getBoundingClientRect(); if (film >= 0 || touching || r.bottom < innerHeight - 2) return; if (s <= 0.03 || s >= last - 0.03 || Math.abs(s - Math.round(s)) < 0.03) { rest = Math.round(s); return; }
    // a clear push goes on in that direction, a nudge goes back
    rest = clamp(s > rest ? (s - rest > 0.14 ? Math.ceil(s - 0.04) : rest) : rest - s > 0.14 ? Math.floor(s + 0.04) : rest, 0, last); scrollTo({ top: Math.round(topOf(rest)), behavior: 'smooth' });
  };
  on(window, 'scroll', () => { quiet = 0; }); on(window, 'touchstart', () => { touching = true; }); for (const type of ['touchend', 'touchcancel']) on(window, type, () => { touching = false; quiet = 0; });
  // a new window size (going full screen, turning a phone) moves everything, so stay on the moment you were at. A phone's address
  // bar sliding away changes only the height, and there the usual settling is enough
  let wide = innerWidth; on(window, 'resize', () => {
    const same = innerWidth === wide; wide = innerWidth; quiet = 0; if (film >= 0 || touching || (same && matchMedia('(pointer: coarse)').matches)) return;
    if (section.getBoundingClientRect().bottom > innerHeight * 0.6) scrollTo({ top: Math.round(topOf(rest)), behavior: 'instant' });
  });
  const words = () => {
    // still pictures always show the nearest one, so there is never an empty screen between two
    const near = Math.round(where), k = still || Math.abs(where - near) < 0.3 ? near : -1; if (k === shown) return; shown = k; caps.forEach((el) => el.classList.toggle('on', +el.dataset.stop === k)); dots.forEach((el) => el.classList.toggle('on', +el.dataset.go === near)); if (k >= 0) root.dataset.tone = caps[k].dataset.tone;
  };
  return {
    /** One step. Returns where the scene is now, 0 to 4. */
    step(dt) {
      if (film >= 0 && !paused) { film += dt; const p = TAKE.reduce((s, [a, b]) => s + ease(a, b, film), 0); where = p; speed = 0; scrollTo({ top: Math.round(topOf(p)), behavior: 'instant' }); if (film > TAKE_END) { film = -1; rest = last; } }
      root.classList.toggle('filming', film >= 0); quiet += dt; if (quiet > 0.17 && quiet - dt <= 0.17) settle(); const g = goal();
      if (film < 0) { if (where < 0 || still || paused) { where = g; speed = 0; } else { const d = g - where, most = 0.78 * Math.max(1, Math.abs(d) / 1.6), want = clamp(d * 3, -most, most); speed += (want - speed) * (1 - Math.exp(-dt * 4.5)); where += speed * dt; if (Math.abs(d) < 0.0005 && Math.abs(speed) < 0.003) { where = g; speed = 0; } where = clamp(where, 0, last); } }
      words(); return where;
    },
    get seen() { return section.getBoundingClientRect().bottom > 0; }, get paused() { return paused; }, pause(v) { paused = v; },
    jump(k) { film = -1; rest = k; scrollTo({ top: Math.round(topOf(k)), behavior: 'smooth' }); },
    film() { if (film >= 0) { film = -1; return; } film = 0; where = 0; }, halt() { film = -1; },
    stop() { stop.abort(); },
  };
}
