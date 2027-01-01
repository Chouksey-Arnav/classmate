import { clamp } from './maths.js';
import { makeRenderer } from './draw.js';
import { makeStory } from './story.js';
import { startRide } from './ride.js';

// Runs the live story on the page: loads it, draws it, and follows the scroll and the pointer. Everything is fetched from
// /landing. The files are squeezed (gzip) and unpacked here by the browser. Only the first place is needed to start; the
// others arrive in the order you reach them.
const BASE = '/landing/';

const unpack = async (name) => new Response((await fetch(BASE + name)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
const picture = async (name, width) => createImageBitmap(await (await fetch(BASE + name)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(width ? { resizeWidth: width, resizeHeight: width / 2, resizeQuality: 'high' } : {}) });
// one file holds a list of what's inside, then the numbers
const open = (buffer) => { const n = new DataView(buffer).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), at = 4 + n + ((4 - (n % 4)) % 4); return { list, data: (from, size) => buffer.slice(at + from, at + from + size) }; };
// the small models at the very end: a room without the land around it
const SMALL = { gap: ['gapsmall', [-4, 4.2, -1.5, 2.2, -3.3, 2.4]], rooms: ['roomssmall', [-2.2, 2.2, -0.05, 6, -9, 9], true] };

/** Starts the story inside its section. Resolves to null when this browser can't draw it, so the still pictures stay. */
export async function startStory(section) {
  const canvas = section.querySelector('canvas'), gl = canvas.getContext('webgl', { antialias: true, alpha: false, stencil: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  if (!gl || !('DecompressionStream' in window)) return null;
  const set = async (name) => { const [pack, pic] = await Promise.all([unpack(name + '.bin'), picture(name + '.webp')]), { list, data } = open(pack); return { meta: list, data: data(0, list.nv * 12 + list.ni * 2), pic }; };
  const phone = Math.min(innerWidth, innerHeight) < 600, [pack, art, ui, lunch] = await Promise.all([unpack('people.bin'), picture('art.webp'), picture('ui.webp', phone ? 2048 : 0), set('lunch')]), { list, data } = open(pack);
  const draw = makeRenderer(gl, { people: { meta: list.people, data: data(0, list.bytes) }, sets: { lunch }, art, ui, shadow: phone ? 1024 : 2048 });
  for (const [name, [v, nv, i, ni]] of Object.entries(list.props)) draw.shape(name, { v: new Float32Array(data(list.bytes + v, nv * 36)), i: new Uint16Array(data(list.bytes + i, ni * 2)) });
  const story = makeStory(draw, { people: list.people, art: list.art, ui: list.ui });
  (async () => { for (const name of ['class', 'desk', 'gap', 'rooms']) { const s = await set(name); if (gone) return; draw.room(name, s); if (SMALL[name]) draw.piece(SMALL[name][0], name, s, SMALL[name][1], SMALL[name][2]); } })().catch(() => {});

  const ride = startRide(section, { ages: story.ages });
  let gone = false, raf = 0, before = 0, t = 0, seen = true, px = 0, py = 0, tx = 0, ty = 0, sharp = 1, slow = 0, since = 0, pace = 0.016, tried = 0, settled = false, held = -1;
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight, most = phone ? 1.6e6 : 3.4e6, r = Math.min(devicePixelRatio || 1, 2, Math.sqrt(most / (w * h))) * sharp, W = Math.round(w * r), H = Math.round(h * r); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; return true; } return false; };
  const frame = (ms) => {
    raf = requestAnimationFrame(frame); const gap = (ms - before) / 1000; before = ms; if (!seen || document.hidden) return; const dt = clamp(gap, 0.001, 0.05), where = ride.step(dt), still = ride.paused;
    const fresh = size(); if (still) { if (where === held && !fresh) return; for (let k = 0; k < story.ages.length; k++) story.ages[k] = 60; } held = where;
    tx += (px - tx) * (1 - Math.exp(-dt * 3)); ty += (py - ty) * (1 - Math.exp(-dt * 3)); if (!still) t += dt;
    story.frame({ where, t, dt: still ? 0.0001 : dt, pointer: [tx, ty], aspect: canvas.width / canvas.height, width: canvas.width, height: canvas.height, px: canvas.height / 900, gl });
    // if this computer can't keep up, draw a little softer rather than stutter. If softer didn't help (a laptop saving
    // its battery holds every page to 30 pictures a second), go back to sharp and leave it
    if (gap < 0.2 && !settled) { pace += (gap - pace) * 0.05; slow = gap > 0.022 ? slow + 1 : Math.max(0, slow - 0.5); if (++since > 50 && slow > 24) { if (tried && pace > tried * 0.94) { sharp = Math.min(1, sharp / 0.84); settled = true; } else if (sharp > 0.5) { tried = pace; sharp *= 0.84; } slow = since = 0; } }
  };
  const stop = new AbortController(), on = (el, type, run, o) => el.addEventListener(type, run, { ...o, signal: stop.signal });
  on(window, 'pointermove', (e) => { if (e.pointerType === 'mouse') { px = (e.clientX / innerWidth) * 2 - 1; py = 1 - (e.clientY / innerHeight) * 2; } }, { passive: true });
  on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); section.classList.remove('live'); section.classList.add('pics'); });
  const watch = new IntersectionObserver(([e]) => { seen = ride.seen = e.isIntersecting; }); watch.observe(section);
  raf = requestAnimationFrame((ms) => { before = ms; frame(ms + 16); section.classList.add('live'); });
  return { ride, stop() { gone = true; stop.abort(); ride.stop(); watch.disconnect(); cancelAnimationFrame(raf); } };
}

/** The same ride over still pictures, for browsers that can't draw it live. */
export function startPictures(section) {
  const ride = startRide(section, { still: true }); let raf = 0, before = 0; section.classList.add('pics');
  const frame = (ms) => { raf = requestAnimationFrame(frame); const dt = clamp((ms - before) / 1000, 0.001, 0.05); before = ms; ride.step(dt); }; raf = requestAnimationFrame(frame);
  return { ride, stop() { ride.stop(); cancelAnimationFrame(raf); } };
}
