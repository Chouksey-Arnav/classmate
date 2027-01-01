import { ID, add, both, blendR, clamp, cross, dot, drift, euler, frame, len, lerp, mix, mul, norm, spin, sub, turn, unturn } from './maths.js';

// Moves one student. Nothing is recorded: each frame works out where the body should be from a few wishes ("left hand
// on the page", "look at the clock"), so people can react to the mouse and never repeat themselves exactly.
const S = Math.SQRT1_2;
export function makePerson(meta, mesh, seed = 1) {
  const at = Object.fromEntries(meta.bones.map((b, i) => [b, i])), J = meta.joints, n = meta.bones.length;
  const d = (a, b) => len(sub(J[at[a]], J[at[b]]));
  const arm = { L: [d('uaL', 'faL'), d('faL', 'haL')], R: [d('uaR', 'faR'), d('faR', 'haR')] }, leg = [d('thL', 'shL'), d('shL', 'ftL')];
  const P = new Array(n), R = new Array(n), skin = new Float32Array(n * 12);
  const now = { look: null, eyes: [0, 0], face: { blink: 0, gx: 0, gy: 0, smile: 0, open: 0, brow: 0, worry: 0, blush: 0.4 } };
  let nextBlink = 1 + seed * 0.7, blinkAt = -9, dart = [0, 0], nextDart = 0;

  // two bone reach. bind is the limb's resting direction, hinge the way its joint folds.
  const reach = (root, goal, l, pole, bind, hinge) => {
    let v = sub(goal, root), D = clamp(len(v), 0.05, (l[0] + l[1]) * 0.995); v = norm(v);
    const c = clamp((l[0] * l[0] + D * D - l[1] * l[1]) / (2 * l[0] * D), -1, 1), side = norm(sub(pole, mul(v, dot(pole, v))));
    const u = add(mul(v, c), side, Math.sqrt(1 - c * c)), mid = add(root, u, l[0]), end = add(root, v, D), f = norm(sub(end, mid));
    const H = norm(cross(u, f)), B = frame(bind, hinge), un = (x) => both(frame(x, H), [[B[0][0], B[1][0], B[2][0]], [B[0][1], B[1][1], B[2][1]], [B[0][2], B[1][2], B[2][2]]]);
    return { mid, end, ua: un(u), fa: un(f), f };
  };

  // Wishes change in an instant, bodies don't: every hand, foot and lean is pulled toward its wish by a spring.
  const springs = {};
  const follow = (key, want, dt, pull) => {
    const s = springs[key]; if (!s || dt > 0.2) { springs[key] = { x: want.slice(), v: want.map(() => 0) }; return want; }
    for (let k = Math.ceil(dt * 120), h = dt / k; k > 0; k--) for (let i = 0; i < want.length; i++) { s.v[i] += ((want[i] - s.x[i]) * pull * pull - 2 * pull * s.v[i]) * h; s.x[i] += s.v[i] * h; }
    return s.x;
  };

  return {
    now, at, P, R, skin, mesh,
    // where a point held in the hand ends up: along the fingers, toward the thumb, out of the palm
    grip(k, a = 0.07, b = 0, c = 0.03) { const s = k === 'L' ? 1 : -1, i = at['ha' + k]; return add(P[i], turn(R[i], [s * S * a - s * S * c, -S * a - S * c, b])); },
    pose(w, t, dt) {
      const F = now.face, root = w.root, yaw = w.yaw || 0, br = Math.sin(t * 1.55 + seed * 2) * (w.breath ?? 1), sway = drift(t * 0.8, seed);
      // trunk
      const [lean, tilt0, twist0, hip, cock, lift, hug, nod0] = follow('trunk', [w.lean || 0, w.tilt || 0, w.twist || 0, w.hip || 0, w.cock || 0, w.shrug || 0, w.hug || 0, w.nod || 0], dt, 12);
      const base = w.turn ? both(w.turn, euler(yaw)) : euler(yaw), tilt = tilt0 + sway * 0.018, twist = twist0 + drift(t * 0.6, seed + 3) * 0.03;
      const set = (b, p, r) => { P[at[b]] = p; R[at[b]] = r; }, kid = (par, b, r) => set(b, add(P[at[par]], turn(R[at[par]], sub(J[at[b]], J[at[par]]))), r);
      set('pelvis', root, both(base, euler(0, hip)));
      kid('pelvis', 'spine', both(R[at.pelvis], euler(twist * 0.4, lean * 0.45, tilt * 0.5)));
      kid('spine', 'chest', both(R[at.spine], euler(twist * 0.6, lean * 0.55 - br * 0.012, tilt * 0.5)));
      // head and eyes: the eyes get there first, the head follows, and neither holds perfectly still
      kid('chest', 'neck', ID); const chest = R[at.chest], eye = add(P[at.neck], [0, 0.22, 0]);
      let aim = [0, 0];
      if (w.look) { const q = unturn(chest, norm(sub(w.look, eye))); aim = [Math.atan2(q[0], q[2]), -Math.asin(clamp(q[1], -1, 1))]; }
      aim = [clamp(aim[0], -1.25, 1.25), clamp(aim[1], -0.7, 0.95)];
      const k = 1 - Math.exp(-dt * (w.quick || 5.5)); now.look = now.look ? lerp(now.look, aim, k) : aim; now.eyes = lerp(now.eyes, aim, 1 - Math.exp(-dt * 22));
      const nod = nod0 + drift(t * 1.1, seed + 7) * 0.02, hy = now.look[0] * 0.8 + drift(t * 0.9, seed + 5) * 0.025, hp = now.look[1] * 0.78 + nod;
      R[at.neck] = both(chest, euler(hy * 0.35, hp * 0.35, cock * 0.4)); kid('neck', 'head', both(chest, euler(hy, hp, cock + sway * 0.02)));
      // face
      if (t > nextDart) { dart = [drift(t * 9, seed) * 0.05, drift(t * 7, seed + 2) * 0.035]; nextDart = t + 0.5 + Math.abs(drift(t * 3, seed)) * 1.8; }
      if (t > nextBlink) { blinkAt = t; nextBlink = t + 2 + (1 + drift(t * 5, seed)) * 1.9; }
      const b = (t - blinkAt) / 0.17, want = { smile: 0.25, open: 0, brow: 0, worry: 0, blush: 0.4, squint: 0, ...w.face };
      F.blink = Math.max(b > 0 && b < 1 ? Math.sin(b * Math.PI) ** 0.7 : 0, want.squint);
      const fk = 1 - Math.exp(-dt * 9); for (const q of ['smile', 'brow', 'worry', 'blush']) F[q] = mix(F[q], want[q], fk); F.open = mix(F.open, want.open, 1 - Math.exp(-dt * 24));
      F.gx = clamp((now.eyes[0] - now.look[0] * 0.8) * 1.5 + dart[0], -1, 1); F.gy = clamp(-(now.eyes[1] - now.look[1] * 0.78) * 1.5 + dart[1], -1, 1);
      // arms
      for (const K of ['L', 'R']) {
        const s = K === 'L' ? 1 : -1, h = w['hand' + K] || {}, bind = [s * S, -S, 0], back = [s * S, S, 0], U = at['ua' + K];
        const shrug = lift * 0.03 + br * 0.0025; P[U] = add(P[at.chest], turn(chest, add(sub(J[U], J[at.chest]), [s * -hug * 0.02, shrug, hug * 0.03])));
        const goal0 = h.to || add(P[U], turn(chest, [s * (0.07 + drift(t * 0.7, seed + s) * 0.01), -0.40, 0.07])), goal = add(root, turn(base, follow('hand' + K, unturn(base, sub(goal0, root)), dt, 20))), pole = norm(turn(base, follow('elbow' + K, h.elbow || unturn(base, turn(chest, norm([s * 0.75, -0.55, -0.45]))), dt, 12)));
        const r = reach(P[U], goal, arm[K], pole, bind, cross(bind, [0, 0, 1]));
        R[U] = r.ua; P[at['fa' + K]] = r.mid; P[at['ha' + K]] = r.end;
        // the hand: which way the fingers point and which way the palm faces
        const fd = norm(turn(base, follow('point' + K, unturn(base, h.point ? norm(h.point) : r.f), dt, 18))), pn = norm(turn(base, follow('palm' + K, unturn(base, h.palm || turn(chest, [-s, 0, 0.15])), dt, 18))), [fold, first] = follow('curl' + K, [h.curl ?? 0.45, h.index ?? h.curl ?? 0.35], dt, 16), want3 = frame(fd, mul(pn, -1)), b3 = frame(bind, back), RH = both(want3, [[b3[0][0], b3[1][0], b3[2][0]], [b3[0][1], b3[1][1], b3[2][1]], [b3[0][2], b3[1][2], b3[2][2]]]);
        R[at['ha' + K]] = RH; const q = unturn(r.fa, turn(RH, back)), tw = Math.atan2(dot(q, [0, 0, 1]), dot(q, back)) * 0.55; R[at['fa' + K]] = both(r.fa, spin(bind, -s * tw * s));
        const curl = (c) => both(RH, spin([0, 0, 1], -s * c)); kid('ha' + K, 'fi' + K, curl(fold)); kid('ha' + K, 'ix' + K, curl(first));
      }
      // legs
      for (const K of ['L', 'R']) {
        const s = K === 'L' ? 1 : -1, f = w['foot' + K] || {}, T = at['th' + K]; P[T] = add(P[at.pelvis], turn(R[at.pelvis], sub(J[T], J[at.pelvis])));
        const goal0 = f.to || add(add(root, turn(base, [s * 0.1, 0, 0.01])), [0, (w.floor || 0) + 0.075 - root[1], 0]), goal = add(root, turn(base, follow('foot' + K, unturn(base, sub(goal0, root)), dt, 30))), r = reach(P[T], goal, leg, f.knee ? turn(base, f.knee) : turn(base, [s * 0.14, 0.12, 1]), [0, -1, 0], [1, 0, 0]);
        R[T] = r.ua; P[at['sh' + K]] = r.mid; R[at['sh' + K]] = r.fa; P[at['ft' + K]] = r.end; R[at['ft' + K]] = f.R || both(euler(Math.atan2(base[2][0], base[2][2]) + s * 0.14), euler(0, f.tip || 0));
      }
      for (let i = 0; i < n; i++) { const r = R[i], o = sub(P[i], turn(r, J[i])), j = i * 12; for (let a = 0; a < 3; a++) { skin[j + a * 4] = r[0][a]; skin[j + a * 4 + 1] = r[1][a]; skin[j + a * 4 + 2] = r[2][a]; skin[j + a * 4 + 3] = o[a]; } }
      return this;
    },
  };
}
export { blendR };
