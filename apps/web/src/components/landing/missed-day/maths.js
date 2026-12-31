// Small maths helpers for the "missed day" scene: vectors, 4 by 4 matrices, smooth steps and smooth paths.

const { sin, cos, PI, min, max, abs, floor, hypot, exp } = Math;
const clamp = (x, a = 0, b = 1) => min(max(x, a), b);
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const part = (p, a, b) => ease((p - a) / (b - a));       // 0 before a, 1 after b, smooth between
const mixv = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const hash = (n) => { const x = sin(n * 127.1 + 311.7) * 43758.5453; return x - floor(x); };
const srgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);

// 4 by 4 matrices, stored by column
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const size3 = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
const rotX = (a) => { const c = cos(a), s = sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const rotY = (a) => { const c = cos(a), s = sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
const rotZ = (a) => { const c = cos(a), s = sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
const chain = (...ms) => ms.reduce(mul);
const at = (m, v, w = 1) => [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * w);
const stiffInverse = (m) => { // for matrices that only turn and move
  const o = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1], t = at(o, [-m[12], -m[13], -m[14]], 0);
  o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; return o;
};
const lens = (fov, aspect, near, far) => { const f = 1 / Math.tan(fov / 2); return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]; };
const flatLens = (h, near, far) => [1 / h, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1];
const lookAt = (eye, to, up = [0, 1, 0]) => { const z = norm(sub(eye, to)), x = norm(cross(up, z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot3(x, eye), -dot3(y, eye), -dot3(z, eye), 1]; };

// a smooth path through keys [[p, ...numbers], ...]
const track = (keys) => (p) => {
  const n = keys.length; if (p <= keys[0][0]) return keys[0].slice(1); if (p >= keys[n - 1][0]) return keys[n - 1].slice(1);
  let i = 0; while (p > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], w = b[0] - a[0], k = (p - a[0]) / w, before = keys[i - 1], after = keys[i + 2];
  return a.slice(1).map((v, j) => {
    const c = j + 1, slope = (q, r) => (r[c] - q[c]) / (r[0] - q[0]), here = slope(a, b);
    const calm = (s1, s2) => s1 * s2 <= 0 ? 0 : 2 * s1 * s2 / (s1 + s2); // never overshoots a key
    const m0 = before ? calm(slope(before, a), here) : 0, m1 = after ? calm(here, slope(b, after)) : 0, k2 = k * k, k3 = k2 * k;
    return (2 * k3 - 3 * k2 + 1) * v + (k3 - 2 * k2 + k) * w * m0 + (3 * k2 - 2 * k3) * b[c] + (k3 - k2) * w * m1;
  });
};

export { sin, cos, PI, min, max, abs, floor, hypot, exp, clamp, lerp, ease, part, mixv, add, sub, dot3, cross, norm, hash, srgb, mul, move, size3, rotX, rotY, rotZ, chain, at, stiffInverse, lens, flatLens, lookAt, track };
