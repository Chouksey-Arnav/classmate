// The student (and the rest of the class): a 13 bone figure whose skin is carved from soft maths shapes at load.
// No model file. Poses are lists of angles, mixed by weight.
import { sin, cos, min, max, abs, hypot, clamp, lerp, add, sub, dot3, norm, srgb, move, rotX, rotY, rotZ, chain, at, stiffInverse } from './maths';

// a pose is 21 numbers: lean, twist, nod, tilt, look, then each arm (swing, out, elbow, inward), each leg (swing, out, knee, ankle)
const poses = {
  rest: () => [.02, 0, .02, 0, 0, .05, .14, .15, 0, .05, .14, .15, 0, 0, .04, 0, 0, 0, .04, 0, 0],
  sit: () => [.16, 0, .22, 0, 0, .62, .2, 1.05, .55, .72, .16, .95, .5, 1.45, .1, 1.42, 0, 1.5, .1, 1.5, 0],
  float: (t) => [.02 + .06 * sin(t * .7), .1 * sin(t * .5), .1 + .14 * sin(t * .6 - .6), .1 * sin(t * .45), .15 * sin(t * .4), .55 + .3 * sin(t * .75), .75 + .16 * sin(t * .6 + 1), .55 + .22 * sin(t * .75 - .8), 0, .3 + .3 * sin(t * .7 + 2), .95 + .16 * sin(t * .5), .6 + .25 * sin(t * .7 + 1.2), 0, .5 + .24 * sin(t * .7 + .5), .14, .8 + .26 * sin(t * .7 - .4), .35, -.05 + .24 * sin(t * .7 + 3.4), .12, .55 + .24 * sin(t * .7 + 2.6), .4],
  fall: (t) => [-.22 + .05 * sin(t * .8), .08 * sin(t * .6), -.28 + .06 * sin(t), .08 * sin(t * .7), 0, -.35 + .16 * sin(t * 1.1), 1.35 + .12 * sin(t * .9), .4 + .14 * sin(t * 1.1 - .7), 0, -.25 + .16 * sin(t + 1), 1.5 + .12 * sin(t * .8), .35 + .14 * sin(t + .4), 0, -.1 + .16 * sin(t * 1.2), .2, .6 + .2 * sin(t * 1.2 - .8), .5, .25 - .16 * sin(t * 1.2), .24, .8 - .2 * sin(t * 1.2 - .8), .5],
  look: (t) => [.03, .06 * sin(t * .5), -.2 + .02 * sin(t), .03, 0, .1, .2, .25, 0, .06, .16, .2, 0, .03, .06, .03, 0, -.03, .06, .04, 0],
  land: () => [.42, 0, -.1, 0, 0, .3, .5, .5, 0, -.2, .55, .6, 0, 1, .1, 1.35, -.35, .62, .1, 1.3, -.6],
  leap: () => [.16, 0, .12, 0, 0, -.45, .5, .5, 0, .75, .5, .5, 0, .95, .06, .95, -.1, -.42, .06, .55, .5],
  leapBack: () => [.16, 0, .12, 0, 0, .75, .5, .5, 0, -.45, .5, .5, 0, -.42, .06, .55, .5, .95, .06, .95, -.1],
  walk: (a) => { const s = sin(a), c = cos(a); return [.06, .12 * s, .02, 0, 0, -.55 * s, .12, .35 + .15 * s, .1, .55 * s, .12, .35 - .15 * s, .1, .5 * s, .03, .12 + .75 * max(0, c) ** 1.5, .1 * s, -.5 * s, .03, .12 + .75 * max(0, -c) ** 1.5, -.1 * s]; },
};
const blendPoses = (list) => { const all = list.reduce((s, [, k]) => s + k, 0) || 1; return list[0][0].map((_, i) => list.reduce((s, [a, k]) => s + a[i] * k, 0) / all); };
const bones = (a) => {
  const o = [move(0, 0, 0)];
  o.push(chain(o[0], move(0, .1, 0), rotX(a[0]), rotY(a[1])));
  o.push(chain(o[1], move(0, .42, 0), rotY(a[4]), rotX(a[2]), rotZ(a[3])));
  [-1, 1].forEach((side, i) => { const [swing, out, elbow, inward] = a.slice(5 + i * 4), upper = chain(o[1], move(side * .165, .325, 0), rotZ(side * out), rotX(-swing)); o.push(upper, chain(upper, move(0, -.25, 0), rotY(-side * inward), rotX(-elbow))); });
  [-1, 1].forEach((side, i) => { const [swing, out, knee, ankle] = a.slice(13 + i * 4), thigh = chain(o[0], move(side * .088, -.03, 0), rotZ(side * out), rotX(-swing)), shin = chain(thigh, move(0, -.37, 0), rotX(knee)); o.push(thigh, shin, chain(shin, move(0, -.36, 0), rotX(ankle))); });
  return o;
};
const HIP = .815; // hip height when standing
const bindPose = [0, 0, 0, 0, 0, 0, .55, 0, 0, 0, .55, 0, 0, 0, .05, 0, 0, 0, .05, 0, 0], bind = bones(bindPose), unbind = bind.map(stiffInverse);
const tip = (b, x, y, z) => at(bind[b], [x, y, z]);

const soft = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
const cone = (p, a, b, r, s, flat = 1) => { const d = sub(b, a), q = sub(p, a), h = clamp(dot3(q, d) / dot3(d, d)); return hypot(q[0] - d[0] * h, q[1] - d[1] * h, (q[2] - d[2] * h) / flat) * min(1, flat) - lerp(r, s, h) * min(1, flat); };
const egg = (p, c, r) => { const q = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]], k = hypot(...q), g = hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]) || 1; return k * (k - 1) / g; };
const H = (x, y, z) => add(at(bind[2], [0, 0, 0]), [x, y, z]);

const wear = (look) => {
  const arm = (p, s) => { const [u, f] = s < 0 ? [3, 4] : [5, 6]; return soft(cone(p, tip(u, 0, 0, 0), tip(f, 0, 0, 0), .078, .068), cone(p, tip(f, 0, 0, 0), tip(f, 0, -.19, 0), .068, .06), .04); };
  const leg = (p, s) => { const [u, f] = s < 0 ? [7, 8] : [10, 11]; return soft(cone(p, tip(u, 0, .02, 0), tip(f, 0, 0, 0), .092, .073), cone(p, tip(f, 0, 0, 0), tip(f, 0, -.315, 0), .073, .066), .05); };
  const all = [
    { name: 'hoodie', color: look.top, use: [0, 1, 3, 4, 5, 6, 7, 10], lo: [-.62, -.22, -.24], hi: [.62, .62, .24], sdf: (p) => {
      let d = cone(p, [0, -.03, 0], [0, .34, 0], .17, .165, .82);
      d = soft(d, cone(p, [-.12, .43, 0], [.12, .43, 0], .088, .088), .1);
      d = soft(d, min(arm(p, -1), arm(p, 1)), .055);
      d = soft(d, egg(p, [0, .5, -.055], [.115, .06, .1]), .05);                    // hood, folded down
      d = soft(d, max(cone(p, [0, -.09, 0], [0, -.045, 0], .18, .178, .84), -(p[1] + .15)), .02); // hem
      for (const f of [4, 6]) d = soft(d, cone(p, tip(f, 0, -.205, 0), tip(f, 0, -.23, 0), .062, .06), .015); // cuffs
      d = soft(d, max(egg(p, [0, .06, .115], [.115, .075, .035]), -1), .02);        // pocket
      return d + .003 * sin(p[1] * 46 + p[0] * 20) * clamp((abs(p[0]) - .18) * 9);  // folds along the sleeve
    } },
    { name: 'trousers', color: look.legs, use: [0, 7, 8, 10, 11], lo: [-.28, -.84, -.2], hi: [.28, .06, .2], sdf: (p) => soft(soft(leg(p, -1), leg(p, 1), .03), cone(p, [-.045, -.07, 0], [.045, -.07, 0], .102, .102), .05) + .0025 * sin(p[1] * 60) * clamp((-p[1] - .6) * 8) + .034 * clamp((p[1] + .2) / .1) }, // tucked in under the hoodie,
    { name: 'shoes', color: look.shoes, use: [9, 12], lo: [-.24, -.86, -.16], hi: [.24, -.66, .26], fine: .8, sdf: (p) => { let d = 9; for (const f of [9, 12]) d = min(d, soft(cone(p, tip(f, 0, .0, -.02), tip(f, 0, -.012, .125), .062, .05), cone(p, tip(f, 0, .06, 0), tip(f, 0, .02, 0), .058, .06), .03)); return max(d, -(p[1] + .815)); } },
    { name: 'sole', color: look.sole, use: [9, 12], lo: [-.26, -.87, -.18], hi: [.26, -.76, .28], fine: .8, sdf: (p) => { let d = 9; for (const f of [9, 12]) { const a = tip(f, 0, -.035, -.03), b = tip(f, 0, -.035, .13), q = [p[0], 0, p[2]]; const s = cone(q, [a[0], 0, a[2]], [b[0], 0, b[2]], .066, .056); d = min(d, max(s, abs(p[1] + .8) - .016)); } return d; } },
    { name: 'head', color: look.skin, use: [1, 2], lo: [-.2, .4, -.2], hi: [.2, .9, .22], fine: .85, sdf: (p) => {
      let d = soft(egg(p, H(0, .145, .008), [.118, .138, .124]), egg(p, H(0, .075, .03), [.082, .072, .082]), .06);
      d = soft(d, egg(p, H(0, .108, .13), [.017, .02, .02]), .02);                  // nose
      d = min(d, min(egg(p, H(-.118, .118, .0), [.018, .032, .024]), egg(p, H(.118, .118, .0), [.018, .032, .024])));
      return soft(d, cone(p, H(0, -.05, -.005), H(0, .05, 0), .055, .052), .03);
    } },
    ...[4, 6].map((f) => { const palm = tip(f, 0, -.262, .01); return { name: 'hand', color: look.skin, use: [f], lo: sub(palm, [.1, .1, .1]), hi: add(palm, [.1, .1, .1]), fine: .7, sdf: (p) => soft(cone(p, tip(f, 0, -.24, 0), tip(f, 0, -.292, .012), .036, .034), cone(p, tip(f, 0, -.262, .03), tip(f, 0, -.285, .05), .014, .013), .02) }; }),
    { name: 'hair', color: look.hair, use: [2], lo: [-.2, .5, -.22], hi: [.2, .95, .22], fine: .85, sdf: (p) => {
      const q = sub(p, H(0, 0, 0)), wave = .008 * sin(q[0] * 55 + q[1] * 20) * sin(q[2] * 42 + 1);
      let d = egg(p, H(0, .172, -.018), [.138, .138, .143]) + wave;
      const face = egg(p, H(0, .075, .13), [.108, .128, .11]);                       // cut the face out
      d = max(d, -face); d = max(d, -(q[1] - .052 - max(0, q[2]) * .9));
      return soft(d, egg(p, H(.03, .272, .065), [.085, .042, .07]) + wave, .04);      // a tuft on top
    } },
    { name: 'headphones', color: look.phones, use: [2], lo: [-.22, .5, -.12], hi: [.22, .98, .12], fine: .75, sdf: (p) => { const q = sub(p, H(0, .135, -.005)), r = hypot(q[0], q[1] * .93); let d = hypot(max(abs(r - .163) - .006, 0), max(abs(q[2]) - .016, 0)) - .007; d = max(d, -(q[1] + .0)); for (const s of [-1, 1]) { const c = [q[0] - s * .147, q[1] + .012, q[2]], ring = hypot(c[1], c[2]); d = min(d, hypot(max(ring - .045, 0), max(abs(c[0]) - .012, 0)) - .012); } return d; } },
    { name: 'pads', color: look.pads, use: [2], lo: [-.24, .55, -.1], hi: [.24, .8, .1], fine: .7, sdf: (p) => { const q = sub(p, H(0, .123, -.005)); let d = 9; for (const s of [-1, 1]) d = min(d, hypot(max(hypot(q[1], q[2]) - .024, 0), max(abs(q[0] - s * .169) - .003, 0)) - .005); return d; } },
    { name: 'eyes', color: look.eyes, use: [2], lo: [-.08, .58, .05], hi: [.08, .72, .16], fine: .45, sdf: (p) => min(egg(p, H(-.042, .128, .118), [.0115, .017, .012]), egg(p, H(.042, .128, .118), [.0115, .017, .012])) },
  ];
  return all;
};

// turns a soft shape into triangles ("surface nets"): one corner in every cell that the surface passes through
const carve = ({ sdf, lo, hi }, cell) => {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1), [nx, ny, nz] = n, field = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1);
  const spot = (x, y, z) => x + nx * (y + ny * z), p = [0, 0, 0], pos = [], idx = [];
  for (let Z = 0; Z < nz; Z += 4) for (let Y = 0; Y < ny; Y += 4) for (let X = 0; X < nx; X += 4) { // blocks far from the surface are skipped
    const far = sdf([lo[0] + (X + 1.5) * cell, lo[1] + (Y + 1.5) * cell, lo[2] + (Z + 1.5) * cell]), skip = abs(far) > cell * 6.5;
    for (let z = Z; z < min(Z + 4, nz); z++) for (let y = Y; y < min(Y + 4, ny); y++) for (let x = X; x < min(X + 4, nx); x++) { if (skip) { field[spot(x, y, z)] = far; continue; } p[0] = lo[0] + x * cell; p[1] = lo[1] + y * cell; p[2] = lo[2] + z * cell; field[spot(x, y, z)] = sdf(p); }
  }
  const step = [1, nx, nx * ny];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const o = spot(x, y, z); let sx = 0, sy = 0, sz = 0, hits = 0;
    for (let e = 0; e < 12; e++) {
      const axis = e >> 2, u = e & 1, v = (e >> 1) & 1, c = [0, 0, 0]; c[(axis + 1) % 3] = u; c[(axis + 2) % 3] = v;
      const a = o + c[0] * step[0] + c[1] * step[1] + c[2] * step[2], fa = field[a], fb = field[a + step[axis]];
      if (fa < 0 === fb < 0) continue; const k = fa / (fa - fb); c[axis] = k; sx += c[0]; sy += c[1]; sz += c[2]; hits++;
    }
    if (hits) { id[o] = pos.length / 3; pos.push(lo[0] + (x + sx / hits) * cell, lo[1] + (y + sy / hits) * cell, lo[2] + (z + sz / hits) * cell); }
  }
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = spot(x, y, z), inside = field[o] < 0;
    for (let axis = 0; axis < 3; axis++) { if (inside === field[o + step[axis]] < 0) continue; const u = step[(axis + 1) % 3], v = step[(axis + 2) % 3], q = [id[o - u - v], id[o - v], id[o], id[o - u]]; if (q.some((i) => i < 0)) continue; idx.push(...(inside ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]])); }
  }
  const nor = []; for (let i = 0; i < pos.length; i += 3) { const q = pos.slice(i, i + 3), e = cell * .35, g = [0, 1, 2].map((a) => { const f = q.slice(), b = q.slice(); f[a] += e; b[a] -= e; return sdf(f) - sdf(b); }); nor.push(...norm(g)); }
  return { pos, nor, idx };
};
// how much each bone pulls on each point
const segments = bind.map((m, b) => [at(m, [0, b === 0 ? -.06 : 0, 0]), at(m, [[0, .04, 0], [0, .36, 0], [0, .2, 0], [0, -.25, 0], [0, -.28, 0], [0, -.25, 0], [0, -.28, 0], [0, -.37, 0], [0, -.33, 0], [0, -.02, .1], [0, -.37, 0], [0, -.33, 0], [0, -.02, .1]][b])]);
const pull = (p, use) => {
  let w = use.map((b) => { const d = max(cone(p, ...segments[b], 0, 0), .012); return [b, d ** -5]; }).sort((a, b) => b[1] - a[1]).slice(0, 4); const all = w.reduce((s, x) => s + x[1], 0); w = w.map(([b, k]) => [b, k / all]);
  while (w.length < 4) w.push([0, 0]); return [...w.map((x) => x[0]), ...w.map((x) => x[1])];
};
const makeFigure = (look, cell, skip = []) => { // 17 numbers a corner: place, facing, color, 4 bones, 4 weights
  const v = [], idx = [];
  for (const piece of wear(look)) { if (skip.includes(piece.name)) continue; const m = carve(piece, cell * (piece.fine || 1)), base = v.length / 17, c = srgb(piece.color); for (let i = 0; i < m.pos.length; i += 3) { const p = m.pos.slice(i, i + 3); v.push(...p, ...m.nor.slice(i, i + 3), ...c, ...pull(p, piece.use)); } for (const i of m.idx) idx.push(i + base); }
  return { v, idx };
};
const freeze = (figure, pose, root) => { // bakes one pose, for the rest of the class
  const mats = bones(pose).map((m, b) => chain(root, m, unbind[b])), out = [];
  for (let i = 0; i < figure.v.length; i += 17) { const f = figure.v, p = [0, 0, 0], n = [0, 0, 0]; for (let k = 0; k < 4; k++) { const w = f[i + 13 + k]; if (!w) continue; const m = mats[f[i + 9 + k]], a = at(m, [f[i], f[i + 1], f[i + 2]]), b = at(m, [f[i + 3], f[i + 4], f[i + 5]], 0); for (let c = 0; c < 3; c++) { p[c] += a[c] * w; n[c] += b[c] * w; } } out.push(...p, ...norm(n), f[i + 6], f[i + 7], f[i + 8]); }
  return { v: out, idx: figure.idx };
};

export { poses, blendPoses, bones, HIP, unbind, makeFigure, freeze };
