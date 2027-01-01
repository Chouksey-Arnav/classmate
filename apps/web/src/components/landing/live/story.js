import { ID, add, along, both, clamp, cross, drift, ease, euler, facing, hex, lens, lerp, mix, mul, mult, norm, out, place, pop, spin, sub, turn, unturn, view } from './maths.js';
import { LOOKS } from './draw.js';
import { makePerson } from './rig.js';

// The story: one AP World homework sheet, followed through every part of Classmate. Six places, joined by doorways you
// fly through (the clock, the phone, the page, a light, a round window). Each place is a function of how far you have
// scrolled into it (u, 0 to 1) and of time, so it is always moving and can be run backwards.
export const PLACES = ['lunch', 'class', 'plan', 'learn', 'together', 'keep'];
const C = Object.fromEntries(Object.entries({ ember: '#d85934', green: '#4f7a62', tick: '#2f7d5b', gold: '#f0c25a', cream: '#fffdf7', ink: '#22262d', steel: '#cfd3d6', bread: '#d9a566', leaf: '#6fa04a', cheese: '#f3bd4a', apple: '#c8402f', brown: '#6a4a34', milk: '#f4f6f8', blue: '#5b86ad', mint: '#e6f0ec', wood: '#e2b04a', pink: '#e8927c', sky: '#b9cfe0', night: '#1b2340' }).map(([k, h]) => [k, hex(h)]));
const UP = [0, 1, 0], TO_HIM = [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], TAU = Math.PI * 2;
const swing = (t, s = 0) => 0.5 - 0.5 * Math.cos(t * TAU + s);
const fract = (x) => x - Math.floor(x);
// 0 to 1 and back once per turn: quick out, a pause, slow back
const bite = (x) => { const f = fract(x); return ease(0.08, 0.24, f) * (1 - ease(0.42, 0.62, f)); };
const chat = (t, s) => clamp(Math.sin(t * 9 + s) * 0.5 + Math.sin(t * 14.3 + s * 2) * 0.35 + 0.15) * clamp(0.5 + drift(t * 0.9, s) * 1.6);

const within = (m, x) => (m ? mult(m, x) : x);

export function makeStory(R, { people: meta, art }) {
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
  const bubble = (m, pos, s, name, flip = 1, R_ = ID) => { const b = within(m, place(pos, R_, s)); return [thing('bubble', [0, 0, 0], ID, [flip, 1, 1], { in: b, col: C.cream, rough: 0.5 }), thing('say', [0, 0, 0.108], ID, 1, { in: b, art: art[name], rough: 0.6, glow: 0.1, noShadow: true })]; };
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

  const lunch = (st, next) => {
    const { t, dt } = st, key = next ? 'next' : 'lunch', things = [], glows = [], crew = [];
    const A = who(key, 'arnav'), M = who(key, 'maya'), L = who(key, 'leo'), N = who(key, 'noor'), step = next ? 5 : st.step, calm = next ? 1 : st.calm, rush = 1 - calm;
    // friends: always busy with their own lunch and each other, and now and then one of them checks on him
    const notice = next ? 0 : ease(0.3, 0.8, swing(t / 9, 1)), joke = next ? 1 : ease(0.35, 0.7, swing(t / 7.3, 2));
    const lb = bite(t / 5.2 + 0.3), nb = bite(t / 6.4 + 0.1), mb = bite(t / 7.1 + 0.55), aEye = [0, 1.28, -0.34], mEye = [0.62, 1.28, -0.34], lEye = [-0.94, 1.28, 0.12], nEye = [0.94, 1.28, 0.12];
    const S = (name) => ({ root: SEAT[name].slice(0, 3), yaw: SEAT[name][3] });
    const laugh = next ? ease(0.25, 0.6, swing(t / 4.6)) : 0, shake = Math.sin(t * 17) * 0.012 * laugh;
    L.pose({ ...S('leo'), lean: 0.14 + shake, look: notice > 0.6 ? aEye : joke > 0.5 ? nEye : [-0.55, 0.72, 0.12], face: { smile: 0.5 + laugh * 0.5, open: lb > 0.75 ? 0.5 : laugh * 0.6 + chat(t, 1) * joke * 0.5 * (1 - lb), brow: notice * 0.6 }, handR: eat(L, 'leo', 'R', local('leo', -0.13, TOP + 0.07, 0.36), lb), handL: { to: add(local('leo', 0.20, TOP + 0.05, 0.34), [0, Math.max(0, drift(t * 1.6, 4)) * 0.16 * joke, 0]), point: turn(euler(SEAT.leo[3]), [-0.45, 0.1, 0.9]), palm: [0, -1, 0], curl: 0.3 } }, t, dt);
    N.pose({ ...S('noor'), lean: 0.12 - shake, look: notice > 0.75 ? aEye : joke > 0.4 ? (swing(t / 5) > 0.5 ? mEye : lEye) : [0.62, 0.72, 0.12], face: { smile: 0.75 + laugh * 0.25, open: laugh * 0.7 + chat(t, 5) * 0.55 * (1 - nb), brow: 0.2 + joke * 0.5 }, handL: { to: add(local('noor', 0.19, TOP + 0.10, 0.38), [drift(t * 1.3, 6) * 0.05, Math.max(0, drift(t * 1.9, 3)) * 0.22, drift(t * 1.5, 2) * 0.05]), point: turn(euler(SEAT.noor[3]), [-0.3, 0.6, 0.7]), palm: turn(euler(SEAT.noor[3]), [-0.6, 0.5, -0.3]), curl: 0.25 }, handR: eat(N, 'noor', 'R', local('noor', -0.15, TOP + 0.07, 0.37), nb) }, t, dt);
    const wave = next ? 0 : step === 4 ? st.act : 0;
    M.pose({ ...S('maya'), lean: 0.12 + shake, tilt: wave * -0.10, look: step === 4 ? aEye : notice > 0.45 ? [0, 0.75, 0.0] : joke > 0.5 ? nEye : [0.62, 0.7, 0.0], face: { smile: 0.8 + laugh * 0.2, open: laugh * 0.8 + (wave ? chat(t, 2) * 0.7 : mb > 0.75 ? 0.5 : 0), worry: step ? 0 : notice * 0.5, brow: notice * 0.4 }, handL: eat(M, 'maya', 'L', local('maya', 0.14, TOP + 0.07, 0.34), mb), handR: wave > 0.02 ? { to: lerp(local('maya', -0.16, TOP + 0.05, 0.33), local('maya', -0.24, 1.06 + Math.sin(t * 9) * 0.02, 0.26), wave), point: norm([-0.55 + Math.sin(t * 9) * 0.25, 0.9, 0.3]), palm: [-0.5, 0.1, 0.9], curl: 0.1 } : { to: local('maya', -0.16, TOP + 0.05, 0.33), point: [0.3, 0, 0.9], palm: [0, -1, 0], curl: 0.3 } }, t, dt);
    // him: scribbling in a hurry, checking the clock, then the five things turn up
    const spot = st.spot || [-0.5, 1.1, 0.2], clock = ease(0.62, 0.72, fract(t / 5.5)) * (1 - ease(0.84, 0.92, fract(t / 5.5))) * (step ? 0 : 1);
    const line = fract(t * 0.55), write = [0.00 + line * 0.14 + Math.sin(t * 31) * 0.014, TOP + 0.040 + Math.max(0, line - 0.9) * 0.25, -0.03 - fract(t * 0.11) * 0.06 + Math.cos(t * 27) * 0.012], ab = next ? bite(t / 5.9) : calm > 0.9 ? bite(t / 6.2 + 0.2) : 0;
    const gaze = clock > 0.5 ? [1.0, 2.1, -2.0] : next ? (laugh > 0.4 || swing(t / 6) > 0.5 ? mEye : lEye) : step > 0 ? (st.idle ? (st.near ? st.pointer3 : spot) : spot) : [0, 0.66, -0.02];
    const reachOut = !next && step > 0 && !st.idle ? st.reach : 0;
    A.pose({ ...S('arnav'), lean: mix(0.30, 0.12, step ? 1 : 0) - clock * 0.1 + shake, tilt: step && !next ? -0.05 : 0, look: gaze, quick: rush > 0.5 && !step ? 9 : 5.5, shrug: rush * (step ? 0 : 1), face: { smile: next ? 0.9 : mix(-0.35, 0.85, step ? Math.max(0.55, calm) : 0), worry: step ? 0 : 0.9, brow: step && !st.idle ? 0.8 : 0, open: next ? Math.max(laugh * 0.8, ab > 0.75 ? 0.6 : 0) : ab > 0.75 ? 0.6 : step && !st.idle ? st.gasp * 0.45 : 0, blush: 0.35 + calm * 0.25 },
      handR: next || calm > 0.9 ? { to: local('arnav', -0.15, TOP + 0.05, 0.33), point: [0.35, 0, 0.9], palm: [0, -1, 0], curl: 0.25 } : reachOut > 0.02 ? { to: lerp(local('arnav', -0.17, TOP + 0.08, 0.30), add(spot, [0.14, -0.10, -0.03]), reachOut), point: norm([-0.8, 0.35, 0.5]), palm: [0.1, -0.5, 0.8], curl: 0.95, index: 0.02 } : step ? { to: local('arnav', -0.16, TOP + 0.05, 0.32), point: [0.35, 0, 0.9], palm: [0, -1, 0], curl: 0.35 } : { to: write, point: norm([0.42, -0.42, 0.8]), palm: norm([0.62, -0.72, -0.05]), curl: 0.85, index: 0.55, elbow: [-0.85, -0.3, -0.2] },
      handL: next || calm > 0.9 ? eat(A, 'arnav', 'L', local('arnav', 0.20, TOP + 0.075, 0.33), ab) : { to: [0.175, TOP + 0.035, -0.085], point: norm([-0.5, -0.05, 0.85]), palm: [0, -1, 0], curl: 0.12, elbow: [0.85, -0.3, -0.2] } }, t, dt);
    crew.push(A, M, L, N);
    // the table: everyone else's lunch is half eaten, his has not been touched
    const held = (q, K, k, s) => { const g = q.grip(K, 0.05, 0.0, 0.055); return sandwich(g, euler(SEAT[q.mesh][3] + 0.4, k * -1.1), s); };
    const TX = next ? 0 : -0.33, TZ = next ? 0.27 : 0.17; things.push(tray([TX, TOP + 0.004, TZ], 0.02), tray(local('maya', 0, TOP + 0.004, 0.66), 0.03), tray(local('leo', 0, TOP + 0.004, 0.35), Math.PI / 2), tray(local('noor', 0, TOP + 0.004, 0.43), -Math.PI / 2));
    things.push(...held(L, 'R', lb, 0.5), ...held(N, 'R', nb, 0.5), ...apple(local('leo', 0.12, TOP + 0.075, 0.38)), ...carton(local('noor', 0.15, TOP + 0.012, 0.47), 0.4), ...carton(local('leo', -0.14, TOP + 0.012, 0.42), 1.2), ...carton(local('maya', 0.13, TOP + 0.012, 0.72), 0.3), ...sandwich(local('maya', -0.05, TOP + 0.012, 0.66), euler(0.5), 0.5), ...carton([TX + 0.15, TOP + 0.012, TZ - 0.08], -0.3, 0.9));
    things.push(...apple(M.grip('L', 0.055, 0, 0.065), 0.95), ...apple([TX + 0.05, TOP + 0.075, TZ + 0.07]));
    things.push(...(ab > 0 || next || calm > 0.9 ? held(A, 'L', ab, 0.52) : sandwich([TX - 0.10, TOP + 0.012, TZ], euler(0.25), 0.52)));
    const sheet = next || calm > 0.5 ? 'done' : 'rush';
    things.push(page(null, [next ? -0.02 : 0.07, TOP + 0.006, next ? -0.05 : -0.02], both(spin(UP, -0.08), TO_HIM), next ? 0.25 : 0.30, sheet, [0.02, 0.0, 0.4], { in: undefined }));
    if (!next && !step) things.push(...pencil(A)); else things.push(thing('pencil', [0.27, TOP + 0.012, -0.10], both(spin(UP, 0.5), [[1, 0, 0], [0, 0, 1], [0, -1, 0]]), 1, { col: C.wood }), thing('tip', [0.27, TOP + 0.012, -0.10], both(spin(UP, 0.5), [[1, 0, 0], [0, 0, 1], [0, -1, 0]]), 1, { col: C.ink }));
    things.push(thing('pack', [-0.50, 0.02, -0.62], euler(0.5), 1.05, { col: C.blue, rough: 0.8 }), thing('strap', [-0.50, 0.02, -0.62], euler(0.5), 1.05, { col: C.ink }));
    things.push(thing('flat', [2.06, 1.68, -2.515], ID, [0.82, 0.27, 1], { art: art.free, rough: 0.9, noShadow: true }));
    return { things, glows, crew, A };
  };
  const SUN = { key: norm([0.78, 0.62, 0.42]), keyCol: [1.5, 1.28, 1.0], sky: [0.46, 0.48, 0.5], ground: [0.34, 0.3, 0.24], rim: [0.2, 0.18, 0.15], mid: [0, 0.75, 0], reach: 1.75 };
  const CLOCK = [1.02, 2.12, -2.535];
  const clockFace = (hour, minute, show) => [[0.15, 0.026, hour / 12 + minute / 720], [0.235, 0.018, minute / 60]].map(([l, w, a], i) => { const Q = spin([0, 0, 1], -a * TAU); return thing('hand', add(CLOCK, add(turn(Q, [0, l * 0.42, 0]), [0, 0, 0.012 + i * 0.01])), Q, [w / 0.05 * show, l * show, 0.4], { col: C.ink }); }).concat(thing('disc', add(CLOCK, [0, 0, 0.022]), ID, 0.018 * show, { col: C.ember }));

  // the five things, each built round its own middle and about one unit tall
  const five = (k, m, t, o = {}) => {
    if (k === 1) return phone(mult(m, place([0, 0, 0], euler(-0.12 + Math.sin(t * 1.3) * 0.05), 0.92)), o.told ? 'told' : 'ask');
    if (k === 2) { const e = (i) => pop((o.age ?? 9) * 1.5 - i * 0.28, 0.5); return [...block(mult(m, place([0, -0.30 + (1 - e(0)) * 0.9, 0], ID, Math.max(0.01, e(0)))), 'bA', C.ember, { glow: 0.08 }), ...block(mult(m, place([0.03, 0.055 + (1 - e(1)) * 0.9, 0], ID, Math.max(0.01, e(1)))), 'bG', C.green, { glow: 0.08 }), ...block(mult(m, place([-0.02, 0.41 + (1 - e(2)) * 0.9, 0], ID, Math.max(0.01, e(2)))), 'bB', C.ember, { glow: 0.08 }), ...ball(m, [0.24, 0.72 + Math.abs(Math.sin(t * 3.1)) * 0.16, 0], 0.13 * clamp(e(2)), euler(t * 1.5, t * 2))]; }
    if (k === 3) return [thing('slab', [0.02, -0.07, -0.05], euler(0.18 + Math.sin(t * 1.1) * 0.08, 0, 0.05), [0.84, 3.05, 0.14], { in: m, col: C.blue, rough: 0.6 }), page(m, [0, -0.06, 0.06], euler(0.18 + Math.sin(t * 1.1) * 0.08, -0.05), 0.72, 'old', [0.10, 0.05, t * 0.8], { glow: 0 }), ...tag(mult(m, place([0.02, 0.50, 0.10], euler(-0.05, 0, 0.04 * Math.sin(t * 1.7)), pop((o.age ?? 9) * 1.4 - 0.4))), [0, 0, 0], 1)];
    if (k === 4) { const e = (i) => Math.max(0.01, pop((o.age ?? 9) * 1.4 - i * 0.45)); return [...bubble(m, [-0.06, 0.30 + Math.sin(t * 1.4) * 0.02, 0], 0.86 * e(0), 's1'), ...bubble(m, [0.10, -0.08 + Math.sin(t * 1.4 + 1) * 0.02, 0.06], 0.80 * e(1), 's2', -1), ...bubble(m, [-0.04, -0.44 + Math.sin(t * 1.4 + 2) * 0.02, 0.02], 0.80 * e(2), 's4')]; }
    const L = mult(m, place([-0.06, 0, 0], euler(0.12))); return [thing('slab', [0, 0, 0], ID, [0.86, 3.05, 0.18], { in: L, col: C.gold, rough: 0.6 }), thing('flat', [0, 0, 0.032], ID, [0.74, 0.92, 1], { in: L, art: art.list, rough: 0.8, noShadow: true }), ...badge(m, [0.34, 0.34, 0.12], 0.24 * Math.max(0.01, pop((o.age ?? 9) * 1.3 - 0.5)), euler(-0.2 + Math.sin(t * 1.6) * 0.2, 0, -0.06))];
  };

  // ---------- the six places ----------
  const worlds = {
    lunch(st) {
      const { u, t, tall } = st, l = lunch(st, false), leave = ease(0.30, 0.62, u);
      // the one being shown comes up beside him, the ones before it ride above everybody's heads
      const n = st.step, big = tall ? 0.50 : 0.52, perch = (i) => [(tall ? -0.50 : -0.92) + (i - 1) * (tall ? 0.25 : 0.275), (tall ? 1.90 : 1.84) + Math.sin((i - 1) / 4 * Math.PI) * 0.05 + Math.sin(t * 1.2 + i * 1.7) * 0.014, -0.15];
      for (let i = 1; i <= n; i++) {
        const front = st.show === i, f = st.focus[i], grow = Math.max(0.001, pop(st.age[i] * 1.25)) * (1 - ease(0, 1, leave * 1.6 - i * 0.08)), e = ease(0, 1, f);
        const p = add(lerp(perch(i), st.spot, e), [0, Math.sin(e * Math.PI) * 0.12, Math.sin(e * Math.PI) * 0.15]), m = place(add(p, [0, leave * 0.5, 0]), euler(mix(0.0, 0.16, e) + drift(t * 0.7, i) * 0.10, drift(t * 0.6, i + 3) * 0.05, drift(t * 0.8, i + 6) * 0.04), mix(0.22, big, e) * grow);
        if (grow > 0.01) l.things.push(...five(i, m, t, { age: st.age[i], told: st.age[1] > 1.5 }));
        if (front && e > 0.2 && grow > 0.05) l.glows.push({ at: add(p, [0, 0, -0.12]), size: big * 0.95, col: [1, 0.72, 0.42], alpha: 0.16 * e });
      }
      const wind = ease(0.36, 0.97, u), turnBack = wind * 9 + t * (1 - clamp(wind * 9)) * 0.0, show = 1 - ease(0.84, 0.93, u);
      l.things.push(...clockFace(12 + 21 / 60 - turnBack * 2.2, 21 + fract(t / 60) * 60 * 0.0 - turnBack * 60 * 2.2, show));
      const a = st.aside, keys = tall
        ? [[0, [0.02, 1.52, 4.3], [0.0, 1.06, -0.3], a, 0.86], [0.34, [0.15, 1.62, 3.6], [0.25, 1.2, -0.8], a, 0.86], [0.62, [0.9, 2.02, 0.4], [1.0, 2.08, -2.5], 0.3, 0.8], [0.84, [1.02, 2.12, -1.7], [1.02, 2.12, -4], 0, 0.74], [0.95, [1.02, 2.12, -2.25], [1.02, 2.12, -4], 0, 0.72], [1, CLOCK, [1.02, 2.12, -4], 0, 0.72]]
        : [[0, [-0.08, 1.84, 3.50], [0.0, 1.22, -0.4], a + 0.06, 0.66], [0.34, [0.15, 1.75, 2.9], [0.25, 1.25, -0.8], a, 0.68], [0.62, [0.9, 2.0, 0.3], [1.0, 2.08, -2.5], 0.3, 0.72], [0.84, [1.02, 2.12, -1.7], [1.02, 2.12, -4], 0, 0.72], [0.95, [1.02, 2.12, -2.25], [1.02, 2.12, -4], 0, 0.72], [1, CLOCK, [1.02, 2.12, -4], 0, 0.72]];
      return { scene: { light: { ...SUN, rim: [0.22, 0.2, 0.18] }, back: { low: [1.16, 1.08, 0.95], high: [1.16, 1.08, 0.95] }, sets: [{ name: 'lunch' }], people: l.crew, things: l.things, glows: l.glows, dust: { box: [4, 2.6, 3], mid: [0, 1.3, 0], t, col: [1, 0.9, 0.7], alpha: 0.22, n: 160, px: 6 } }, keys,
        door: { shape: 'coin', pos: CLOCK, R: ID, s: 0.302, from: 0.36, cover: [thing('coin', CLOCK, ID, 0.302, { art: art.clock, rough: 0.8, alpha: 1 - ease(0.66, 0.86, u) })] } };
    },

    class(st) {
      const { u, t, dt, tall } = st, A = who('class', 'arnav'), M = who('class', 'maya'), L = who('class', 'leo'), N = who('class', 'noor'), things = [], glows = [];
      const ask = ease(0.16, 0.30, u), tap = ease(0.40, 0.48, u) * (1 - ease(0.56, 0.64, u)), told = u > 0.50, face = ease(0.14, 0.24, u);
      const H = tall ? -0.16 : 0.12, P = tall ? [0.20, 1.16, 0.84] : [0.62, 1.18, 0.78], grow = pop((u - 0.15) * 9) * 1, open = ease(0.56, 0.67, u), rise = [0, ease(0, 1, grow) * 0.0 + (1 - clamp(grow)) * -0.35, 0];
      // the bell has gone: he is putting his bag on, and the other three are on their way out
      A.pose({ root: [H, 0.70 + Math.abs(Math.sin(t * 1.4)) * 0.004, 0.36], yaw: mix(-0.5, 0.18, face), look: u < 0.16 ? [-0.35, 1.72, -2.4] : u < 0.66 ? P : [P[0], P[1] + 0.02, P[2] + 0.6], lean: 0.03, tilt: drift(t * 0.5, 2) * 0.02, face: { smile: told ? 0.95 : mix(0.1, 0.55, ask), brow: ask * (1 - (told ? 1 : 0)) * 0.9, open: u > 0.18 && u < 0.28 ? 0.3 : 0 }, handR: { to: [H - 0.17, 1.02 + drift(t, 2) * 0.005, 0.53], point: norm([0.7, 0.7, 0.1]), palm: [0.2, 0, -1], curl: 0.9 }, handL: { to: lerp([H + 0.24, 0.66, 0.44], add(P, [-0.21, -0.17, 0.05]), Math.max(tap, ask * 0.3)), point: norm(lerp([0, -1, 0.15], [0.95, 0.22, 0.05], Math.max(tap, 0.01))), palm: norm(lerp([-0.9, 0, 0], [0.1, -0.3, -0.9], tap)), curl: mix(0.5, 0.95, tap), index: mix(0.5, 0.0, tap) } }, t, dt);
      const walk = t * 3.1, step = (q, x, z, yaw, s, up) => { const ph = walk + s * 2; const a = Math.sin(ph) * up, fwd = turn(euler(yaw), [0, 0, 1]), side = turn(euler(yaw), [1, 0, 0]), foot = (k) => { const p = ph + (k > 0 ? 0 : Math.PI), sw = Math.cos(p) * 0.15 * up; return { to: add(add(add([x, 0.075 + Math.max(0, Math.sin(p)) * 0.07 * up, z], side, k * 0.085), fwd, sw), UP, 0), tip: -Math.sin(p) * 0.25 * up }; }; return { root: [x, 0.695 + Math.abs(a) * 0.012, z], yaw, footL: foot(1), footR: foot(-1), twist: a * 0.08, arms: a }; };
      const go = out(u * 1.3), mw = step(M, mix(1.55, 2.6, go), mix(-0.15, -1.55, go), mix(2.6, 1.9, go) + 0.0, 1, go < 0.98 ? 1 : 0), lw = step(L, mix(0.95, 2.2, go), mix(0.35, -0.75, go), mix(2.4, 2.2, go), 2, go < 0.98 ? 1 : 0), nw = step(N, mix(-1.5, 1.2, go), mix(-0.55, -0.35, go), Math.PI / 2, 3, go < 0.98 ? 1 : 0);
      const arms = (q, w) => ({ handL: { to: add(add(w.root, turn(euler(w.yaw), [0.20, 0.02, 0.06 - w.arms * 0.10])), [0, 0, 0]), curl: 0.5 }, handR: { to: add(w.root, turn(euler(w.yaw), [-0.20, 0.02, 0.06 + w.arms * 0.10])), curl: 0.5 } });
      M.pose({ ...mw, ...arms(M, mw), look: u > 0.5 ? [H, 1.3, 0.3] : lw.root.map((v, i) => v + (i === 1 ? 0.6 : 0)), face: { smile: 0.9, open: chat(t, 3) * 0.5 } }, t, dt);
      L.pose({ ...lw, ...arms(L, lw), look: mw.root.map((v, i) => v + (i === 1 ? 0.6 : 0)), face: { smile: 0.7, open: chat(t, 8) * 0.5 } }, t, dt);
      N.pose({ ...nw, ...arms(N, nw), look: [2.6, 1.3, -1.2], face: { smile: 0.5 } }, t, dt);
      const bag = (q, col) => { const c = q.P[at.chest], r = q.R[at.chest]; return [thing('pack', add(c, turn(r, [0, -0.235, -0.165])), both(r, euler(Math.PI)), 0.92, { col, rough: 0.8 })]; };
      things.push(...bag(A, C.blue), ...bag(M, C.green), ...bag(L, C.ember), ...bag(N, C.gold));
      const pm = place(add(P, add(rise, [0, Math.sin(t * 1.3) * 0.012 * (1 - open), open * 0])), euler(mix(0.12, 0, open) * (tall ? 0.5 : 1), 0, drift(t, 3) * 0.02 * (1 - open)), 0.62 * Math.max(0.001, grow));
      things.push(thing('phone', [0, 0, 0], ID, 1, { in: pm, col: C.ink, rough: 0.32 })); if (u < 0.69) things.push(thing('screen', [0, 0, 0.030], ID, 1, { in: pm, art: art[told ? 'told' : 'ask'], glow: 0.22, rough: 0.5, noShadow: true }));
      if (tap > 0.3 || told) { const k = clamp((u - 0.46) * 9); if (k > 0 && k < 1) glows.push({ at: add(P, [0, 0.015, 0.05]), size: 0.1 + k * 0.5, col: [0.85, 0.35, 0.2], alpha: (1 - k) * 0.9, kind: 2, R: ID }); }
      glows.push({ at: add(P, [0, 0, -0.06]), size: 0.62 * clamp(grow), col: [1, 0.72, 0.42], alpha: 0.16 });
      things.push(thing('flat', [-0.35, 1.725, -2.452], ID, [3.04, 1.325, 1], { art: art.board, rough: 0.6, noShadow: true }));
      const open_ = add(P, [0, 0, 0.62 * 0.03]), a = st.aside;
      const keys = tall ? [[0, [0.1, 1.62, 4.4], [0.1, 1.6, 0], 0, 0.72], [0.14, [0.0, 1.5, 3.6], [-0.05, 1.15, 0], a * 0.8, 0.84], [0.36, [0.06, 1.34, 2.9], [0.02, 1.02, 0.4], a, 0.84], [0.66, [0.12, 1.28, 2.6], [0.06, 1.08, 0.5], a, 0.8], [0.88, add(open_, [0, 0, 0.55]), add(open_, [0, 0, -2]), 0, 0.72], [1, open_, add(open_, [0, 0, -2]), 0, 0.72]]
        : [[0, [0.1, 1.62, 4.1], [0.1, 1.6, 0], 0, 0.72], [0.14, [-0.1, 1.55, 3.2], [-0.05, 1.25, 0], a * 0.8, 0.72], [0.36, [0.08, 1.38, 2.45], [0.14, 1.14, 0.4], a * 0.6, 0.72], [0.66, [0.20, 1.34, 2.25], [0.22, 1.14, 0.5], a * 0.6, 0.7], [0.88, add(open_, [0, 0, 0.5]), add(open_, [0, 0, -2]), 0, 0.72], [1, open_, add(open_, [0, 0, -2]), 0, 0.72]];
      return { entry: { pos: [0.1, 1.62, tall ? 4.4 : 4.1], k: 3.2 }, scene: { light: { key: norm([-0.74, 0.6, 0.48]), keyCol: [1.5, 1.28, 1.0], sky: [0.46, 0.48, 0.5], ground: [0.36, 0.3, 0.24], rim: [0.25, 0.22, 0.18], mid: [0.5, 0.7, -0.1], reach: 2.3 }, back: { low: [1.16, 1.06, 0.92], high: [1.16, 1.06, 0.92] }, sets: [{ name: 'class' }], people: [A, M, L, N], things, glows, dust: { box: [5, 2.6, 4], mid: [0, 1.3, 0], t, col: [1, 0.9, 0.7], alpha: 0.26, n: 200, px: 6 } }, keys,
        door: { shape: 'screen', pos: open_, R: ID, s: 0.62, from: 0.68, cover: [thing('screen', open_, ID, 0.62, { art: art.told, glow: 0.22, rough: 0.5, alpha: 1 - ease(0.72, 0.84, u) })] } };
    },

    plan(st) {
      const { u, t, dt, tall } = st, A = who('plan', 'arnav'), things = [], glows = [], W = 1.74, B = [['bA', C.ember, 2], ['bG', C.green, 3], ['bD', C.gold, 4], ['bB', C.ember, 5], ['bE', C.mint, 0]];
      const home = (k) => [k * 2.02, 0.42 + k * 0.36, 0], top = (k) => home(k)[1] + 0.2125 * 1.12, bob = (k) => Math.sin(t * 0.9 + k * 1.3) * 0.018;
      B.forEach(([name, col], k) => { const e = pop((u + 0.045 - k * 0.022) * 11, 0.5), c = home(k), y = c[1] + bob(k) + (1 - e) * 2.6, press = Math.max(0, 1 - Math.abs(st.land - k) * 6) * 0; const m = place([c[0], y - press, c[2]], euler(0, 0, (1 - e) * 0.5), Math.max(0.01, clamp(e * 2))); things.push(...block(m, name, col, { size: [W, 1.4, 2.5], face: 1.28, aside: 0.22, glow: 0.10 })); });
      // the day as a flight of steps: he works, plays, eats, then finishes, hopping from one to the next
      const stops = [[0, 0.25], [0.345, 0.50], [0.59, 0.65], [0.74, 1.2]], X = [-0.60, -0.58, -0.56, -0.60]; let k = 0; while (k < 3 && u > stops[k][1]) k++; if (k && u < stops[k][0]) { k -= 1; } const nextK = Math.min(3, k + 1), h = k < 3 ? clamp((u - stops[k][1]) / (stops[k + 1][0] - stops[k][1])) : 0, hop = h > 0 && h < 1, he = ease(0, 1, h), sitting = (q) => (q === 0 || q === 3 ? 1 : 0), sit = mix(sitting(k), sitting(nextK), h < 0.5 ? 0 : 1) * (hop ? 1 - Math.sin(h * Math.PI) : 1), cur = h > 0.5 ? nextK : k;
      const px = mix(home(k)[0] + X[k], home(nextK)[0] + X[nextK], he), ty = mix(top(k) + bob(k), top(nextK) + bob(nextK), he), air = Math.sin(h * Math.PI), y = ty + mix(0.70, 0.115, sit) + air * 0.42, z = mix(0.02, 0.14, sit), play = cur === 1 && !hop, sad = ease(0.80, 0.88, u), kick = t * 2.6, by = Math.abs(Math.sin(kick));
      const dangling = (s) => ({ to: [px + s * 0.10 + Math.sin(t * 1.7 + s) * 0.01, mix(ty + 0.075 + air * 0.55, ty - 0.30 + Math.sin(t * 2.1 + s * 1.4) * 0.018, sit), mix(0.05 - s * air * 0.16, 0.42 + Math.sin(t * 2.1 + s * 1.4) * 0.05, sit)], tip: air * 0.5 + sit * 0.15 });
      const lap = [px - 0.02, y + 0.20, 0.40], look = hop ? [px + 0.8, y + 0.1, 0.4] : cur === 0 ? lap : cur === 1 ? [px - 0.02, ty + 0.35 + by * 0.62, 0.36] : cur === 2 ? [px, y + 0.5, 1.5] : sad > 0.3 ? st.cardAt || [px - 0.7, y + 0.6, 0.8] : lap, ab = bite(t / 3.6), mouth = mouthOf(A) || [px, y + 0.55, 0.2], wr = [lap[0] - 0.04 + fract(t * 0.5) * 0.10, lap[1] + 0.035 + Math.sin(t * 26) * 0.003, lap[2] + 0.02];
      const kickR = play ? Math.max(0, Math.cos(kick)) * (Math.floor(kick / Math.PI) % 2 ? 1 : 0) : 0, kickL = play ? Math.max(0, Math.cos(kick)) * (Math.floor(kick / Math.PI) % 2 ? 0 : 1) : 0, footK = (s, kk) => { const d = dangling(s); return play ? { to: add(d.to, [-s * 0.06 * kk, kk * 0.17, kk * 0.20]), tip: -kk * 0.5 } : d; };
      A.pose({ root: [px, y, z], yaw: mix(0, 0.5, air) + (play ? Math.sin(kick * 0.5) * 0.08 : 0), lean: sit * 0.16 + air * 0.22, hip: sit * -0.10, tilt: sad * Math.sin(t * 0.8) * 0.02, cock: sad * 0.16, look, face: { smile: hop || play ? 1 : cur === 2 ? 0.7 : sad > 0.3 ? -0.15 : 0.4, open: hop ? 0.6 : play ? by * 0.35 : cur === 2 && ab > 0.75 ? 0.6 : 0, worry: sad * 0.7, brow: hop ? 0.8 : sad * 0.4 }, footL: footK(1, kickL), footR: footK(-1, kickR),
        handR: hop ? { to: [px - 0.42, y + 0.34 + air * 0.16, 0.12], point: [-0.6, 0.8, 0.1], palm: [0, 0, 1], curl: 0.1 } : cur === 0 || (cur === 3 && sad < 0.3) ? { to: add(wr, [0, 0.03, 0]), point: norm([0.45, -0.45, 0.7]), palm: norm([0.6, -0.7, 0.1]), curl: 0.85, index: 0.5 } : play ? { to: [px - 0.36, y + 0.14 + by * 0.05, 0.14], point: [-0.6, -0.5, 0.5], curl: 0.3 } : cur === 2 ? { to: lerp([px - 0.20, y + 0.20, 0.26], add(mouth, [-0.06, -0.05, 0.05]), ab), point: norm([0.6, 0.35, 0.5]), palm: norm(lerp([0, 0.9, 0.4], [0.2, 0, -1], ab)), curl: 0.6 } : { to: add(mouth, [-0.10, -0.135, 0.00]), point: norm([0.55, 0.85, 0.1]), palm: norm([0.3, 0.1, -1]), curl: 0.9, index: 0.3, elbow: [-0.5, -0.8, 0.3] },
        handL: hop ? { to: [px + 0.42, y + 0.36 + air * 0.16, 0.12], point: [0.6, 0.8, 0.1], palm: [0, 0, 1], curl: 0.1 } : cur === 0 || cur === 3 ? { to: [px + 0.11, lap[1] + 0.0, lap[2] - 0.02], point: norm([-0.5, 0, 0.85]), palm: norm([-0.3, 0.9, 0]), curl: 0.35 } : play ? { to: [px + 0.36, y + 0.16 + by * 0.05, 0.14], point: [0.6, -0.5, 0.5], curl: 0.3 } : { to: [px + 0.21, y + 0.02, 0.10], curl: 0.5 } }, t, dt);
      if (!hop && (cur === 0 || cur === 3)) things.push(page(undefined, add(lap, [0.0, -0.005, 0.0]), both(euler(0, 0.42), TO_HIM), 0.27, cur === 0 ? 'rush' : 'sheet', [0.06, 0.02, 0.5], { glow: 0.12 }), ...(sad < 0.3 ? pencil(A) : []));
      const park = [home(1)[0] + 0.62, top(1) + bob(1) + 0.13, 0.02]; things.push(...ball(undefined, play ? [px + Math.sin(kick * 0.5) * 0.05, ty + 0.30 + by * 0.62, 0.36] : park, 0.125, euler(t * (play ? 1.4 : 0), t * (play ? 2.3 : 0))));
      const ap = home(2), tb = top(2) + bob(2); if (cur === 2 && !hop) things.push(...apple(A.grip('R', 0.055, 0, 0.065), 0.95)); else things.push(...apple([ap[0] + 0.52, tb + 0.065, 0.02], 1.1)); things.push(...carton([ap[0] + 0.24, tb, -0.02], 0.4, 1.3));
      if (u > 0.5) things.push(...badge(undefined, add(home(0), [0.62, 0.46 + bob(0), 0.1]), 0.17 * Math.max(0.01, pop((u - 0.3) * 10)), euler(Math.sin(t) * 0.25)));
      // question 7 comes up off the page
      const card = [home(3)[0] + (tall ? 0.16 : 0.62), top(3) + 1.06, 0.70], cs = tall ? 0.66 : 0.74, fly = ease(0.785, 0.865, u), cp = add(lerp(add(lap, [0.1, 0.02, 0.2]), add(card, [0, Math.sin(t * 1.2) * 0.015 * (1 - ease(0.88, 0.94, u)), 0]), fly), [Math.sin(fly * Math.PI) * 0.35, 0, Math.sin(fly * Math.PI) * 0.1]); st.cardAt = cp;
      if (fly > 0 && u < 0.885) things.push(page(undefined, cp, euler(mix(0.14, 0, ease(0.84, 0.88, u)), (1 - fly) * -1.1), mix(0.2, cs, fly), 'sheet', undefined, { glow: 0.3, noShadow: true }));
      const day = ease(0.1, 0.9, u), low = lerp(lerp([0.86, 0.56, 0.34], [0.92, 0.34, 0.18], ease(0.1, 0.5, u)), [0.34, 0.20, 0.34], ease(0.5, 0.95, u)), high = lerp(lerp([0.26, 0.46, 0.66], [0.42, 0.24, 0.40], ease(0.1, 0.5, u)), [0.06, 0.08, 0.20], ease(0.5, 0.95, u)), key = norm([mix(-0.5, 0.9, day), mix(0.75, 0.42, day), 0.55]);
      const ground = mult(place([3.2, -0.62, 0]), place([0, 0, 0], ID, [60, 1, 60])); things.push({ shape: 'ground', m: ground, col: lerp([0.86, 0.62, 0.44], [0.20, 0.13, 0.22], ease(0.4, 0.95, u)), rough: 1, noShadow: true });
      for (let i = 0; i < 9; i++) { const q = fract(i * 0.618), x = -6 + i * 2.3, s = 0.7 + q * 0.9; things.push(thing('ball', [x, -0.62 - s * 0.35, -4.5 - q * 5], ID, [s * 2.6, s, s * 1.6], { col: lerp([0.80, 0.50, 0.36], [0.16, 0.11, 0.22], ease(0.4, 0.95, u)), rough: 1, noShadow: true })); }
      const cx = along([[0.5], [1.45], [2.9], [4.3], [6.2], [6.3]], u * 5)[0], hy = (x) => 0.42 + (x / 2.02) * 0.36, a = st.aside + (tall ? 0 : 0.06), dz = tall ? 6.3 : 4.3, cam = (uu, x, d) => [uu, [x - 0.15, hy(x) + 1.22, d], [x + 0.05, hy(x) + 0.84, 0], a, tall ? 0.82 : 0.7];
      const keys = [[0, [0.5, 1.45, dz + 1.3], [0.5, 1.45, 0], 0, 0.72], cam(0.14, 0.05, dz), cam(0.28, 0.25, dz * 0.95), cam(0.42, 1.95, dz), cam(0.60, 3.95, dz), cam(0.78, 5.75, dz * 0.88), [0.93, add(card, [0, 0, 0.8]), add(card, [0, 0, -2]), 0, 0.72], [1, card, add(card, [0, 0, -2]), 0, 0.72]];
      return { entry: { pos: keys[0][1], k: 4 }, scene: { light: { key, keyCol: lerp(lerp([1.5, 1.2, 0.9], [1.6, 0.9, 0.55], ease(0.1, 0.5, u)), [0.75, 0.5, 0.62], ease(0.5, 0.95, u)), sky: lerp([0.5, 0.52, 0.55], [0.22, 0.22, 0.38], ease(0.35, 0.95, u)), ground: lerp([0.42, 0.30, 0.22], [0.16, 0.10, 0.14], ease(0.4, 0.95, u)), rim: lerp([0.35, 0.25, 0.15], [0.5, 0.25, 0.3], ease(0.3, 0.8, u)), mid: [px + 0.2, ty + 0.1, 0], reach: 2.6, fog: low, fogAt: [6, 0.085, 1, 0], lift: 1 }, back: { low, high, sun: [mix(-0.9, 0.7, day), mix(0.42, -0.02, day), -0.8, 220], sunCol: lerp([1.2, 0.8, 0.5], [1.2, 0.45, 0.25], day).map((v) => v * (1 - ease(0.75, 0.95, u))) }, people: [A], things, glows, dust: { box: [10, 4, 5], mid: [cx, 1.6, 0], t, col: [1, 0.85, 0.65], alpha: 0.4, n: 130, px: 7, rise: 0.02 } }, keys,
        door: { shape: 'page', pos: card, R: ID, s: cs, from: 0.885, cover: [thing('page', card, ID, cs, { art: art.sheet, glow: 0.3, rough: 0.85, two: true, alpha: 1 - ease(0.895, 0.935, u) })] } };
    },

    learn(st) {
      const { u, t, dt, tall } = st, A = who('learn', 'arnav'), things = [], glows = [], LN = 22, n = 84, flow = t * 0.55 + u * 9;
      const catchIt = ease(0.26, 0.46, u), steps = ease(0.52, 0.76, u), go = ease(0.80, 1, u), X = tall ? 0.16 : 0.46;
      // falling slowly through everything he has ever handed in
      for (let i = 0; i < n; i++) { const z = -fract((i * (LN / n) - flow) / LN + 100) * LN - 0.25, a = i * 0.74 + t * 0.05 + z * 0.10, rr = 1.75 + 0.55 * Math.sin(i * 2.3) + go * 0.6, edge = ease(-0.3, -1.6, z), near = ease(-LN, -LN + 4, z), s = (0.52 + 0.22 * Math.sin(i * 5.1)) * edge * near; if (s < 0.02) continue; const p = [Math.cos(a) * rr * (tall ? 0.72 : 1.15), Math.sin(a) * rr * (tall ? 1.15 : 0.92), z]; things.push(page(undefined, p, both(facing([0, 0, z + 3.2], p), euler(Math.sin(t * 0.7 + i) * 0.35, Math.cos(t * 0.6 + i * 2) * 0.3, i * 1.1 + t * 0.12 * (i % 2 ? 1 : -1))), s, ['old', 'done', 'rush', 'sheet'][i % 4], [0.18 * Math.sin(t * 0.9 + i), 0.14, t + i], { glow: 0.0 })); }
      const fx = X + Math.sin(t * 0.43) * 0.05 + go * 1.2, fy = (tall ? 0.20 : -0.02) + Math.sin(t * 0.61) * 0.05 + go * 0.7, c = [fx, fy, tall ? -3.1 : -2.55], tumble = (1 - ease(0, 0.34, u)) * 1.15, body = both(euler(-0.25 + Math.sin(t * 0.31) * 0.10, -0.10 + Math.sin(t * 0.37) * 0.08), euler(0, 0, 0.22 + tumble + Math.sin(t * 0.27) * 0.06)), W = (v) => add(c, turn(body, v));
      // the page that matters is pulled out of the stream and comes to him
      const start = [-1.9, 1.5, -6.5], rest = tall ? [-0.10, 0.12, -1.95] : [X - 0.82, 0.16, -1.95], pg = add(lerp(start, rest, catchIt), [0, Math.sin(catchIt * Math.PI) * 0.35 + go * 1.4, 0]), seen = ease(0.10, 0.20, u), swim = Math.sin(t * 0.8);
      const hold = ease(0.40, 0.5, u) * (1 - go), float = (s, a) => ({ to: W([s * (0.34 + Math.sin(t * 0.7 + s) * 0.03), 0.48 + Math.sin(t * 0.6 + s * 2) * 0.06 + a, 0.16 + Math.cos(t * 0.5 + s) * 0.05]), curl: 0.3, elbow: [s * 0.8, -0.5, -0.2] }), fr = float(-1, 0.06), fl = float(1, 0.12), pr = add(pg, tall ? [0.20, 0.10, 0.02] : [0.34, -0.06, 0.05]);
      A.pose({ root: c, turn: body, lean: 0.08 + swim * 0.04, twist: swim * 0.08, look: seen > 0.5 ? (steps > 0.55 ? [pg[0], pg[1] - 0.5, pg[2]] : pg) : [0, 0.5, 0.5], face: { smile: mix(mix(-0.1, 0.35, seen), 1, catchIt), open: u > 0.28 && u < 0.5 ? 0.55 : steps > 0.9 ? 0.5 : 0.05, brow: seen * 0.9, worry: (1 - seen) * 0.6 }, handR: hold > 0.01 ? { to: lerp(fr.to, pr, hold), point: norm(lerp([-0.3, 0.6, 0.4], [-0.9, 0.2, 0.3], hold)), palm: norm([0.1, 0.1, 1]), curl: 0.3 } : fr, handL: fl,
        footL: { to: W([0.15, -0.42 + Math.sin(t * 0.7) * 0.03, -0.20 + Math.sin(t * 0.55) * 0.05]), tip: 0.5, knee: [0.2, 0.1, 1] }, footR: { to: W([-0.13, -0.56 + Math.sin(t * 0.6 + 1) * 0.03, -0.02 + Math.cos(t * 0.5) * 0.05]), tip: 0.45, knee: [-0.15, 0.1, 1] } }, t, dt);
      const pR = both(euler(tall ? 0 : 0.14, 0, Math.sin(t * 0.7) * 0.03), euler((1 - catchIt) * 5)), ps = tall ? 0.38 : 0.62, pm = place(pg, pR, ps * clamp(catchIt * 3, 0.01, 1));
      if (u > 0.20 && go < 0.98) { things.push(page(pm, [0, 0, 0], ID, 1, 'old', [0.05, 0.03, t * 0.7], { glow: 0.55 })); things.push(...tag(mult(pm, place([0, 0.74, 0.08], euler(0, 0, Math.sin(t * 1.4) * 0.02), Math.max(0.01, pop((u - 0.43) * 9) * 1.1))), [0, 0, 0], 1)); glows.push({ at: add(pg, [0, 0, -0.08]), size: 1.15, col: [1, 0.62, 0.30], alpha: 0.42 * catchIt * (1 - go) }); }
      // the same three moves, carried across to the new question
      const qp = tall ? [0.0, -0.285 - go * 1.4, -1.75] : [X - 0.66, -0.52 - go * 1.4, -1.72], qg = pop((u - 0.50) * 9) * (1 - go), qs = tall ? 0.64 : 0.86; if (qg > 0.01) { const qm = place(qp, euler(tall ? 0 : 0.1, 0, Math.sin(t * 0.9) * 0.015), qs * Math.max(0.01, qg)); things.push(thing('slab', [0, 0, 0], ID, [1, 0.84, 0.16], { in: qm, col: C.cream, rough: 0.7 }), thing('flat', [0, 0, 0.027], ID, [0.95, 0.231, 1], { in: qm, art: art.q7, glow: 0.25, rough: 0.8, noShadow: true }));
        for (let i = 0; i < 3; i++) { const k = ease(0.54 + i * 0.06, 0.64 + i * 0.06, u), a = add(pg, turn(pR, [-0.43 * ps, (0.11 - i * 0.222) * ps, 0.05])), b = add(qp, [(-0.30 + i * 0.30) * qs, 0.20 * qs, 0.06]), p = add(lerp(a, b, k), [-Math.sin(k * Math.PI) * 0.25, 0, Math.sin(k * Math.PI) * 0.25]), r = 0.030 + 0.018 * k; if (k > 0) { things.push(thing('ball', p, ID, r, { col: C.ember, glow: 0.9, rough: 0.4, noShadow: true })); glows.push({ at: p, size: 0.16, col: [1, 0.45, 0.2], alpha: 0.6 * (1 - go) }); } }
        if (u > 0.74) things.push(...badge(undefined, add(qp, [0.47 * qs, 0.15 * qs, 0.10]), 0.11 * Math.max(0.01, pop((u - 0.74) * 12)) * (1 - go), euler(Math.sin(t * 1.3) * 0.2))); }
      const end = [0, 0, -13], R_ = 0.95, lampOn = ease(0.0, 0.5, u);
      glows.push({ at: add(end, [0, 0, -0.5]), size: 5.2, col: [1, 0.66, 0.36], alpha: 0.30 + 0.25 * lampOn }, { at: [fx - 0.2, fy + 0.3, -4.2], size: 2.6, col: [0.45, 0.42, 1.0], alpha: 0.16 });
      const a = st.aside, keys = [[0, [0, 0, 0], [0, 0, -2], 0, 0.72], [0.16, [0, 0.10, 0.25], [0, 0.10, -3], a, 0.74], [0.5, [tall ? 0 : -0.12, 0.08, 0.15], [0, 0.04, -3], a, tall ? 0.80 : 0.72], [0.78, [0, 0.02, 0.05], [0, 0, -3], a * 0.9, 0.74], [0.86, [0, 0, -2.6], [0, 0, -15], 0, 0.72], [0.93, [0, 0, -7.9], [0, 0, -15], 0, 0.72], [1, end, [0, 0, -15], 0, 0.72]];
      return { entry: { pos: [0, 0, 0], k: 2.2 }, scene: { light: { key: norm([-0.45, 0.6, 0.75]), keyCol: [1.25, 1.02, 0.86], sky: [0.20, 0.20, 0.42], ground: [0.30, 0.15, 0.12], rim: [0.75, 0.42, 0.28], noShadow: true, fog: [0.020, 0.018, 0.055], fogAt: [3.5, 0.10, 1, 0] }, back: { low: [0.018, 0.014, 0.045], high: [0.030, 0.030, 0.085] }, people: [A], things, glows, dust: { box: [6, 5, 12], mid: [0, 0, -5], t, col: [1, 0.8, 0.6], alpha: 0.9, n: 420, px: 7, rise: -0.02 } }, keys,
        door: { shape: 'coin', pos: end, R: ID, s: R_, from: 0.10, cover: [thing('coin', end, ID, R_, { col: [1.0, 0.72, 0.42], glow: 1.6, rough: 1, alpha: 1 - ease(0.80, 0.90, u) })] } };
    },

    together(st) {
      const { u, t, dt, tall } = st, things = [], glows = [], people = [], ROOM = { arnav: [-1, 1.61, 1], maya: [1, 1.61, -1], leo: [-1, 0, 1], noor: [1, 0, -1] };
      const says = [['arnav', 's1', 0.16, 0.40], ['maya', 's2', 0.25, 0.46], ['noor', 's3', 0.34, 0.58], ['arnav', 's4', 0.46, 0.66]], talking = says.filter((s) => u > s[2] - 0.01 && u < s[2] + 0.11).map((s) => s[0]);
      for (const [name, [, fl, dir]] of Object.entries(ROOM)) {
        const q = who('home', name), px = -dir * 1.235, root = [px, fl + 0.49, -0.62], yaw = dir * Math.PI / 2, F = (x, y, z) => add([px, fl + y, -0.62], turn(euler(yaw), [x, 0, z])), speak = talking.includes(name), other = talking[0] && !speak ? ROOM[talking[0]] : null;
        const turnOut = speak ? 0.75 : other ? 0.45 : 0.18 + 0.15 * drift(t * 0.4, name.length), face = F(0, 1.15, 0.6), cam = [0, 1.7, 5], look = lerp(face, cam, turnOut), wr = F(-0.05 + fract(t * 0.5 + name.length) * 0.08, TOP + 0.045, 0.36 + Math.sin(t * 25) * 0.004);
        q.pose({ root, yaw: yaw - dir * 0.28, floor: fl, lean: 0.16, look: speak || other || swing(t / 6, name.length) > 0.6 ? look : F(0, 0.7, 0.42), face: { smile: speak ? 0.8 : other ? 0.65 : 0.35, open: speak ? chat(t, name.length) * 0.9 : 0, brow: speak ? 0.6 : 0, worry: name === 'arnav' && u < 0.36 ? 0.7 : 0 }, handR: name === 'noor' && speak ? { to: F(-0.2, 1.0 + drift(t * 2, 2) * 0.05, 0.34), point: [0.2, 0.9, 0.5], palm: [0, 0.2, 1], curl: 0.1 } : { to: wr, point: turn(euler(yaw), norm([0.42, -0.42, 0.8])), palm: norm([0, -1, 0.1]), curl: 0.8, index: 0.5 }, handL: speak ? { to: F(0.24, 0.98 + drift(t * 1.7, 1) * 0.06, 0.32), point: norm([dir * 0.3, 0.8, 0.6]), palm: [0, 0.3, 1], curl: 0.15 } : { to: F(0.15, TOP + 0.035, 0.34), point: turn(euler(yaw), [-0.45, 0, 0.9]), palm: [0, -1, 0], curl: 0.2 } }, t, dt); people.push(q);
        const h = q.P[at.head], hr = q.R[at.head], hp = add(h, turn(hr, sub([0, 1.325, 0.0], J[at.head]))); things.push(thing('headset', hp, hr, 1.0, { col: name === 'noor' ? C.cream : C.ink, rough: 0.4 }), thing('pads', hp, hr, 1.0, { col: C.ember, rough: 0.7 }));
        things.push(thing('laptop', F(0.02, TOP - 0.02, 0.60), euler(yaw + Math.PI), 0.9, { col: C.steel, rough: 0.35 }), page(undefined, F(0, TOP + 0.002, 0.36), both(euler(yaw), TO_HIM), 0.2, 'sheet', [0, 0, 0], { glow: 0.05 }));
        glows.push({ at: F(0.02, 0.95, 0.5), size: 0.75, col: [1, 0.66, 0.34], alpha: 0.13 + (speak ? 0.16 : 0) });
      }
      // what they say floats up out of each room, and light runs between whoever is talking
      const big = tall ? 0.86 : 0.95, spots = { arnav: [-0.72, 3.06, 0.40], maya: [0.98, 3.02, 0.40], leo: [-0.9, 1.5, 0.4], noor: [0.60, 1.64, 0.40] };
      says.forEach(([name, word, a, b], i) => { const g = pop((u - a) * 12) * (1 - ease(b, b + 0.03, u)); if (g > 0.01) things.push(...bubble(undefined, add(spots[name], [0, Math.sin(t * 1.3 + i) * 0.02, 0]), big * g, word, name === 'arnav' ? 1 : -1, euler(0, 0, Math.sin(t + i) * 0.015))); });
      const heads = ['arnav', 'maya', 'noor', 'leo'].map((k) => add(people.find((q) => q.mesh === k).P[at.head], [0, 0.1, 0.5])), link = ease(0.10, 0.22, u) * (1 - ease(0.84, 0.9, u)); for (let i = 0; i < 4; i++) { const a = heads[i], b = heads[(i + 1) % 4]; for (let k = 0; k < 9; k++) { const x = fract(k / 9 + t * 0.10), p = add(lerp(a, b, x), [0, 0, 0.25 + Math.sin(x * Math.PI) * 0.25]); glows.push({ at: p, size: 0.055, col: [1, 0.74, 0.42], alpha: link * Math.sin(x * Math.PI) * 0.9 }); } }
      // and the part he had help with goes on a list, to be asked about again tomorrow
      const lg = pop((u - 0.62) * 8) * (1 - ease(0.84, 0.9, u)), lp = tall ? [0, 1.45, 1.5] : [0.15, 1.72, 1.6]; if (lg > 0.01) { const m = place(add(lp, [0, Math.sin(t * 1.1) * 0.015 - (1 - clamp(lg)) * 0.6, 0]), euler(-0.16 + Math.sin(t * 0.6) * 0.05), (tall ? 0.95 : 1.05) * Math.max(0.01, lg)); things.push(thing('slab', [0, 0, 0], ID, [0.84, 3.15, 0.16], { in: m, col: C.cream, rough: 0.7 }), thing('flat', [0, 0, 0.028], ID, [0.76, 0.99, 1], { in: m, art: art.list, glow: 0.5, rough: 0.8, noShadow: true }), ...badge(m, [0.42, 0.50, 0.08], 0.13 * Math.max(0.01, pop((u - 0.68) * 9)), euler(Math.sin(t * 1.4) * 0.25))); glows.push({ at: add(lp, [0, 0, -0.2]), size: 1.3, col: [1, 0.66, 0.36], alpha: 0.25 * clamp(lg) }); }
      const W = [0, 3.53, 0.19], a = st.aside, far = tall ? 8.6 : 6.4, keys = [[0, [0, 1.95, far + 1.6], [0, 1.95, 0], 0, 0.72], [0.14, [0, 1.85, far], [0, 1.72, 0], a, 0.72], [0.40, [0.1, 1.85, far * 0.84], [0.0, 1.74, -0.3], a, 0.70], [0.64, [0.0, 1.85, far * 0.82], [0.0, 1.74, -0.3], a, 0.70], [0.80, [0, 2.3, far * 0.8], [0, 2.1, 0], a * 0.8, 0.72], [0.92, [0, 3.50, 1.5], add(W, [0, 0, -2]), 0, 0.72], [1, W, add(W, [0, 0, -2]), 0, 0.72]];
      glows.push({ at: add(W, [0, 0, 0.05]), size: 0.55, col: [1, 0.8, 0.5], alpha: 0.5 * (1 - ease(0.86, 0.95, u)) }, { at: [2.5, 4.9, -5], size: 1.7, col: [0.55, 0.65, 1], alpha: 0.28 }); things.push(thing('ball', [2.5, 4.9, -5.2], ID, 0.42, { col: [1, 0.96, 0.84], glow: 1.1, rough: 1, noShadow: true }));
      return { entry: { pos: keys[0][1], k: 1.6 }, scene: { light: { key: norm([-0.2, 0.75, 0.62]), keyCol: [0.85, 0.62, 0.42], sky: [0.38, 0.30, 0.26], ground: [0.34, 0.24, 0.17], rim: [0.45, 0.30, 0.2], mid: [0, 1.5, -0.4], reach: 2.5, noShadow: false }, back: { low: [0.13, 0.13, 0.28], high: [0.02, 0.035, 0.11] }, sets: [{ name: 'rooms', dark: 1 }], people, things, glows, dust: { box: [16, 9, 10], mid: [0, 4, -6], t, col: [0.9, 0.9, 1], alpha: 1, n: 500, px: 6, rise: 0 } }, keys,
        door: { shape: 'coin', pos: W, R: ID, s: 0.172, from: 0.84, cover: [thing('coin', W, ID, 0.172, { col: [1, 0.85, 0.6], glow: 1.5, rough: 1, alpha: 1 - ease(0.87, 0.94, u) })] } };
    },

    keep(st) {
      const { u, t, tall } = st, l = lunch({ ...st, step: 5, calm: 1 }, true), a = st.aside;
      l.things.push(...clockFace(12.2, 12, 1), thing('coin', CLOCK, ID, 0.302, { art: art.clock, rough: 0.8, noShadow: true }));
      // one question the next day, and he gets it without help
      const q = pop((u - 0.10) * 7) * (1 - ease(0.36, 0.42, u)); if (q > 0.01) { const m = place(add(tall ? [0, 1.66, 0.1] : [-0.30, 1.66, 0.05], [0, Math.sin(t * 1.2) * 0.012, 0]), euler(0.06), (tall ? 0.92 : 1.0) * Math.max(0.01, q)); l.things.push(thing('slab', [0, 0, 0], ID, [1, 0.70, 0.16], { in: m, col: C.cream, rough: 0.7 }), thing('flat', [0, 0, 0.027], ID, [0.96, 0.189, 1], { in: m, art: art.kq, glow: 0.12, rough: 0.8, noShadow: true }), ...badge(m, [0.46, 0.10, 0.07], 0.10 * Math.max(0.01, pop((u - 0.24) * 10)), euler(Math.sin(t * 1.4) * 0.2))); }
      const big = place([tall ? 0 : -0.05, (tall ? 2.0 : 1.94) + Math.sin(t * 0.9) * 0.015, -0.7], euler(Math.sin(t * 0.5) * 0.14 + st.pointer[0] * 0.25, -st.pointer[1] * 0.15), tall ? 0.72 : 0.72); if (u > 0.38) l.things.push(...mark(big, clamp((u - 0.38) / 0.36)));
      const keys = [[0, [0.0, 1.62, 3.9], [0, 1.62, 0], 0, 0.72], [0.18, tall ? [0, 1.55, 4.4] : [-0.05, 1.50, 3.3], [0, 1.2, -0.3], a, tall ? 0.84 : 0.72], [0.6, tall ? [0.05, 1.66, 4.5] : [0.05, 1.56, 3.45], [0, 1.34, -0.4], a, tall ? 0.84 : 0.72], [1, tall ? [0, 1.62, 4.3] : [0.15, 1.52, 3.3], [0, 1.36, -0.4], a, tall ? 0.84 : 0.72]];
      return { entry: { pos: keys[0][1], k: 6 }, scene: { light: { ...SUN, keyCol: [1.6, 1.34, 1.0] }, back: { low: [1.16, 1.08, 0.95], high: [1.16, 1.08, 0.95] }, sets: [{ name: 'lunch' }], people: l.crew, things: l.things, glows: l.glows, dust: { box: [4, 2.6, 3], mid: [0, 1.3, 0], t, col: [1, 0.9, 0.7], alpha: 0.26, n: 200, px: 6 } }, keys };
    },
  };

  // ---------- camera, doorways and timing ----------
  const camera = (keys, u, st) => {
    let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++; const x = i + clamp((u - keys[i][0]) / (keys[i + 1][0] - keys[i][0])), pos = along(keys.map((k) => k[1]), x), aim = along(keys.map((k) => k[2]), x), f = Math.min(keys.length - 1, i + 1), s = x - i, free = clamp(1 - ease(0.72, 0.88, u)) * ease(0, 0.1, u + (st.first ? 1 : 0));
    const shift = mix(keys[i][3], keys[f][3], ease(0, 1, s)), fov = mix(keys[i][4], keys[f][4], s), sway = [st.pointer[0] * 0.16 * free + drift(st.t * 0.25, 1) * 0.02 * free, st.pointer[1] * 0.09 * free + drift(st.t * 0.22, 4) * 0.012 * free, 0];
    const p = add(pos, sway); return { pos: p, R: facing(p, add(aim, sway, 0.25)), fov, shift, aspect: st.aspect };
  };
  const through = (cam, door, entry) => ({ ...cam, pos: add(entry.pos, unturn(door.R, sub(cam.pos, door.pos)), entry.k), R: both([[door.R[0][0], door.R[1][0], door.R[2][0]], [door.R[0][1], door.R[1][1], door.R[2][1]], [door.R[0][2], door.R[1][2], door.R[2][2]]], cam.R) });
  const ready = (cam, st) => { cam.vp = mult(lens(cam.fov, cam.aspect, 0.03, 120, st.tall ? 0 : cam.shift, st.tall ? cam.shift : st.lift || 0), view(cam.pos, cam.R)); return cam; };
  const hero = { step: 0, show: 0, age: [0, 0, 0, 0, 0, 0], focus: [0, 0, 0, 0, 0, 0], calm: 0, clock: 0, want: 0, since: 9, pick: 0 }, START = 2.2, EACH = 2.7;

  return {
    hero,
    replay() { Object.assign(hero, { step: 0, show: 0, calm: 0, clock: 0, want: 0, since: 9, pick: 0, idle: false }); hero.age.fill(0); hero.focus.fill(0); },
    length: START + EACH * 5 + 0.6,
    jump(k) { hero.want = k; hero.pick = 9; },
    // middle keeps the scene in the middle of the picture, for the stills that stand in when nothing can move.
    // where: 0 to 6, the whole part is the place and the rest is how far into it. Returns what the page should highlight.
    frame({ where, t, dt, pointer = [0, 0], aspect, width, height, px = 1, gl, middle }) {
      const i = Math.min(PLACES.length - 1, Math.floor(where)), u = clamp(where - i), tall = aspect < 0.9, aside = middle ? 0 : tall ? (i ? 0.2 : -0.4) : aspect < 1.25 ? 0.12 : 0.34;
      const base = { t, dt, pointer, aspect, tall, land: 9, lift: i === 0 && !tall ? 0.06 * (1 - ease(0.2, 0.7, u)) : 0 };
      if (i === 0) {
        hero.clock += dt; const auto = clamp(Math.floor((hero.clock - START) / EACH) + 1, 0, 5), done = hero.clock > START + EACH * 5 + 0.4; hero.step = Math.max(hero.step, auto); hero.pick = Math.max(0, hero.pick - dt);
        const lazy = (Math.floor((hero.clock - START - EACH * 5) / 4.5) % 6), show = hero.pick > 0 ? hero.want : done ? (lazy > 0 ? lazy : 0) : auto; if (hero.pick > 0) hero.step = Math.max(hero.step, hero.want); if (show !== hero.show) { hero.show = show; hero.since = 0; } hero.since += dt;
        for (let k = 1; k <= 5; k++) { if (k <= hero.step) hero.age[k] += dt; hero.focus[k] += clamp((hero.show === k ? 1 : 0) - hero.focus[k], -dt * 1.9, dt * 1.9); } hero.calm += clamp((hero.step >= 5 && hero.age[5] > 1.2 ? 1 : 0) - hero.calm, -dt, dt * 0.9); hero.idle = done;
      }
      const s = hero.since, lst = { ...base, first: i === 0, step: hero.step, show: hero.show, age: hero.age, focus: hero.focus, calm: hero.calm, idle: hero.idle && !hero.show, near: Math.hypot(...pointer) > 0.02, act: ease(0, 0.4, s) * (1 - ease(2.0, 2.6, s)), reach: ease(0.55, 0.95, s) * (1 - ease(1.5, 1.95, s)), gasp: ease(0, 0.15, s) * (1 - ease(0.5, 0.9, s)), spot: tall ? [-0.34, 1.36, 0.36] : [-0.45, 1.36, 0.30], pointer3: [pointer[0] * 1.6, 1.25 + pointer[1] * 0.8, 1.6] };
      const A = worlds[PLACES[i]]({ ...lst, u, aside }), cam = camera(A.keys, u, { ...base, first: i === 0 }); ready(cam, base);
      const need = { class: 'class', together: 'rooms' }[PLACES[i + 1]], d = A.door, open = d && i < 5 && u > d.from && (!need || R.has(need)), near = open ? cam.pos[2] - d.pos[2] : 9; let B, camB;
      if (open) { B = worlds[PLACES[i + 1]]({ ...lst, u: 0, aside }); camB = ready(through(cam, d, B.entry), base); }
      const gone = open && near < 0.045;
      if (!gone) R.shadows(A.scene, 0); if (B) R.shadows(B.scene, 1);
      gl.viewport(0, 0, width, height); gl.clearColor(0.9, 0.9, 0.88, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      if (gone) R.draw(B.scene, camB, { px });
      else { R.draw(A.scene, cam, { px }); if (open) { R.door(d.shape, place(d.pos, d.R, d.s), cam); if (!d.cover.length || d.cover[0].alpha < 0.999) R.draw(B.scene, camB, { px }); if (d.cover[0].alpha > 0.002) R.cover(A.scene, cam, d.cover); R.shut(); } }
      return { place: i, u, step: hero.step, show: hero.show, done: hero.idle };
    },
  };
}
