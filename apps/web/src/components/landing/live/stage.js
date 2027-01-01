import { clamp } from './maths.js';
import { makeRenderer } from './draw.js';
import { makeStory, PLACES } from './story.js';
import { LONG, SCREENS } from './timing.js';

// Runs the live story on the page: loads it, draws it, and ties it to the scroll, the pointer and the words on top.
// Everything is fetched from /landing. The files are squeezed (gzip) and unpacked here by the browser.
const BASE = '/landing/';

const unpack = async (name) => new Response((await fetch(BASE + name)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
const picture = async (name) => createImageBitmap(await (await fetch(BASE + name)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
// one file holds a list of what's inside, then the numbers
const open = (buffer) => { const n = new DataView(buffer).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), at = 4 + n + ((4 - (n % 4)) % 4); return { list, data: (from, size) => buffer.slice(at + from, at + from + size) }; };

/** Starts the story inside its section. Resolves to null when this browser can't draw it, so the still pictures stay. */
export async function startStory(section, { onDone }) {
  const canvas = section.querySelector('canvas'), gl = canvas.getContext('webgl', { antialias: true, alpha: false, stencil: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  if (!gl || !('DecompressionStream' in window)) return null;
  const set = async (name) => { const [pack, pic] = await Promise.all([unpack(name + '.bin'), picture(name + '.webp')]), { list, data } = open(pack); return { meta: list, data: data(0, list.nv * 12 + list.ni * 2), pic }; };
  const [pack, art, lunch] = await Promise.all([unpack('people.bin'), picture('art.webp'), set('lunch')]), { list, data } = open(pack);
  const phone = Math.min(innerWidth, innerHeight) < 600, draw = makeRenderer(gl, { people: { meta: list.people, data: data(0, list.bytes) }, sets: { lunch }, art, shadow: phone ? 1024 : 2048 });
  for (const [name, [v, nv, i, ni]] of Object.entries(list.props)) draw.shape(name, { v: new Float32Array(data(list.bytes + v, nv * 36)), i: new Uint16Array(data(list.bytes + i, ni * 2)) });
  const story = makeStory(draw, { people: list.people, art: list.art });
  for (const name of ['class', 'rooms']) set(name).then((s) => { if (!gone) draw.room(name, s); }, () => {});

  const steps = [...section.querySelectorAll('[data-step]')], caps = [...section.querySelectorAll('[data-from]')].map((el) => ({ el, when: el.dataset.from.split(' ').map((x) => x.split('-').map(Number)) })), say = section.querySelector('.lp-say'), bar = section.querySelector('.lp-five');
  let gone = false, raf = 0, before = 0, t = 0, where = -1, paused = false, seen = true, px = 0, py = 0, tx = 0, ty = 0, sharp = 1, slow = 0, since = 0, pace = 0.016, tried = 0, settled = false, said = false;
  // where the scroll has got to, as place and how far into it
  const target = () => { let y = clamp(-section.getBoundingClientRect().top / innerHeight, 0, SCREENS), i = 0; while (i < LONG.length - 1 && y > LONG[i]) y -= LONG[i++]; return Math.min(PLACES.length - 0.0001, i + y / LONG[i]); };
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight, most = phone ? 1.6e6 : 3.4e6, r = Math.min(devicePixelRatio || 1, 2, Math.sqrt(most / (w * h))) * sharp, W = Math.round(w * r), H = Math.round(h * r); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } return r; };
  const words = (now) => {
    const at = where < 1 ? where : 9; say.style.opacity = bar.style.opacity = clamp(1 - (at - 0.16) * 6); say.style.transform = `translateY(${-clamp(at, 0, 1) * 130}px)`; say.style.visibility = bar.style.visibility = at > 0.36 ? 'hidden' : 'visible';
    for (const { el, when } of caps) el.classList.toggle('on', when.some(([a, b]) => where >= a && where < b));
    steps.forEach((el, i) => { el.classList.toggle('on', now.show === i + 1); el.classList.toggle('past', now.step > i); });
    if (now.done && !said) { said = true; onDone?.(); }
  };
  const frame = (ms) => {
    raf = requestAnimationFrame(frame); const gap = (ms - before) / 1000; before = ms; if (!seen || document.hidden) return; const dt = clamp(gap, 0.001, 0.05);
    const goal = target(); where = where < 0 || Math.abs(goal - where) > 1.5 ? goal : where + (goal - where) * (1 - Math.exp(-dt * 9)); if (Math.abs(goal - where) < 1e-4) where = goal;
    if (paused && where === goal && frame.still === where) return; frame.still = where; tx += (px - tx) * (1 - Math.exp(-dt * 3)); ty += (py - ty) * (1 - Math.exp(-dt * 3)); if (!paused) t += dt;
    const r = size(); words(story.frame({ where, t, dt: paused ? 0.0001 : dt, pointer: [tx, ty], aspect: canvas.width / canvas.height, width: canvas.width, height: canvas.height, px: (canvas.height / 900), gl, r }));
    // if this computer can't keep up, draw a little softer rather than stutter. If softer didn't help (a laptop saving
    // its battery holds every page to 30 pictures a second), go back to sharp and leave it
    if (gap < 0.2 && !settled) { pace += (gap - pace) * 0.05; slow = gap > 0.022 ? slow + 1 : Math.max(0, slow - 0.5); if (++since > 50 && slow > 24) { if (tried && pace > tried * 0.94) { sharp = Math.min(1, sharp / 0.84); settled = true; } else if (sharp > 0.5) { tried = pace; sharp *= 0.84; } slow = since = 0; } }
  };
  const stop = new AbortController(), on = (el, type, run, o) => el.addEventListener(type, run, { ...o, signal: stop.signal });
  on(window, 'pointermove', (e) => { if (e.pointerType === 'mouse') { px = (e.clientX / innerWidth) * 2 - 1; py = 1 - (e.clientY / innerHeight) * 2; } }, { passive: true });
  steps.forEach((el, i) => on(el, 'click', () => story.jump(i + 1)));
  on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); section.classList.remove('live'); cancelAnimationFrame(raf); });
  const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); watch.observe(section);
  raf = requestAnimationFrame((ms) => { before = ms; frame(ms + 16); section.classList.add('live'); });
  return {
    replay() { said = false; story.replay(); }, get paused() { return paused; }, set paused(v) { paused = v; }, length: story.length,
    stop() { gone = true; stop.abort(); watch.disconnect(); cancelAnimationFrame(raf); },
  };
}
