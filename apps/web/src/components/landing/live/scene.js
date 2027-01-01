import { add, along, both, clamp, cross, ease, euler, facing, lens, lerp, mix, mult, norm, out, place, turn, view } from './maths.js';

// One room, one moment. Your desk is empty. Your friends' notes lift off their desks, circle yours, pour into the Classmate
// logo and come out as your own lesson. `where` runs from 0 to 4, one number for each thing the page says:
// 0 the first screen, 1 you missed Tuesday, 2 your friends were there, 3 it teaches you, 4 walk in ready.
export const LAST = 4;

// ---------- shapes made here
const sheet = (nx = 10, ny = 14) => { const v = [], i = []; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) v.push(x / nx - 0.5, y / ny - 0.5, 0, 0, 0, 1, x / nx, 1 - y / ny); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x; i.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); } return { v, i }; };
// a card with round corners and soft edges, 1 tall
const card = (w = 680 / 900, d = 0.026, r = 0.062, b = 0.008) => {
  const ring = (inset, z, nz) => { const o = [], R = r - inset, hw = w / 2 - r, hh = 0.5 - r; for (let c = 0; c < 4; c++) for (let k = 0; k <= 8; k++) { const a = (c + k / 8) * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a), x = (c === 0 || c === 3 ? hw : -hw) + ca * R, y = (c < 2 ? hh : -hh) + sa * R, s = Math.sqrt(1 - nz * nz); o.push([x, y, z, ca * s, sa * s, nz, x / w + 0.5, 0.5 - y]); } return o; };
  const rings = [ring(b, d / 2, 1), ring(b * 0.3, d / 2 - b * 0.3, 0.707), ring(0, d / 2 - b, 0), ring(0, -d / 2 + b, 0), ring(b, -d / 2, -1)], v = [], i = [], n = rings[0].length; for (const q of rings) for (const p of q) v.push(...p);
  for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < n; j++) { const a = k * n + j, c = k * n + ((j + 1) % n); i.push(a, a + n, c, c, a + n, c + n); } for (const k of [0, rings.length - 1]) for (let j = 1; j < n - 1; j++) i.push(k * n, k * n + j, k * n + j + 1); return { v, i };
};
// the logo, from the brand file's own curves, as round tubes. The first number on each point says when it gets drawn
const LOGO = [[0, [[149.6, 81.7], [174.8, 78.2], [207, 93.6], [214.7, 139.1]]], [1, [[150.3, 121.6], [150.3, 129.02], [150.3, 136.44], [150.3, 144], [150.3, 153.52], [154.5, 160.8], [160.8, 164.72], [164.72, 167.1], [168.92, 167.8], [172.7, 167.8]]], [1, [[176.9, 118.1], [179, 160.8], [208.4, 187.4], [248.3, 181.1]]], [1, [[225.2, 91.5], [231.5, 91.5], [237.1, 91.92], [241.3, 95], [246.2, 98.64], [249, 105.5], [249, 115.3], [249, 122.3], [249, 129.72], [249, 137]]]];
const logo = () => {
  const v = [], i = [], S = 1 / 115, at = (x, y) => [(x - 199.5) * S, (131.5 - y) * S], R = 5.9 * S, N = 14;
  LOGO.forEach(([white, c], s) => {
    const pts = []; for (let k = 0; k + 3 < c.length; k += 3) for (let j = k ? 1 : 0; j <= 14; j++) { const t = j / 14, u = 1 - t; pts.push(at(...[0, 1].map((a) => u * u * u * c[k][a] + 3 * u * u * t * c[k + 1][a] + 3 * u * t * t * c[k + 2][a] + t * t * t * c[k + 3][a]))); }
    const line = pts.map((p, k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return { p, d: [(b[0] - a[0]) / d, (b[1] - a[1]) / d], r: 1, n: 0, t: k / (pts.length - 1) }; }), first = line[0], end = line[line.length - 1], caps = [0.15, 0.4, 0.7, 0.92];
    const all = [...caps.map((r) => ({ ...first, r, n: -Math.sqrt(1 - r * r) })), ...line, ...[...caps].reverse().map((r) => ({ ...end, r, n: Math.sqrt(1 - r * r) }))], start = v.length / 8;
    for (const q of all) for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2, nx = -q.d[1] * Math.cos(a), ny = q.d[0] * Math.cos(a), nz = Math.sin(a), e = q.n; v.push(q.p[0] + (nx * q.r + q.d[0] * e) * R, q.p[1] + (ny * q.r + q.d[1] * e) * R, nz * q.r * R, nx * q.r + q.d[0] * e, ny * q.r + q.d[1] * e, nz * q.r, (s + q.t) * 0.22, white); }
    for (let k = 0; k < all.length - 1; k++) for (let j = 0; j < N; j++) { const a = start + k * N + j, b = start + k * N + ((j + 1) % N); i.push(a, a + N, b, b, a + N, b + N); }
  });
  const start = v.length / 8, [cx, cy] = at(230.1, 157.3), r = 6.9 * S; for (let y = 0; y <= 12; y++) for (let x = 0; x <= 20; x++) { const a = (y / 12) * Math.PI, b = (x / 20) * Math.PI * 2, n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]; v.push(cx + n[0] * r, cy + n[1] * r, n[2] * r, ...n, 0.95, 0); } for (let y = 0; y < 12; y++) for (let x = 0; x < 20; x++) { const a = start + y * 21 + x; i.push(a, a + 21, a + 1, a + 1, a + 21, a + 22); }
  return { v, i };
};

const rand = (i, k) => { const x = Math.sin(i * 91.7 + k * 47.3 + 1.3) * 43758.5; return x - Math.floor(x); };
const HEART = [0.06, 1.66, 0.35];     // where the logo hangs, over your desk

// ---------- the light, for each of the five moments
const LIGHTS = [
  { sun: [7.2, 4.5, 2.5], sky: [0.50, 0.66, 1.02], lift: 1.18, bloom: 0.10, corner: 0.8, shafts: 0.040, out: [5, 4.6, 4.2] },
  { sun: [5.6, 3.3, 1.75], sky: [0.34, 0.49, 0.86], lift: 1.0, bloom: 0.09, corner: 1.1, shafts: 0.050, out: [3.6, 3.3, 3.3] },
  { sun: [7.6, 4.7, 2.6], sky: [0.52, 0.64, 0.96], lift: 1.16, bloom: 0.11, corner: 0.9, shafts: 0.042, out: [5, 4.5, 4.1] },
  { sun: [7.0, 4.6, 2.8], sky: [0.66, 0.74, 0.98], lift: 1.1, bloom: 0.12, corner: 0.8, shafts: 0.034, out: [5, 4.7, 4.4] },
  { sun: [13, 10.4, 7.4], sky: [3.1, 3.1, 3.1], lift: 1.32, bloom: 0.10, corner: 0.35, shafts: 0.030, out: [9, 9, 8.8] },
];
// ---------- the camera: where it is, what it looks at, how wide, how far the picture is pushed right, and how soft the distance is
const SHOTS = [
  { at: [-1.15, 1.42, 4.25], to: [0.10, 1.12, 0.35], fov: 0.66, open: 0.030 },
  { at: [-0.72, 1.30, 3.45], to: [0.06, 0.98, 0.45], fov: 0.64, open: 0.012 },
  { at: [-1.55, 1.95, 4.30], to: [0.05, 1.28, 0.25], fov: 0.74, open: 0.022 },
  { at: [-0.42, 1.62, 2.62], to: [0.07, 1.53, 0.40], fov: 0.66, open: 0.022 },
  { at: [-1.70, 1.85, 5.30], to: [0.05, 1.18, -0.20], fov: 0.70, open: 0.016 },
];

export function makeScene(draw) {
  draw.shape('sheet', sheet()); draw.shape('card', card()); draw.shape('logo', logo());
  const seats = draw.seats.map(([x, z, a]) => ({ at: [x, 0, z], R: euler(a), m: place([x, 0, z], euler(a)) })), mine = draw.seats.findIndex((s) => s[3]), pages = [];
  seats.forEach((s, i) => { if (i === mine) return; for (let k = 0; k < 2 && pages.length < 24 - (seats.length - 2 - i - (i > mine ? -1 : 0)); k++) { const n = pages.length; pages.push({ s, n, k, art: 0, rest: add(s.at, turn(s.R, [0.07 + (rand(n, 1) - 0.5) * 0.10 - k * 0.03, 0.756 + k * 0.0022, -0.44 + (rand(n, 2) - 0.5) * 0.06])), yaw: (rand(n, 3) - 0.5) * 0.5 + k * 0.16 - 0.1, turnAt: rand(n, 4) * Math.PI * 2, r: 0.62 + 1.75 * rand(n, 5) ** 0.8, h: rand(n, 6), late: rand(n, 7), a: rand(n, 8), b: rand(n, 9) }); } });
  // neighbours in the air never show the same page
  [...pages].sort((a, b) => (a.late < 0.62) - (b.late < 0.62) || a.turnAt - b.turnAt).forEach((p, i) => { const art = (i * 5) % 24; p.art = { 0: 17, 17: 0 }[art] ?? art; });
  const light = (w) => { const i = Math.min(LAST - 1, Math.floor(w)), t = ease(0, 1, w - i), a = LIGHTS[i], b = LIGHTS[i + 1], o = {}; for (const k in a) o[k] = a[k].length ? lerp(a[k], b[k], t) : mix(a[k], b[k], t); return o; };
  const key = (k, w) => { const v = SHOTS.map((s) => (s[k].length ? s[k] : [s[k]])), r = along(v, w); return r.length > 1 ? r : r[0]; };

  return {
    frame({ where, t, pointer = [0, 0], aspect, width, height }) {
      const w = clamp(where, 0, LAST), tall = aspect < 0.95, L = light(w), S = { t, light: L, seats: seats.map((s) => s.m), pages: [], solids: [], day: ease(3.35, 3.85, w) };
      // ---------- camera
      const sway = [Math.sin(t * 0.21) * 0.05 + pointer[0] * 0.16, Math.sin(t * 0.17 + 1) * 0.025 + pointer[1] * 0.09, 0], eye0 = key('at', w), to = key('to', w), fov0 = key('fov', w), back = tall ? 1.28 : Math.max(1, 1.62 / aspect) ** 0.6, eye = add(add(to, lerp([0, 0, 0], [eye0[0] - to[0], eye0[1] - to[1], eye0[2] - to[2]], back)), sway), R = (eye[2] = Math.min(eye[2], 6.1), facing(eye, to)), fov = tall ? fov0 * 1.22 : fov0, slide = tall ? [0, 0.36] : [mix(0.42, 0.44, ease(2.2, 2.9, w) * (1 - ease(3.1, 3.8, w))), 0];
      const cam = { pos: eye, R, fov, aspect, slide, vp: mult(lens(fov, aspect, 0.12, 40, slide[0], slide[1]), view(eye, R)), focus: Math.hypot(...lerp([0.05, 1.0, 0.5], HEART, ease(2.1, 2.5, w) * (1 - ease(3.3, 3.8, w))).map((v, i) => eye[i] - v)) - 0.18 * ease(2.5, 2.8, w) * (1 - ease(3.2, 3.6, w)), open: key('open', w) };
      // ---------- the notes
      const up = w < 1 ? 1 - ease(0, 1, w) : ease(1, 2, w), inn = clamp((w - 2.08) / 0.72), calm = w < 1 ? 1 : 0, count = pages.length; let got = 0;
      for (const p of pages) {
        const lifts = calm ? (p.late < 0.62 ? 0.9 : 0) : 1, f = lifts * ease(p.late * 0.45, p.late * 0.45 + 0.55, up), go = ease(p.late * 0.62, p.late * 0.62 + 0.38, inn); got += go / count; if (go >= 0.999) continue;
        const spinT = p.turnAt + t * (calm ? 0.05 : 0.16) * (1.3 - p.r * 0.3) + f * 1.5 + go * 4.2, r = p.r * mix(calm ? 1.12 : 1, 0.05, go), y = mix(0.98 + p.h * 1.5 + Math.sin(t * 0.5 + p.a * 20) * 0.05, HEART[1], go), ring = [HEART[0] + mix(0.66, 0.55, calm) * (1 - go) + Math.cos(spinT) * r * mix(0.98, 0.86, calm), y, HEART[2] + Math.sin(spinT) * r * 0.9 - 0.15 * (1 - go)], at = lerp(p.rest, ring, f); at[1] += Math.sin(f * Math.PI) * 0.35;
        // flat on the desk, then turned towards you, never quite the same way
        const lie = both(euler(Math.atan2(p.s.R[0][2] * -1, p.s.R[0][0]) + p.yaw), euler(0, -Math.PI / 2)), look = facing(eye, at), fly = both(look, euler(Math.sin(t * 0.43 + p.a * 30) * 0.45 + (p.a - 0.5) * 1.5 + go * 3, Math.sin(t * 0.37 + p.b * 30) * 0.3 + (p.b - 0.5) * 0.9, (p.h - 0.5) * 1.1 + go * 2)), g = ease(0, 0.6, f), x = norm(lerp(lie[0], fly[0], g)), z = norm(cross(x, lerp(lie[1], fly[1], g))), Rz = [x, cross(z, x), z], size = mix(1 + 0.3 * f, 0.16, go ** 2);
        S.pages.push({ m: place(at, Rz, size), bend: [f * (0.9 + p.a * 2.1) * (p.b > 0.5 ? 1 : -1), 0.25 + f * 1.25, p.turnAt, t * (1.1 + p.b) + p.a * 9], size: [0.216, 0.287], rect: [((p.art % 6) * 340 + 2) / 2048, (Math.floor(p.art / 6) * 452 + 2) / 2048, 336 / 2048, 448 / 2048], glow: 0.55 * f * (1 - calm * 0.6) + go * 3, fade: go * go * 1.6 });
      }
      // ---------- the logo draws itself as they pour in
      const first = 1 - ease(0.12, 0.72, w), drawn = Math.max(first, clamp(got * 1.12)), here = Math.max(first > 0 ? 1 : 0, ease(2.1, 2.35, w)), end = ease(3.1, 3.8, w), pulse = Math.sin(clamp((got - 0.86) / 0.14) * Math.PI), face = facing(eye, HEART), lean = both(face, euler(Math.sin(t * 0.5) * 0.10 - 0.18 + pointer[0] * 0.25, -pointer[1] * 0.16, 0)), high = add(HEART, [0, mix(0.10, -0.42, end) + Math.sin(t * 0.8) * 0.008, 0]);
      if (here > 0) S.solids.push({ shape: 'logo', m: place(add(high, [0, ease(2.55, 2.95, w) * (1 - end) * 0.235, 0]), lean, mix(0.44, 0.50, end) * mix(1, 0.50, ease(2.55, 2.95, w) * (1 - end))), kind: 1, draw: drawn, glow: 0.10 + pulse * 1.2 });
      L.lampAt = add(HEART, face[2], 0.25); L.lamp = [1.5, 0.78, 0.34].map((v) => v * (got * (1 - end * 0.7) * 0.55 + pulse * 1.6));
      // ---------- and your lesson comes out of it: three cards
      const opened = clamp((w - 2.50) / 0.5), down = ease(3.05, 3.75, w); if (opened > 0) [0, 1, 2].forEach((k) => { const o = out((opened - k * 0.13) / 0.74); if (o <= 0) return; const side = k - 1, fan = add(add(add(HEART, face[0], (side * 0.446 - (tall ? 0 : 0.045)) * o * (tall ? 0.88 : 1)), [0, mix(0.05, -0.20, o) - Math.abs(side) * 0.012 + Math.sin(t * 0.7 + k * 1.7) * 0.006, 0]), face[2], mix(-0.05, 0.16 + Math.abs(side) * 0.05, o)), Rf = both(face, euler(-side * 0.20 * o + (1 - o) * 2.6 + pointer[0] * 0.08, -0.02, -side * 0.035)), s = seats[mine], rest = add(s.at, [0.09, 0.768 + (2 - k) * 0.0115, -0.44]), lie = both(euler(0.06 * side), euler(0, -Math.PI / 2)), d = ease(k * 0.12, k * 0.12 + 0.7, down), x = norm(lerp(Rf[0], lie[0], d)), z = norm(cross(x, lerp(Rf[1], lie[1], d))); S.solids.push({ shape: 'card', m: place(add(lerp(fan, rest, d), [0, Math.sin(d * Math.PI) * 0.08, 0]), [x, cross(z, x), z], mix((tall ? 0.50 : 0.575) * mix(0.3, 1, o), 0.30, d)), rect: [(k * 683) / 2048, 0, 680 / 2048, 900 / 1216], glow: 0.30 * (1 - d) }); });
      L.lamps = ease(3.3, 3.9, w) * 2.2;
      draw.draw(S, cam, width, height); return cam;
    },
  };
}
