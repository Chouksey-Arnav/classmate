import { ID, add, along, both, clamp, cross, drift, ease, euler, facing, hex, len, lens, lerp, mix, mul, mult, norm, out, place, pop, spin, sub, turn, unturn, view } from './maths.js';
import { LOOKS } from './draw.js';
import { makePerson } from './rig.js';
import { STOPS } from './timing.js';

// The story: one school day, lived twice. First without Classmate: he forgets, and lunch goes to homework. Then the
// clock runs back and the same day goes again with it. Each place is a function of how far you have scrolled into it
// (u, 0 to 1), of the time, and of how long you have been standing there (age), so the app does its job in front of you
// however fast you got there. You move between places through doorways: the clock, a door, a window, a page, a screen,
// the moon, a lit window again.
export const PLACES = ['lunch', 'rewind', 'class', 'sky', 'desk', 'gap', 'quiz', 'next', 'house', 'day'];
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
const tile = (w, h, r) => { const v = [], i = [], o = outline(w, h, r); for (const [x, y] of o) v.push(x, y, 0, 0, 0, 1, x / w + 0.5, 0.5 - y / h, 1); for (let j = 1; j < o.length - 1; j++) i.push(0, j, j + 1); return { v, i }; };
export function makeStory(R, { people: meta, art, ui }) {
  const J = meta.joints, at = Object.fromEntries(meta.bones.map((b, i) => [b, i]));
  const cast = {}; const who = (place_, name) => { const k = place_ + name; if (!cast[k]) { cast[k] = makePerson(meta, name, name.length + place_.length * 0.37); cast[k].paint = LOOKS[name]; } return cast[k]; };
  const mouthOf = (q) => (q.P[at.head] ? add(q.P[at.head], turn(q.R[at.head], sub([0, 1.222, 0.20], J[at.head]))) : null);
  const thing = (shape, pos, R_ = ID, s = 1, o = {}) => ({ shape, m: within(o.in, place(pos, R_, s)), ...o });
  // ---------- the things Classmate is made of ----------
  const phone = (m, screen, o = {}) => [thing('phone', [0, 0, 0], ID, 1, { in: m, col: C.ink, rough: 0.32 }), thing('screen', [0, 0, 0.030], ID, 1, { in: m, art: art[screen], rough: 0.5, glow: o.glow ?? 0.22, noShadow: true })];
  const block = (m, name, col, o = {}) => [thing('slab', [0, 0, 0], ID, o.size || 1, { in: m, col, rough: 0.55, glow: o.glow }), ...(name ? [thing('label', [o.aside || 0, 0, (o.size ? o.size[2] : 1) * 0.15 + 0.003], ID, o.face || 1, { in: m, art: art[name], rough: 0.6, glow: o.glow ?? 0.06, noShadow: true })] : [])];
  const ball = (m, pos, r, rot) => [thing('ball', pos, rot, r, { in: m, col: C.cream, rough: 0.5 }), thing('spots', pos, rot, r, { in: m, col: C.ink, rough: 0.5, noShadow: true })];
  const tag = (m, pos, s = 1) => [thing('slab', pos, ID, [0.92 * s, 0.56 * s, 0.2 * s], { in: m, col: C.ember, rough: 0.5 }), thing('flat', add(pos, [0, 0, 0.033 * s]), ID, [0.80 * s, 0.171 * s, 1], { in: m, art: art.tag, rough: 0.6, glow: 0.1, noShadow: true })];
  const page = (m, pos, R_, s, name, curl, o = {}) => thing('page', pos, R_, s, { in: m, art: art[name], rough: 0.85, two: true, curl, glow: o.glow ?? 0.04, ...o });
  const bubble = (m, pos, s, name, flip = 1, R_ = ID) => { const b = within(m, place(pos, R_, s)); return [thing('bubble', [0, 0, 0], ID, [1, 1], { in: b, col: C.cream, rough: 0.5 }), thing('say', [0, 0, 0.108], ID, 1, { in: b, art: art[name], rough: 0.6, glow: 0.1, noShadow: true })]; };
  const badge = (m, pos, s, R_ = ID, col = C.tick) => { const b = within(m, place(pos, R_, s)); return [thing('disc', [0, 0, 0], ID, 1, { in: b, col, rough: 0.35 }), thing('check', [0, 0, 0.02], ID, 1, { in: b, col: C.cream, rough: 0.4 })]; };
  const mark = (m, k, spread = 0) => [0, 1, 2, 3, 4].map((i) => { const e = out(clamp(k * 1.7 - i * 0.16)), a = i * 1.26 + 0.6; return thing('mark' + i, [Math.cos(a) * (1 - e) * 2.2 + spread * 0, Math.sin(a) * (1 - e) * 1.6, (1 - e) * 1.2], euler((1 - e) * 2.4, (1 - e) * 1.6, (1 - e) * (i % 2 ? 2 : -2)), Math.max(0.001, clamp(e * 1.4)), { in: m, col: i === 0 || i === 4 ? C.ember : C.ink, rough: 0.35 }); });
  const sandwich = (pos, R_, s) => { const m = place(pos, R_, s); return [thing('bread', [0, 0.022, 0], ID, 1, { in: m, col: C.bread, rough: 0.9 }), thing('leaf', [0, 0.050, 0], ID, 1, { in: m, col: C.leaf, rough: 0.6, two: true }), thing('cheese', [0.005, 0.058, 0], spin(UP, 0.5), 1, { in: m, col: C.cheese, rough: 0.5 }), thing('bread', [0, 0.086, 0], spin(UP, 0.03), 1, { in: m, col: C.bread, rough: 0.9 })]; };
  const apple = (pos, s = 1, R_ = ID) => [thing('apple', pos, R_, s, { col: C.apple, rough: 0.3 }), thing('stem', add(pos, turn(R_, [0, 0, 0])), R_, s, { col: C.brown })];
  const carton = (pos, yaw, s = 1) => [thing('carton', pos, euler(yaw), s, { col: C.sky, rough: 0.6, two: true }), thing('carton', add(pos, [0, 0.0, 0]), euler(yaw), [s * 1.01, s * 0.42, s * 1.01], { col: C.milk, rough: 0.6, two: true })];
  const tray = (pos, yaw = 0) => thing('tray', pos, euler(yaw), 0.72, { col: C.blue, rough: 0.45 });
  const pencil = (q, K = 'R') => { const p = q.grip(K, 0.055, 0.012, 0.042), up = norm([-0.35, 0.78, -0.52]), x = norm(cross(up, [0, 0, 1])), M = [x, up, cross(x, up)], o = add(p, up, -0.045); return [thing('pencil', o, M, 1, { col: C.wood }), thing('tip', o, M, 1, { col: C.ink }), thing('rubber', o, M, 1, { col: C.pink })]; };

  // ---------- who does what ----------
  const SEAT = { arnav: [0, 0.49, -0.46, 0], maya: [0.62, 0.49, -0.46, 0], leo: [-1.06, 0.49, 0.12, Math.PI / 2], noor: [1.06, 0.49, 0.12, -Math.PI / 2] }, TOP = 0.655;
  const local = (name, x, y, z) => { const [a, , c, yaw] = SEAT[name]; return add([a, y, c], turn(euler(yaw), [x, 0, z])); };
  // a hand that brings food to the mouth now and then, and rests by the plate the rest of the time
  const eat = (q, name, side, rest, k) => { const m = mouthOf(q) || local(name, 0, 1.1, 0.2), s = side === 'L' ? 1 : -1, fwd = turn(euler(SEAT[name][3]), [0, 0, 1]), sideways = turn(euler(SEAT[name][3]), [s, 0, 0]); const to = add(lerp(rest, add(add(add(m, fwd, 0.055), sideways, 0.05), UP, -0.045), k), UP, Math.sin(k * Math.PI) * 0.03); return { to, point: norm(lerp(add(mul(fwd, 0.9), sideways, -0.4), add(mul(sideways, -0.9), UP, 0.5), k)), palm: norm(lerp([0, -1, 0], mul(fwd, -1), k)), curl: 0.55, elbow: [s * 0.8, -0.35, 0.1] }; };

  // after: the lunch at the end of the story. st.good: the same table with Classmate around, 1, or without it, 0
  const lunch = (st, after) => {
    const { t, dt } = st, key = after ? 'next' : 'lunch', good = after ? 1 : st.good || 0, next = good > 0.5, things = [], glows = [], crew = [];
    const A = who(key, 'arnav'), M = who(key, 'maya'), L = who(key, 'leo'), N = who(key, 'noor'), step = next ? 5 : 0, calm = next ? 1 : 0, rush = 1 - calm;
    // friends: always busy with their own lunch and each other, and now and then one of them checks on him
    const told = st.tell ? 1 : 0, gasp = st.ask ? 1 : 0, notice = next ? 0 : Math.max(told, gasp, ease(0.3, 0.8, swing(t / 9, 1))), joke = next ? 1 : ease(0.35, 0.7, swing(t / 7.3, 2));
    const lb = bite(t / 5.2 + 0.3), nb = bite(t / 6.4 + 0.1), mb = bite(t / 7.1 + 0.55), aEye = [0, 1.28, -0.34], mEye = [0.62, 1.28, -0.34], lEye = [-0.94, 1.28, 0.12], nEye = [0.94, 1.28, 0.12];
    const S = (name) => ({ root: SEAT[name].slice(0, 3), yaw: SEAT[name][3] });
    const laugh = next ? ease(0.25, 0.6, swing(t / 4.6)) : 0, shake = Math.sin(t * 17) * 0.012 * laugh;
    L.pose({ ...S('leo'), lean: 0.14 + shake, look: notice > 0.6 ? aEye : joke > 0.5 ? nEye : [-0.55, 0.72, 0.12], face: { smile: 0.5 + laugh * 0.5, open: lb > 0.75 ? 0.5 : laugh * 0.6 + chat(t, 1) * joke * 0.5 * (1 - lb), brow: notice * 0.6 }, handR: eat(L, 'leo', 'R', local('leo', -0.13, TOP + 0.07, 0.36), lb), handL: { to: add(local('leo', 0.20, TOP + 0.05, 0.34), [0, Math.max(0, drift(t * 1.6, 4)) * 0.16 * joke, 0]), point: turn(euler(SEAT.leo[3]), [-0.45, 0.1, 0.9]), palm: [0, -1, 0], curl: 0.3 } }, t, dt);
    N.pose({ ...S('noor'), lean: 0.12 - shake, look: notice > 0.75 ? aEye : joke > 0.4 ? (swing(t / 5) > 0.5 ? mEye : lEye) : [0.62, 0.72, 0.12], face: { smile: 0.75 + laugh * 0.25, open: laugh * 0.7 + chat(t, 5) * 0.55 * (1 - nb), brow: 0.2 + joke * 0.5 }, handL: { to: add(local('noor', 0.19, TOP + 0.10, 0.38), [drift(t * 1.3, 6) * 0.05, Math.max(0, drift(t * 1.9, 3)) * 0.22, drift(t * 1.5, 2) * 0.05]), point: turn(euler(SEAT.noor[3]), [-0.3, 0.6, 0.7]), palm: turn(euler(SEAT.noor[3]), [-0.6, 0.5, -0.3]), curl: 0.25 }, handR: eat(N, 'noor', 'R', local('noor', -0.15, TOP + 0.07, 0.37), nb) }, t, dt);
    const wave = 0;
    M.pose({ ...S('maya'), lean: 0.12 + shake, tilt: wave * -0.10, look: told || gasp ? aEye : notice > 0.45 ? [0, 0.75, 0.0] : joke > 0.5 ? nEye : [0.62, 0.7, 0.0], face: { smile: 0.8 + laugh * 0.2, open: laugh * 0.8 + (told ? chat(t, 2) * 0.8 : mb > 0.75 ? 0.5 : 0), worry: step ? 0 : notice * 0.5, brow: notice * 0.4 }, handL: eat(M, 'maya', 'L', local('maya', 0.14, TOP + 0.07, 0.34), mb), handR: wave > 0.02 ? { to: lerp(local('maya', -0.16, TOP + 0.05, 0.33), local('maya', -0.24, 1.06 + Math.sin(t * 9) * 0.02, 0.26), wave), point: norm([-0.55 + Math.sin(t * 9) * 0.25, 0.9, 0.3]), palm: [-0.5, 0.1, 0.9], curl: 0.1 } : { to: local('maya', -0.16, TOP + 0.05, 0.33), point: [0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 } }, t, dt);
    // him: scribbling in a hurry, checking the clock, then the five things turn up
    const spot = [-0.5, 1.1, 0.2], clock = ease(0.62, 0.72, fract(t / 4.5)) * (1 - ease(0.84, 0.92, fract(t / 4.5))) * (step || gasp ? 0 : 1);
    const line = fract(t * 0.55), write = [0.00 + line * 0.14 + Math.sin(t * 31) * 0.014, TOP + 0.040 + Math.max(0, line - 0.9) * 0.25, -0.03 - fract(t * 0.11) * 0.06 + Math.cos(t * 27) * 0.012], ab = next ? bite(t / 5.9 + (after ? 0.72 : 0)) : calm > 0.9 ? bite(t / 6.2 + 0.2) : 0;
    const gaze = clock > 0.5 ? CLOCK : next ? (!after && swing(t / 7.5) > 0.35 ? KNOWN : laugh > 0.4 || swing(t / 6) > 0.5 ? mEye : lEye) : gasp && !told ? [0, 1.3, 2.4] : gasp ? mEye : [0, 0.66, -0.02];
    const reachOut = 0;
    A.pose({ ...S('arnav'), lean: mix(0.30, 0.12, step || gasp ? 1 : 0) - clock * 0.1 + shake, tilt: 0, look: gaze, quick: rush > 0.5 && !step ? 9 : 5.5, shrug: rush * (step ? 0 : 1), face: { smile: next ? 0.9 : gasp ? -0.5 : -0.35, worry: step ? 0 : 1, brow: gasp ? 0.9 : 0, open: next ? Math.max(laugh * 0.8, ab > 0.75 ? 0.6 : 0) : ab > 0.75 ? 0.6  : gasp && !told ? 0.15 + chat(t, 4) * 0.6 : 0, blush: 0.35 + calm * 0.25 },
      handR: next || calm > 0.9 ? { to: local('arnav', -0.15, TOP + 0.05, 0.33), point: [0.35, 0, 0.9], palm: [0, -1, 0], curl: 0.25 } : reachOut > 0.02 ? { to: lerp(local('arnav', -0.17, TOP + 0.08, 0.30), add(spot, [0.14, -0.10, -0.03]), reachOut), point: norm([-0.8, 0.35, 0.5]), palm: [0.1, -0.5, 0.8], curl: 0.95, index: 0.02 } : gasp ? { to: local('arnav', -0.19, TOP + 0.24, 0.34), point: [0.2, 0.9, 0.3], palm: [0.5, 0, -0.8], curl: 0.75, index: 0.4 } : { to: write, point: norm([0.42, -0.42, 0.8]), palm: norm([0.62, -0.72, -0.05]), curl: 0.85, index: 0.55, elbow: [-0.85, -0.3, -0.2] },
      handL: next || calm > 0.9 ? eat(A, 'arnav', 'L', local('arnav', 0.20, TOP + 0.075, 0.33), ab) : { to: [0.175, TOP + 0.035, -0.085], point: norm([-0.5, -0.05, 0.85]), palm: [0, -1, 0], curl: 0.12, elbow: [0.85, -0.3, -0.2] } }, t, dt);
    crew.push(A, M, L, N);
    // the table: everyone else's lunch is half eaten, his has not been touched
    const held = (q, K, k, s) => { const g = q.grip(K, 0.05, 0.0, 0.055); return sandwich(g, euler(SEAT[q.mesh][3] + 0.4, k * -1.1), s); };
    const TX = mix(-0.33, 0, good), TZ = mix(0.17, 0.27, good); things.push(tray([TX, TOP + 0.004, TZ], 0.02), tray(local('maya', 0, TOP + 0.004, 0.66), 0.03), tray(local('leo', 0, TOP + 0.004, 0.35), Math.PI / 2), tray(local('noor', 0, TOP + 0.004, 0.43), -Math.PI / 2));
    things.push(...held(L, 'R', lb, 0.5), ...held(N, 'R', nb, 0.5), ...apple(local('leo', 0.12, TOP + 0.075, 0.38)), ...carton(local('noor', 0.15, TOP + 0.012, 0.47), 0.4), ...carton(local('leo', -0.14, TOP + 0.012, 0.42), 1.2), ...carton(local('maya', 0.13, TOP + 0.012, 0.72), 0.3), ...sandwich(local('maya', -0.05, TOP + 0.012, 0.66), euler(0.5), 0.5), ...carton([TX + 0.15, TOP + 0.012, TZ - 0.08], -0.3, 0.9));
    things.push(...apple(M.grip('L', 0.055, 0, 0.065), 0.95), ...apple([TX + 0.05, TOP + 0.075, TZ + 0.07]));
    things.push(...(ab > 0 || next || calm > 0.9 ? held(A, 'L', ab, 0.52) : sandwich([TX - 0.10, TOP + 0.012, TZ], euler(0.25), 0.52)));
    if (good < 0.97) things.push(page(undefined, [0.07, TOP + 0.006, -0.02], both(spin(UP, -0.08), TO_HIM), 0.30 * ease(0.97, 0.45, good), 'rush', [0.02, 0.0, 0.4]));
    if (!next) things.push(...pencil(A));
    things.push(thing('pack', [-0.50, 0.02, -0.62], euler(0.5), 1.05, { col: C.blue, rough: 0.8 }), thing('strap', [-0.50, 0.02, -0.62], euler(0.5), 1.05, { col: C.ink }));
    return { things, glows, crew, A };
  };
  const SUN = { key: norm([0.78, 0.62, 0.42]), keyCol: [1.5, 1.28, 1.0], sky: [0.46, 0.48, 0.5], ground: [0.34, 0.3, 0.24], rim: [0.2, 0.18, 0.15], mid: [0, 0.75, 0], reach: 1.75 };
  const MORNING = { key: norm([-0.74, 0.6, 0.48]), keyCol: [1.5, 1.28, 1.0], sky: [0.46, 0.48, 0.5], ground: [0.36, 0.3, 0.24], rim: [0.25, 0.22, 0.18], mid: [0.2, 0.9, 0.3], reach: 2.3 }, NOON = { low: [1.16, 1.08, 0.95], high: [1.16, 1.08, 0.95] };
  const LAMP = { key: norm([-0.5, 0.7, 0.5]), keyCol: [1.0, 0.68, 0.42], sky: [0.34, 0.27, 0.30], ground: [0.34, 0.22, 0.15], rim: [0.3, 0.2, 0.24], mid: [0.2, 0.9, 0], reach: 1.9 };
  const VALLEY = { key: norm([-0.62, 0.55, 0.5]), keyCol: [1.18, 0.78, 0.50], sky: [0.33, 0.31, 0.47], ground: [0.38, 0.26, 0.24], rim: [0.3, 0.18, 0.16], mid: [0.4, 0.6, 0], reach: 3.2, fog: [0.62, 0.38, 0.44], fogAt: [9, 0.030, 0.85, 0] };
  const EVENING = { key: norm([-0.2, 0.75, 0.62]), keyCol: [0.85, 0.62, 0.42], sky: [0.38, 0.30, 0.26], ground: [0.34, 0.24, 0.17], rim: [0.45, 0.30, 0.2], mid: [0, 1.5, -0.4], reach: 2.5, noShadow: false };
  const KNOWN = [-0.10, 1.765, 0.2], CLOCK = [1.55, 2.95, -6.925], CLOCK_R = 0.60;
  const clockFace = (hour, minute, show) => [[0.30, 0.052, hour / 12 + minute / 720], [0.47, 0.034, minute / 60]].map(([l, w, a], i) => { const Q = spin([0, 0, 1], -a * TAU); return thing('hand', add(CLOCK, add(turn(Q, [0, l * 0.42, 0]), [0, 0, 0.014 + i * 0.012])), Q, [w / 0.05 * show, l * show, 0.4], { col: C.ink }); }).concat(thing('disc', add(CLOCK, [0, 0, 0.034]), ID, 0.036 * show, { col: C.ember }));
  // ---------- the app's own screens, as real panels ----------
  // 1000 pixels of drawing are one unit wide in the scene
  const U = (name) => ({ ui: ui[name] });
  const PANES = { tasks: [0.76, 0.8, 0.05], r1: [0.68, 0.15, 0.03], added: [0.68, 0.15, 0.04], learn: [1.04, 1, 0.06], v1: [0.76, 0.126, 0.062], doc: [0.78, 0.62, 0.04], quiz: [1.1, 0.4, 0.06], A: [0.53, 0.128, 0.032], why: [1.14, 0.15, 0.05], day: [0.3, 0.33, 0.03], w1: [0.48, 0.16, 0.05], l: [0.66, 0.12, 0.06], before: [0.6, 0.56, 0.05], known: [1.04, 0.33, 0.05], stone: [0.78, 0.34, 0.06] };
  for (const [k, [w, h, r]] of Object.entries(PANES)) { R.shape('pane-' + k, pane(w, h, r, k === 'stone' ? 0.78 : 0.045)); R.shape('tile-' + k, tile(w, h, r)); }
  R.shape('pane-box', pane(1, 1, 0.02, 1));
  const shade = (o) => ({ rough: 0.62, glow: o.glow ?? 0.16, noShadow: true });
  // a panel with its drawing on the front; anything in "on" sits just above it
  const panel = (m, kind, name, o = {}) => [thing('pane-' + kind, [0, 0, 0], ID, 1, { in: m, col: o.col || C.cream, rough: 0.5, glow: o.back ?? 0.05, noShadow: o.noShadow }), thing('tile-' + kind, [0, 0, 0.0235], ID, 1, { in: m, art: U(name), ...shade(o) })];
  const bit = (m, name, w, h, x, y, z = 0.03, s = 1, o = {}) => thing('flat', [x, y, z], ID, [w * s, h * s, 1], { in: m, art: U(name), ...shade(o) });
  const speak = (m, pos, s, name, side = 1) => { const b = within(m, place(pos, ID, s)); return [thing('bubble', [0, 0, 0], ID, [side * 1.18, 0.98, 1], { in: b, col: C.cream, rough: 0.6, glow: 0.12 }), thing('flat', [0, 0, 0.1095], ID, [0.80, 0.297, 1], { in: b, art: U(name), rough: 0.6, glow: 0.12, noShadow: true })]; };
  const cloud = (list, at_, size, col, alpha) => { for (let i = 0; i < 5; i++) list.push({ at: add(at_, [(i - 2) * size * 0.42, Math.sin(i * 2.3) * size * 0.10 + (i === 2 ? size * 0.12 : 0), i * 0.02]), size: [size * (0.62 - Math.abs(i - 2) * 0.10), size * (0.34 - Math.abs(i - 2) * 0.05)], col, alpha, kind: 1 }); };
  const beam = (list, at_, dir, w, l, col, alpha) => { const d = norm(dir); list.push({ at: add(at_, d, -l), size: [w, l], R: [[0, 0, 1], d], col, alpha, kind: 3 }); };
  // quick things that run on the clock once you have arrived: from a to b seconds
  const run = (a, b, x) => ease(a, b, x);
  const confetti = (list, from, k, t, n = 26, spread = 1) => { if (k <= 0 || k >= 3.2) return; for (let i = 0; i < n; i++) { const a = i * 2.4, v = 0.9 + fract(i * 0.37) * 1.1, p = add(from, [Math.cos(a) * v * spread * out(k * 0.9), 1.5 * v * k - 1.15 * k * k + 0.1, Math.sin(a) * 0.5 * v * out(k)]); list.push(thing('flat', p, euler(t * 3 + i, t * 2.3 + i * 2, i), [0.055, 0.08, 1], { col: [C.ember, C.gold, C.green, C.sky, C.pink][i % 5], two: true, rough: 0.8, noShadow: true, glow: 0.15 })); } };
  const bag = (q, col) => { const c = q.P[at.chest], r = q.R[at.chest]; return [thing('pack', add(c, turn(r, [0, -0.235, -0.165])), both(r, euler(Math.PI)), 0.92, { col, rough: 0.8 })]; };

  const worlds = {
    // 12:20. Everyone is eating. He is doing homework he forgot about.
    lunch(st) {
      const { u, t, tall } = st, a = st.age[1], ask = run(0.5, 0.9, a) * (1 - ease(0.55, 0.62, u)), tell = run(2.3, 2.7, a) * (1 - ease(0.55, 0.62, u)), l = lunch({ ...st, ask: a > 0.3 && a < 4.4 && u < 0.6 ? 1 : 0, tell: a > 2.1 && a < 4.4 && u < 0.6 ? 1 : 0, good: 1 - ease(0.07, 0.22, u) }, false), leave = ease(0.5, 0.9, u);
      if (ask > 0.01) l.things.push(...speak(undefined, add(tall ? [-0.34, 1.72, 0.1] : [-0.60, 1.72, 0.0], [0, Math.sin(t * 1.3) * 0.012, 0]), 0.60 * Math.max(0.01, pop(ask * 0.9) * ask), 'due', -1));
      if (tell > 0.01) l.things.push(...speak(undefined, add(tall ? [0.50, 1.98, -0.15] : [0.44, 1.80, -0.1], [0, Math.sin(t * 1.3 + 1) * 0.012, 0]), 0.60 * Math.max(0.01, pop(tell * 0.9) * tell), 'mon', 1));
      // the first thing you see: it already has his homework. Scroll and it's gone, and so is his lunch
      const here = 1 - ease(0.03, 0.15, u); if (here > 0.01) { const k = pop(t * 0.9 - 0.5, 0.45), P = add(KNOWN, [0, Math.sin(t * 1.1) * 0.014 + (1 - here) * 0.5, 0]); if (k > 0.01) { l.things.push(...panel(place(P, euler(Math.sin(t * 0.55) * 0.05 - st.pointer[0] * 0.12, 0.02 + st.pointer[1] * 0.06), (tall ? 1.16 : 1.34) * k * here), 'known', 'known', { glow: 0.22 })); l.glows.push({ at: add(P, [0, 0, -0.25]), size: [1.5, 0.8], col: [1, 0.72, 0.42], alpha: 0.30 * clamp(k) * here }); } }
      // the clock spins back as we fly at it
      const wind = ease(0.56, 0.97, u), show = 1 - ease(0.88, 0.96, u); l.things.push(...clockFace(12 + 21 / 60 - wind * 20, 21 - wind * 1200, show));
      for (const z of [-5.6, -3.5, -1.5]) beam(l.glows, [4.2, 2.9, z], [-0.78, -0.62, -0.42], 0.75, 2.4, [1, 0.86, 0.6], 0.13 * (1 - leave * 0.4));
      const s = st.aside, keys = tall
        ? [[0, [0.05, 1.62, 4.5], [0.0, 1.0, -0.3], s, 0.88], [0.42, [-0.42, 1.44, 3.5], [0.06, 1.12, -0.5], s, 0.84], [0.56, [-0.3, 1.5, 3.3], [0.2, 1.3, -1], s, 0.84], [0.76, [0.9, 2.4, -0.6], [1.4, 2.8, -6], 0, 0.8], [0.93, add(CLOCK, [0, 0, 1.3]), add(CLOCK, [0, 0, -2]), 0, 0.72], [1, CLOCK, add(CLOCK, [0, 0, -2]), 0, 0.72]]
        : [[0, [-0.10, 1.80, 3.42], [0.0, 1.30, -0.4], s, 0.66], [0.42, [-1.02, 1.32, 2.80], [-0.30, 1.25, -0.55], s, 0.66], [0.56, [-0.45, 1.42, 2.3], [0.3, 1.40, -1.2], s, 0.68], [0.76, [0.8, 2.3, -0.9], [1.4, 2.8, -6], 0.1, 0.72], [0.93, add(CLOCK, [0, 0, 1.3]), add(CLOCK, [0, 0, -2]), 0, 0.72], [1, CLOCK, add(CLOCK, [0, 0, -2]), 0, 0.72]];
      return { scene: { light: SUN, back: NOON, sets: [{ name: 'lunch' }], people: l.crew, things: l.things, glows: l.glows, dust: { box: [7, 3, 8], mid: [0, 1.5, -2], t, col: [1, 0.9, 0.7], alpha: 0.3, n: 260, px: 6 } }, keys,
        door: { shape: 'coin', pos: CLOCK, R: ID, s: CLOCK_R, from: 0.5, cover: [thing('coin', CLOCK, ID, CLOCK_R, { art: art.clock, rough: 0.8, alpha: 1 - ease(0.72, 0.90, u) })] } };
    },

    // the clock runs backwards and he falls back through the day
    rewind(st) {
      const { u, t, dt, tall } = st, A = who('rewind', 'arnav'), things = [], glows = [], LN = 38, a = st.age[0], back = t * 0.5;
      for (let i = 0; i < 13; i++) { const z = -i * 2.9 - 1.5, r = 2.35 + Math.sin(i * 1.7) * 0.25, turnBy = -(t * (0.20 + (i % 3) * 0.07) + u * 2.2) * (i % 2 ? 1 : 1.25) + i; for (let k = 0; k < 12; k++) { const q = (k / 12) * TAU + turnBy, big = k % 3 === 0; const clear = tall ? 1 : 1 - 0.97 * ease(0.35, 0.75, -Math.cos(q)) * ease(0.75, 0.45, Math.abs(Math.sin(q))) * ease(-9, -13, z); things.push(thing('hand', [Math.cos(q) * r, Math.sin(q) * r, z], spin([0, 0, 1], q - Math.PI / 2), [(big ? 2.0 : 1.1) * clear, (big ? 0.46 : 0.26) * clear, 3 * clear], { col: big ? C.gold : C.steel, rough: 0.4, glow: big ? 0.28 : 0.06, noShadow: true })); } }
      // everything from that lunch goes by, the wrong way
      const names = ['rush', 'old', 'sheet', 'done'];
      for (let i = 0; i < 46; i++) { const z = -fract(i / 46 + back * 0.035 + u * 0.35) * LN, q = i * 0.91 + t * 0.06, r = (1.35 + 0.55 * Math.sin(i * 2.3)) * (1 + 0.9 * ease(-20, -17, z) * ease(-10, -13, z)), near = ease(0, -1.4, z) * ease(-LN, -LN + 5, z), p = [Math.cos(q) * r * (tall ? 0.8 : 1.2), Math.sin(q) * r, z], s = (0.34 + 0.16 * Math.sin(i * 5.1)) * near, Q = euler(t * 0.5 + i, t * 0.4 + i * 2, i); if (s < 0.02) continue;
        if (i % 9 === 4) things.push(...apple(p, 2.2 * near, Q)); else if (i % 9 === 7) things.push(...carton(p, t * 0.4 + i, 1.9 * near)); else things.push(page(undefined, p, Q, s, names[i % 4], [0.16 * Math.sin(t + i), 0.1, t + i], { glow: 0.02 })); }
      for (let i = 0; i < 9; i++) { const z = -fract(i / 9 + t * 0.012 + u * 0.35) * LN, q = i * 2.4 + 0.6, r = 2.5 + 0.5 * Math.sin(i * 1.9), sc = (0.62 + 0.35 * fract(i * 0.37)) * ease(0, -2, z) * ease(-LN, -LN + 6, z); if (sc < 0.03) continue; const m = place([Math.cos(q) * r * (tall ? 0.8 : 1.35), Math.sin(q) * r, z], euler(Math.sin(t * 0.3 + i) * 0.5 - Math.cos(q) * 0.35, Math.sin(t * 0.25 + i * 2) * 0.3), sc); things.push(thing('disc', [0, 0, -0.06], ID, [1.10, 1.10, 1], { in: m, col: [C.ink, C.ember, C.blue, C.green][i % 4], rough: 0.4, noShadow: true }), thing('coin', [0, 0, 0.13], ID, 1, { in: m, art: art.clock, rough: 0.8, glow: 0.12, noShadow: true })); [[0.5, 0.09, t * 0.5 + i], [0.8, 0.055, t * 6 + i * 2]].forEach(([l, w, a_], k) => { const Q = spin([0, 0, 1], a_ + u * 20 * (k ? 1 : 0.1)); things.push(thing('hand', turn(Q, [0, l * 0.42, 0.16 + k * 0.03]), Q, [w / 0.05, l, 0.6], { in: m, col: C.ink, noShadow: true })); }); }
      const X = tall ? 0.1 : 0.62, go = ease(0.66, 1, u), c = [X + Math.sin(t * 0.5) * 0.08 + go * 1.4, (tall ? -0.42 : -0.12) + Math.sin(t * 0.63) * 0.07 + go * 0.4, -13 - 2.9], body = both(euler(-0.35 + Math.sin(t * 0.4) * 0.12, -0.2 + Math.sin(t * 0.33) * 0.1), euler(0, 0, 0.5 - ease(0, 0.5, u) * 0.3 + Math.sin(t * 0.3) * 0.14)), W = (v) => add(c, turn(body, v));
      const dayAt = [X + (tall ? 0.42 : 0.70), 0.46 + Math.sin(t * 0.8) * 0.03, -16.6], flipIt = run(0.7, 1.5, a), m = place(dayAt, euler(-0.25 + flipIt * TAU, 0, Math.sin(t * 0.7) * 0.04), 1.9);
      things.push(...panel(m, 'day', flipIt < 0.5 ? 'wed' : 'tue', { glow: 0.3 })); glows.push({ at: add(dayAt, [0, 0, -0.2]), size: 1.1, col: [1, 0.7, 0.4], alpha: 0.3 });
      A.pose({ root: c, turn: body, lean: 0.1, twist: Math.sin(t * 0.8) * 0.1, look: a > 0.5 ? dayAt : [0, 0, -10], face: { smile: a > 1.4 ? 0.8 : -0.1, open: a > 0.5 && a < 1.8 ? 0.7 : 0.15, brow: 0.9, worry: a > 1.2 ? 0 : 0.5 }, handR: { to: W([-0.42, 0.42 + Math.sin(t * 0.9) * 0.07, 0.1]), curl: 0.2, elbow: [-0.8, -0.5, -0.2] }, handL: { to: W([0.40, 0.52 + Math.cos(t * 0.8) * 0.07, 0.14]), curl: 0.2, elbow: [0.8, -0.5, -0.2] }, footL: { to: W([0.16, -0.48, -0.14 + Math.sin(t * 0.7) * 0.06]), tip: 0.5, knee: [0.2, 0.1, 1] }, footR: { to: W([-0.14, -0.58, 0.04]), tip: 0.4, knee: [-0.15, 0.1, 1] } }, t, dt);
      const end = [0, 0, -36], keys = [[0, [0, 0, 0], [0, 0, -2], 0, 0.72], [0.25, [0, 0.1, -6.5], [0, 0, -12], st.aside * 0.5, 0.86], [0.5, [0.1, 0.05, -12.4], [0.16, 0, -18], st.aside, tall ? 0.86 : 0.74], [0.62, [0, 0.03, -13.6], [0, 0, -20], st.aside * 0.9, 0.78], [0.85, [0, 0, -27], [0, 0, -40], 0, 0.9], [1, end, [0, 0, -40], 0, 0.72]];
      glows.push({ at: add(end, [0, 0, -0.5]), size: 7, col: [1, 0.72, 0.42], alpha: 0.55 }, { at: [X, 0.1, -17.5], size: 2.8, col: [0.5, 0.45, 1], alpha: 0.2 });
      return { entry: { pos: [0, 0, 0], k: 1.4 }, scene: { light: { key: norm([-0.45, 0.6, 0.75]), keyCol: [1.35, 1.1, 0.9], sky: [0.24, 0.24, 0.46], ground: [0.34, 0.18, 0.14], rim: [0.8, 0.46, 0.3], noShadow: true, fog: [0.055, 0.035, 0.075], fogAt: [5, 0.05, 1, 0] }, back: { low: [0.05, 0.03, 0.07], high: [0.04, 0.035, 0.1] }, people: [A], things, glows, dust: { box: [6, 5, 30], mid: [0, 0, -16], t: -t * 3, col: [1, 0.8, 0.6], alpha: 0.9, n: 600, px: 8, rise: 0 } }, keys,
        door: { shape: 'coin', pos: end, R: ID, s: 1.5, from: 0.30, cover: [thing('coin', end, ID, 1.5, { col: [1, 0.78, 0.5], glow: 1.6, rough: 1, alpha: 1 - ease(0.86, 0.95, u) })] } };
    },

    // 2:10 the day before. The bell goes, he is already talking to Leo. Classmate has written it down.
    class(st) {
      const { u, t, dt, tall } = st, A = who('class', 'arnav'), L = who('class', 'leo'), M = who('class', 'maya'), N = who('class', 'noor'), things = [], glows = [], a = st.age[0];
      const X = tall ? -0.10 : -0.56, LX = tall ? -0.72 : -1.30, out_ = run(5.2, 7.2, a), talk = swing(t / 5.3), ax = X;
      A.pose({ root: [ax, 0.70 + Math.abs(Math.sin(t * 1.4)) * 0.004, 0.55], yaw: -0.75, look: [LX, 1.24, 0.6], lean: 0.03, face: { smile: 0.95, open: chat(t, 4) * (talk > 0.5 ? 0.9 : 0), brow: talk * 0.4 }, handR: { to: [ax - 0.12, 1.02 + drift(t, 2) * 0.01, 0.74], point: norm([0.5, 0.8, 0.1]), palm: [0.2, 0, -1], curl: 0.9 }, handL: { to: talk > 0.5 ? [ax - 0.02 + drift(t * 1.6, 2) * 0.08, 1.02 + drift(t * 1.9, 5) * 0.08, 0.96] : [ax + 0.16, 0.66, 0.62], point: talk > 0.5 ? norm([-0.5, 0.7, 0.4]) : [0, -1, 0.1], palm: talk > 0.5 ? [-0.3, 0.3, 0.8] : undefined, curl: 0.25 } }, t, dt);
      L.pose({ root: [LX, 0.70, 0.62], yaw: 1.0, look: [ax, 1.26, 0.55], face: { smile: 0.85, open: talk > 0.5 ? (swing(t / 2.1) > 0.8 ? 0.6 : 0) : chat(t, 8) * 0.8 }, handR: { to: [LX + 0.16, 1.0 + drift(t * 1.4, 6) * 0.05, 0.92], point: norm([0.5, 0.6, 0.5]), palm: [0.2, 0.3, 0.8], curl: 0.3 }, handL: { to: [LX + 0.1, 0.66, 0.5], curl: 0.5 } }, t, dt);
      // two more pack up and leave by the door, once
      const walk = t * 3.1, step = (x, z, yaw, s, up) => { const ph = walk + s * 2, b = Math.sin(ph) * up, fwd = turn(euler(yaw), [0, 0, 1]), side = turn(euler(yaw), [1, 0, 0]), foot = (k) => { const p = ph + (k > 0 ? 0 : Math.PI); return { to: add(add([x, 0.075 + Math.max(0, Math.sin(p)) * 0.07 * up, z], side, k * 0.085), fwd, Math.cos(p) * 0.15 * up), tip: -Math.sin(p) * 0.25 * up }; }; return { root: [x, 0.695 + Math.abs(b) * 0.012, z], yaw, footL: foot(1), footR: foot(-1), twist: b * 0.08, arms: b }; };
      const go = Math.max(clamp(a / 7), ease(0.53, 0.66, u)), on = go > 0 && go < 1 ? 1 : 0, mw = step(mix(1.6, 2.85, go), mix(-0.75, -3.6, go), 2.75, 1, on), nw = step(mix(1.1, 2.70, go), mix(-0.35, -3.2, go), 2.65, 3, on), arms = (w) => ({ handL: { to: add(w.root, turn(euler(w.yaw), [0.20, 0.02, 0.06 - w.arms * 0.10])), curl: 0.5 }, handR: { to: add(w.root, turn(euler(w.yaw), [-0.20, 0.02, 0.06 + w.arms * 0.10])), curl: 0.5 } });
      M.pose({ ...mw, ...arms(mw), look: [nw.root[0], 1.25, nw.root[2]], face: { smile: 0.8, open: chat(t, 3) * 0.5 } }, t, dt); N.pose({ ...nw, ...arms(nw), look: [mw.root[0], 1.25, mw.root[2]], face: { smile: 0.6 } }, t, dt);
      things.push(...bag(A, C.blue), ...bag(L, C.ember), ...bag(M, C.green), ...bag(N, C.gold));
      things.push(thing('flat', [-0.35, 1.725, -2.452], ID, [3.04, 1.325, 1], { art: art.board, rough: 0.6, noShadow: true }));
      // his list fills in by itself: each row leaves the place it was set and lands
      const big = tall ? 1.10 : 1.44, P = add(tall ? [0.02, 1.92, 1.0] : [0.47, 1.35, 2.0], [0, Math.sin(t * 1.1) * 0.012, 0]), come = pop(a * 1.1 - 0.15, 0.4), m = place(add(P, [0, (1 - clamp(come)) * -0.7, 0]), euler(tall ? 0 : -0.10 + Math.sin(t * 0.6) * 0.03, -0.02), big * Math.max(0.01, clamp(come * 1.2)));
      if (come > 0.01) { things.push(...panel(m, 'tasks', 'tasks')); glows.push({ at: add(P, [0, 0, -0.2]), size: big * 0.95, col: [1, 0.76, 0.45], alpha: 0.28 * clamp(come) }); }
      const from = [[-1.15, 1.32, -2.3], [-2.6, 1.0, -1.7], [0.9, 2.1, -2.3]];
      for (let i = 0; i < 3; i++) { const k = run(1.3 + i * 1.25, 2.5 + i * 1.25, a), y = 0.105 - i * 0.166; if (k <= 0) continue; const land = [0, y, 0.05], w = [m[0] * land[0] + m[4] * land[1] + m[8] * land[2] + m[12], m[1] * land[0] + m[5] * land[1] + m[9] * land[2] + m[13], m[2] * land[0] + m[6] * land[1] + m[10] * land[2] + m[14]];
        if (k < 1) { const p = add(lerp(from[i], w, k), [0, Math.sin(k * Math.PI) * 0.5, Math.sin(k * Math.PI) * 0.7]); things.push(...panel(place(p, euler(mix(0, -0.16, k) + Math.sin(k * Math.PI) * 0.5, Math.sin(k * TAU) * 0.2), mix(0.5, big, k)), 'r1', 'r' + (i + 1))); for (let q = 1; q < 9; q++) { const kk = clamp(k - q * 0.022), pp = add(lerp(from[i], w, kk), [0, Math.sin(kk * Math.PI) * 0.5, Math.sin(kk * Math.PI) * 0.7 - 0.05]); glows.push({ at: pp, size: 0.16 * (1 - q / 9), col: [1, 0.55, 0.25], alpha: 0.5 * Math.sin(k * Math.PI) }); } }
        else { const ring = clamp((a - 2.5 - i * 1.25) * 1.4); things.push(...panel(mult(m, place(land)), 'r1', 'r' + (i + 1))); if (ring > 0 && ring < 1) glows.push({ at: add(w, [0, 0, 0.06]), size: [0.5 * big * (1 + ring * 0.25), 0.16 * big * (1 + ring)], col: [1, 0.5, 0.25], alpha: (1 - ring) * 0.5 }); } }
      for (const z of [-1.1, 1.0]) beam(glows, [-3.5, 2.6, z], [0.74, -0.6, -0.1], 0.8, 2.2, [1, 0.86, 0.6], 0.14);
      const D = [2.75, 1.08, -2.43], s = st.aside, keys = tall ? [[0, [0.1, 1.62, 4.4], [0.1, 1.6, 0], 0, 0.72], [0.28, [-0.2, 1.5, 4.4], [-0.1, 1.45, 0], s, 0.86], [0.5, [-0.06, 1.5, 4.3], [-0.05, 1.45, 0.3], s, 0.86], [0.62, [0.0, 1.45, 3.7], [0.1, 1.15, 0], s, 0.84], [0.84, [2.3, 1.35, 0.2], [2.7, 1.2, -2.5], 0, 0.76], [1, D, add(D, [0, 0, -2]), 0, 0.72]]
        : [[0, [0.1, 1.62, 4.1], [0.1, 1.6, 0], 0, 0.72], [0.26, [-0.5, 1.68, 4.4], [0.02, 1.32, 0], s, 0.72], [0.5, [0.10, 1.48, 4.3], [0.05, 1.28, 0.1], s, 0.72], [0.62, [0.35, 1.5, 4.0], [0.4, 1.28, -0.2], s * 0.9, 0.72], [0.84, [2.3, 1.35, 0.1], [2.7, 1.2, -2.5], 0, 0.72], [1, D, add(D, [0, 0, -2]), 0, 0.72]];
      return { entry: { pos: [0.1, 1.62, tall ? 4.4 : 4.1], k: 1.0 }, scene: { light: MORNING, back: NOON, sets: [{ name: 'class' }], people: [A, L, M, N], things, glows, dust: { box: [6, 2.8, 5], mid: [0, 1.3, 0], t, col: [1, 0.9, 0.7], alpha: 0.28, n: 220, px: 6 } }, keys,
        door: { shape: 'flat', pos: D, R: ID, s: [0.94, 2.12, 1], from: 0.6, cover: [thing('flat', D, ID, [0.94, 2.12, 1], { col: [1, 0.93, 0.78], glow: 0.9, rough: 1, alpha: 1 - ease(0.66, 0.86, u) })] } };
    },

    // the rest of his day goes by in the sky: a game, dinner, the sun going down
    sky(st) {
      const { u, t, dt, tall } = st, A = who('sky', 'arnav'), things = [], glows = [], k = ease(0, 0.9, u);
      const isle = [[1.3, -0.35, -9], [-1.7, 0.2, -17.5]], kick = t * 2.6, by = Math.abs(Math.sin(kick)), g = add(isle[0], [0, Math.sin(t * 0.8) * 0.05, 0]), top = g[1] + 0.34, px = g[0] - 0.5;
      things.push(...block(place(g, euler(-0.25, 0.04), 1), 'bG', C.green, { size: [2.5, 2.0, 5], face: 1.7, aside: 0.25, glow: 0.12 }));
      const foot = (s, q) => ({ to: [px + s * 0.1 - s * 0.06 * q, top + 0.075 + q * 0.17, g[2] + 0.05 + q * 0.20], tip: -q * 0.5 }), side = Math.floor(kick / Math.PI) % 2, lift = Math.max(0, Math.cos(kick));
      A.pose({ root: [px, top + 0.70, g[2]], yaw: -0.2, floor: top, look: [px, top + 0.75 + by * 0.5, g[2] + 1.2], face: { smile: 1, open: 0, brow: 0.15 }, footL: foot(1, side ? 0 : lift), footR: foot(-1, side ? lift : 0), handL: { to: [px + 0.38, top + 0.86, g[2] + 0.12], point: [0.6, -0.4, 0.5], curl: 0.3 }, handR: { to: [px - 0.38, top + 0.86, g[2] + 0.12], point: [-0.6, -0.4, 0.5], curl: 0.3 } }, t, dt);
      things.push(...ball(undefined, [px + Math.sin(kick * 0.5) * 0.05, top + 0.30 + by * 0.62, g[2] + 0.34], 0.125, euler(t * 1.4, t * 2.3)));
      const d = add(isle[1], [0, Math.sin(t * 0.7 + 1) * 0.05, 0]); things.push(...block(place(d, euler(0.3, 0.02), 1), 'bD', C.gold, { size: [2.5, 2.0, 5], face: 1.7, aside: 0.25, glow: 0.12 }), ...apple(add(d, [-0.5, 0.44, 0.2]), 1.9), ...carton(add(d, [0.2, 0.35, 0]), 0.5, 2.1), thing('tray', add(d, [-0.2, 0.36, 0.1]), euler(0.3), 1.5, { col: C.blue, rough: 0.45 }));
      const warm = lerp([1, 0.66, 0.50], [0.36, 0.26, 0.52], k); for (let i = 0; i < 20; i++) { const z = -2 - i * 1.7, sd = i % 2 ? 1 : -1; cloud(glows, [sd * (2.6 + fract(i * 0.61) * 3.2) + Math.sin(t * 0.07 + i) * 0.3, -1.8 + fract(i * 0.37) * 3.9 * (i % 3 ? 0.35 : 1), z], 2.2 + fract(i * 0.77) * 2.2, lerp(warm, [1, 0.94, 0.9], 0.22 * fract(i * 0.43)), 0.50); }
      for (let i = 0; i < 16; i++) cloud(glows, [(fract(i * 0.618) - 0.5) * 22, -3.1 - fract(i * 0.37) * 0.5, -4 - i * 1.9], 6.5, lerp(warm, [0.6, 0.4, 0.6], 0.25), 0.62);
      // the street at dusk, and the one lit window we are heading for
      const H = [0.5, 0.55, -32], dark = lerp([0.10, 0.09, 0.17], [0.07, 0.07, 0.15], k), wall = (x, y, z, w, h, dd) => things.push(thing('pane-box', [x, y, z], ID, [w, h, dd], { col: dark, rough: 1, noShadow: true }));
      wall(H[0], H[1] - 1.44, H[2] - 0.61, 3.4, 1.84, 1.2); wall(H[0] - 1.24, H[1] + 0.14, H[2] - 0.61, 0.92, 1.34, 1.2); wall(H[0] + 1.24, H[1] + 0.14, H[2] - 0.61, 0.92, 1.34, 1.2); wall(H[0], H[1] + 1.06, H[2] - 0.61, 3.4, 0.52, 1.2);
      things.push(thing('pane-box', [H[0] - 0.92, H[1] + 1.74, H[2] - 0.5], euler(0, 0, 0.5), [2.3, 0.16, 1.5], { col: lerp([0.34, 0.13, 0.10], [0.22, 0.09, 0.12], k), rough: 1, noShadow: true }), thing('pane-box', [H[0] + 0.92, H[1] + 1.74, H[2] - 0.5], euler(0, 0, -0.5), [2.3, 0.16, 1.5], { col: lerp([0.34, 0.13, 0.10], [0.22, 0.09, 0.12], k), rough: 1, noShadow: true }));
      for (let i = 0; i < 7; i++) { const x = [-9, -6.2, -3.9, 4.4, 6.9, 9.4, 12][i], h = 2.4 + fract(i * 0.7) * 1.4; wall(x, -1.6 + h / 2, -36 - i % 3, 2.0, h, 1); things.push(thing('pane-box', [x - 0.5, -1.6 + h, -36 - i % 3], euler(0, 0, 0.55), [1.35, 0.14, 1.3], { col: dark, rough: 1, noShadow: true }), thing('pane-box', [x + 0.5, -1.6 + h, -36 - i % 3], euler(0, 0, -0.55), [1.35, 0.14, 1.3], { col: dark, rough: 1, noShadow: true }), thing('flat', [x - 0.35, -0.2 + fract(i * 0.4) * 0.5, -35.45 - i % 3], ID, [0.34, 0.42, 1], { col: [1, 0.72, 0.36], glow: 1.2, noShadow: true }), thing('flat', [x + 0.35, -0.2 + fract(i * 0.4) * 0.5, -35.45 - i % 3], ID, [0.34, 0.42, 1], { col: [1, 0.72, 0.36], glow: 1.2, noShadow: true })); }
      const WIN = [H[0], H[1] + 0.1, H[2]]; things.push(thing('frame', add(WIN, [0, 0, 0.02]), ID, [1.60, 1.02, 1], { col: C.cream, rough: 0.6, glow: 0.1, noShadow: true })); glows.push({ at: add(WIN, [0, 0, 0.3]), size: 3.2, col: [1, 0.62, 0.3], alpha: 0.5 * (1 - ease(0.9, 0.98, u)) });
      const low = lerp([0.98, 0.42, 0.20], [0.34, 0.12, 0.24], k), high = lerp([0.16, 0.17, 0.42], [0.02, 0.03, 0.12], k), sun = [0.25, mix(0.12, -0.10, k), -1], keys = [[0, [0, 0, 0], [0, 0, -2], 0, 0.72], [0.34, [0.1, 0.55, -4.6], [0.5, 0.25, -10], 0, 0.84], [0.62, [-0.15, 0.75, -13.2], [-0.5, 0.4, -20], 0, 0.84], [0.86, [0.45, 0.75, -26], [0.5, 0.65, -34], 0, 0.76], [1, WIN, add(WIN, [0, 0, -2]), 0, 0.72]];
      return { entry: { pos: [0, 0, 0], k: 2 }, scene: { light: { key: norm([0.35, 0.42, 0.55]), keyCol: lerp([1.6, 1.0, 0.62], [0.8, 0.5, 0.62], k), sky: lerp([0.5, 0.44, 0.52], [0.26, 0.24, 0.42], k), ground: lerp([0.5, 0.32, 0.26], [0.2, 0.12, 0.2], k), rim: [0.6, 0.34, 0.26], mid: [px, top + 0.5, g[2]], reach: 2.2, fog: lerp(low, high, 0.4), fogAt: [16, 0.018, 0.7, 0] }, back: { low, high, sun: [...sun, 90], sunCol: lerp([1.6, 0.8, 0.4], [0.9, 0.3, 0.2], k) }, people: [A], things, glows, dust: { box: [14, 8, 36], mid: [0, 1, -16], t, col: [1, 0.85, 0.7], alpha: 0.5, n: 300, px: 8, rise: 0.01 } }, keys,
        door: { shape: 'flat', pos: WIN, R: ID, s: [1.56, 1.28, 1], from: 0.3, cover: [thing('flat', WIN, ID, [1.56, 1.28, 1], { col: [1, 0.66, 0.34], glow: 0.9, rough: 1, alpha: 1 - ease(0.66, 0.86, u) })] } };
    },

    // 7:30. He says it out loud and his computer does it.
    desk(st) {
      const { u, t, dt, tall } = st, A = who('desk', 'arnav'), things = [], glows = [], a = st.age[0], T = 0.655, lap = [0.02, 0.645, 0.20], lid = add(lap, [0, 0.13, 0.10]);
      const say = [[0.5, 2.3], [3.1, 4.9], [5.7, 7.5]], saying = say.findIndex(([x, y]) => a > x && a < y), got = [run(1.6, 2.5, a), run(4.2, 5.1, a), run(6.8, 7.7, a)], lift = ease(0.66, 0.84, u), eyes = saying >= 0 ? lid : a > 6.8 ? [1, 1.9, 0.4] : a > 4.2 && a < 5.6 ? [0.95, 0.9, 0.5] : a > 1.6 && a < 3 ? [0.9, 1.6, 0.4] : [lid[0], lid[1], lid[2]];
      A.pose({ root: [0, 0.49, -0.46], yaw: 0, lean: 0.13, look: lift > 0.3 ? [-0.1, 1.2, 0.8] : eyes, face: { smile: 0.55 + 0.4 * clamp(got[0]), open: saying >= 0 ? 0.15 + chat(t, 2) * 0.9 : 0, brow: saying >= 0 ? 0.5 : 0.2 }, handL: saying >= 0 ? { to: [0.27, 0.98 + drift(t * 1.8, 3) * 0.05, -0.02], point: norm([-0.1, 0.8, 0.5]), palm: [-0.3, 0.4, 0.8], curl: 0.2 } : { to: [0.16, T + 0.05, 0.0], point: [-0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 }, handR: { to: [-0.17, T + 0.05, 0.0], point: [0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 } }, t, dt);
      things.push(thing('laptop', lap, euler(Math.PI), 1.15, { col: C.steel, rough: 0.35 })); glows.push({ at: add(lid, [0, 0.03, -0.16]), size: 0.62, col: [1, 0.86, 0.66], alpha: 0.28 });
      // what he asked for comes out of the computer and hangs in the room
      const spots = tall ? [[-0.42, 1.90, -0.1], [0.34, 1.62, 0.2], [0.50, 2.12, -0.3]] : [[1.03, 1.70, 0.35], [0.86, 1.13, 0.48], [1.50, 1.10, 0.40]], sizes = tall ? [0.86, 0.78, 0.95] : [1.22, 0.98, 0.90];
      const fly = (i) => { const k = got[i], p = add(lerp(lid, spots[i], k), [Math.sin(k * Math.PI) * -0.25, Math.sin(k * Math.PI) * 0.35 + Math.sin(t * 1.1 + i) * 0.014 * k, Math.sin(k * Math.PI) * 0.45]); return [place(p, euler((tall ? 0 : -0.22) + (1 - k) * 2.2 + Math.sin(t * 0.6 + i) * 0.03, (1 - k) * 0.6), sizes[i] * Math.max(0.02, k)), p, k]; };
      if (got[0] > 0) { const [m, p, k] = fly(0); things.push(...panel(m, 'doc', 'doc')); glows.push({ at: add(p, [0, 0, -0.2]), size: 0.9, col: [1, 0.8, 0.5], alpha: 0.2 * k }); }
      if (got[1] > 0) { const [m, p, k] = fly(1); things.push(...panel(m, 'added', 'added')); glows.push({ at: add(p, [0, 0, -0.1]), size: 0.6, col: [0.6, 1, 0.75], alpha: 0.16 * k }); }
      if (got[2] > 0) { const [m, p, k] = fly(2); things.push(thing('disc', [0, 0, -0.03], ID, [0.27, 0.27, 0.3], { in: m, col: C.cream, rough: 0.5 }), thing('coin', [0, 0, 0.005], ID, 0.215, { in: m, art: U('timer'), ...shade({}) })); const left = 60 - Math.floor(clamp((a - 7.7) / 20) * 60); for (let i = 0; i < 60; i++) { const q = -i / 60 * TAU + Math.PI / 2; things.push(thing('hand', [Math.cos(q) * 0.242, Math.sin(q) * 0.242, 0.006], spin([0, 0, 1], q - Math.PI / 2), [0.16, 0.030, 0.4], { in: m, col: i < left * clamp(k * 1.1) ? C.ember : C.steel, glow: i < left ? 0.35 : 0, noShadow: true })); } glows.push({ at: add(p, [0, 0, -0.15]), size: 0.8, col: [1, 0.5, 0.25], alpha: 0.32 * k }); }
      say.forEach(([x, y], i) => { const off = tall && i < 2 ? run(y + 0.25, y + 0.55, a) : 0, up = tall ? 0 : say.slice(i + 1).reduce((n, [b]) => n + run(b - 0.25, b + 0.15, a), 0), k = pop((a - x) * 2.2, 0.45) * (1 - off); if (k > 0.01 && a > x) { const q = tall ? [0.0, 1.50, 0.35] : [0.06, 1.66, 0.10]; things.push(...panel(place(add(q, [0, off * 0.3 + up * 0.155, -up * 0.02]), euler(0.05), (tall ? 0.92 : 1.0) * Math.max(0.01, k)), 'v1', 'v' + (i + 1), { col: [0.008, 0.009, 0.011], glow: 0.3, back: 0 })); glows.push({ at: add(q, [0, 0, -0.1]), size: 0.55, col: [1, 0.5, 0.3], alpha: 0.3 * clamp(k) }); } });
      // the worksheet comes up off the desk, and we go in
      const card = [tall ? 0 : 0.0, 1.22, 1.0], cs = 0.62, rest = [0.42, T + 0.004, 0.32], pg = add(lerp(rest, card, lift), [0, Math.sin(lift * Math.PI) * 0.2, 0]), lay = both(spin(UP, 0.15 * (1 - lift)), [[1, 0, 0], turn(spin([1, 0, 0], -(1 - lift) * Math.PI / 2), [0, 1, 0]), turn(spin([1, 0, 0], -(1 - lift) * Math.PI / 2), [0, 0, 1])]);
      if (u < 0.86) things.push(page(undefined, pg, lay, mix(0.27, cs, lift), 'sheet', undefined, { glow: 0.06 + 0.25 * lift, noShadow: lift > 0.2 }));
      const s = st.aside, keys = tall ? [[0, [0, 1.35, 3.6], [0, 1.35, 0], 0, 0.72], [0.24, [0.0, 1.5, 4.1], [0, 1.25, -0.3], s, 0.86], [0.45, [0.0, 1.5, 4.0], [0.0, 1.26, -0.3], s, 0.86], [0.64, [0, 1.45, 3.6], [0, 1.22, 0], s * 0.8, 0.84], [0.86, add(card, [0, 0, 0.9]), add(card, [0, 0, -2]), 0, 0.72], [1, card, add(card, [0, 0, -2]), 0, 0.72]]
        : [[0, [0, 1.35, 3.5], [0, 1.35, 0], 0, 0.72], [0.24, [0.05, 1.62, 3.1], [0.60, 1.30, -0.4], s * 0.9, 0.74], [0.45, [0.74, 1.46, 2.80], [0.70, 1.34, -0.3], s, 0.74], [0.64, [0.5, 1.45, 2.85], [0.35, 1.28, -0.2], s * 0.6, 0.72], [0.86, add(card, [0, 0, 0.8]), add(card, [0, 0, -2]), 0, 0.72], [1, card, add(card, [0, 0, -2]), 0, 0.72]];
      return { entry: { pos: [0, 1.35, tall ? 3.6 : 3.5], k: 1.2 }, scene: { light: LAMP, back: { low: [0.05, 0.05, 0.11], high: [0.03, 0.03, 0.08] }, sets: [{ name: 'desk', dark: 0.8 }], people: [A], things, glows, dust: { box: [4, 2.4, 3], mid: [0, 1.3, 0], t, col: [1, 0.8, 0.5], alpha: 0.35, n: 150, px: 6 } }, keys,
        door: { shape: 'page', pos: card, R: ID, s: cs, from: 0.85, cover: [thing('page', card, ID, cs, { art: art.sheet, glow: 0.31, rough: 0.85, two: true, alpha: 1 - ease(0.87, 0.95, u) })] } };
    },

    // 7:45, inside question 7. There's a gap between where he is and the answer. Classmate puts down one step at a
    // time. He makes the last jump himself.
    gap(st) {
      const { u, t, dt, tall } = st, A = who('gap', 'arnav'), things = [], glows = [], a = st.age[0] - 1.5, S = [[-0.48, 0.06], [0.72, 0.18]], wob = (i) => Math.sin(t * 1.2 + i * 2) * 0.012;
      const hops = [[2.7, 3.35, -1.62, 0, S[0][0], S[0][1]], [5.9, 6.55, S[0][0], S[0][1], S[1][0], S[1][1]], [9.1, 9.95, S[1][0], S[1][1], 2.72, 0.30]];
      let x = -1.62, y = 0, air = 0, h = 0; for (const [b, c, x0, y0, x1, y1] of hops) if (a >= b) { h = clamp((a - b) / (c - b)); const e = h * h * (3 - 2 * h); x = mix(x0, x1, mix(h, e, 0.4)); y = mix(y0, y1, e); air = Math.sin(h * Math.PI) * (x1 - x0 > 1.6 ? 0.85 : 0.5); }
      const flying = h > 0 && h < 1, there = a > 9.95, think = !flying && !there, stand = there ? 0 : a < 2.7 ? 0 : 1, gy = y + (stand && !flying ? wob(a > 5.9 ? 1 : 0) : 0), crouch = hops.reduce((m, [b, c]) => Math.max(m, run(b - 0.28, b - 0.02, a) * (1 - run(b, b + 0.12, a)), run(c, c + 0.08, a) * (1 - run(c + 0.1, c + 0.4, a))), 0) * 0.13;
      const Pn = tall ? [0.45, 3.45, -1.2] : [1.72, 3.02, -1.2], ps = tall ? 2.5 : 3.25, flat = 1 - ease(0.54, 0.64, u), m = place(add(Pn, [0, Math.sin(t * 0.8) * 0.02 * flat, 0]), euler((tall ? 0 : -0.08 + Math.sin(t * 0.5) * 0.02) * flat), ps), cheer = there ? run(10.0, 10.3, a) * (1 - ease(0.6, 0.7, u)) : 0, root = [x, gy + 0.70 + air - crouch, 0.15], look = there ? (cheer > 0.5 ? [x, 2.2, 4] : [x, 1, 3]) : flying ? [x + 1, y + 0.6, 0.2] : a < 0.5 ? [x + 1.2, -1, 0.2] : Math.sin(a * 1.1) > -0.2 ? [Pn[0], Pn[1] - 0.2, Pn[2]] : [x + 1.2, 0.2, 0.2];
      const feet = (s) => ({ to: [x + s * (flying ? 0.13 : 0.085), gy + 0.075 + air * 0.94 + (flying ? 0.10 : 0), 0.15 + (flying ? -s * 0.15 * Math.sin(h * Math.PI) : 0.01)], tip: flying ? 0.5 : 0 }), jump = (s) => ({ to: [x + s * 0.36, root[1] + 0.52 + cheer * 0.06 * Math.sin(t * 9), 0.22], point: [s * 0.4, 0.9, 0.1], palm: [0, 0, 1], curl: cheer ? 0.9 : 0.15 });
      A.pose({ root, yaw: mix(mix(0.55, 0.1, run(9.85, 10.35, a)), 0.9, hops.reduce((m, [b, c]) => Math.max(m, run(b - 0.18, b + 0.10, a) * (1 - run(c - 0.10, c + 0.35, a))), 0)), floor: gy, lean: flying ? 0.2 : crouch * 1.5, cock: think ? 0.10 : 0, look, face: { smile: there ? 1 : flying ? 0.9 : a > 2.2 ? 0.45 : -0.15, open: flying ? 0.7 : cheer ? 0.8 : 0, worry: a < 2 ? 0.8 : 0, brow: flying || cheer ? 0.9 : 0.3 }, footL: feet(1), footR: feet(-1), handL: flying || cheer ? jump(1) : { to: [x + 0.20, root[1] + 0.0, 0.26], curl: 0.45 }, handR: flying || cheer ? jump(-1) : think && a < 8.9 ? { to: [x - 0.02, root[1] + 0.46, 0.33], point: norm([0.5, 0.85, 0.2]), palm: norm([0.3, 0.1, -1]), curl: 0.9, index: 0.3, elbow: [-0.6, -0.8, 0.3] } : { to: [x - 0.20, root[1], 0.24], curl: 0.45 } }, t, dt);
      things.push(...panel(m, 'learn', 'learn', { glow: 0.1 }));
      // one question at a time, and the answer is always his
      const talk = [['b1', 0.960, 0.210, -0.005, -0.005, 0.7, 3.8], ['m1', 0.52, 0.14, 0.215, -0.235, 2.0, 3.7], ['b2', 0.960, 0.210, -0.005, -0.005, 4.0, 7.0], ['m2', 0.30, 0.14, 0.325, -0.235, 5.2, 6.9], ['b3', 0.960, 0.210, -0.005, -0.005, 7.2, 99], ['m3', 0.62, 0.14, 0.165, -0.235, 8.4, 99], ['m0', 0.70, 0.14, 0.125, -0.06, -1.2, 0.35]], shut = 1 - ease(0.60, 0.67, u);
      for (const [name, w, hh, px, py, from, to] of talk) { const k = pop((a - from) * 1.7, 0.4), bye = run(to, to + 0.22, a); if (a > from && bye < 1 && shut > 0.01) things.push(bit(m, name, w, hh, px, py - (1 - clamp(k)) * 0.06 + bye * 0.05, 0.027, (clamp(k) * 0.4 + 0.6) * shut, { glow: 0.1, alpha: 0.999 * (1 - bye) * shut })); }
      // each thing he works out becomes a stone to stand on
      S.forEach(([sx, sy], i) => { const from = [2.0, 5.2][i], k = a > from ? pop((a - from) * 1.25, 0.5) : 0; if (k > 0.01) { const mm = place([sx, sy - 0.17 + wob(i) - (1 - clamp(k, 0, 1.2)) * 2.4, 0.1], euler(0, 0, (1 - clamp(k)) * 0.6), [1, 1, 1]); things.push(thing('pane-stone', [0, 0, 0], ID, 1, { in: mm, col: C.gold, rough: 0.55 }), thing('flat', [0, 0, 0.392], ID, [0.70, 0.235, 1], { in: mm, art: U('w' + (i + 1)), rough: 0.8, glow: 0.1, noShadow: true })); glows.push({ at: [sx, sy - 0.5, 0.1], size: 0.9, col: [1, 0.75, 0.35], alpha: 0.35 * clamp(k) }); } });
      if (there) { const k = pop((a - 10.0) * 1.3, 0.5), q = tall ? [1.55, 0.95, 0.3] : [1.52, 1.00, 0.4]; things.push(...panel(place(add(q, [0, Math.sin(t * 1.4) * 0.015, 0]), euler(0.06, 0, 0.03), (tall ? 1.7 : 1.9) * Math.max(0.01, k)), 'w1', 'w3', { glow: 0.2 }), ...badge(undefined, add(q, [tall ? 0.42 : 0.48, 0.17, 0.08]), 0.13 * Math.max(0.01, pop((a - 10.4) * 1.5)), euler(Math.sin(t * 1.5) * 0.25))); confetti(things, [2.72, 1.5, 0.3], a - 10.0, t, 34, 1.2); }
      // mist in the deep, paper planes crossing
      for (let i = 0; i < 12; i++) cloud(glows, [-9 + i * 1.7 + Math.sin(t * 0.06 + i) * 0.4, -3.6 - fract(i * 0.37) * 1.2, -3.5 - fract(i * 0.61) * 9], 4.4, [0.94, 0.66, 0.60], 0.55); cloud(glows, [0.5, -3.0, 0.2], 2.6, [0.98, 0.74, 0.64], 0.5);
      for (let i = 0; i < 4; i++) { const q = fract(t * 0.018 + i * 0.27), p = [-9 + q * 18, 2.6 + Math.sin(q * 9 + i) * 0.5 + i * 0.5, -5 - i * 1.5]; things.push(page(undefined, p, euler(1.57, 0.2 + Math.sin(t + i) * 0.1, 0.5), 0.5, ['done', 'old', 'sheet', 'done'][i], [0.5, 0, t], { noShadow: true })); }
      const s = st.aside, fx = mix(0.56, 0.82, run(2.5, 10, a)), keys = tall ? [[0, [0, 1.3, 9], [0, 1.3, 0], 0, 0.72], [0.28, [0.1, 2.2, 9.4], [0.4, 2.0, -0.5], s, 0.86], [0.5, [0.5, 2.1, 8.9], [0.5, 1.95, -0.5], s, 0.84], [0.64, [0.4, 2.8, 6.2], [0.45, 3.0, -1.2], s * 0.5, 0.8], [0.86, add(Pn, [0, 0, 2.2]), add(Pn, [0, 0, -2]), 0, 0.72], [1, add(Pn, [0, 0, 0.12]), add(Pn, [0, 0, -2]), 0, 0.72]]
        : [[0, [0, 1.3, 8.4], [0, 1.3, 0], 0, 0.72], [0.28, [-1.9, 2.7, 7.6], [0.3, 1.6, -0.5], s, 0.74], [0.5, [fx, 1.86, 6.9], [fx, 1.70, -0.5], s, 0.74], [0.64, [1.4, 2.6, 4.6], [1.6, 2.8, -1.2], s * 0.5, 0.72], [0.86, add(Pn, [0, 0, 2.0]), add(Pn, [0, 0, -2]), 0, 0.72], [1, add(Pn, [0, 0, 0.12]), add(Pn, [0, 0, -2]), 0, 0.72]], D = add(Pn, [0, 0, 0.12]), ds = ps;
      return { entry: { pos: [0, 1.3, tall ? 9 : 8.4], k: 3.4 }, scene: { light: VALLEY, back: { low: [1.0, 0.56, 0.36], high: [0.20, 0.22, 0.52], sun: [-0.45, 0.14, -1, 60], sunCol: [1.1, 0.6, 0.3] }, sets: [{ name: 'gap' }], people: [A], things, glows, dust: { box: [14, 7, 10], mid: [0, 1, -1], t, col: [1, 1, 1], alpha: 0.35, n: 120, px: 7 } }, keys,
        door: { shape: 'tile-learn', pos: D, R: ID, s: ds, from: 0.66, cover: [thing('tile-learn', D, ID, ps, { art: U('learn'), rough: 0.62, glow: 0.1, alpha: 1 - ease(0.68, 0.80, u) })] } };
    },

    // before bed: a question made from his own notes, and he knows it
    quiz(st) {
      const { u, t, dt, tall } = st, A = who('quiz', 'arnav'), things = [], glows = [], a = st.age[0], pick = run(4.3, 4.6, a), yes = a > 4.6, think = a > 2 && a < 4.2;
      // a hill of books above the clouds
      const B = tall ? [[0.1, -0.62, -0.1, 2.3, C.blue], [-0.02, -0.22, 0, 2.0, C.ember], [0.05, 0.16, 0, 1.75, C.green]] : [[-0.51, -0.62, -0.1, 2.4, C.blue], [-0.62, -0.20, 0, 2.0, C.ember], [-0.54, 0.18, 0, 1.7, C.green]], cx = tall ? 0.05 : -0.56, top = 0.35;
      B.forEach(([x, y, z, w, col], i) => { const R_ = euler([0.12, -0.16, 0.08][i]); things.push(thing('slab', [x, y, z], R_, [w, 1.12, w * 2.4], { col, rough: 0.7 }), thing('slab', add([x, y, z], turn(R_, [0, 0, 0.05 * w])), R_, [w * 0.97, 0.84, w * 2.3], { col: [0.92, 0.87, 0.76], rough: 1 })); });
      for (let i = 0; i < 8; i++) { const x = [-5.5, -3.4, 4.6, 6.6, 2.8, -7.5, 8.8, 0.8][i], z = -4 - fract(i * 0.6) * 7, n = 3 + i % 4; for (let k = 0; k < n; k++) things.push(thing('slab', [x + Math.sin(i * 3 + k) * 0.12, -1.6 + k * 0.42, z], euler(Math.sin(i + k * 2) * 0.3), [1.9 + fract(i * 0.3 + k * 0.5) * 0.6, 1.18, 4.4], { col: mul([C.blue, C.green, C.ember, C.gold][(i + k) % 4], 0.55), rough: 0.9, noShadow: true })); }
      const Q = tall ? [0.0, 2.52, -0.5] : [1.13, 2.20, -0.1], qs = tall ? 1.36 : 1.72, made = run(0.2, 1.4, a), opt = tall ? [[-0.37, 1.98], [0.37, 1.98], [-0.37, 1.78], [0.37, 1.78]] : [[0.665, 1.70], [1.595, 1.70], [0.665, 1.455], [1.595, 1.455]], spot = [tall ? 0.37 : 1.595, tall ? 1.98 : 1.70, 0.2];
      A.pose({ root: [cx, top + 0.115, 0.52], yaw: tall ? 0 : 0.42, hip: -0.1, lean: 0.10, cock: think ? 0.16 : 0, look: a < 1.4 ? add(Q, [-0.6, 0, 0.3]) : yes && a < 7 ? add(Q, [0.2, -0.4, 0.3]) : Q, face: { smile: yes ? 1 : 0.35, open: yes && a < 5.6 ? 0.8 : 0, brow: yes ? 0.9 : think ? 0.5 : 0.2 }, footL: { to: [cx + 0.11 + Math.sin(t * 1.7) * 0.01, top - 0.28, 0.84 + Math.sin(t * 2.1) * 0.06], tip: 0.2 }, footR: { to: [cx - 0.08, top - 0.28, 0.82 + Math.sin(t * 2.1 + 1.6) * 0.06], tip: 0.2 },
        handL: pick > 0.02 && a < 5.4 ? { to: [cx + 0.42, top + 0.72, 0.72], point: norm([0.9, 0.35, -0.1]), palm: [0, -1, 0.2], curl: 0.95, index: 0 } : yes && a < 7 ? { to: [cx + 0.36, top + 1.02, 0.54], point: [0.2, 0.95, 0.1], palm: [0, 0, 1], curl: 0.95 } : { to: [cx + 0.24, top + 0.06, 0.52], palm: [0, -1, 0], curl: 0.3 }, handR: think ? { to: [cx + 0.03, top + 0.53, 0.73], point: norm([0.5, 0.85, 0.2]), palm: norm([0.3, 0.1, -1]), curl: 0.9, index: 0.3, elbow: [-0.6, -0.8, 0.3] } : { to: [cx - 0.22, top + 0.06, 0.52], palm: [0, -1, 0], curl: 0.3 } }, t, dt);
      // his own notes lift up and turn into the quiz
      const nk = made, np = add(lerp([cx - 0.5, 0.75, 0.9], add(Q, [0, -0.1, 0.1]), nk), [0, Math.sin(nk * Math.PI) * 0.4, Math.sin(nk * Math.PI) * 0.5]); if (nk < 0.98) things.push(thing('page', np, euler(nk * 3.1, -0.2 + nk * 0.2, 0.1), mix(0.62, 0.9, nk), { art: U('notes'), two: true, rough: 0.85, curl: [0.1, 0.05, t], glow: 0.14 }));
      const qk = run(1.05, 1.5, a), float = Math.sin(t * 0.9) * 0.015; if (qk > 0.01) { things.push(...panel(place(add(Q, [0, float, 0]), euler((tall ? 0 : -0.14) + (1 - qk) * 1.4), qs * Math.max(0.02, qk)), 'quiz', 'quiz', { glow: 0.3 })); glows.push({ at: add(Q, [0, 0, -0.3]), size: 1.6, col: [1, 0.72, 0.42], alpha: 0.3 * qk }); }
      ['A', yes ? 'B1' : 'B', 'C', 'D'].forEach((name, i) => { const k = pop((a - 1.6 - i * 0.16) * 2, 0.45); if (a > 1.6 + i * 0.16) { const good = i === 1 && yes, s = (tall ? 1.32 : 1.70) * Math.max(0.01, k) * (good ? 1 + 0.06 * Math.exp(-(a - 4.6) * 2) : 1); things.push(...panel(place([opt[i][0], opt[i][1] + float, Q[2] + 0.1 + (good ? 0.10 : 0)], euler(tall ? 0 : -0.14), s), 'A', name, { glow: yes && i !== 1 ? 0.02 : 0.3, back: yes && i !== 1 ? 0 : 0.05 })); } });
      if (pick > 0 && a < 4.75) { const p = lerp([cx + 0.5, top + 0.76, 0.7], spot, pick); glows.push({ at: p, size: 0.3, col: [1, 0.6, 0.3], alpha: 0.9 }); }
      if (yes) { const k = run(5.0, 5.4, a), g = clamp((a - 4.6) * 1.2); things.push(...panel(place(tall ? [0, 1.52 + float, -0.3] : [1.14, 1.19 + float, 0.0], euler(tall ? 0 : -0.14), (tall ? 1.2 : 1.58) * Math.max(0.01, k)), 'why', 'why', { glow: 0.3 })); if (g < 1) glows.push({ at: spot, size: 0.3 + g * 0.9, col: [0.4, 1, 0.6], alpha: (1 - g) * 0.6 }); confetti(things, add(spot, [-0.3, 0.1, -1.5]), a - 4.6, t, 30, 1.5); }
      const MO = [-1.3, 5.3, -13], MR = 1.15, kk = ease(0.62, 1, u); glows.push({ at: add(MO, [0, 0, -0.4]), size: 5.5, col: [0.55, 0.62, 1], alpha: 0.34 }, { at: add(MO, [0, 0, -0.4]), size: 2.4, col: [1, 0.92, 0.75], alpha: 0.5 });
      for (let i = 0; i < 22; i++) cloud(glows, [(fract(i * 0.618) - 0.5) * 19 + Math.sin(t * 0.05 + i) * 0.4, -1.35 - fract(i * 0.37) * 0.35, -10 + i * 0.55], 4.6, lerp([0.08, 0.08, 0.24], [0.20, 0.17, 0.40], fract(i * 0.43)), 0.62);
      const star = fract(t / 7), sp = [-6 + star * 26, 6.5 - star * 9, -14]; if (star < 0.16) for (let i = 0; i < 8; i++) glows.push({ at: add(sp, [-i * 0.14, i * 0.048, 0]), size: 0.14 * (1 - i / 8), col: [1, 1, 1], alpha: 0.8 * Math.sin(star / 0.16 * Math.PI) });
      const s = st.aside, keys = tall ? [[0, [0, 1.5, 6.2], [0, 1.5, 0], 0, 0.72], [0.28, [-0.3, 1.5, 6.4], [0, 1.45, 0], s, 0.84], [0.5, [0.1, 1.42, 5.9], [0.02, 1.48, 0], s, 0.84], [0.64, [0.1, 1.9, 5.2], [0.0, 2.3, -3], s * 0.5, 0.82], [0.88, [-0.9, 5.1, -7], add(MO, [0, 0, -2]), 0, 0.76], [1, MO, add(MO, [0, 0, -2]), 0, 0.72]]
        : [[0, [0, 1.5, 5.6], [0, 1.5, 0], 0, 0.72], [0.28, [-1.2, 1.9, 4.6], [0.3, 1.45, 0], s, 0.72], [0.5, [0.48, 1.40, 3.95], [0.46, 1.46, 0], s, 0.72], [0.64, [0.3, 1.9, 4.2], [0.0, 2.3, -3], s * 0.4, 0.72], [0.88, [-0.9, 5.1, -7], add(MO, [0, 0, -2]), 0, 0.74], [1, MO, add(MO, [0, 0, -2]), 0, 0.72]];
      return { entry: { pos: [0, 1.5, tall ? 6.2 : 5.6], k: 2.2 }, scene: { light: { key: norm([0.35, 0.62, 0.7]), keyCol: [0.98, 0.82, 0.72], sky: [0.28, 0.30, 0.52], ground: [0.20, 0.17, 0.26], rim: [0.45, 0.5, 0.95], mid: [cx + 0.3, 1.0, 0], reach: 2.2, fog: [0.03, 0.035, 0.11], fogAt: [6.5, 0.05, 1, 0] }, back: { low: [0.085, 0.07, 0.20], high: [0.005, 0.009, 0.036] }, people: [A], things: [...things, thing('coin', MO, ID, MR, { col: [1, 0.95, 0.82], glow: 0.9 * (1 - kk * 0.4), rough: 1, noShadow: true })], glows, dust: { box: [26, 14, 16], mid: [0, 5, -7], t: t * 0.3, col: [0.95, 0.95, 1], alpha: 1, n: 700, px: 7, rise: 0 } }, keys,
        door: { shape: 'coin', pos: MO, R: ID, s: MR, from: 0.72, cover: [thing('coin', MO, ID, MR, { col: [1, 0.95, 0.82], glow: 0.55, rough: 1, alpha: 1 - ease(0.84, 0.94, u) })] } };
    },

    // what is being built next: one thing in every room of the house
    house(st) {
      const { u, t, dt, tall } = st, things = [], glows = [], people = [], ROOM = { arnav: [-1, 1.61, 1], maya: [1, 1.61, -1], leo: [-1, 0, 1], noor: [1, 0, -1] }, a = st.age[0], shown = Object.keys(ROOM).map((_, i) => pop((a - 0.5 - i * 0.9) * 1.5, 0.45) * (a > 0.5 + i * 0.9 ? 1 : 0));
      Object.entries(ROOM).forEach(([name, [, fl, dir]], i) => {
        const q = who('home', name), px = -dir * 1.235, root = [px, fl + 0.49, -0.62], yaw = dir * Math.PI / 2, F = (x, y, z) => add([px, fl + y, -0.62], turn(euler(yaw), [x, 0, z])), lit = shown[i] > 0.5, calls = (name === 'noor' || name === 'arnav') && a > 3.6, wr = F(-0.05 + fract(t * 0.5 + name.length) * 0.08, TOP + 0.045, 0.36 + Math.sin(t * 25) * 0.004), item = [-dir * 0.28, fl + 0.98, 0.3];
        q.pose({ root, yaw: yaw - dir * 0.28, floor: fl, lean: 0.16, look: lit && swing(t / 6, name.length) > 0.3 ? item : F(0, 0.7, 0.42), face: { smile: lit ? 0.85 : 0.35, open: calls ? chat(t, name.length) * 0.7 : 0, brow: lit ? 0.5 : 0 }, handR: { to: wr, point: turn(euler(yaw), norm([0.42, -0.42, 0.8])), palm: norm([0, -1, 0.1]), curl: 0.8, index: 0.5 }, handL: calls ? { to: F(0.24, 0.98 + drift(t * 1.7, 1) * 0.06, 0.32), point: norm([dir * 0.3, 0.8, 0.6]), palm: [0, 0.3, 1], curl: 0.15 } : { to: F(0.15, TOP + 0.035, 0.34), point: turn(euler(yaw), [-0.45, 0, 0.9]), palm: [0, -1, 0], curl: 0.2 } }, t, dt); people.push(q);
        things.push(thing('laptop', F(0.02, TOP - 0.02, 0.60), euler(yaw + Math.PI), 0.9, { col: C.steel, rough: 0.35 }), page(undefined, F(0, TOP + 0.002, 0.36), both(euler(yaw), TO_HIM), 0.2, 'sheet', [0, 0, 0], { glow: 0.05 })); glows.push({ at: F(0.02, 0.95, 0.5), size: 0.75, col: [1, 0.66, 0.34], alpha: 0.13 + 0.14 * clamp(shown[i]) });
        if (calls) { const h = q.P[at.head], hr = q.R[at.head], hp = add(h, turn(hr, sub([0, 1.325, 0.0], J[at.head]))); things.push(thing('headset', hp, hr, 1, { col: C.ink, rough: 0.4 }), thing('pads', hp, hr, 1, { col: C.ember, rough: 0.7 })); }
      });
      // after class it asks; the evening fits round a game; the page where he did it before; a call with someone in his class
      const hang = (i, x, y) => [x, y + Math.sin(t * 1.2 + i * 1.7) * 0.02, 0.42], s0 = Math.max(0.01, shown[0]), s1 = Math.max(0.01, shown[1]), s2 = Math.max(0.01, shown[2]), s3 = Math.max(0.01, shown[3]);
      if (shown[0] > 0.01) things.push(...phone(place(hang(0, -0.46, 2.50), euler(0.22 + Math.sin(t) * 0.05), 0.98 * s0), 'ask', { glow: 0.35 }));
      if (shown[1] > 0.01) { const m = place(hang(1, 0.58, 2.46), euler(-0.16), 0.80 * s1); things.push(...block(mult(m, place([0, 0.36, 0])), 'bA', C.ember, { glow: 0.1 }), ...block(mult(m, place([0.03, 0, 0])), 'bG', C.green, { glow: 0.1 }), ...block(mult(m, place([-0.01, -0.36, 0])), 'bB', C.ember, { glow: 0.1 })); }
      if (shown[2] > 0.01) { things.push(...panel(place(hang(2, -0.46, 0.94), euler(0.16), 1.15 * s2), 'before', 'before', { glow: 0.3 })); }
      if (shown[3] > 0.01) { things.push(...panel(place(hang(3, 0.58, 0.52), euler(-0.10), 1.25 * s3), 'r1', 'call', { glow: 0.3 })); const c = clamp(shown[3]), heads = ['arnav', 'maya', 'noor', 'leo'].map((k) => add(people.find((q) => q.mesh === k).P[at.head], [0, 0.1, 0.5])); for (let i = 0; i < 4; i++) { const p0 = heads[i], p1 = heads[(i + 1) % 4]; for (let k = 0; k < 9; k++) { const x = fract(k / 9 + t * 0.10), p = add(lerp(p0, p1, x), [0, 0, 0.25 + Math.sin(x * Math.PI) * 0.25]); glows.push({ at: p, size: 0.055, col: [1, 0.74, 0.42], alpha: c * Math.sin(x * Math.PI) * 0.9 }); } } }
      const W = [0, 3.53, 0.19], s = st.aside, far = tall ? 8.8 : 6.3, keys = tall ? [[0, [0, 1.95, far + 2], [0, 1.95, 0], 0, 0.72], [0.28, [-0.6, 2.3, far], [0, 1.9, 0], s, 0.8], [0.5, [0.15, 1.9, far * 0.9], [0, 1.85, -0.3], s, 0.8], [0.64, [0, 2.1, far * 0.8], [0, 2.0, -0.3], s, 0.78], [0.9, [0, 3.50, 1.5], add(W, [0, 0, -2]), 0, 0.72], [1, W, add(W, [0, 0, -2]), 0, 0.72]]
        : [[0, [0, 1.95, far + 2], [0, 1.95, 0], 0, 0.72], [0.28, [-1.9, 2.5, far * 0.95], [0, 1.8, 0], s * 0.9, 0.72], [0.5, [0.35, 1.85, far * 0.86], [0.05, 1.78, -0.3], s * 0.92, 0.70], [0.64, [0.1, 2.1, far * 0.78], [0, 2.0, -0.3], s * 0.8, 0.70], [0.9, [0, 3.50, 1.5], add(W, [0, 0, -2]), 0, 0.72], [1, W, add(W, [0, 0, -2]), 0, 0.72]];
      glows.push({ at: add(W, [0, 0, 0.05]), size: 0.55, col: [1, 0.8, 0.5], alpha: 0.5 * (1 - ease(0.86, 0.95, u)) }, { at: [2.5, 4.9, -5], size: 1.7, col: [0.55, 0.65, 1], alpha: 0.28 }); things.push(thing('ball', [2.5, 4.9, -5.2], ID, 0.42, { col: [1, 0.96, 0.84], glow: 1.1, rough: 1, noShadow: true }));
      for (let i = 0; i < 9; i++) cloud(glows, [-9 + i * 2.2 + Math.sin(t * 0.05 + i) * 0.3, -0.5 - fract(i * 0.4) * 0.4, -4 - fract(i * 0.6) * 4], 4.5, [0.16, 0.18, 0.36], 0.5);
      return { entry: { pos: keys[0][1], k: 1.6 }, scene: { light: EVENING, back: { low: [0.13, 0.13, 0.28], high: [0.02, 0.035, 0.11] }, sets: [{ name: 'rooms', dark: 1 }], people, things, glows, dust: { box: [16, 9, 10], mid: [0, 4, -6], t, col: [0.9, 0.9, 1], alpha: 1, n: 500, px: 6, rise: 0 } }, keys,
        door: { shape: 'coin', pos: W, R: ID, s: 0.172, from: 0.66, cover: [thing('coin', W, ID, 0.172, { col: [1, 0.85, 0.6], glow: 1.5, rough: 1, alpha: 1 - ease(0.88, 0.95, u) })] } };
    },

    // 12:20 the next day. Same table, and nothing on it but lunch. Then the clock takes us on to that evening.
    next(st) {
      const { u, t, tall } = st, l = lunch({ ...st, ask: 0, tell: 0 }, true), s = st.aside, wind = ease(0.60, 0.97, u);
      l.things.push(...clockFace(12 + 21 / 60 + wind * 8, 21 + wind * 480, 1 - ease(0.88, 0.96, u)));
      for (const z of [-5.6, -3.5, -1.5]) beam(l.glows, [4.2, 2.9, z], [-0.78, -0.62, -0.42], 0.75, 2.4, [1, 0.86, 0.6], 0.13);
      const over = [0.93, add(CLOCK, [0, 0, 1.3]), add(CLOCK, [0, 0, -2]), 0, 0.72], inside = [1, CLOCK, add(CLOCK, [0, 0, -2]), 0, 0.72], keys = tall
        ? [[0, [0, 1.62, 3.9], [0, 1.62, 0], 0, 0.72], [0.30, [0.02, 1.6, 4.5], [0, 1.05, -0.3], s, 0.88], [0.52, [0, 1.58, 4.3], [0, 1.05, -0.4], s, 0.86], [0.64, [-0.2, 1.6, 3.4], [0.2, 1.4, -1], s, 0.84], [0.80, [0.9, 2.4, -0.6], [1.4, 2.8, -6], 0, 0.8], over, inside]
        : [[0, [0, 1.62, 3.9], [0, 1.62, 0], 0, 0.72], [0.28, [-0.55, 1.66, 3.5], [0.02, 1.22, -0.4], s, 0.68], [0.52, [-0.05, 1.56, 3.05], [0.04, 1.22, -0.4], s, 0.68], [0.64, [0.1, 1.6, 2.4], [0.3, 1.40, -1.2], s, 0.68], [0.80, [0.8, 2.3, -0.9], [1.4, 2.8, -6], 0.1, 0.72], over, inside];
      return { entry: { pos: keys[0][1], k: 0.7 }, scene: { light: SUN, back: NOON, sets: [{ name: 'lunch' }], people: l.crew, things: l.things, glows: l.glows, dust: { box: [7, 3, 8], mid: [0, 1.5, -2], t, col: [1, 0.9, 0.7], alpha: 0.3, n: 260, px: 6 } }, keys,
        door: { shape: 'coin', pos: CLOCK, R: ID, s: CLOCK_R, from: 0.5, cover: [thing('coin', CLOCK, ID, CLOCK_R, { art: art.clock, rough: 0.8, alpha: 1 - ease(0.74, 0.90, u) })] } };
    },

    // Out of the window: one mark, and as we pull back the whole day is there round it, the hours where they happened.
    day(st) {
      const { u, t, dt, tall } = st, l = lunch({ ...st, ask: 0, tell: 0 }, true), s = st.aside, RX = tall ? 6.6 : 9.6, RY = tall ? 11 : 8.4, mid = [0, -RY + 1.6, 0];
      l.things.push(...clockFace(12.34, 20.5, 1), thing('coin', CLOCK, ID, CLOCK_R, { art: art.clock, rough: 0.8, noShadow: true }));
      for (const z of [-5.6, -3.5, -1.5]) beam(l.glows, [4.2, 2.9, z], [-0.78, -0.62, -0.42], 0.75, 2.4, [1, 0.86, 0.6], 0.13);
      l.things.push(thing('pane-box', [-0.45, -0.14, -2.3], ID, [9.5, 0.24, 9.4], { col: [0.72, 0.62, 0.50], rough: 0.9, noShadow: true }));
      const scene = { light: { ...SUN, fog: [0, 0, 0] }, back: { low: [0.085, 0.058, 0.155], high: [0.008, 0.012, 0.05] }, sets: [{ name: 'lunch' }], people: l.crew, things: l.things, glows: l.glows, dust: { box: [90, 60, 20], mid: [0, -6, -26], t: t * 0.2, col: [0.95, 0.95, 1], alpha: 1, n: 700, px: 26, rise: 0 } }, more = [];
      {
        const show = ease(0.30, 0.62, u), full = { ...st, aside: 0, age: [99, 99], t, dt, u: 0.5 }, hour = (h) => [Math.sin(h / 12 * TAU) * RX, mid[1] + Math.cos(h / 12 * TAU) * RY, 0], tabs = [], sky = [];
        // the hour it happened, how big to make it, what to put in the middle, and which way it turns
        const spots = [['class', 2.22, 0.84, [0.55, 0.2, 0], -0.16, 'l1'], ['desk', 4, 1.40, [0.25, 0.1, 0], -0.16, 'l2'], ['gap', 6, 0.92, [0.95, 0.6, 0], 0, 'l3'], ['quiz', 8, 1.50, [0.35, 0.1, 0], 0.16, 'l4'], ['house', 10, 1.04, [0, 0.6, 0], 0.16, 'l5']];
        spots.forEach(([name, h, k, off, yaw, lab], i) => {
          const c = add(hour(h), [0, Math.sin(t * 0.6 + i * 1.3) * 0.10, 0]), w = worlds[name](full), G = mult(place(c, euler(yaw + Math.sin(t * 0.3 + i) * 0.03, 0.06), k), place(mul(off, -1))), S = w.scene, at_ = (p) => [G[0] * p[0] + G[4] * p[1] + G[8] * p[2] + G[12], G[1] * p[0] + G[5] * p[1] + G[9] * p[2] + G[13], G[2] * p[0] + G[6] * p[1] + G[10] * p[2] + G[14]];
          const keep = name === 'gap' ? (o) => Math.abs(o.m[12]) < 4 && o.m[14] > -3 && o.m[14] < 1 && o.m[13] < 4 : name === 'quiz' ? (o) => o.m[14] > -2.5 && o.m[13] < 3.4 && o.m[13] > -1 : () => true;
          more.push({ light: { ...S.light, noShadow: true, fog: [0, 0, 0], fogAt: [1e3, 0, 0, 0] }, sets: (S.sets || []).map((q) => ({ ...q, name: { gap: 'gapsmall', rooms: 'roomssmall' }[q.name] || q.name, m: G })), people: S.people.map((q) => ({ ...q, m: G })), things: S.things.filter(keep).map((o) => ({ ...o, m: mult(G, o.m), noShadow: true })), glows: S.glows.filter((g) => (g.kind || 0) === 0 && g.at[2] > -2.5 && Math.abs(g.at[0]) < 4 && g.at[1] < 3.5).map((g) => ({ ...g, at: at_(g.at), size: g.size.length ? g.size.map((v) => v * k) : g.size * k })) });
          const base = { class: [[0.7, -0.11, -0.05], [8.6, 0.2, 4.9]], desk: [[0.1, -0.15, -0.3], [5.2, 0.2, 3.6]], house: [[0, -0.16, -0.6], [3.9, 0.24, 2.2]] }[name]; if (base) tabs.push({ ...thing('pane-box', base[0], ID, base[1], { col: [0.66, 0.55, 0.46], rough: 0.9, noShadow: true }), m: mult(G, place(base[0], ID, base[1])) });
          sky.push({ at: add(c, [0, 0.6, -4]), size: [8, 6], col: lerp(S.light.keyCol, [1, 0.7, 0.5], 0.5), alpha: 0.20 * show });
          tabs.push(...panel(place(add(c, [0, -2.6, 3.4]), ID, tall ? 8.5 : 8.6), 'l', lab, { glow: 0.25, col: i === 4 ? [0.86, 0.80, 1] : C.cream }));
        });
        tabs.push(...panel(place([0, tall ? -1.3 : -1.25, 3.6], ID, (tall ? 8.5 : 8.6) * show), 'l', 'l0', { glow: 0.25 }));
        // one line of light runs through the whole day, and one mark sits in the middle of it
        for (let k = 0; k < 110; k++) { const a = k / 110 * TAU, head = fract(a / TAU - t * 0.07), b = 0.22 + 0.78 * Math.max(0, 1 - (1 - head) * 3.5); sky.push({ at: [Math.sin(a) * RX, mid[1] + Math.cos(a) * RY, -1.2], size: 0.30 + 0.22 * b, col: [1, 0.50, 0.24], alpha: b * show }); }
        sky.push({ at: add(mid, [0, 0, -2]), size: 9, col: [1, 0.5, 0.28], alpha: 0.30 * show }); more.unshift({ light: { ...SUN, noShadow: true }, glows: sky });
        const mk = clamp(0.10 + u / 0.34), mp = place(add(mid, [0, 0, 2]), euler(Math.sin(t * 0.5) * 0.3 + st.pointer[0] * 0.4, -st.pointer[1] * 0.3), tall ? 4.2 : 5.0); more.push({ light: { ...SUN, sky: [0.6, 0.55, 0.6], noShadow: true }, things: [...tabs, ...mark(mp, mk).map((o) => (o.col === C.ink ? { ...o, col: C.cream, glow: 0.25 } : { ...o, glow: 0.2 }))] });
      }
      const end = tall ? [0, mid[1] - 2, 62] : [0.3, mid[1] + 0.1, 37.9], m2 = add(mid, [0, 0, 2]), keys = [[0, add(m2, [0, 0, 9]), m2, 0, 0.72], [0.35, add(m2, [-1.2, 0.5, 11]), m2, 0, 0.72], [0.68, add(m2, [1.2, 0.3, 21]), mid, s * 0.6, 0.68], [1, end, add(mid, [0, tall ? -2 : -0.35, 0]), s, 0.66]];
      return { entry: { pos: keys[0][1], k: 6 }, scene, more, keys };
    },
  };

  // ---------- camera, doorways and timing ----------
  const camera = (keys, u, st) => {
    let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++; const x = i + clamp((u - keys[i][0]) / (keys[i + 1][0] - keys[i][0])), pos = along(keys.map((k) => k[1]), x), aim = along(keys.map((k) => k[2]), x), f = Math.min(keys.length - 1, i + 1), s = x - i, free = clamp(1 - ease(0.62, 0.84, u) * (st.last ? 0 : 1)) * ease(0, 0.1, u + (st.first ? 1 : 0));
    const shift = mix(keys[i][3], keys[f][3], ease(0, 1, s)), fov = mix(keys[i][4], keys[f][4], s), R_ = len(sub(pos, aim)), swayX = (st.pointer[0] * 0.055 + Math.sin(st.t * 0.21) * 0.030) * free * R_, swayY = (st.pointer[1] * 0.030 + Math.sin(st.t * 0.17 + 1) * 0.010) * free * R_;
    const p = add(pos, [swayX, swayY, 0]); return { pos: p, R: facing(p, aim), fov, shift, aspect: st.aspect };
  };
  const through = (cam, door, entry) => ({ ...cam, pos: add(entry.pos, unturn(door.R, sub(cam.pos, door.pos)), entry.k), R: both([[door.R[0][0], door.R[1][0], door.R[2][0]], [door.R[0][1], door.R[1][1], door.R[2][1]], [door.R[0][2], door.R[1][2], door.R[2][2]]], cam.R) });
  const ready = (cam, st) => { cam.vp = mult(lens(cam.fov, cam.aspect, st.near || 0.03, 120, st.tall ? 0 : cam.shift, st.tall ? cam.shift : 0), view(cam.pos, cam.R)); return cam; };
  const NEEDS = { lunch: 'lunch', class: 'class', desk: 'desk', gap: 'gap', house: 'rooms', next: 'lunch', day: 'lunch' }, can = (k) => !NEEDS[PLACES[k]] || R.has(NEEDS[PLACES[k]]), ages = STOPS.map(() => 0);

  return {
    ages, can,
    // middle keeps the scene in the middle of the picture, for the stills that stand in when nothing can move.
    // where: 0 to 10, the whole part is the place and the rest is how far into it.
    frame({ where, t, dt, pointer = [0, 0], aspect, width, height, px = 1, gl, middle }) {
      const last = PLACES.length - 1, i = Math.min(last, Math.floor(where)), u = clamp(where - i), tall = aspect < 0.9, side = middle ? 0 : tall ? 0.22 : aspect < 1.25 ? 0.16 : 0.34;
      // the clock of each stop starts when you get there, hurries when you leave and is forgotten once you are far away
      STOPS.forEach((s, k) => { const d = where - s; if (Math.abs(d) > 0.95) ages[k] = 0; else if (d > -0.10) ages[k] += dt * (d > 0.10 ? 3 : 1); });
      const base = { t, dt, pointer, aspect, tall, aside: side }, of = (k) => { const a = STOPS.map((s, j) => (Math.floor(Math.min(s, last + 0.9)) === k ? ages[j] : -1)).filter((v) => v >= 0); return a.length ? a : [t]; };
      const A = worlds[PLACES[i]]({ ...base, u, age: of(i) }), cam = ready(camera(A.keys, u, { ...base, first: i === 0, last: i === last }), { ...base, near: i === last && u > 0.5 ? 0.6 : 0.03 });
      const d = A.door, open = d && i < last && u > d.from && can(i + 1), near = open ? cam.pos[2] - d.pos[2] : 9; let B, camB;
      if (open) { B = worlds[PLACES[i + 1]]({ ...base, u: 0, age: of(i + 1).map(() => 0) }); camB = ready(through(cam, d, B.entry), base); }
      const gone = open && near < 0.045;
      if (!gone) R.shadows(A.scene, 0); if (B) R.shadows(B.scene, 1);
      gl.viewport(0, 0, width, height); gl.clearColor(0.9, 0.9, 0.88, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      if (gone) R.draw(B.scene, camB, { px });
      else {
        R.draw(A.scene, cam, { px }); for (const m of A.more || []) { m.slot = 0; m.sm = A.scene.sm; R.draw(m, cam, { px }); }
        if (open) { R.door(d.shape, place(d.pos, d.R, d.s), cam); if (!d.cover.length || d.cover[0].alpha < 0.999) R.draw(B.scene, camB, { px }); if (d.cover[0].alpha > 0.002) R.cover(A.scene, cam, d.cover); R.shut(); }
      }
      return { place: i, u };
    },
  };
}
