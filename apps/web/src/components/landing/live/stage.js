import { clamp } from './maths.js';
import { makeRenderer } from './draw.js';
import { startRide } from './ride.js';
import { makeScene } from './scene.js';

// Runs the live picture behind the page. Its files are in /landing: the room (gzip, unpacked here by the browser) and two pictures.
const BASE = '/landing/';
const picture = async (name) => createImageBitmap(await (await fetch(BASE + name)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
// one file holds a list of what's inside, then the numbers
const unpack = async (name) => { const b = await new Response((await fetch(BASE + name)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(b).getUint32(0, true); return { meta: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), data: b.slice(4 + n + ((4 - (n % 4)) % 4)) }; };

/** Starts it. Resolves to null when this browser can't draw it, so the still pictures stay. */
export async function startLive(root) {
  const canvas = root.querySelector('.lp-live'), gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  if (!gl || !('DecompressionStream' in window)) return null;
  const small = Math.min(innerWidth, innerHeight) < 600, [room, pages, cards] = await Promise.all([unpack('room.bin'), picture('pages.webp'), picture('cards.webp')]), scene = makeScene(makeRenderer(gl, { room, pages, cards, small })), ride = startRide(root);
  let gone = false, raf = 0, before = 0, t = 4, px = 0, py = 0, tx = 0, ty = 0, sharp = 1, slow = 0, since = 0, pace = 0.016, tried = 0, settled = false, held = -1;
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(devicePixelRatio || 1, 2, Math.sqrt((small ? 1.1e6 : 2.9e6) / (w * h))) * sharp, W = Math.round(w * r), H = Math.round(h * r); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; return true; } return false; };
  const frame = (ms) => {
    raf = requestAnimationFrame(frame); const gap = (ms - before) / 1000; before = ms; if (document.hidden) return; const dt = clamp(gap, 0.001, 0.05), where = ride.step(dt); if (!ride.seen) return;
    const fresh = size(); if (ride.paused) { if (where === held && !fresh) return; held = where; } else { held = -1; t += dt; tx += (px - tx) * (1 - Math.exp(-dt * 2.6)); ty += (py - ty) * (1 - Math.exp(-dt * 2.6)); }
    scene.frame({ where, t, pointer: [tx, ty], aspect: canvas.width / canvas.height, width: canvas.width, height: canvas.height });
    // if this computer can't keep up, draw a little softer rather than stutter. If softer didn't help (a laptop saving its
    // battery holds every page to 30 pictures a second), go back to sharp and leave it
    if (gap < 0.25 && !settled) { pace += (gap - pace) * 0.06; slow = gap > 0.0215 ? slow + 1 : Math.max(0, slow - 0.5); if (++since > 36 && slow > 18) { if (tried && pace > tried * 0.95) { sharp = Math.min(1, sharp / 0.8); settled = true; } else if (sharp > 0.45) { tried = pace; sharp *= 0.8; } slow = since = 0; } }
  };
  const stop = new AbortController(), on = (el, type, run) => el.addEventListener(type, run, { signal: stop.signal });
  on(window, 'pointermove', (e) => { if (e.pointerType === 'mouse') { px = (e.clientX / innerWidth) * 2 - 1; py = 1 - (e.clientY / innerHeight) * 2; } });
  on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); gone = true; cancelAnimationFrame(raf); root.classList.remove('live'); root.classList.add('flat'); });
  raf = requestAnimationFrame((ms) => { before = ms; frame(ms + 16); if (!gone) root.classList.add('live'); });
  return { ride, stop() { gone = true; stop.abort(); ride.stop(); cancelAnimationFrame(raf); } };
}

/** The same ride over still pictures, for browsers that can't draw it live. */
export function startPictures(root) {
  const ride = startRide(root, { still: true }); let raf = 0, before = 0; root.classList.add('pics');
  const frame = (ms) => { raf = requestAnimationFrame(frame); const dt = clamp((ms - before) / 1000, 0.001, 0.05); before = ms; ride.step(dt); }; raf = requestAnimationFrame(frame);
  return { ride, stop() { ride.stop(); cancelAnimationFrame(raf); } };
}
