import { GAP, HOLD, SHORT, STOPS, placeAt } from './timing.js';

// The ride: turns the page's scroll into a place in the story. You scroll, it flies there at its own pace, and when you let
// go between two stops it takes you on to the next one, so you always come to rest in front of something finished. It also
// runs the words, the four jobs along the bottom and the filming keys. It doesn't know how the picture is made: stage.js
// draws it live, and where a browser can't do that, the still pictures fade into each other on the same scroll.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export function startRide(section, { ages, still, onPause }) {
  const caps = [...section.querySelectorAll('[data-stop]')], jobs = [...section.querySelectorAll('[data-job]')], veil = section.querySelector('.lp-veil'), stop = new AbortController(), on = (el, type, run, o) => el.addEventListener(type, run, { ...o, signal: stop.signal });
  let where = -1, speed = 0, cutting = 0, cutTo = null, film = null, touching = false, quiet = 0, rest = 0, shown = -1, seen = true, paused = false;
  const box = () => section.getBoundingClientRect(), screens = () => -box().top / innerHeight, topOf = (k) => scrollY + box().top + k * GAP * innerHeight, last = STOPS.length - 1;
  const goal = () => placeAt(screens());

  // ---------- coming to rest ----------
  const settle = () => {
    const s = screens() / GAP; if (film || touching) return; if (s <= 0.02) { rest = 0; return; } if (s >= last - 0.02) { rest = last; return; } const near = Math.round(s), off = s - near; if (Math.abs(off) < 0.02) { rest = near; return; }
    // a clear push goes on in that direction, a nudge goes back
    const next = s > rest ? (s - rest > 0.12 ? Math.ceil(s - 0.03) : rest) : rest - s > 0.12 ? Math.floor(s + 0.03) : rest; rest = clamp(next, 0, last); scrollTo({ top: Math.round(topOf(rest)), behavior: 'smooth' });
  };
  on(window, 'scroll', () => { quiet = 0; }, { passive: true }); on(window, 'touchstart', () => { touching = true; }, { passive: true }); for (const type of ['touchend', 'touchcancel']) on(window, type, () => { touching = false; quiet = 0; }, { passive: true });

  // ---------- filming ----------
  const cut = (to, age) => { cutTo = { to, age }; cutting = 0.0001; };
  const go = (k) => { rest = k; scrollTo({ top: Math.round(topOf(k)), behavior: 'instant' }); };
  const play = (short) => { film = { short, i: 0, left: 0, fresh: true }; if (short) { const [k, age] = SHORT[0]; go(k); cut(k === last ? STOPS[k] - 0.34 : STOPS[k], age); film.left = SHORT[0][2] + 0.3; } else { go(0); where = 0; speed = 0; ages?.fill(0); film.left = HOLD[0]; } };
  const roll = (dt) => {
    if (!film || (!film.short && Math.abs(goal() - where) > 0.02)) return; film.left -= dt; if (film.left > 0) return; film.i++; const list = film.short ? SHORT : HOLD; if (film.i >= list.length) { film = null; return; }
    if (film.short) { const [k, age, stay] = SHORT[film.i]; go(k); cut(k === last ? STOPS[k] - 0.34 : STOPS[k], age); film.left = stay; } else { go(film.i); film.left = HOLD[film.i]; }
  };

  const words = () => {
    const k = STOPS.findIndex((s, i) => Math.abs(where - s) < (i === 0 ? 0.13 : i === last ? 0.24 : 0.15)); if (k === shown) return; shown = k;
    caps.forEach((el) => el.classList.toggle('on', +el.dataset.stop === k)); const cap = caps.find((el) => +el.dataset.stop === k); if (cap) section.dataset.tone = cap.dataset.tone;
    section.classList.toggle('moving', k < 0); section.classList.toggle('away', k > 0 && k < last); const at = k < 0 ? where : STOPS[k]; section.classList.toggle('whole', k === 0); section.classList.toggle('end', k === last); section.classList.toggle('told', at > 0.2);
    jobs.forEach((el) => { const j = +el.dataset.job; el.classList.toggle('on', j === k); el.classList.toggle('past', at > STOPS[j] + 0.2); });
  };

  return {
    /** One step. Returns where the story is now, or null when nothing has to be drawn. */
    step(dt) {
      roll(dt); section.classList.toggle('filming', !!film); quiet += dt; if (quiet > 0.17 && quiet - dt <= 0.17 && seen) settle();
      const g = goal(), d = g - where;
      if (cutting) { cutting = Math.min(1, cutting + dt / 0.5); veil.style.opacity = Math.sin(cutting * Math.PI) ** 0.6; if (cutTo && cutting >= 0.5) { where = cutTo.to; speed = 0; if (ages) { ages.fill(0); STOPS.forEach((s, i) => { if (Math.abs(s - where) < 0.5) ages[i] = cutTo.age; }); } cutTo = null; } if (cutting >= 1) { cutting = 0; veil.style.opacity = 0; } }
      if (where < 0 || !seen || still) { where = g; speed = 0; }
      else if (!cutTo) {
        // far away: fade across instead of racing through the whole day
        if (Math.abs(d) > 4.2 && !cutting && !film) cut(g, 0); else {
          // the sky over his afternoon and the last pull back take their time
          const most = 0.62 * Math.max(1, Math.abs(d) / 2.2) * (where > 2.95 && where < 4 ? 0.62 : where > 9.1 ? 0.72 : 1), want = clamp(d * 2.6, -most, most); speed += (want - speed) * (1 - Math.exp(-dt * 4.2)); where += speed * dt; if (Math.abs(d) < 0.0006 && Math.abs(speed) < 0.004) { where = g; speed = 0; } where = clamp(where, 0, 10); }
      }
      words(); return where;
    },
    get busy() { return speed !== 0 || !!cutting; }, set seen(v) { seen = v; }, get paused() { return paused; },
    jump(k) { film = null; rest = k; scrollTo({ top: Math.round(topOf(k)), behavior: 'smooth' }); },
    film(short) { if (film) { film = null; return; } play(short); }, halt() { film = null; }, get filming() { return !!film; },
    pause(v) { paused = v; onPause?.(v); },
    stop() { stop.abort(); },
  };
}
