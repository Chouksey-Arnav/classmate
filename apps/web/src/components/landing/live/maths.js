// Small vector and matrix kit. Matrices are column major, rotations are 3x3 arrays of three axes.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const out = (t) => 1 - (1 - clamp(t)) ** 3;
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
// A bounce that overshoots a little and settles: 0 before it starts, 1 after.
export const pop = (t, bounce = 0.55) => (t <= 0 ? 0 : 1 - Math.exp(-6.5 * t) * Math.cos(t * 11 * bounce + 0.0001));
// Smooth, never repeating wander between -1 and 1.
export const drift = (t, seed = 0) => (Math.sin(t * 0.73 + seed * 5.1) + Math.sin(t * 1.31 + seed * 2.7) * 0.6 + Math.sin(t * 2.17 + seed * 9.3) * 0.3) / 1.9;

// 3x3 rotations, [xAxis, yAxis, zAxis]
export const ID = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export const turn = (R, v) => [R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2], R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2], R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2]];
export const unturn = (R, v) => [dot(R[0], v), dot(R[1], v), dot(R[2], v)];
export const both = (A, B) => [turn(A, B[0]), turn(A, B[1]), turn(A, B[2])];
export const flip = (R) => [[R[0][0], R[1][0], R[2][0]], [R[0][1], R[1][1], R[2][1]], [R[0][2], R[1][2], R[2][2]]];
export const spin = (axis, a) => {
  const [x, y, z] = norm(axis), c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [[c + x * x * k, x * y * k + z * s, x * z * k - y * s], [x * y * k - z * s, c + y * y * k, y * z * k + x * s], [x * z * k + y * s, y * z * k - x * s, c + z * z * k]];
};
// turn round y, then lean round x, then roll round z
export const euler = (yaw = 0, pitch = 0, roll = 0) => both(both(spin([0, 1, 0], yaw), spin([1, 0, 0], pitch)), spin([0, 0, 1], roll));
// frame whose first axis is a and whose second is as near b as it can be
export const frame = (a, b) => { const x = norm(a), z = norm(cross(x, b)), y = cross(z, x); return [x, y, z]; };
export const blendR = (A, B, t) => { const x = norm(lerp(A[0], B[0], t)), z = norm(cross(x, lerp(A[1], B[1], t))); return [x, cross(z, x), z]; };

export const place = (pos, R = ID, s = 1) => {
  const [a, b, c] = Array.isArray(s) ? s : [s, s, s];
  return new Float32Array([R[0][0] * a, R[0][1] * a, R[0][2] * a, 0, R[1][0] * b, R[1][1] * b, R[1][2] * b, 0, R[2][0] * c, R[2][1] * c, R[2][2] * c, 0, pos[0], pos[1], pos[2], 1]);
};
export const mult = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
// sx and sy slide the whole picture sideways or up, so the scene can sit beside the words
export const lens = (fov, aspect, near = 0.03, far = 120, sx = 0, sy = 0) => {
  const f = 1 / Math.tan(fov / 2), n = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, -sx, -sy, (far + near) * n, -1, 0, 0, 2 * far * near * n, 0]);
};
export const box = (w, h, n, f) => new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);
// view matrix for an eye at p with axes R (x right, y up, z backwards)
export const view = (p, R) => new Float32Array([R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, -dot(R[0], p), -dot(R[1], p), -dot(R[2], p), 1]);
export const facing = (from, to, up = [0, 1, 0]) => { const z = norm(sub(from, to)), x = norm(cross(up, z)); return [x, cross(z, x), z]; };
// A smooth path through points: Catmull Rom, x from 0 to points.length - 1
export const along = (pts, x) => {
  const n = pts.length - 1, i = Math.min(n - 1, Math.max(0, Math.floor(x))), t = clamp(x - i), p = (k) => pts[Math.min(n, Math.max(0, k))], a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
};
export const hex = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
