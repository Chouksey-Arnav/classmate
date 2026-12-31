// Desks, sheets of paper, and the strokes of the Classmate mark as 3D tubes.
// The mark and the viewfinder are the exact curves from the brand file (apps/desktop/src/renderer/brand/animation/logoGeometry.ts).
import { sin, cos, PI, min, max, abs, floor, hypot, clamp, lerp, add, sub, dot3, cross, norm, srgb } from './maths';

const box = (w, h, d, r, c = [0, 0, 0]) => { // a box with soft edges, 6 numbers a corner
  const half = [w / 2, h / 2, d / 2], v = [], idx = [];
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
    const u = (axis + 1) % 3, w2 = (axis + 2) % 3, line = (i) => r ? [-half[i], -half[i] + r, half[i] - r, half[i]] : [-half[i], half[i]], gu = line(u), gw = line(w2), base = v.length / 6, n = gu.length;
    for (const a of gu) for (const b of gw) { const p = [0, 0, 0]; p[axis] = s * half[axis]; p[u] = a; p[w2] = b; if (!r) { const f = [0, 0, 0]; f[axis] = s; v.push(...add(p, c), ...f); continue; } const inner = p.map((x, i) => clamp(x, -half[i] + r, half[i] - r)), f = norm(sub(p, inner)); v.push(...add(add(inner, f, r), c), ...f); }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = base + i * n + j, q = [a, a + n, a + n + 1, a + 1]; idx.push(...(s > 0 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]])); }
  }
  return { v, idx };
};
const paintOn = (list) => { const v = [], idx = []; for (const [shape, color] of list) { const base = v.length / 9, c = color; for (let i = 0; i < shape.v.length; i += 6) v.push(...shape.v.slice(i, i + 6), ...c); for (const i of shape.idx) idx.push(i + base); } return { v, idx }; };
const deskUnit = () => { // desk, chair, a sheet and a book. The front of the room is -z
  const top = srgb('#f3eee2'), leg = srgb('#b9bfb4'), seat = srgb('#a9b8a4'), paper = srgb('#ffffff'), book = srgb('#c9d3c2'), parts = [[box(.72, .035, .5, .012, [0, .74, -.5]), top], [box(.6, .09, .4, 0, [0, .675, -.5]), leg], [box(.42, .03, .4, .012, [0, .455, .12]), seat], [box(.4, .24, .025, .011, [0, .78, .335]), seat]];
  for (const x of [-.31, .31]) for (const z of [-.7, -.3]) parts.push([box(.028, .7, .028, 0, [x, .35, z]), leg]);
  for (const x of [-.17, .17]) { parts.push([box(.024, .45, .024, 0, [x, .22, -.04]), leg]); parts.push([box(.024, .88, .024, 0, [x, .44, .325]), leg]); }
  parts.push([box(.21, .004, .29, 0, [.02, .762, -.5]), paper], [box(.17, .03, .23, .006, [-.24, .772, -.52]), book]);
  return paintOn(parts);
};
const sheet = (nx, ny) => { const v = [], idx = []; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) v.push(x / nx, y / ny); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x; idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); } return { v, idx }; };
const ball = (n = 12) => { const v = [], idx = []; for (let y = 0; y <= n; y++) for (let x = 0; x <= n * 2; x++) { const a = PI * y / n, b = PI * x / n, p = [sin(a) * cos(b), cos(a), sin(a) * sin(b)]; v.push(...p, ...p, 1, 1, 1); } const w = n * 2 + 1; for (let y = 0; y < n; y++) for (let x = 0; x < n * 2; x++) { const a = y * w + x; idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); } return { v, idx }; };

// Classmate's own mark, on its 400 by 260 stage: numbers from the brand file logoGeometry.ts
const L = (x, y) => [130 + x * 1.4, 60 + y * 1.4], three = (a, b, c, d) => [[a, b, c, d]];
const MARK = { // each stroke is a list of curves
  arc: three(L(14, 15.5), L(32, 13), L(55, 24), L(60.5, 56.5)),
  left: [[L(14.5, 44), L(14.5, 49.3), L(14.5, 54.6), L(14.5, 60)], [L(14.5, 60), L(14.5, 66.8), L(17.5, 72), L(22, 74.8)], [L(22, 74.8), L(24.8, 76.5), L(27.8, 77), L(30.5, 77)]],
  sweep: three(L(33.5, 41.5), L(35, 72), L(56, 91), L(84.5, 86.5)),
  right: [[L(68, 22.5), L(72.5, 22.5), L(76.5, 22.8), L(79.5, 25)], [L(79.5, 25), L(83, 27.6), L(85, 32.5), L(85, 39.5)], [L(85, 39.5), L(85, 44.5), L(85, 49.8), L(85, 55)]],
  dot: L(71.5, 69.5), thick: 5.4, dotSize: 6.15, middle: [199.5, 131],
};
const FINDER = { // the same strokes as a viewfinder, from the same file ("camera vision")
  arc: [[[106, 98], [106, 88], [106, 80], [106, 74]], [[106, 74], [106, 66], [110, 62], [118, 62]], [[118, 62], [124, 62], [132, 62], [140, 62]]],
  left: [[[106, 162], [106, 170], [106, 178], [106, 186]], [[106, 186], [106, 194], [110, 198], [118, 198]], [[118, 198], [124, 198], [132, 198], [140, 198]]],
  right: [[[260, 62], [268, 62], [276, 62], [282, 62]], [[282, 62], [290, 62], [294, 66], [294, 74]], [[294, 74], [294, 80], [294, 88], [294, 98]]],
  sweep: three([146, 208], [178, 216], [222, 216], [254, 208]), middle: [200, 130],
};
const RINGS = 40, SIDES = 12, STROKES = ['arc', 'left', 'sweep', 'right'];
const curveAt = (curves, u) => { const k = min(floor(u * curves.length), curves.length - 1), t = u * curves.length - k, s = 1 - t, [a, b, c, d] = curves[k], w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; return [0, 1].map((i) => a[i] * w[0] + b[i] * w[1] + c[i] * w[2] + d[i] * w[3]); };
const samples = {}; for (const [name, set] of [['mark', MARK], ['finder', FINDER]]) { samples[name] = {}; for (const s of STROKES) { // evenly spaced points along every stroke
  const fine = Array.from({ length: 241 }, (_, i) => curveAt(set[s], i / 240)), far = [0]; for (let i = 1; i < 241; i++) far.push(far[i - 1] + hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  samples[name][s] = Array.from({ length: RINGS }, (_, i) => { const want = far[240] * i / (RINGS - 1); let j = 1; while (j < 240 && far[j] < want) j++; const k = (want - far[j - 1]) / (far[j] - far[j - 1] || 1); return [lerp(fine[j - 1][0], fine[j][0], k) - set.middle[0], set.middle[1] - lerp(fine[j - 1][1], fine[j][1], k), 0]; });
} }
const tubeIdx = (() => { const idx = [], n = RINGS + 8; for (let r = 0; r < n - 1; r++) for (let s = 0; s < SIDES; s++) { const a = r * SIDES + s, b = r * SIDES + (s + 1) % SIDES; idx.push(a, b, b + SIDES, a, b + SIDES, a + SIDES); } return idx; })();
const tube = (points, radius, out, from) => { // writes a round stroke with round ends into out
  const n = points.length, dirs = points.map((_, i) => norm(sub(points[min(i + 1, n - 1)], points[max(i - 1, 0)]))); let side = norm(cross(dirs[0], abs(dirs[0][2]) < .9 ? [0, 0, 1] : [0, 1, 0]));
  const ring = (p, dir, r, tilt) => { side = norm(add(side, dir, -dot3(side, dir))); const other = cross(dir, side); for (let s = 0; s < SIDES; s++) { const a = 2 * PI * s / SIDES, f = add([side[0] * cos(a), side[1] * cos(a), side[2] * cos(a)], other, sin(a)), q = add(p, f, r), k = hypot(1, tilt), m = add(f, dir, tilt); out[from++] = q[0]; out[from++] = q[1]; out[from++] = q[2]; out[from++] = m[0] / k; out[from++] = m[1] / k; out[from++] = m[2] / k; } };
  for (const a of [PI / 2, 1.18, .78, .39]) ring(add(points[0], dirs[0], -radius * sin(a)), dirs[0], radius * cos(a) + 1e-5, -Math.tan(min(a, 1.5)));
  points.forEach((p, i) => ring(p, dirs[i], radius, 0));
  for (const a of [.39, .78, 1.18, PI / 2]) ring(add(points[n - 1], dirs[n - 1], radius * sin(a)), dirs[n - 1], radius * cos(a) + 1e-5, Math.tan(min(a, 1.5)));
  return from;
};

export { box, paintOn, deskUnit, sheet, ball, MARK, FINDER, RINGS, SIDES, STROKES, samples, tubeIdx, tube };
