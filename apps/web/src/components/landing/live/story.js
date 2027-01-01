import { ID, add, along, both, clamp, cross, drift, ease, euler, facing, hex, len, lens, lerp, mix, mul, mult, norm, out, place, pop, spin, sub, turn, unturn, view } from './maths.js';
import { LOOKS } from './draw.js';
import { makePerson } from './rig.js';
import { BEAT, STOPS } from './timing.js';

// Two things are drawn here, and both are about one idea: AI can explain any lesson, but it wasn't in your class.
// hello is the first screen of the page. The classroom floats in the sky behind a student who wasn't there, and the four things
// the app does happen in turn. The story at the bottom is one missed Tuesday: the empty chair, a chatbot that wasn't there
// either, the pages from that class coming across to him, the one idea they share, learning it, and his chair again, filled.
// Each place is a function of how far you have scrolled into it (u, 0 to 1), of the time, and of how long you have been
// standing there (age), so things happen in front of you however fast you got there. The first four places are one long shot
// out of the classroom. After that you move between places through doorways: a card, a screen, the moon.
// Two rules keep it readable without any words beside it. People speak in cream bubbles. Classmate is always the same dark
// pill with the logo on it, as in the real app, and everything it shows drops out from under that pill.
export const PLACES = ['empty', 'outside', 'pages', 'one', 'gap', 'quiz', 'ready'];
// where the journey stops to let you look. The last one is at the very end.
export { STOPS };
const C = Object.fromEntries(Object.entries({ ember: '#d85934', green: '#4f7a62', tick: '#2f7d5b', gold: '#f0c25a', cream: '#fffdf7', ink: '#22262d', steel: '#cfd3d6', bread: '#d9a566', leaf: '#6fa04a', cheese: '#f3bd4a', apple: '#c8402f', brown: '#6a4a34', milk: '#f4f6f8', blue: '#5b86ad', mint: '#e6f0ec', wood: '#e2b04a', pink: '#e8927c', sky: '#b9cfe0', night: '#1b2340' }).map(([k, h]) => [k, hex(h)]));
const UP = [0, 1, 0], TO_HIM = [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], TAU = Math.PI * 2;
const swing = (t, s = 0) => 0.5 - 0.5 * Math.cos(t * TAU + s);
const fract = (x) => x - Math.floor(x);
// 0 to 1 and back once per turn: quick out, a pause, slow back
const bite = (x) => { const f = fract(x); return ease(0.08, 0.24, f) * (1 - ease(0.42, 0.62, f)); };
const chat = (t, s) => clamp(Math.sin(t * 9 + s) * 0.5 + Math.sin(t * 14.3 + s * 2) * 0.35 + 0.15) * clamp(0.5 + drift(t * 0.9, s) * 1.6);

const within = (m, x) => (m ? mult(m, x) : x);


// a rounded slab, and the picture that goes on its front
const outline = (w, h, r, n = 5) => { const p = []; for (let c = 0; c < 4; c++) for (let i = 0; i <= n; i++) { const a = (c + i / n) * Math.PI / 2, sx = c === 0 || c === 3 ? 1 : -1, sy = c < 2 ? 1 : -1; p.push([sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); } return p; };
const pane = (w, h, r, d) => {
  const o = outline(w, h, r), n = o.length, v = [], i = [], b = Math.min(0.012, d * 0.2), ring = (z, k, nz, ns) => o.forEach(([x, y, nx, ny]) => v.push(x - nx * k, y - ny * k, z, nx * ns, ny * ns, nz, 0, 0, 1));
  ring(d / 2, b, 1, 0); ring(d / 2, b, 0.7, 0.7); ring(d / 2 - b, 0, 0.3, 0.95); ring(-d / 2 + b, 0, -0.3, 0.95); ring(-d / 2, b, -0.7, 0.7); ring(-d / 2, b, -1, 0);
  for (const k of [1, 2, 3]) for (let j = 0; j < n; j++) { const a = k * n + j, c = k * n + (j + 1) % n; i.push(a, a + n, c, c, a + n, c + n); }
  for (let j = 1; j < n - 1; j++) i.push(0, j, j + 1, 5 * n, 5 * n + j + 1, 5 * n + j); return { v, i };
};
// a pill with a round edge all the way: Classmate's own body
const lozenge = (w, h, d) => {
  const n = 9, o = outline(w, h, h / 2 - 0.001, 9), m = o.length, v = [], i = [], b = h * 0.24;
  for (let k = 0; k < n; k++) { const q = (k / (n - 1) - 0.5) * Math.PI, inset = (1 - Math.cos(q)) * b; for (const [x, y, nx, ny] of o) v.push(x - nx * inset, y - ny * inset, Math.sin(q) * d / 2, nx * Math.cos(q), ny * Math.cos(q), Math.sin(q), 0, 0, 1); }
  for (let k = 0; k < n - 1; k++) for (let j = 0; j < m; j++) { const a = k * m + j, c = k * m + (j + 1) % m; i.push(a, c, a + m, c, c + m, a + m); }
  for (let j = 1; j < m - 1; j++) i.push(0, j + 1, j, (n - 1) * m, (n - 1) * m + j, (n - 1) * m + j + 1); return { v, i };
};
const tile = (w, h, r) => { const v = [], i = [], o = outline(w, h, r); for (const [x, y] of o) v.push(x, y, 0, 0, 0, 1, x / w + 0.5, 0.5 - y / h, 1); for (let j = 1; j < o.length - 1; j++) i.push(0, j, j + 1); return { v, i }; };
export function makeStory(R, { people: meta, art, ui }) {
  const J = meta.joints, at = Object.fromEntries(meta.bones.map((b, i) => [b, i]));
  const cast = {}; const who = (place_, name) => { const k = place_ + name; if (!cast[k]) { cast[k] = makePerson(meta, name, name.length + place_.length * 0.37); cast[k].paint = LOOKS[name]; } return cast[k]; };
  const mouthOf = (q) => (q.P[at.head] ? add(q.P[at.head], turn(q.R[at.head], sub([0, 1.222, 0.20], J[at.head]))) : null);
  const thing = (shape, pos, R_ = ID, s = 1, o = {}) => ({ shape, m: within(o.in, place(pos, R_, s)), ...o });
  // ---------- the things Classmate is made of ----------
  const page = (m, pos, R_, s, name, curl, o = {}) => thing('page', pos, R_, s, { in: m, art: art[name], rough: 0.85, two: true, curl, glow: o.glow ?? 0.04, ...o });
  const badge = (m, pos, s, R_ = ID, col = C.tick) => { const b = within(m, place(pos, R_, s)); return [thing('disc', [0, 0, 0], ID, 1, { in: b, col, rough: 0.35, noShadow: true }), thing('check', [0, 0, 0.02], ID, 1, { in: b, col: C.cream, rough: 0.4, noShadow: true })]; };
  const mark = (m, k, spread = 0) => [0, 1, 2, 3, 4].map((i) => { const e = out(clamp(k * 1.7 - i * 0.16)), a = i * 1.26 + 0.6; return thing('mark' + i, [Math.cos(a) * (1 - e) * 2.2 + spread * 0, Math.sin(a) * (1 - e) * 1.6, (1 - e) * 1.2], euler((1 - e) * 2.4, (1 - e) * 1.6, (1 - e) * (i % 2 ? 2 : -2)), Math.max(0.001, clamp(e * 1.4)), { in: m, col: i === 0 || i === 4 ? C.ember : C.ink, rough: 0.35 }); });
  const pencil = (q, K = 'R') => { const p = q.grip(K, 0.055, 0.012, 0.042), up = norm([-0.35, 0.78, -0.52]), x = norm(cross(up, [0, 0, 1])), M = [x, up, cross(x, up)], o = add(p, up, -0.045); return [thing('pencil', o, M, 1, { col: C.wood }), thing('tip', o, M, 1, { col: C.ink }), thing('rubber', o, M, 1, { col: C.pink })]; };

  // ---------- light ----------
  const MORNING = { key: norm([-0.74, 0.6, 0.48]), keyCol: [1.5, 1.28, 1.0], sky: [0.46, 0.48, 0.5], ground: [0.36, 0.3, 0.24], rim: [0.25, 0.22, 0.18], mid: [0.2, 0.9, 0.3], reach: 2.3 }, NOON = { low: [1.16, 1.08, 0.95], high: [1.16, 1.08, 0.95] };
  const VALLEY = { key: norm([-0.62, 0.55, 0.5]), keyCol: [1.18, 0.78, 0.50], sky: [0.33, 0.31, 0.47], ground: [0.38, 0.26, 0.24], rim: [0.3, 0.18, 0.16], mid: [0.4, 0.6, 0], reach: 3.2, fog: [0.62, 0.38, 0.44], fogAt: [9, 0.030, 0.85, 0] };
  // ---------- the app's own screens, as real panels ----------
  // 1000 pixels of drawing are one unit wide in the scene
  const U = (name) => ({ ui: ui[name] });
  const PANES = { card: [0.86, 0.3, 0.05], learn: [1.04, 0.56, 0.05], quiz: [1.1, 0.4, 0.06], A: [0.53, 0.128, 0.032], why: [1.14, 0.15, 0.05], w1: [0.48, 0.16, 0.05], stone: [0.78, 0.34, 0.06] };
  for (const [k, [w, h, r]] of Object.entries(PANES)) { R.shape('pane-' + k, pane(w, h, r, k === 'stone' ? 0.78 : 0.045)); R.shape('tile-' + k, tile(w, h, r)); }
  R.shape('pane-box', pane(1, 1, 0.02, 1)); R.shape('pal', lozenge(1, 0.3, 0.17));
  const shade = (o) => ({ rough: 0.62, glow: o.glow ?? 0.16, noShadow: true });
  // a panel with its drawing on the front; anything in "on" sits just above it
  const panel = (m, kind, name, o = {}) => [thing('pane-' + kind, [0, 0, 0], ID, 1, { in: m, col: o.col || C.cream, rough: 0.5, glow: o.back ?? 0.05, noShadow: o.noShadow }), thing('tile-' + kind, [0, 0, 0.0235], ID, 1, { in: m, art: U(name), ...shade(o) })];
  const bit = (m, name, w, h, x, y, z = 0.03, s = 1, o = {}) => thing('flat', [x, y, z], ID, [w * s, h * s, 1], { in: m, art: U(name), ...shade(o) });
  const speak = (m, pos, s, name, side = 1) => { const b = within(m, place(pos, ID, s)); return [thing('bubble', [0, 0, 0], ID, [side * 1.18, 0.98, 1], { in: b, noShadow: true, col: C.cream, rough: 0.6, glow: 0.12 }), thing('flat', [0, 0, 0.1095], ID, [0.80, 0.297, 1], { in: b, art: U(name), rough: 0.6, glow: 0.12, noShadow: true })]; };
  // Classmate. The real one is a dark pill at the top of your screen: the logo, your voice as a wave while it listens, and
  // cards that drop from under it. Here it comes along. hear is how much it's listening, 0 to 1.
  const OBSIDIAN = hex('#15171a'), pal = (m, t, hear = 0) => {
    const g = { in: m, noShadow: true }, out_ = [thing('pal', [0, 0, 0], ID, 1, { ...g, col: OBSIDIAN, rough: 0.28, glow: 0.3 }), ...[0, 1, 2, 3, 4].map((i) => thing('mark' + i, [-0.352, 0, 0.088], ID, 0.178, { ...g, col: i === 0 || i === 4 ? C.ember : C.cream, rough: 0.4, glow: 0.3 }))], show = 1 - hear;
    if (show > 0.02) out_.push(thing('flat', [0.10, 0, 0.0865], ID, [0.50, 0.14 * show, 1], { ...g, art: U('name'), rough: 0.28, glow: 0.3 }));
    if (hear > 0.02) for (const [speed, freq, amp, wide_, col] of [[1.6, 1.7, 1, 0.020, C.ember], [-1.1, 2.3, 0.7, 0.012, C.pink]]) { const at_ = (k) => { const x = k / 18; return [-0.19 + x * 0.62, Math.sin(x * TAU * freq + t * speed * 5) * Math.sin(x * Math.PI) ** 1.4 * amp * (0.045 + 0.05 * Math.abs(Math.sin(t * 7.3))) * hear]; }; for (let k = 0; k < 18; k++) { const [x0, y0] = at_(k), [x1, y1] = at_(k + 1); out_.push(thing('flat', [(x0 + x1) / 2, (y0 + y1) / 2, 0.0875 + wide_ * 0.05], spin([0, 0, 1], Math.atan2(y1 - y0, x1 - x0)), [Math.hypot(x1 - x0, y1 - y0) * 1.12, wide_ * hear, 1], { ...g, col, rough: 1, glow: 1.1 })); } }
    return out_;
  };
  // Any other chatbot: the same shape, with nothing on it that's ours
  const other = (m) => [thing('pal', [0, 0, 0], ID, 1, { in: m, col: hex('#767c83'), rough: 0.6, glow: 0.12, noShadow: true }), thing('flat', [0, 0, 0.0865], ID, [0.50, 0.14, 1], { in: m, art: U('chatbot'), rough: 0.6, glow: 0.12, noShadow: true })];
  // It leads the way: it flies into every place just ahead of you, stays by him while you look, and is first through the next
  // doorway. from and k are how the camera comes in, to is where it stays, door is the way out.
  const AHEAD = [0, 0.02, -1.7], SMALL = 0.34;
  const guide = (st, { from, k = 1, to, size, yaw = 0, door, ring = 0 }) => {
    const { u, t } = st, a = from ? ease(0.02, 0.36, u) : 1, s = door ? ease(0.55, 0.70, u) : 0, z = door ? ease(0.58, 0.86, u) : 0, rest = a * (1 - s), here = from ? lerp(add(from, mul(AHEAD, k)), to, a) : to, away = door ? add(door, AHEAD) : to, shake = ring * Math.sin(t * 34);
    const p = [mix(here[0], away[0], s) + (Math.sin(t * 0.9) * 0.014 + shake * 0.012) * rest, mix(here[1], away[1], s) + Math.sin(a * Math.PI) * 0.3 * size * (from ? 1 : 0) + (Math.sin(t * 1.5) * 0.020 + ring * Math.abs(Math.sin(t * 9)) * 0.03) * rest, mix(here[2], away[2], z)];
    return { p, rest, size: mix(mix(SMALL * k, size, a), SMALL, s), m: place(p, euler((yaw + Math.sin(t * 0.7) * 0.05 + st.pointer[0] * 0.10) * rest, -st.pointer[1] * 0.08 * rest, Math.sin(t * 1.1) * 0.02 * rest + shake * 0.05 + (Math.sin(s * Math.PI) - (from ? Math.sin(a * Math.PI) : 0)) * 0.22), mix(mix(SMALL * k, size, a), SMALL, s)) };
  };
  // the card under the pill. k opens it, 0 to 1. q is its size next to the pill
  const under = (g, name, k, q = 1.12, kind = 'card', o = {}) => { const h = PANES[kind][1]; return k > 0.01 ? panel(mult(g.m, place([0, -0.152 - h * q * k / 2, -0.03], ID, [q * Math.min(1, 0.3 + 0.7 * k), q * k, q])), kind, name, { glow: 0.24, noShadow: true, ...o }) : []; };
  const halo = (g, k = 1) => ({ at: add(g.p, [0, 0, -0.16 * g.size]), size: [0.86 * g.size, 0.5 * g.size], col: [1, 0.56, 0.3], alpha: 0.34 * k });
  const rings = (list, g, a, from, n = 2) => { for (let i = 0; i < n; i++) { const k = clamp((a - from - i * 0.5) / 1.1); if (k > 0 && k < 1) list.push({ at: add(g.p, [0, 0, -0.2]), size: [(0.55 + k * 0.5) * g.size, (0.2 + k * 0.5) * g.size], col: [1, 0.5, 0.25], alpha: (1 - k) * 0.9, kind: 2 }); } };
  // something a person says: it pops up, and then the words themselves fly to where they do their work
  const tell = (things, glows, a, [from, to], name, at_, s, side, goal, fly = 0.6) => { if (a < from || a > to + fly) return; const k = pop((a - from) * 2, 0.45), g = goal ? ease(to, to + fly, a) : 0, gone = goal ? 1 - 0.9 * g : 1 - ease(to, to + 0.25, a), p = goal ? add(lerp(at_, goal, g), [0, Math.sin(g * Math.PI) * 0.22 * s, Math.sin(g * Math.PI) * 0.3 * s]) : at_; if (gone < 0.02) return; things.push(...speak(undefined, p, s * Math.max(0.01, k) * gone, name, side)); if (g > 0 && g < 1) for (let i = 1; i < 7; i++) { const q = clamp(g - i * 0.05); glows.push({ at: add(lerp(at_, goal, q), [0, Math.sin(q * Math.PI) * 0.22 * s, Math.sin(q * Math.PI) * 0.3 * s]), size: 0.24 * s * (1 - i / 8), col: [1, 0.6, 0.3], alpha: 0.5 * Math.sin(g * Math.PI) }); } };
  // a plain school desk with a stool, standing at o
  const seat = (o, col = C.green) => { const b = (p, s, c) => thing('pane-box', add(o, p), ID, s, { col: c, rough: 0.7 }), leg = [0.55, 0.45, 0.36]; return [b([0, 0.635, 0], [1.24, 0.04, 0.60], [0.86, 0.66, 0.44]), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => b([x * 0.55, 0.31, z * 0.24], [0.045, 0.62, 0.045], leg)), thing('disc', add(o, [0, 0.385, -0.46]), spin([1, 0, 0], -Math.PI / 2), [0.19, 0.19, 0.25], { col, rough: 0.6 }), b([0, 0.18, -0.46], [0.05, 0.38, 0.05], C.steel)]; };
  const cloud = (list, at_, size, col, alpha) => { for (let i = 0; i < 5; i++) list.push({ at: add(at_, [(i - 2) * size * 0.42, Math.sin(i * 2.3) * size * 0.10 + (i === 2 ? size * 0.12 : 0), i * 0.02]), size: [size * (0.62 - Math.abs(i - 2) * 0.10), size * (0.34 - Math.abs(i - 2) * 0.05)], col, alpha, kind: 1 }); };
  const beam = (list, at_, dir, w, l, col, alpha) => { const d = norm(dir); list.push({ at: add(at_, d, -l), size: [w, l], R: [[0, 0, 1], d], col, alpha, kind: 3 }); };
  // quick things that run on the clock once you have arrived: from a to b seconds
  const run = (a, b, x) => ease(a, b, x);
  const confetti = (list, from, k, t, n = 26, spread = 1) => { if (k <= 0 || k >= 3.2) return; for (let i = 0; i < n; i++) { const a = i * 2.4, v = 0.9 + fract(i * 0.37) * 1.1, p = add(from, [Math.cos(a) * v * spread * out(k * 0.9), 1.5 * v * k - 1.15 * k * k + 0.1, Math.sin(a) * 0.5 * v * out(k)]); list.push(thing('flat', p, euler(t * 3 + i, t * 2.3 + i * 2, i), [0.055, 0.08, 1], { col: [C.ember, C.gold, C.green, C.sky, C.pink][i % 5], two: true, rough: 0.8, noShadow: true, glow: 0.15 })); } };

  // ---------- the classroom, and the student who isn't in it ----------
  // The room stands where it was modelled. Three friends sit at their desks with their own notes, and his is the chair in front.
  const DESK = { arnav: [-0.35, 0.35], leo: [-1.45, 0.35], maya: [0.75, 0.35], noor: [0.75, -0.95] }, PAPER = 0.645, NIGHT = { low: [0.055, 0.040, 0.105], high: [0.012, 0.014, 0.050] }, DAYLIGHT = { low: [1.16, 1.08, 0.95], high: [1.16, 1.08, 0.95] };
  // lean in and write. left: the page has gone, so look up. up: 0 to 1, how much they look at the empty chair
  const writes = (q, name, st, { up = 0, smile = 0.35, to }) => {
    const { t, dt } = st, [x, z] = DESK[name], s = name.length, line = fract(t * 0.35 + s * 0.3), glance = to || [DESK.arnav[0], 1.15, DESK.arnav[1]], busy = 1 - up;
    q.pose({ root: [x, 0.49, z - 0.40], yaw: 0, lean: mix(0.10, 0.26, busy), cock: up * 0.08 * (s % 2 ? 1 : -1), look: up > 0.4 ? glance : [x, 0.62, z + 0.08], face: { smile, worry: to ? 0 : up * 0.45, brow: up * 0.4, open: 0 }, handR: { to: [x - 0.05 + line * 0.13 + Math.sin(t * 19 + s) * 0.006 * busy, PAPER + 0.045 + Math.max(0, line - 0.9) * 0.2, z - 0.02 - fract(t * 0.07 + s) * 0.06 + Math.cos(t * 17 + s) * 0.005 * busy], point: norm([0.42, -0.42, 0.8]), palm: norm([0.62, -0.72, -0.05]), curl: 0.85, index: 0.55, elbow: [-0.85, -0.3, -0.2] }, handL: { to: [x + 0.18, PAPER + 0.04, z - 0.06], point: norm([-0.5, -0.05, 0.85]), palm: [0, -1, 0], curl: 0.12, elbow: [0.85, -0.3, -0.2] } }, t, dt);
    return q;
  };
  // a page between lying on a desk, the right way up for whoever wrote it (0), and standing up to face you (1)
  const standing = (k, yaw = 0, roll = 0) => { const R_ = both(spin(UP, Math.PI * (1 - k) + yaw * k), spin([1, 0, 0], -(1 - k) * Math.PI / 2)); return both(R_, spin([0, 0, 1], roll)); };
  const note = (name, pos, R_, s, o = {}) => thing('page', pos, R_, s, { art: U(name), rough: 0.85, two: true, glow: o.glow ?? 0.05, ...o });
  // the four pages from that class, where each one starts, and the line on it that says the same thing as the others
  const PAGES = [{ name: 'nb', from: [-1.43, PAPER, 0.36], key: 'kb', line: [0.045, -0.0675, 0.84, 0.115] }, { name: 'na', from: [0.77, PAPER, 0.36], key: 'ka', line: [0.045, 0.1925, 0.84, 0.115] }, { name: 'nc', from: [0.77, PAPER, -0.94], key: 'kc', line: [0.045, -0.1975, 0.84, 0.115] }, { name: 'np', from: [1.05, 1.55, -2.40], key: 'kp', line: [0, 0.0925, 0.91, 0.155], wall: true }];
  const dusk = (k) => ({ low: lerp(lerp(DAYLIGHT.low, [1.15, 0.52, 0.30], ease(0, 0.45, k)), NIGHT.low, ease(0.4, 1, k)), high: lerp(lerp(DAYLIGHT.high, [0.62, 0.34, 0.42], ease(0, 0.45, k)), NIGHT.high, ease(0.4, 1, k)) });
  const boardOf = (name) => thing('flat', [-0.35, 1.725, -2.452], ID, [3.04, 1.325, 1], { art: art[name], rough: 0.6, noShadow: true });
  // everything that belongs to the room. gone: 0 to 1, how far its pages have left
  const classroom = (st, key, { up = 0, gone = 0, board = 'board', friends = {}, sun = 1 }) => {
    const people = ['leo', 'maya', 'noor'].map((n) => writes(who(key, n), n, st, { up, ...friends })), things = [boardOf(board), thing('pane-box', [0.7, -0.11, -0.05], ID, [8.6, 0.2, 4.9], { col: [0.66, 0.55, 0.46], rough: 0.9, noShadow: true })], glows = [];
    PAGES.forEach((p) => { if (gone < 0.02 && !(p.wall && board !== 'board')) things.push(p.wall ? note(p.name, p.from, ID, 0.42, { noShadow: true }) : note(p.name, p.from, TO_HIM, 0.27)); else if (!p.wall) things.push(note(p.name, p.from, TO_HIM, 0.27)); });
    for (const q of people) things.push(...pencil(q)); if (sun > 0.02) for (const z of [-1.1, 1.0]) beam(glows, [-3.5, 2.6, z], [0.74, -0.6, -0.1], 0.8, 2.2, [1, 0.86, 0.6], 0.14 * sun);
    return { people, things, glows };
  };
  const ROOM = { ...MORNING, mid: [0, 0.8, 0], reach: 2.5 };

  // the round piece of ground he floats on
  const island = (o) => [[1.62, 1.3, 0.13, [0.90, 0.60, 0.36], 0.9], [1.38, 1.1, 0.34, C.ember, 0.8]].map(([r, h, d, col, rough]) => thing('disc', add(o, [0, -d, -0.05]), spin([1, 0, 0], -Math.PI / 2), [r, r, h], { col, rough }));

  // ---------- the first screen ----------
  // He's at his desk, the class is over there, and the four things Classmate does happen in turn, BEAT seconds each.
  const hello = (st) => {
    const { t, dt, tall, age } = st, A = who('hello', 'arnav'), things = [], glows = [], i = Math.floor(age / BEAT) % 4, b = age % BEAT, T = 0.655, first = age < BEAT, shut = 1 - run(BEAT - 0.3, BEAT - 0.05, b), SAY = [[0.3, 1.9], [0.35, 1.5], [9, 9], [9, 9]][i], BACK = [3.0, 3.9], talking = (b > SAY[0] && b < SAY[1]) || (i === 1 && b > BACK[0] && b < BACK[1]), from = [2.9, 2.0, 0.5, 0.9][i], k = b > from ? pop((b - from) * 1.7, 0.5) * shut : 0, yes = i === 2 && b > 2.5, SC = tall ? [0.06, 1.90, -0.55] : [1.04, 1.50, -0.45], big = tall ? 1.18 : 1.62, rise = first ? ease(0, 0.9, age + 0.4) : 1;
    const g = guide({ ...st, u: 0.5 }, { to: lerp(add(SC, [0, 0.1, 0.06]), add(SC, [0, 0.315 * big, 0.16]), rise), size: big * (tall ? 0.86 : 0.78) * mix(0.3, 1, rise), yaw: tall ? 0 : -0.14, ring: i === 3 && b > 0.7 && b < 1.9 ? 1 : 0 }), bored = i === 3 && b < 1.2, stuck = i === 1 && b < 2.3;
    A.pose({ root: [0, 0.49, -0.46], yaw: 0, lean: stuck ? 0.24 : 0.10, cock: bored ? 0.12 : stuck ? -0.1 : 0, look: bored ? [-1.6, 1.9, 1.2] : stuck && !talking ? [0.1, 0.68, 0.1] : g.p, face: { smile: bored ? 0.1 : stuck ? -0.3 : i === 0 && b < 1.9 ? 0.0 : yes ? 1 : 0.75, worry: stuck ? 0.9 : i === 0 && b < 1.9 ? 0.5 : 0, open: i === 3 && b > 1.2 && b < 2 ? 0.7 : talking ? 0.15 + chat(t, 2) * 0.9 : yes && b < 3.4 ? 0.8 : 0, brow: (i === 3 && b > 1.2 && b < 2.4) || yes ? 1 : talking ? 0.5 : 0.2 },
      handL: yes ? { to: [0.36, 1.50 + Math.abs(Math.sin(t * 7)) * 0.03, -0.30], point: [0.2, 0.95, 0.1], palm: [0, 0, 1], curl: 0.95 } : talking ? { to: [0.28, 0.99 + drift(t * 1.8, 3) * 0.05, -0.02], point: norm([-0.1, 0.8, 0.5]), palm: [-0.3, 0.4, 0.8], curl: 0.2 } : { to: [0.16, T + 0.05, 0.02], point: [-0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 }, handR: stuck ? { to: [-0.08, 1.11, -0.10], point: norm([0.4, 0.85, 0.1]), palm: norm([0.5, 0.2, -0.8]), curl: 0.85, index: 0.3, elbow: [-0.5, -0.9, 0.3] } : { to: [-0.16, T + 0.05, 0.02], point: [0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 } }, t, dt);
    things.push(...seat([0, 0, 0]), ...island([0, 0, 0]), thing('laptop', [0.0, 0.645, 0.20], euler(Math.PI), 1.12, { col: C.steel, rough: 0.35 }));
    // his class, a little way off in the sky
    const off = tall ? [-0.9, 2.5, -10] : [1.35, 0.95, -10.5], far = place(add(off, [0, Math.sin(t * 0.5) * 0.06, 0]), euler(tall ? 0 : -0.16 + Math.sin(t * 0.2) * 0.03), tall ? 0.95 : 0.98), c = classroom(st, 'hellor', { sun: 0 }), put_ = (o) => ({ ...o, m: mult(far, o.m), noShadow: true });
    c.things.push(thing('disc', [DESK.arnav[0], 0.015, 0.1], spin([1, 0, 0], -Math.PI / 2), [0.52, 0.52, 0.1], { col: C.ember, glow: 0.25, rough: 1 }));
    // and the pages from it, on their way to him
    const A0 = (p) => [far[0] * p[0] + far[4] * p[1] + far[8] * p[2] + far[12], far[1] * p[0] + far[5] * p[1] + far[9] * p[2] + far[13], far[2] * p[0] + far[6] * p[1] + far[10] * p[2] + far[14]];
    if (i === 0) PAGES.forEach((p, n) => { const q = clamp((b - 1.0 - n * 0.22) / 1.35), e = q * q * (3 - 2 * q); if (q > 0 && q < 1) { const a = A0(p.from), z = add(g.p, [0, 0, -0.05]), at_ = add(lerp(a, z, e), [Math.sin(q * Math.PI) * (n - 1.5) * 0.9, Math.sin(q * Math.PI) * (0.72 + n * 0.08), 0]); things.push(note(p.name, at_, standing(ease(0, 0.3, q), Math.sin(q * 7 + n) * 0.3, Math.sin(q * 5 + n) * 0.2), mix(0.4, 0.62, Math.sin(q * Math.PI)) * (1 - ease(0.82, 1, q) * 0.9), { curl: [0.25, 0.1, t * 2 + n], noShadow: true, glow: 0.12 })); for (let j = 1; j < 5; j++) glows.push({ at: add(lerp(a, z, clamp(e - j * 0.03)), [Math.sin(clamp(q - j * 0.03) * Math.PI) * (n - 1.5) * 0.9, Math.sin(clamp(q - j * 0.03) * Math.PI) * (0.72 + n * 0.08), -0.05]), size: 0.34 - j * 0.05, col: [1, 0.72, 0.4], alpha: 0.35 }); } });
    const hear = i === 0 ? run(0.2, 0.4, b) * (1 - run(1.9, 2.3, b)) : i === 1 ? clamp(run(0.3, 0.5, b) - run(1.7, 2.0, b) + run(2.9, 3.1, b) - run(4.0, 4.3, b)) : 0;
    things.push(...pal(g.m, t, hear), ...under(g, ['read', 'teach', yes ? 'mq1' : 'mq', 'remind'][i], k)); glows.push(halo(g, 0.8)); if (i === 3) rings(glows, g, b, 0.7, 2);
    const L_ = tall ? [-0.34, 1.64, 0.2] : [-0.28, 1.84, 0.15]; if (i === 0) tell(things, glows, b, SAY, 'miss', L_, 0.82, -1, g.p); if (i === 1) { tell(things, glows, b, SAY, 'q3', L_, 0.82, -1, g.p, 0.4); tell(things, glows, b, BACK, 's1', L_, 0.82, -1, g.p, 0.45); } if (yes) confetti(things, [-0.1, 1.5, -1.6], b - 2.5, t, 30, 1.1);
    for (let n = 0; n < 9; n++) cloud(glows, [-8 + n * 2.1 + Math.sin(t * 0.06 + n) * 0.5, -1.5 - fract(n * 0.37) * 0.9, -2.2 - fract(n * 0.61) * 5], 3.6, [1.02, 0.96, 0.88], 0.62);
    const s = st.aside, slow = Math.sin(t * 0.16) * 0.22, key = tall ? [0, [slow, 1.42, 4.5], [0, 1.17, 0], s, 0.82] : [0, [0.14 + slow, 1.46, 3.65], [0.36, 1.32, 0], s, 0.68], SKY = { low: [1.30, 0.70, 0.44], high: [0.60, 0.80, 1.00], sun: [-0.9, -0.02, -1, 5], sunCol: [0.10, 0.22, 0.26] };
    return { scene: { light: { ...ROOM, noShadow: true }, back: SKY, sets: [{ name: 'class', m: far }], people: c.people.map((q) => ({ ...q, m: far })), things: c.things.map(put_) }, more: [{ light: { key: norm([-0.45, 0.62, 0.70]), keyCol: [1.75, 1.42, 1.08], sky: [0.60, 0.50, 0.50], ground: [0.52, 0.34, 0.24], rim: [0.7, 0.34, 0.2], mid: [0.2, 0.9, 0], reach: 1.9 }, people: [A], things, glows, dust: { box: [9, 5, 7], mid: [0, 1.2, -1], t, col: [1, 0.9, 0.75], alpha: 0.5, n: 240, px: 7 } }], keys: [key, [1, key[1], key[2], s, key[4]]] };
  };

  // ---------- one long shot, out of the classroom ----------
  // w runs from 0 to 4 over the first four places. 0: in the room, in front of the empty chair. 1: far outside, next to him and
  // a chatbot. 2: the pages come across. 3: the line they share lifts off all of them and becomes one card. 4: in through it.
  const HIM = [0, -1.72, 9.3];
  const shot = (st) => {
    const { t, dt, tall, where: w } = st, things = [], glows = [], A = who('shot', 'arnav'), age = (k) => ages[k], done = (k, a, b) => Math.max(run(a, b, age(k)), ease(k + 0.15, k + 0.55, w)), out_ = ease(0.12, 0.85, w);
    const a0 = age(0), notice = w < 0.4 ? run(1.6, 2.3, a0) * (1 - run(5.0, 5.8, a0)) : 0;
    // the pages: on the desks, then in the air in front of him, then gone once their line has left
    const fly = PAGES.map((_, n) => (w < 1.55 ? 0 : done(2, 0.1 + n * 0.45, 1.9 + n * 0.45))), lift = PAGES.map((_, n) => (w < 2.55 ? 0 : done(3, 0.5 + n * 0.3, 1.7 + n * 0.3))), card = w < 2.55 ? 0 : Math.max(pop((age(3) - 2.3) * 1.5, 0.5) * (age(3) > 2.3 ? 1 : 0), ease(3.15, 3.5, w)), bye = w < 2.55 ? 0 : done(3, 2.2, 3.4);
    const c = classroom(st, 'shotr', { up: notice, gone: w > 1.55 ? 1 : 0, sun: 1 - ease(0.2, 0.5, w) });
    // his chair, with the light on it and nobody in it
    { const k = 1 - ease(0.1, 0.6, w) * 0.4; if (w < 0.45) beam(c.glows, [DESK.arnav[0] + 0.1, 3.4, 0.02], [-0.02, -1, 0], 0.62, 1.9, [1, 0.72, 0.42], (0.34 + Math.sin(t * 1.1) * 0.05) * (1 - ease(0.15, 0.45, w))); c.glows.push({ at: [DESK.arnav[0], 0.06, 0.05], size: [0.9, 0.9], R: [[1, 0, 0], [0, 0, 1]], col: [1, 0.6, 0.3], alpha: 0.5 * k, kind: 0 }); }
    // ---------- outside ----------
    const P = add(HIM, tall ? [0.12, 2.12, -0.3] : [0.98, 1.92, -0.1]), sz = tall ? 0.95 : 1.12, asks = age(1) > 0.5 && age(1) < 3.0, swap = w < 1.2 ? 0 : Math.max(run(0.0, 0.9, age(2)), ease(2.05, 2.3, w)) * ease(1.2, 1.5, w), grey = (1 - swap) * ease(0.45, 0.85, w), bot = (age(1) > 3.1 ? pop((age(1) - 3.1) * 1.7, 0.5) : 0) * (1 - ease(1.05, 1.35, w)) * (w < 1 ? ease(0.7, 0.9, w) : 1), glad = Math.max(run(2.2, 3.0, age(2)), ease(2.1, 2.4, w)) * ease(1.6, 1.9, w), inn = ease(3.3, 3.75, w);
    const g = guide({ ...st, u: 0.5 }, { to: add(lerp(add(HIM, [3.2, 3.4, -1.5]), P, swap), [0, card * (tall ? 0.10 : 0.16) * 1, 0]), size: sz * mix(1, 1.18, card), yaw: tall ? 0 : -0.12 }), gB = { p: P, size: sz, m: place(add(P, [0, Math.sin(t * 0.9) * 0.012 - swap * 1.6, -swap]), euler(tall ? 0 : -0.12, 0, swap * 0.7), sz * Math.max(0.001, grey)) };
    if (w > 3) { const f = 1 - ease(3, 3.55, w); g.m = place(g.p, euler(((tall ? 0 : -0.12) + Math.sin(t * 0.7) * 0.05 + st.pointer[0] * 0.10) * f, -st.pointer[1] * 0.08 * f, Math.sin(t * 1.1) * 0.02 * f), g.size); }
    if (grey > 0.02) things.push(...other(gB.m), ...under(gB, 'bot', bot, 1.12, 'card', { col: hex('#e3e5e7'), back: 0.02 }));
    const own = age(1) > 3.3 ? 1 : 0; A.pose({ root: [0, 0.49, -0.46], yaw: 0, lean: glad > 0.5 ? 0.02 : 0.14, cock: w < 1.5 && own ? -0.12 : 0, look: w < 0.9 ? [0.3, 1.0, 2] : sub(glad > 0.5 || w > 1.5 ? g.p : P, HIM), face: { smile: mix(own ? -0.45 : -0.1, 1, glad), worry: 0.7 * (1 - glad), open: asks ? 0.15 + chat(t, 2) * 0.9 : glad > 0.3 && age(2) < 4.5 && w < 2.3 ? 0.6 : 0, brow: asks || glad > 0.5 ? 0.6 : 0.1 }, handL: asks ? { to: [0.28, 0.99 + drift(t * 1.8, 3) * 0.05, -0.02], point: norm([-0.1, 0.8, 0.5]), palm: [-0.3, 0.4, 0.8], curl: 0.2 } : { to: [0.16, 0.705, 0.02], point: [-0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 }, handR: w < 1.6 && own ? { to: [-0.07, 1.06, -0.08], point: norm([0.4, 0.85, 0.1]), palm: norm([0.5, 0.2, -0.8]), curl: 0.85, index: 0.3, elbow: [-0.5, -0.9, 0.3] } : { to: [-0.16, 0.705, 0.02], point: [0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 } }, t, dt);
    things.push(...seat(HIM), ...island(HIM), thing('laptop', add(HIM, [0.0, 0.645, 0.20]), euler(Math.PI), 1.12, { col: C.steel, rough: 0.35 }));
    if (w > 0.6 && w < 1.6) tell(things, glows, age(1), [0.5, 3.0], 'miss', add(HIM, tall ? [-0.30, 1.72, 0.25] : [-0.32, 1.82, 0.15]), 0.82, -1, P);
    if (swap > 0.02) { things.push(...pal(g.m, t, Math.max(0, 1 - Math.abs(age(2) - 2.6) / 1.4) * (w < 2.4 ? 1 : 0))); glows.push(halo(g, swap)); }
    // where the pages hang once they have arrived: round the pill, close enough to read
    const HANG = tall ? [[-0.52, 1.45, 0.35], [0.56, 1.45, 0.3], [-0.55, 2.5, -0.9], [0.62, 2.5, -0.9]] : [[0.62, 1.16, 0.35], [1.26, 1.14, 0.42], [1.92, 1.20, 0.22], [0.02, 2.36, -0.7]], SIZE = tall ? 0.52 : 0.58, K = add(g.p, [0, -0.33 * g.size, 0.05]);
    PAGES.forEach((p, n) => {
      const q = fly[n]; if (w < 1.55 || q <= 0.001) return; const to = add(HIM, HANG[n]), a = p.from, arc = Math.sin(q * Math.PI), e = q * q * (3 - 2 * q), at_ = (e_, arc_) => add(lerp(a, to, e_), [arc_ * (n - 1.5) * 0.8, arc_ * (1.5 + n * 0.12), 0]), drop = ease(0, 1, bye), pos = add(at_(e, arc), [Math.sin(t * 0.7 + n * 2) * 0.012, Math.sin(t * 1.1 + n * 1.7) * 0.018 - drop * 1.5, -drop * 0.9]), yaw = mix(Math.sin(q * 9 + n) * 0.5 * arc, tall ? 0 : [0.10, -0.02, -0.18, 0.1][n], q) + drop * 0.6, roll = Math.sin(q * 6 + n) * 0.35 * arc + [-0.05, 0.03, 0.06, -0.06][n] * q + drop * (n % 2 ? 0.8 : -0.8), s = mix(p.wall ? 0.42 : 0.27, SIZE, ease(0, 0.7, q)) * (1 - drop * 0.35), R_ = p.wall ? euler(yaw, 0, roll) : standing(ease(0, 0.28, q), yaw, roll);
      if (drop < 0.98) things.push(note(p.name, pos, R_, s, { curl: [0.20 * arc + 0.03, 0.10 * arc, t * 2.4 + n], noShadow: true, glow: 0.26, alpha: drop > 0.01 ? 0.999 * (1 - drop) : undefined }));
      if (q < 1) for (let j = 1; j < 9; j++) { const k = clamp(q - j * 0.022), e_ = k * k * (3 - 2 * k); glows.push({ at: add(at_(e_, Math.sin(k * Math.PI)), [0, 0, -0.06]), size: 0.42 * s * 2 * (1 - j / 10), col: [1, 0.62, 0.32], alpha: 0.45 * arc * (1 - j / 10) }); }
      // the same line, on every one of them: it lights up, comes off the page and goes to the card
      const l = lift[n], lit_ = w < 2.55 ? run(3.4 + n * 0.1, 3.9 + n * 0.1, age(2)) : 1, lp = add(pos, turn(R_, [p.line[0] * s, p.line[1] * s, 0.012])); if (q > 0.98 && card < 0.97) { const z = add(K, [0, (1.5 - n) * 0.02, 0.1]), e2 = l * l * (3 - 2 * l), lpos = add(lerp(lp, z, e2), [0, Math.sin(l * Math.PI) * 0.18, Math.sin(l * Math.PI) * 0.35]), big = mix(s, s * 1.18, Math.sin(Math.min(1, l * 1.2) * Math.PI / 2)) * (1 + 0.04 * lit_ * Math.sin(t * 3 + n)); things.push(thing('flat', lpos, l > 0 ? euler(mix(yaw, tall ? 0 : -0.12, e2), 0, roll * (1 - e2)) : R_, [p.line[2] * big, p.line[3] * big, 1], { art: U(p.key), glow: 0.16 + 0.5 * lit_, rough: 0.9, noShadow: true, two: true })); if (lit_ > 0.02) glows.push({ at: add(lpos, [0, 0, 0.03]), size: [0.66 * big, 0.17 * big], col: [1, 0.62, 0.20], alpha: 0.28 * lit_ }); }
    });
    // and there it is: one card
    const q1 = tall ? 1.16 : 1.24; if (card > 0.02) { things.push(...under(g, 'one', clamp(card, 0, 1.2), q1)); glows.push({ at: add(K, [0, 0, -0.25]), size: [1.5, 1.1], col: [1, 0.55, 0.25], alpha: 0.5 * clamp(card) * (1 - inn) }); if (w < 3.4) { const b = age(3) - 2.3; if (b > 0 && b < 1.3) glows.push({ at: add(K, [0, 0, -0.2]), size: 0.5 + b * 1.5, col: [1, 0.6, 0.3], alpha: (1 - b / 1.3) * 0.9, kind: 2 }); } }
    for (let i = 0; i < 10; i++) cloud(glows, [-9 + i * 2.2 + Math.sin(t * 0.05 + i) * 0.4, HIM[1] - 1.1 - fract(i * 0.37) * 0.8, 4.5 + fract(i * 0.61) * 4], 3.6, [0.20, 0.15, 0.36], 0.5 * out_);
    // ---------- the camera ----------
    const cardAt = (() => { const h = 0.3 * q1; const m = mult(g.m, place([0, -0.152 - h / 2, -0.03 + 0.024 * q1], ID, q1)); return [m[12], m[13], m[14]]; })(), H = (x, y, z) => add(HIM, [x, y, z]), KEY = tall
      ? [[[-0.34, 1.62, 5.7], [-0.34, 1.10, 0.0], 0.84], [[0.1, 1.5, 8.0], [0, 1.0, 0], 0.84], [H(0.0, 1.62, 5.0), H(0.0, 1.75, 0), 0.86], [H(-0.25, 1.66, 4.9), H(0.0, 1.80, 0), 0.86], [H(0.1, 1.85, 4.3), H(0.08, 1.85, 0), 0.84]]
      : [[[-0.02, 1.44, 3.8], [-0.24, 1.08, -0.2], 0.70], [[0.5, 1.9, 8.2], [0.3, 1.1, 0], 0.72], [H(0.35, 1.50, 4.2), H(0.55, 1.58, 0), 0.72], [H(-0.15, 1.66, 4.25), H(0.72, 1.62, 0), 0.72], [H(0.75, 1.66, 3.7), H(0.86, 1.70, 0), 0.70]];
    const x = w < 1 ? w * 2 : w + 1, pos = w <= 3 ? along(KEY.map((k) => k[0]), x) : KEY[4][0], aim = w <= 3 ? along(KEY.map((k) => k[1]), x) : KEY[4][1], i0 = Math.min(3, Math.floor(x)), fov = w <= 3 ? mix(KEY[i0][2], KEY[i0 + 1][2], ease(0, 1, x - i0)) : mix(KEY[4][2], 0.72, ease(3, 3.9, w)), v = w - 3, s = st.aside;
    const near = ease(0, 0.86, v), cam = w > 3 ? [lerp(pos, add(cardAt, [0, 0, 0.9]), near), lerp(aim, add(cardAt, [0, 0, -2]), near)] : [pos, aim], last = w > 3.86 ? ease(0.86, 1, v) : 0, eye = lerp(cam[0], cardAt, last);
    const key = [0, eye, cam[1], s * (1 - ease(0.1, 0.8, v)), fov], sky = dusk(out_);
    return { free: 1 - ease(0.3, 0.7, v), keys: [key, [1, ...key.slice(1)]], scene: { light: ROOM, back: sky, sets: [{ name: 'class' }], people: c.people, things: c.things, glows: [...c.glows, { at: [0.5, 1.6, -3.4], size: [7.5, 5], col: [1, 0.62, 0.34], alpha: 0.42 * out_ }], dust: { box: [30, 18, 26], mid: [0, 1, 0], t: t * 0.3, col: [0.95, 0.95, 1], alpha: out_, n: 700, px: 8, rise: 0 } },
      more: w > 0.12 ? [{ light: { key: norm([-0.45, 0.55, 0.75]), keyCol: [1.15, 0.92, 0.78], sky: [0.34, 0.32, 0.50], ground: [0.26, 0.20, 0.28], rim: [0.75, 0.55, 0.45], mid: add(HIM, [0.2, 0.9, 0]), reach: 1.9 }, people: [{ ...A, m: place(HIM) }], things, glows }] : [],
      door: w >= 3 ? { shape: 'tile-card', pos: cardAt, R: ID, s: q1 * g.size, from: 0.60, cover: [thing('tile-card', cardAt, ID, q1 * g.size, { art: U('one'), rough: 0.62, glow: 0.24, alpha: 1 - ease(0.72, 0.88, v) })] } : undefined };
  };

  const worlds = {
    empty: shot, outside: shot, pages: shot, one: shot,

    // Inside that one idea. There's a gap between where he is and the answer. Classmate puts down one step at a
    // time. He makes the last jump himself.
    gap(st) {
      const { u, t, dt, tall } = st, A = who('gap', 'arnav'), things = [], glows = [], a = st.age[0] - 1.5, S = [[-0.48, 0.06], [0.72, 0.18]], wob = (i) => Math.sin(t * 1.2 + i * 2) * 0.012;
      const hops = [[3.8, 4.45, -1.62, 0, S[0][0], S[0][1]], [6.9, 7.55, S[0][0], S[0][1], S[1][0], S[1][1]], [9.3, 10.05, S[1][0], S[1][1], 2.44, 0.30]];
      let x = -1.62, y = 0, air = 0, h = 0; for (const [b, c, x0, y0, x1, y1] of hops) if (a >= b) { h = clamp((a - b) / (c - b)); const e = h * h * (3 - 2 * h); x = mix(x0, x1, mix(h, e, 0.4)); y = mix(y0, y1, e); air = Math.sin(h * Math.PI) * (x1 - x0 > 1.6 ? 0.85 : 0.5); }
      const flying = h > 0 && h < 1, there = a > 10.05, think = !flying && !there, stand = there ? 0 : a < 3.8 ? 0 : 1, gy = y + (stand && !flying ? wob(a > 6.9 ? 1 : 0) : 0), crouch = hops.reduce((m, [b, c]) => Math.max(m, run(b - 0.28, b - 0.02, a) * (1 - run(b, b + 0.12, a)), run(c, c + 0.08, a) * (1 - run(c + 0.1, c + 0.4, a))), 0) * 0.13;
      const track = tall ? mix(-0.60, 1.75, run(3.6, 9.8, a)) * (1 - ease(0.52, 0.6, u)) + 0.45 * ease(0.52, 0.6, u) : 0, Pn = tall ? [track, 3.42, -1.2] : [1.55, 3.02, -1.2], ps = tall ? 2.6 : 3.2, flat = 1 - ease(0.54, 0.64, u), m = place(add(Pn, [0, Math.sin(t * 0.8) * 0.02 * flat, 0]), euler((tall ? 0 : -0.08 + Math.sin(t * 0.5) * 0.02) * flat), ps), cheer = there ? run(10.0, 10.3, a) * (1 - ease(0.6, 0.7, u)) : 0, root = [x, gy + 0.70 + air - crouch, 0.15], look = there ? (cheer > 0.5 ? [x, 2.2, 4] : [x, 1, 3]) : flying ? [x + 1, y + 0.6, 0.2] : a < 0.5 ? [x + 1.2, -1, 0.2] : Math.sin(a * 1.1) > -0.2 ? [Pn[0], Pn[1] - 0.2, Pn[2]] : [x + 1.2, 0.2, 0.2];
      const feet = (s) => ({ to: [x + s * (flying ? 0.13 : 0.085), gy + 0.075 + air * 0.94 + (flying ? 0.10 : 0), 0.15 + (flying ? -s * 0.15 * Math.sin(h * Math.PI) : 0.01)], tip: flying ? 0.5 : 0 }), jump = (s) => ({ to: [x + s * 0.36, root[1] + 0.52 + cheer * 0.06 * Math.sin(t * 9), 0.22], point: [s * 0.4, 0.9, 0.1], palm: [0, 0, 1], curl: cheer ? 0.9 : 0.15 });
      A.pose({ root, yaw: mix(mix(0.55, 0.1, run(9.85, 10.35, a)), 0.9, hops.reduce((m, [b, c]) => Math.max(m, run(b - 0.18, b + 0.10, a) * (1 - run(c - 0.10, c + 0.35, a))), 0)), floor: gy, lean: flying ? 0.2 : crouch * 1.5, cock: think ? 0.10 : 0, look, face: { smile: there ? 1 : flying ? 0.9 : a > 2.2 ? 0.45 : -0.15, open: flying ? 0.7 : cheer ? 0.8 : (a > -1.3 && a < 0.4) || (a > 1.9 && a < 2.9) || (a > 5 && a < 6) || (a > 8.2 && a < 9.3) ? 0.15 + chat(t, 3) * 0.8 : 0, worry: a < 1.9 ? 0.8 : 0, brow: flying || cheer ? 0.9 : 0.3 }, footL: feet(1), footR: feet(-1), handL: flying || cheer ? jump(1) : { to: [x + 0.20, root[1] + 0.0, 0.26], curl: 0.45 }, handR: flying || cheer ? jump(-1) : think && a < 8.9 ? { to: [x - 0.02, root[1] + 0.46, 0.33], point: norm([0.5, 0.85, 0.2]), palm: norm([0.3, 0.1, -1]), curl: 0.9, index: 0.3, elbow: [-0.6, -0.8, 0.3] } : { to: [x - 0.20, root[1], 0.24], curl: 0.45 } }, t, dt);
      const g = guide(st, { from: [0, 1.3, tall ? 9 : 8.4], k: 3.4, to: add(Pn, [0, 0.28 * ps + 0.20, 0.12]), size: tall ? 1.75 : 1.9, yaw: -0.05 }); things.push(...panel(m, 'learn', 'learn', { glow: 0.1 })); if (u < 0.66) { const shut_ = 1 - ease(0.56, 0.66, u); things.push(...pal(mult(g.m, place([0, 0, 0], ID, Math.max(0.01, shut_))), t, clamp(run(0.0, 0.3, a + 1.2) - run(0.6, 0.9, a) + run(2.3, 2.5, a) - run(3.2, 3.5, a) + run(5.5, 5.7, a) - run(6.3, 6.6, a) + run(8.7, 8.9, a) - run(9.6, 9.9, a)))); glows.push(halo(g, shut_)); }
      // one small question at a time, and the answer is always his
      const talk = [['b1', 0.7, 3.8], ['b2', 4.0, 7.0], ['b3', 7.2, 99]], shut = 1 - ease(0.60, 0.67, u);
      { const k = pop((a - 0.5) * 2, 0.4) * shut; if (a > 0.5 && k > 0.02) things.push(bit(m, 'smaller', 0.30, 0.055, -0.326, 0.028, 0.027, k, { glow: 0.1 })); }
      for (const [name, from, to] of talk) { const k = pop((a - from) * 1.7, 0.4), bye = run(to, to + 0.22, a); if (a > from && bye < 1 && shut > 0.01) things.push(bit(m, name, 0.960, 0.210, 0, -0.118 - (1 - clamp(k)) * 0.06 + bye * 0.05, 0.027, (clamp(k) * 0.4 + 0.6) * shut, { glow: 0.1, alpha: 0.999 * (1 - bye) * shut })); }
      // what he says flies down and becomes a stone to stand on
      const mouth = [x - (tall ? 0.5 : 0.92), gy + (tall ? 1.98 : 1.66), 0.35], big = tall ? 1.15 : 1.25; tell(things, glows, a + 1.3, [0, 1.7], 'q3', mouth, big, -1); tell(things, glows, a, [1.9, 2.9], 's1', mouth, big, -1, [S[0][0], S[0][1] - 0.1, 0.3], 0.45); tell(things, glows, a, [5.0, 6.0], 's2', mouth, big, -1, [S[1][0], S[1][1] - 0.1, 0.3], 0.45); const post = [tall ? 2.95 : 3.22, 0.30, -0.25], sign = add(post, [0, 1.62 + Math.sin(t * 1.4) * 0.012, 0.08]); tell(things, glows, a, [8.2, 9.3], 's3', mouth, big, -1, sign, 0.6);
      S.forEach(([sx, sy], i) => { const from = [3.1, 6.2][i], k = a > from ? pop((a - from) * 1.25, 0.5) : 0; if (k > 0.01) { const mm = place([sx, sy - 0.17 + wob(i) - (1 - clamp(k, 0, 1.2)) * 2.4, 0.1], euler(0, 0, (1 - clamp(k)) * 0.6), [1, 1, 1]); things.push(thing('pane-stone', [0, 0, 0], ID, 1, { in: mm, col: C.gold, rough: 0.55 }), thing('flat', [0, 0, 0.392], ID, [0.70, 0.235, 1], { in: mm, art: U('w' + (i + 1)), rough: 0.8, glow: 0.1, noShadow: true })); glows.push({ at: [sx, sy - 0.5, 0.1], size: 0.9, col: [1, 0.75, 0.35], alpha: 0.35 * clamp(k) }); } });
      // tomorrow waits on the far side, and the sign turns over when he gets it
      { const k = run(9.8, 10.3, a); things.push(thing('pane-box', add(post, [0, 0.72, 0]), ID, [0.07, 1.44, 0.07], { col: C.brown, rough: 0.8 }), ...panel(place(sign, euler(k * TAU), tall ? 1.7 : 1.95), 'w1', k > 0.5 ? 'w3' : 'goal', { glow: 0.2 })); if (a > 10.3) things.push(...badge(undefined, add(sign, [0.48, 0.20, 0.08]), 0.14 * Math.max(0.01, pop((a - 10.3) * 1.5)), euler(Math.sin(t * 1.5) * 0.25))); if (there) confetti(things, [2.5, 1.5, -2.2], a - 10.0, t, 34, 1.2); }
      // mist in the deep, paper planes crossing
      for (let i = 0; i < 12; i++) cloud(glows, [-9 + i * 1.7 + Math.sin(t * 0.06 + i) * 0.4, -3.6 - fract(i * 0.37) * 1.2, -3.5 - fract(i * 0.61) * 9], 4.4, [0.94, 0.66, 0.60], 0.55); cloud(glows, [0.5, -3.0, 0.2], 2.6, [0.98, 0.74, 0.64], 0.5);
      for (let i = 0; i < 4; i++) { const q = fract(t * 0.018 + i * 0.27), p = [-9 + q * 18, 2.6 + Math.sin(q * 9 + i) * 0.5 + i * 0.5, -5 - i * 1.5]; things.push(page(undefined, p, euler(1.57, 0.2 + Math.sin(t + i) * 0.1, 0.5), 0.5, ['done', 'old', 'sheet', 'done'][i], [0.5, 0, t], { noShadow: true })); }
      const s = st.aside, fx = mix(0.56, 0.98, run(2.5, 10, a)), keys = tall ? [[0, [0, 1.3, 9], [0, 1.3, 0], 0, 0.72], [0.28, [0.1, 2.2, 9.4], [0.4, 2.0, -0.5], s, 0.86], [0.5, [track, 2.15, 8.9], [track, 2.05, -0.5], s, 0.84], [0.64, [0.4, 2.8, 6.2], [0.45, 3.0, -1.2], s * 0.5, 0.8], [0.86, add(Pn, [0, 0, 2.2]), add(Pn, [0, 0, -2]), 0, 0.72], [1, add(Pn, [0, 0, 0.12]), add(Pn, [0, 0, -2]), 0, 0.72]]
        : [[0, [0, 1.3, 8.4], [0, 1.3, 0], 0, 0.72], [0.28, [-1.9, 2.7, 7.6], [0.3, 1.6, -0.5], s, 0.74], [0.5, [fx, 1.86, 6.9], [fx, 1.70, -0.5], s, 0.74], [0.64, [1.4, 2.6, 4.6], [1.6, 2.8, -1.2], s * 0.5, 0.72], [0.86, add(Pn, [0, 0, 2.0]), add(Pn, [0, 0, -2]), 0, 0.72], [1, add(Pn, [0, 0, 0.12]), add(Pn, [0, 0, -2]), 0, 0.72]], D = add(Pn, [0, 0, 0.12]), ds = ps;
      return { entry: { pos: [0, 1.3, tall ? 9 : 8.4], k: 3.4 }, scene: { light: VALLEY, back: { low: [1.0, 0.56, 0.36], high: [0.20, 0.22, 0.52], sun: [-0.45, 0.14, -1, 60], sunCol: [1.1, 0.6, 0.3] }, sets: [{ name: 'gap' }], people: [A], things, glows, dust: { box: [14, 7, 10], mid: [0, 1, -1], t, col: [1, 1, 1], alpha: 0.35, n: 120, px: 7 } }, keys,
        door: { shape: 'tile-learn', pos: D, R: ID, s: ds, from: 0.66, cover: [thing('tile-learn', D, ID, ps, { art: U('learn'), rough: 0.62, glow: 0.1, alpha: 1 - ease(0.68, 0.80, u) })] } };
    },

    // before bed: a question made from those notes, and he knows it
    quiz(st) {
      const { u, t, dt, tall } = st, A = who('quiz', 'arnav'), things = [], glows = [], a = st.age[0], pick = run(4.3, 4.6, a), yes = a > 4.6, think = a > 2 && a < 4.2;
      // a hill of books above the clouds
      const B = tall ? [[0.1, -0.62, -0.1, 2.3, C.blue], [-0.02, -0.22, 0, 2.0, C.ember], [0.05, 0.16, 0, 1.75, C.green]] : [[-0.51, -0.62, -0.1, 2.4, C.blue], [-0.62, -0.20, 0, 2.0, C.ember], [-0.54, 0.18, 0, 1.7, C.green]], cx = tall ? 0.05 : -0.56, top = 0.35;
      B.forEach(([x, y, z, w, col], i) => { const R_ = euler([0.12, -0.16, 0.08][i]); things.push(thing('slab', [x, y, z], R_, [w, 1.12, w * 2.4], { col, rough: 0.7 }), thing('slab', add([x, y, z], turn(R_, [0, 0, 0.05 * w])), R_, [w * 0.97, 0.84, w * 2.3], { col: [0.92, 0.87, 0.76], rough: 1 })); });
      for (let i = 0; i < 8; i++) { const x = [-5.5, -3.4, 4.6, 6.6, 2.8, -7.5, 8.8, 0.8][i], z = -4 - fract(i * 0.6) * 7, n = 3 + i % 4; for (let k = 0; k < n; k++) things.push(thing('slab', [x + Math.sin(i * 3 + k) * 0.12, -1.6 + k * 0.42, z], euler(Math.sin(i + k * 2) * 0.3), [1.9 + fract(i * 0.3 + k * 0.5) * 0.6, 1.18, 4.4], { col: mul([C.blue, C.green, C.ember, C.gold][(i + k) % 4], 0.55), rough: 0.9, noShadow: true })); }
      const Q = tall ? [0.0, 2.52, -0.5] : [1.10, 2.14, -0.1], qs = tall ? 1.36 : 1.72, made = run(0.2, 1.4, a), opt = tall ? [[-0.37, 1.98], [0.37, 1.98], [-0.37, 1.78], [0.37, 1.78]] : [[0.635, 1.64], [1.565, 1.64], [0.635, 1.395], [1.565, 1.395]], spot_ = [tall ? 0.37 : 1.565, tall ? 1.98 : 1.64, 0.2];
      A.pose({ root: [cx, top + 0.115, 0.52], yaw: tall ? 0 : 0.42, hip: -0.1, lean: 0.10, cock: think ? 0.16 : 0, look: a < 1.4 ? add(Q, [-0.6, 0, 0.3]) : yes && a < 7 ? add(Q, [0.2, -0.4, 0.3]) : Q, face: { smile: yes ? 1 : 0.35, open: yes && a < 5.6 ? 0.8 : 0, brow: yes ? 0.9 : think ? 0.5 : 0.2 }, footL: { to: [cx + 0.11 + Math.sin(t * 1.7) * 0.01, top - 0.28, 0.84 + Math.sin(t * 2.1) * 0.06], tip: 0.2 }, footR: { to: [cx - 0.08, top - 0.28, 0.82 + Math.sin(t * 2.1 + 1.6) * 0.06], tip: 0.2 },
        handL: pick > 0.02 && a < 5.4 ? { to: [cx + 0.42, top + 0.72, 0.72], point: norm([0.9, 0.35, -0.1]), palm: [0, -1, 0.2], curl: 0.95, index: 0 } : yes && a < 7 ? { to: [cx + 0.36, top + 1.02, 0.54], point: [0.2, 0.95, 0.1], palm: [0, 0, 1], curl: 0.95 } : { to: [cx + 0.24, top + 0.06, 0.52], palm: [0, -1, 0], curl: 0.3 }, handR: think ? { to: [cx + 0.03, top + 0.53, 0.73], point: norm([0.5, 0.85, 0.2]), palm: norm([0.3, 0.1, -1]), curl: 0.9, index: 0.3, elbow: [-0.6, -0.8, 0.3] } : { to: [cx - 0.22, top + 0.06, 0.52], palm: [0, -1, 0], curl: 0.3 } }, t, dt);
      // the notes lift up and turn into the quiz
      const nk = made, g = guide(st, { from: [0, 1.5, tall ? 6.2 : 5.6], k: 2.2, to: add(Q, [0, 0.2 * qs + 0.15, 0.1]), size: tall ? 0.98 : 1.06, yaw: tall ? 0 : -0.14, door: [-1.3, 5.3, -13] }), np = add(lerp([cx - 0.5, 0.75, 0.9], add(g.p, [0, 0, 0.1]), nk), [0, Math.sin(nk * Math.PI) * 0.4, Math.sin(nk * Math.PI) * 0.5]); if (nk < 0.98) things.push(thing('page', np, euler(nk * 0.5, -0.2 + nk * 0.2, 0.1), mix(0.72, 0.16, nk), { art: U('na'), two: true, rough: 0.85, curl: [0.1, 0.05, t], glow: 0.14 }));
      const qk = a > 1.5 ? pop((a - 1.5) * 1.5, 0.45) : 0, gone = 1 - ease(0.56, 0.68, u), float = Math.sin(t * 0.9) * 0.015; things.push(...pal(g.m, t, run(0.5, 0.9, a) * (1 - run(1.3, 1.6, a)))); glows.push(halo(g)); if (qk * gone > 0.01) { things.push(...panel(place(add(Q, [0, float + (1 - qk) * 0.2 * qs, 0]), euler(tall ? 0 : -0.14), [qs, qs * Math.max(0.02, qk * gone), qs]), 'quiz', 'quiz', { glow: 0.3 })); glows.push({ at: add(Q, [0, 0, -0.3]), size: 1.6, col: [1, 0.72, 0.42], alpha: 0.3 * qk }); }
      ['A', yes ? 'B1' : 'B', 'C', 'D'].forEach((name, i) => { const k = pop((a - 2.0 - i * 0.16) * 2, 0.45) * gone; if (gone > 0.02 && a > 2.0 + i * 0.16) { const good = i === 1 && yes, s = (tall ? 1.32 : 1.70) * Math.max(0.01, k) * (good ? 1 + 0.06 * Math.exp(-(a - 4.6) * 2) : 1); things.push(...panel(place([opt[i][0], opt[i][1] + float, Q[2] + 0.1 + (good ? 0.10 : 0)], euler(tall ? 0 : -0.14), s), 'A', name, { glow: yes && i !== 1 ? 0.02 : 0.3, back: yes && i !== 1 ? 0 : 0.05, noShadow: true })); } });
      if (pick > 0 && a < 4.75) { const p = lerp([cx + 0.5, top + 0.76, 0.7], spot_, pick); glows.push({ at: p, size: 0.3, col: [1, 0.6, 0.3], alpha: 0.9 }); }
      if (yes && gone > 0.02) { const k = run(5.0, 5.4, a) * gone, g = clamp((a - 4.6) * 1.2); things.push(...panel(place(tall ? [0, 1.52 + float, -0.3] : [1.11, 1.13 + float, 0.0], euler(tall ? 0 : -0.14), (tall ? 1.2 : 1.58) * Math.max(0.01, k)), 'why', 'why', { glow: 0.3, noShadow: true })); if (g < 1) glows.push({ at: spot_, size: 0.3 + g * 0.9, col: [0.4, 1, 0.6], alpha: (1 - g) * 0.6 }); confetti(things, add(spot_, [-0.3, 0.1, -1.5]), a - 4.6, t, 30, 1.5); }
      const MO = [-1.3, 5.3, -13], MR = 1.15, kk = ease(0.62, 1, u); glows.push({ at: add(MO, [0, 0, -0.4]), size: 5.5, col: [0.55, 0.62, 1], alpha: 0.34 }, { at: add(MO, [0, 0, -0.4]), size: 2.4, col: [1, 0.92, 0.75], alpha: 0.5 });
      for (let i = 0; i < 22; i++) cloud(glows, [(fract(i * 0.618) - 0.5) * 19 + Math.sin(t * 0.05 + i) * 0.4, -1.35 - fract(i * 0.37) * 0.35, -10 + i * 0.55], 4.6, lerp([0.08, 0.08, 0.24], [0.20, 0.17, 0.40], fract(i * 0.43)), 0.62);
      const star = fract(t / 7), sp = [-6 + star * 26, 6.5 - star * 9, -14]; if (star < 0.16) for (let i = 0; i < 8; i++) glows.push({ at: add(sp, [-i * 0.14, i * 0.048, 0]), size: 0.14 * (1 - i / 8), col: [1, 1, 1], alpha: 0.8 * Math.sin(star / 0.16 * Math.PI) });
      const s = st.aside, keys = tall ? [[0, [0, 1.5, 6.2], [0, 1.5, 0], 0, 0.72], [0.28, [-0.3, 1.5, 6.4], [0, 1.45, 0], s, 0.84], [0.5, [0.1, 1.42, 5.9], [0.02, 1.48, 0], s, 0.84], [0.64, [0.1, 1.9, 5.2], [0.0, 2.3, -3], s * 0.5, 0.82], [0.88, [-0.9, 5.1, -7], add(MO, [0, 0, -2]), 0, 0.76], [1, MO, add(MO, [0, 0, -2]), 0, 0.72]]
        : [[0, [0, 1.5, 5.6], [0, 1.5, 0], 0, 0.72], [0.28, [-1.2, 1.9, 4.6], [0.3, 1.45, 0], s, 0.72], [0.5, [0.48, 1.42, 4.05], [0.46, 1.50, 0], s, 0.72], [0.64, [0.3, 1.9, 4.2], [0.0, 2.3, -3], s * 0.4, 0.72], [0.88, [-0.9, 5.1, -7], add(MO, [0, 0, -2]), 0, 0.74], [1, MO, add(MO, [0, 0, -2]), 0, 0.72]];
      return { entry: { pos: [0, 1.5, tall ? 6.2 : 5.6], k: 2.2 }, scene: { light: { key: norm([0.35, 0.62, 0.7]), keyCol: [0.98, 0.82, 0.72], sky: [0.28, 0.30, 0.52], ground: [0.20, 0.17, 0.26], rim: [0.45, 0.5, 0.95], mid: [cx + 0.3, 1.0, 0], reach: 2.2, fog: [0.03, 0.035, 0.11], fogAt: [6.5, 0.05, 1, 0] }, back: { low: [0.085, 0.07, 0.20], high: [0.005, 0.009, 0.036] }, people: [A], things: [...things, thing('coin', MO, ID, MR, { col: [1, 0.95, 0.82], glow: 0.9 * (1 - kk * 0.4), rough: 1, noShadow: true })], glows, dust: { box: [26, 14, 16], mid: [0, 5, -7], t: t * 0.3, col: [0.95, 0.95, 1], alpha: 1, n: 700, px: 7, rise: 0 } }, keys,
        door: { shape: 'coin', pos: MO, R: ID, s: MR, from: 0.72, cover: [thing('coin', MO, ID, MR, { col: [1, 0.95, 0.82], glow: 0.55, rough: 1, alpha: 1 - ease(0.84, 0.94, u) })] } };
    },

    // The next morning. The same room and the same chair, and he's in it. Then we back out until the whole room is one small
    // light in the dark, with Classmate over it.
    ready(st) {
      const { u, t, dt, tall } = st, A = who('ready', 'arnav'), a = ages[ages.length - 1], [x, z] = DESK.arnav, hand = u > 0.55 ? 1 : 0, says = [1.6, 99], talking = a > 1.6 && a < 3.0, back = ease(0.30, 0.9, u), happy = { smile: 0.95, to: [x, 1.2, z], up: 1 };
      const c = classroom(st, 'readyr', { board: 'board2', friends: happy, sun: 1 - ease(0.3, 0.5, u) });
      A.pose({ root: [x, 0.49, z - 0.40], yaw: 0, lean: 0.02, look: [0.2, 1.7, 5], face: { smile: 1, open: talking ? 0.2 + chat(t, 2) * 0.8 : 0, brow: 0.7 }, handL: hand ? { to: [x + 0.25, 1.60 + Math.sin(t * 2.2) * 0.015, z - 0.34], point: [0.1, 1, 0.05], palm: [0, 0, 1], curl: 0.15, elbow: [0.9, -0.1, 0.1] } : { to: [x + 0.17, 0.69, z + 0.0], point: [-0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 }, handR: { to: [x - 0.17, 0.69, z + 0.0], point: [0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 } }, t, dt);
      const top = tall ? [0.1, 3.05, 0.5] : [-0.35, 3.02, -0.3], g = guide(st, { from: [-0.1, 1.5, tall ? 3.8 : 3.3], k: 1, to: top, size: tall ? 1.7 : 1.9 }); c.things.push(...pal(g.m, t)); c.glows.push(halo(g, 0.9)); tell(c.things, c.glows, a, says, 's3', [x + (tall ? 0.85 : 1.28), (tall ? 1.95 : 1.74) + Math.sin(t * 1.3) * 0.01, z + 0.1], 1.25, 1); if (a > 1.6) confetti(c.things, [x, 1.9, -1.2], a - 1.6, t, 40, 1.6);
      c.glows.push({ at: [0.5, 1.6, -3.4], size: [8, 5.4], col: [1, 0.62, 0.34], alpha: 0.5 * back });
      const s = st.aside, keys = tall ? [[0, [-0.1, 1.5, 3.8], [-0.2, 1.3, 0], 0, 0.72], [0.30, [-0.25, 1.45, 3.6], [-0.3, 1.25, 0], s * 0.5, 0.80], [1, [0.5, 1.9, 9.8], [0.1, 1.55, 0], s * 0.9, 0.86]] : [[0, [-0.1, 1.5, 3.3], [-0.2, 1.3, 0], 0, 0.72], [0.30, [-0.1, 1.45, 3.2], [-0.3, 1.25, 0], s * 0.5, 0.72], [1, [-0.1, 2.1, 9.0], [0.75, 1.50, 0], s, 0.72]];
      return { entry: { pos: keys[0][1], k: 1 }, keys, scene: { light: ROOM, back: dusk(back), sets: [{ name: 'class' }], people: [A, ...c.people], things: c.things, glows: c.glows, dust: { box: [30, 18, 26], mid: [0, 1, 0], t: t * 0.3, col: [0.95, 0.95, 1], alpha: back, n: 700, px: 8, rise: 0 } } };
    },
  };

  // ---------- camera, doorways and timing ----------
  const camera = (keys, u, st) => {
    let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++; const x = i + clamp((u - keys[i][0]) / (keys[i + 1][0] - keys[i][0])), pos = along(keys.map((k) => k[1]), x), aim = along(keys.map((k) => k[2]), x), f = Math.min(keys.length - 1, i + 1), s = x - i, free = st.free ?? clamp(1 - ease(0.62, 0.84, u) * (st.last ? 0 : 1)) * ease(0, 0.1, u);
    const shift = mix(keys[i][3], keys[f][3], ease(0, 1, s)), fov = mix(keys[i][4], keys[f][4], s), R_ = len(sub(pos, aim)), swayX = (st.pointer[0] * 0.085 + Math.sin(st.t * 0.21) * 0.045) * free * R_, swayY = (st.pointer[1] * 0.040 + Math.sin(st.t * 0.17 + 1) * 0.010) * free * R_;
    const p = add(pos, [swayX, swayY, 0]); return { pos: p, R: facing(p, aim), fov, shift, aspect: st.aspect };
  };
  const through = (cam, door, entry) => ({ ...cam, pos: add(entry.pos, unturn(door.R, sub(cam.pos, door.pos)), entry.k), R: both([[door.R[0][0], door.R[1][0], door.R[2][0]], [door.R[0][1], door.R[1][1], door.R[2][1]], [door.R[0][2], door.R[1][2], door.R[2][2]]], cam.R) });
  const ready = (cam, st) => { cam.vp = mult(lens(cam.fov, cam.aspect, st.near || 0.03, 120, st.tall ? 0 : cam.shift, st.tall ? cam.shift : 0), view(cam.pos, cam.R)); return cam; };
  const can = (k) => PLACES[k] !== 'gap' || R.has('gap'), ages = STOPS.map(() => 0);

  // A place can have a second part with its own light: the student outside, next to the lit classroom
  const lit = (A, free) => { R.shadows(A.scene, 0); for (const m of A.more || []) { if (free) R.shadows(m, 1); else { m.slot = 0; m.sm = A.scene.sm; m.light = { ...m.light, noShadow: true }; } } }, rest = (A, cam, px) => { for (const m of A.more || []) R.draw(m, cam, { px }); };

  return {
    ages, can,
    // middle keeps the scene in the middle of the picture, for the stills that stand in when nothing can move.
    // where: 0 to 7, the whole part is the place and the rest is how far into it. Or hero: how long the first screen has run.
    frame({ where, hero, t, dt, pointer = [0, 0], aspect, width, height, px = 1, gl, middle }) {
      const last = PLACES.length - 1, i = Math.min(last, Math.floor(where)), u = clamp(where - i), tall = aspect < 0.9, side = middle ? 0 : tall ? 0.22 : aspect < 1.25 ? 0.16 : 0.34, base = { t, dt, pointer, aspect, tall, aside: side }, clean = () => { gl.viewport(0, 0, width, height); gl.clearColor(0.9, 0.9, 0.88, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); };
      if (hero !== undefined) { const H = hello({ ...base, age: hero }), cam = ready(camera(H.keys, 0, { ...base, free: 1 }), base); lit(H, true); clean(); R.draw(H.scene, cam, { px }); rest(H, cam, px); return { place: -1, u: 0 }; }
      // the clock of each stop starts when you get there, hurries when you leave and is forgotten once you are far away
      STOPS.forEach((s, k) => { const d = where - s; if (Math.abs(d) > 0.95) ages[k] = 0; else if (d > -0.10) ages[k] += dt * (d > 0.10 ? 3 : 1); });
      const of = (k) => { const a = STOPS.map((s, j) => (Math.floor(Math.min(s, last + 0.9)) === k ? ages[j] : -1)).filter((v) => v >= 0); return a.length ? a : [t]; };
      const A = worlds[PLACES[i]]({ ...base, u, where: Math.min(where, last + 1), age: of(i) }), cam = ready(camera(A.keys, u, { ...base, last: i === last, free: A.free }), base);
      const d = A.door, open = d && i < last && u > d.from && can(i + 1), near = open ? cam.pos[2] - d.pos[2] : 9; let B, camB;
      if (open) { B = worlds[PLACES[i + 1]]({ ...base, u: 0, age: of(i + 1).map(() => 0) }); camB = ready(through(cam, d, B.entry), base); }
      const gone = open && near < 0.045;
      if (!gone) lit(A, !B); if (B) R.shadows(B.scene, 1); clean();
      if (gone) R.draw(B.scene, camB, { px });
      else {
        R.draw(A.scene, cam, { px }); rest(A, cam, px);
        if (open) { R.door(d.shape, place(d.pos, d.R, d.s), cam); if (!d.cover.length || d.cover[0].alpha < 0.999) R.draw(B.scene, camB, { px }); if (d.cover[0].alpha > 0.002) R.cover(A.scene, cam, d.cover); R.shut(); }
      }
      return { place: i, u };
    },
  };
}
