import { BEAT, GAP, HOLD, SHORT, STOPS, TOP, placeAt } from './timing.js';

// The ride. On the first screen it counts through the four things Classmate does, one after another. In the story it turns the
// page's scroll into a place: you scroll, it flies there at its own pace, and when you let go between two stops it takes you on
// to the next one, so you always come to rest in front of something finished. It also runs the words and the filming keys. It
// doesn't know how the picture is made: stage.js draws it live, and where a browser can't do that, the still pictures fade into
// each other on the same scroll.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export function startRide(root, { ages, still }) {
  const $$ = (q) => [...root.querySelectorAll(q)], [top, why, section] = ['.lp-hero', '.lp-why', '.lp-story'].map((q) => root.querySelector(q)), caps = $$('.lp-story [data-stop]'), jobs = $$('[data-job]'), dots = $$('[data-go]'), veil = root.querySelector('.lp-veil'), stop = new AbortController(), on = (el, type, run, o) => el.addEventListener(type, run, { ...o, signal: stop.signal });
  let where = -1, speed = 0, cutting = 0, cutTo = null, film = null, touching = false, quiet = 0, rest = 0, shown = -1, lit = -1, hero = 0, paused = false, view = 'hero';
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
  // The whole run scrolls the page like a person would: the first screen, the part under it, then every stop. The short cut
  // fades from one moment to the next. Stop -1 is the first screen.
  const put = (y) => scrollTo({ top: Math.round(y), behavior: 'instant' });
  const cut = (k, age) => { cutTo = { k, age }; cutting = 0.0001; };
  const go = (i) => { const y = i === 1 ? scrollY + why.getBoundingClientRect().top : topOf(i - 2); film.slide = { from: scrollY, to: y, t: 0, long: i < 3 ? 2.2 : 0.5 }; if (i >= 2) rest = i - 2; film.left = [...TOP, ...HOLD][i]; };
  const play = (short) => { film = { short, i: 0, left: 0 }; if (short) { const [k, age, stay] = SHORT[0]; cut(k, age); film.left = stay + 0.3; } else { put(0); hero = 0; ages?.fill(0); film.left = TOP[0]; } };
  const roll = (dt) => {
    if (!film) return; const S = film.slide; if (S) { S.t = Math.min(1, S.t + dt / S.long); put(S.from + (S.to - S.from) * S.t * S.t * (3 - 2 * S.t)); if (S.t >= 1) film.slide = null; return; }
    if (!film.short && film.i >= 2 && Math.abs(goal() - where) > 0.02) return; film.left -= dt; if (film.left > 0) return; film.i++; if (film.i >= (film.short ? SHORT.length : TOP.length + HOLD.length)) { film = null; return; }
    if (film.short) { const [k, age, stay] = SHORT[film.i]; cut(k, age); film.left = stay; } else go(film.i);
  };

  const words = () => {
    const at = STOPS.findIndex((s, i) => Math.abs(where - s) < (i === last ? 0.24 : 0.15)), k = at < 0 && Math.abs(where - 1.42) < 0.42 ? 'way' : at; if (k === shown) return; shown = k;
    caps.forEach((el) => el.classList.toggle('on', el.dataset.stop === String(k))); const cap = caps.find((el) => el.dataset.stop === String(k)); if (cap) section.dataset.tone = cap.dataset.tone;
    section.classList.toggle('end', k === last); const passed = at >= 0 ? at : STOPS.filter((s) => s < where + 0.16).length - 1; dots.forEach((el) => { el.classList.toggle('on', +el.dataset.go === k); el.classList.toggle('past', +el.dataset.go < passed); });
  };

  return {
    /** One step. Returns where the story is now. */
    step(dt) {
      roll(dt); root.classList.toggle('filming', !!film); quiet += dt; const from = box().top;
      view = from < innerHeight - 1 ? (from + section.offsetHeight > 0 ? 'story' : '') : top.getBoundingClientRect().bottom > 0 ? 'hero' : ''; root.dataset.view = view;
      if (quiet > 0.17 && quiet - dt <= 0.17 && view === 'story') settle();
      if (cutting) { cutting = Math.min(1, cutting + dt / 0.5); veil.style.opacity = Math.sin(cutting * Math.PI) ** 0.6; if (cutTo && cutting >= 0.5) { const { k, age } = cutTo; if (k < 0) { put(0); hero = age; } else { put(topOf(k)); rest = k; where = k === last ? STOPS[k] - 0.34 : STOPS[k]; speed = 0; if (ages) { ages.fill(0); ages[k] = age; } } cutTo = null; } if (cutting >= 1) { cutting = 0; veil.style.opacity = 0; } }
      if (view === 'hero' && !paused) hero += dt; const n = still ? 0 : Math.floor(hero / BEAT) % 4; if (n !== lit) { lit = n; jobs.forEach((el) => el.classList.toggle('on', +el.dataset.job === n)); }
      const g = goal(), d = g - where;
      if (where < 0 || view !== 'story' || still) { where = g; speed = 0; }
      else if (!cutTo) {
        // the trip back through time, the sky over his afternoon and the last pull back take their time
        const most = 0.66 * Math.max(1, Math.abs(d) / 2.6) * (where > 0.95 && where < 1.9 ? 0.55 : where > 2.95 && where < 4 ? 0.66 : where > 8.1 ? 0.72 : 1), want = clamp(d * 2.6, -most, most); speed += (want - speed) * (1 - Math.exp(-dt * 4.2)); where += speed * dt; if (Math.abs(d) < 0.0006 && Math.abs(speed) < 0.004) { where = g; speed = 0; } where = clamp(where, 0, STOPS[last]);
      }
      // the first scene waits until it's really in front of you
      if (ages && from > innerHeight * 0.3) ages[0] = 0;
      words(); return where;
    },
    get view() { return view; }, get hero() { return hero; }, get paused() { return paused; },
    /** Go to a stop of the story. */
    jump(k) { film = null; rest = k; scrollTo({ top: Math.round(topOf(k)), behavior: 'smooth' }); },
    /** Show one of the four things on the first screen. */
    show(k) { film = null; hero = k * BEAT; },
    film(short) { if (film) { film = null; return; } play(short); }, halt() { film = null; }, get filming() { return !!film; },
    pause(v) { paused = v; },
    stop() { stop.abort(); },
  };
}
