// The missed day, beat by beat. Every value is worked out from p (scroll, 0 to 1) and t (seconds), so any moment can be
// drawn on its own and scrolling back plays it backwards. Change the words and the lesson in STORY.
import { sin, PI, min, max, abs, floor, clamp, lerp, ease, part, mixv, add, sub, cross, norm, srgb, move, size3, rotX, rotY, rotZ, chain, track } from './maths';
import { poses, blendPoses, HIP } from './figure';
import { MARK, RINGS, STROKES, samples } from './shapes';

// Change the words, the lesson and the picks here. Each line shows between its two numbers.
const STORY = {
  lines: [
    { from: .17, to: .285, big: 'Class kept going.' },
    { from: .325, to: .45, big: 'AI can explain any lesson.| But it wasn’t in the room.' },
    { from: .5, to: .585, big: 'Show Classmate the notes.' },
    { from: .605, to: .675, big: 'Get the next step, not the answer.' },
    { from: .7, to: .81, big: 'Then prove you’ve got it.' },
  ],
  lesson: { title: 'Osmosis', day: 'Tue', from: 'From Tuesday’s notes', idea: ['Water moves toward', 'the side with', 'more salt.'] },
};
const KID = { top: '#de5a33', legs: '#2c343c', shoes: '#f4f1e9', sole: '#d85934', skin: '#c98f6b', hair: '#2a211d', phones: '#20262b', pads: '#d85934', eyes: '#1d1a1a' };
const CLASSMATES = { top: '#ffffff', legs: '#a9b3a8', shoes: '#dcdcd2', sole: '#dcdcd2', skin: '#dcc9b6', hair: '#87938a', phones: '#ffffff', pads: '#ffffff', eyes: '#87938a' };
const SEAT = -9.2, STEPS = [[1.65, 0], [1.25, -2.2], [.85, -4.2], [.45, -6.2], [0, -7.7]], HOPS = [.692, .727, .762, .797], HOP = .024;

const sky3 = (h, z, b) => [...srgb(h), ...srgb(z), ...srgb(b)];
const paletteAt = track([ // p, horizon, zenith, below, sun strength, air, mist
  [0, ...sky3('#f3efe0', '#dfe7db', '#c8d0be'), 1.03, 0.57, .034],
  [.15, ...sky3('#f1eedf', '#d3dfd0', '#b9c6b3'), 1.03, 0.57, .036],
  [.3, ...sky3('#dfe5d2', '#b0c4b0', '#7f9b85'), 0.963, 0.552, .046],
  [.4, ...sky3('#d3dec9', '#a5bea8', '#6a8d79'), 0.986, 0.552, .05],
  [.5, ...sky3('#eff1e4', '#c9d8c8', '#a5bba8'), 1.03, 0.589, .045],
  [.66, ...sky3('#f6efe0', '#dfe4d6', '#c3cdbb'), 1.053, 0.589, .04],
  [.78, ...sky3('#fdeedd', '#f3ebdd', '#dfd5c2'), 1.12, 0.589, .032],
  [.93, ...sky3('#fbf8ef', '#fbfbf8', '#dfdfd2'), 1.098, 0.607, .03],
  [1, ...sky3('#fbf9f1', '#fbfbf8', '#dfdfd2'), 1.098, 0.607, .03],
]);
const cameraAt = track([ // p, eye, looking at, field of view in degrees
  [0, 1.5, 1.75, 5.6, .1, 1.75, -2, 40],
  [.14, .9, 2.1, 5.6, 0, 2.25, -2, 40],
  [.24, -1.4, 3.1, 5.4, 0, 2.5, -2, 42],
  [.32, -2.6, 3.5, 4.6, 0, 3.05, 0, 44],
  [.4, -.6, 3.2, 5, 0, 3.15, 0, 44],
  [.46, 1.2, 3.1, 5.6, .2, 2.9, 0, 44],
  [.525, 1.9, 2.95, 5.6, 1.35, 3.35, -2.4, 42],
  [.585, 1.9, 3.0, 4.6, 1.5, 3.5, -2.4, 42],
  [.625, 1.95, 3.0, 3.0, 1.9, 3.55, -2.6, 41],
  [.665, 2.3, 3.0, 3.0, 1.6, 3.4, -2.8, 41],
  [.71, 5.2, 3.2, 2.2, .4, 1.5, -3.2, 40],
  [.79, 4.9, 2.4, -2.0, .2, 1.1, -7.2, 40],
  [.86, 2.2, 2.6, -3.6, .0, 2.0, -10.5, 42],
  [.93, 0, 2.75, -1.6, 0, 3.45, -14, 44],
  [1, 0, 2.8, -.3, 0, 3.4, -14, 44],
]);
const shiftAt = (p) => p < .5 ? -58 * ease((p - .13) / .3) * ease((p - .13) / .3) ** .3 : SEAT - 30 * (1 - part(p, .64, .75));
const bez3 = (a, b, c, d, u) => { const s = 1 - u, w = [s * s * s, 3 * s * s * u, 3 * s * u * u, u * u * u]; return [0, 1, 2].map((i) => a[i] * w[0] + b[i] * w[1] + c[i] * w[2] + d[i] * w[3]); };
const FRAME = { at: [1.95, 3.0, -2.4], k: .0205 }, SIGN = { at: [0, 8.7, -24], k: .044 };

const studentAt = (p, t) => {
  const up = part(p, 0, .16), gone = part(p, .15, .3), drift = part(p, .28, .36), stand = part(p, .455, .5), sway = 1 - stand;
  let root = [0 + .5 * gone * (1 - stand) * sin(t * .3), 1.1 + .7 * up + .95 * gone + .35 * drift, SEAT + 9.3 + .2 * up - .3 * gone];
  root = add(root, [.05 * sin(t * .5), .06 * sin(t * .8), 0], sway); root = mixv(root, [0, STEPS[0][0] + HIP, 0], stand);
  let yaw = PI + .2 * sin(t * .35) * sway + drift * PI * (1 + part(p, .4, .47)), pitch = (.1 + .1 * sin(t * .6)) * sway + gone * (1 - drift) * .5 + drift * (1 - stand) * (.35 * sin(t * .4 + p * 20)), roll = sway * (.1 * sin(t * .5) + .35 * drift * sin(p * 26 + .4)) + 2 * PI * part(p, .33, .43);
  const falling = gone * (1 - drift), list = [[poses.float(t), max(1 - falling - stand, 0)], [poses.fall(t), falling * (1 - stand)], [poses.look(t), stand]];
  yaw += -.42 * stand * (1 - part(p, .66, .69));
  let pose = blendPoses(list);
  const catchIt = part(p, .475, .492) * (1 - part(p, .495, .515)); pose = blendPoses([[pose, 1 - catchIt], [poses.land(), catchIt]]); root[1] -= .27 * catchIt;
  // the steps
  HOPS.forEach((from, i) => {
    const k = clamp((p - from) / HOP); if (k <= 0) return; const [y0, z0] = STEPS[i], [y1, z1] = STEPS[i + 1], e = ease(k), high = sin(PI * k) * .34, crouch = part(p, from - .008, from) * (1 - clamp(k * 5)) + clamp((k - .75) * 4) * (1 - part(p, from + HOP, from + HOP + .01));
    root = [0, lerp(y0, y1, k * k * (1.6 - .6 * k)) + high + HIP - .16 * crouch, lerp(z0, z1, k * .6 + e * .4)];
    const inAir = sin(PI * clamp(k)) ** .6, calm = blendPoses([[poses.look(t), 1 - crouch * .6], [poses.land(), crouch * .6]]); pose = blendPoses([[calm, 1 - inAir], [i % 2 ? poses.leapBack() : poses.leap(), inAir]]);
  });
  const goes = clamp((p - .824) / .04), sits = part(p, .866, .895);
  if (goes > 0) { const path = bez3([0, 0, -7.7], [.1, 0, -8.2], [.66, 0, -8.3], [.62, 0, -9.1], goes), turnIt = sin(goes * PI) * .35; root = add(path, [0, HIP + .02 * abs(sin(goes * 13)), 0]); yaw = 3 * PI - turnIt; const moving = min(goes * 8, (1 - goes) * 8, 1); pose = blendPoses([[poses.look(t), 1 - moving], [poses.walk(goes * 13), moving]]); }
  if (sits > 0) { root = mixv(root, [0, .56, SEAT + .1], sits); pose = blendPoses([[poses.look(t), 1 - sits], [poses.sit(), sits]]); pose[2] += .04 * sin(t * .9) * sits; pose[4] += .12 * sin(t * .35) * sits; yaw = 3 * PI - .5 * sin(sits * PI);
    const hello = part(p, .925, .955), wave = sin(t * 7); if (hello > 0) { pose = blendPoses([[pose, 1 - hello], [[-.04, -.5, -.02, .1, -.55, -.05, 2.7, -.16 + .36 * wave, 0, .15, .3, .5, .2, 1.4, .1, 1.3, 0, 1.5, .22, 1.5, 0], hello]]); yaw -= 1.5 * hello; } }
  return { root: chain(move(...root), rotY(yaw), rotX(pitch), rotZ(roll)), pose, spot: root };
};

const strokeAt = (name, p, t) => { // where each of the logo's strokes is: arriving, framing the notes, then the logo in the sky
  const i = STROKES.indexOf(name), arrive = part(p, .495 + i * .006, .53 + i * .008), leave = part(p, .664 + i * .004, .85 + i * .014), out = samples.finder[name].map(([x, y], n) => {
    const f = add(FRAME.at, [x * FRAME.k, y * FRAME.k, 0]); let from;
    if (name === 'arc') from = bez3([-9, 1.6, 3.2], [-2.2, .9, 2.6], [2.2, .95, 1.4], [4.6, 4.6, -4], n / (RINGS - 1)); else from = add(f, [[-7, -3, -3], [0, 0, 0], [1, -5, 3], [8, 4, -4]][name === 'left' ? 0 : name === 'sweep' ? 2 : 3]);
    const [mx, my] = samples.mark[name][n], g = add(SIGN.at, [mx * SIGN.k, my * SIGN.k, 0]), near = mixv(from, f, arrive), far = mixv(near, g, leave), lift = ease(leave * 6) * (1 - ease((leave - .35) / .65)) * (4.6 + i * .5);
    return add(far, [sin(leave * PI) * (i - 1.5) * 1.4, lift + .02 * sin(t * 1.1 + i), 0]);
  });
  const shown = name === 'arc' ? part(p, .452, .492) : part(p, .49, .5); if (shown <= 0) return null;
  const cut = name === 'arc' && shown < 1 ? Array.from({ length: RINGS }, (_, n) => { const u = n / (RINGS - 1) * shown * (RINGS - 1), a = floor(u), b = min(a + 1, RINGS - 1); return mixv(out[a], out[b], u - a); }) : out;
  return { points: cut, radius: MARK.thick * lerp(FRAME.k, SIGN.k, leave) * (name === 'arc' ? 1 : shown) };
};
const dotAt = (p, t) => {
  const f = (x, y) => add(FRAME.at, [x * FRAME.k, y * FRAME.k, .35]), keys = [[.488, -.2, 1.9, .9], [.515, ...f(-92, 62)], [.53, ...f(-88, 48)], [.585, ...f(88, 48)], [.61, ...f(62, 34)], [.67, ...f(62, 34)], [.69, .75, 2.1, -2.2]];
  STEPS.slice(1).forEach(([y, z], i) => { keys.push([HOPS[i] + HOP, .75, y + 1.15, z - .9], [HOPS[i] + HOP + .01, .75, y + 1.15, z - .9]); });
  keys.push([.85, .7, 1.9, -10], [.9, SIGN.at[0] + (MARK.dot[0] - MARK.middle[0]) * SIGN.k, SIGN.at[1] - (MARK.dot[1] - MARK.middle[1]) * SIGN.k, SIGN.at[2]]);
  const q = track(keys)(p); return { at: add(q, [0, .04 * sin(t * 2.2), 0], 1 - part(p, .86, .9)), size: MARK.dotSize * lerp(FRAME.k, SIGN.k, part(p, .85, .9)) * part(p, .486, .5) * (1 + .5 * part(p, .895, .905) * (1 - part(p, .905, .925))) };
};
const wipeAt = (p) => .9 * part(p, .443, .458) * (1 - part(p, .458, .476)) + .35 * part(p, .138, .15) * (1 - part(p, .15, .17));

// ---------- the drawn things: three pages of notes, one idea, the ticks ----------
const SPOTS = { note0: [0, 0, 640, 832], note1: [680, 0, 640, 832], note2: [1360, 0, 640, 832], idea: [0, 880, 1240, 720], one: [1300, 880, 330, 330], two: [1660, 880, 330, 330], three: [1300, 1240, 330, 330], tick: [1660, 1240, 330, 330] };
const drawArt = (canvas, { title, day, from, idea }, { serif = 'Georgia, serif', sans = 'system-ui, sans-serif' } = {}) => {
  canvas.width = canvas.height = 2048; const c = canvas.getContext('2d'), ink = '#23282d', ember = '#d85934', sage = '#4f7a62'; let seed = 3; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.fillStyle = '#fbfbf8'; c.fillRect(0, 0, 2048, 2048); c.lineCap = c.lineJoin = 'round';
  const scrawl = (x, y, w, color = ink, size = 9, thick = 4) => { c.strokeStyle = color; c.lineWidth = thick; c.beginPath(); let a = x; c.moveTo(a, y); while (a < x + w) { const word = 34 + r() * 70, end = min(a + word, x + w); while (a < end) { const s = 7 + r() * 8; c.quadraticCurveTo(a + s * .3, y - size * (.6 + r()), a + s, y + (r() - .5) * size * .8); a += s; } a += 15 + r() * 8; c.moveTo(a, y); } c.stroke(); };
  const page = (n, tint, messy) => { const [x, y, w, h] = SPOTS['note' + n]; c.fillStyle = tint; c.fillRect(x, y, w, h); c.strokeStyle = 'rgba(79,122,98,.28)'; c.lineWidth = 2.5; for (let l = y + 150; l < y + h - 20; l += 56) { c.beginPath(); c.moveTo(x, l); c.lineTo(x + w, l); c.stroke(); } c.strokeStyle = 'rgba(216,89,52,.55)'; c.lineWidth = 3; c.beginPath(); c.moveTo(x + 84, y); c.lineTo(x + 84, y + h); c.stroke(); c.save(); c.translate(x + 112, y + 104); c.rotate(messy); c.fillStyle = ink; c.font = `italic 78px ${serif}`; c.fillText(title, 0, 0); c.font = `italic 40px ${serif}`; c.fillStyle = '#6b7278'; c.fillText(day, 400, 0); c.restore(); return [x, y]; };
  const cell = (x, y, s, arrows) => { c.strokeStyle = sage; c.lineWidth = 6 * s; c.beginPath(); c.ellipse(x, y, 112 * s, 88 * s, .08, 0, 7); c.stroke(); c.fillStyle = 'rgba(79,122,98,.14)'; c.fill(); c.fillStyle = ink; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(x - 46 * s + i * 30 * s, y + (i % 2 ? 22 : -18) * s, 7 * s, 0, 7); c.fill(); } for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(x + 165 * s + (i % 3) * 32 * s, y - 52 * s + floor(i / 3) * 50 * s, 7 * s, 0, 7); c.fill(); } if (!arrows) return; c.strokeStyle = c.fillStyle = ember; c.lineWidth = 8 * s; for (const d of [-34, 34]) { const a = x + 66 * s, b = x + 142 * s, q = y + d * s; c.beginPath(); c.moveTo(a, q); c.lineTo(b - 8 * s, q); c.stroke(); c.beginPath(); c.moveTo(b + 6 * s, q); c.lineTo(b - 16 * s, q - 15 * s); c.lineTo(b - 16 * s, q + 15 * s); c.fill(); } };
  let [x, y] = page(0, '#fffdf6', -.05); for (let i = 0; i < 3; i++) scrawl(x + 112, y + 200 + i * 56 + r() * 10, 330 + r() * 130, ink, 15, 5); cell(x + 270, y + 470, .9, false); for (let i = 0; i < 3; i++) scrawl(x + 112, y + 640 + i * 56 + r() * 12, 260 + r() * 200, ink, 16, 5); c.strokeStyle = 'rgba(35,40,45,.8)'; c.lineWidth = 6; c.beginPath(); for (let i = 0; i < 26; i++) c.lineTo(x + 150 + i * 12, y + 655 + (i % 2 ? 16 : -14)); c.stroke();
  [x, y] = page(1, '#f7faf4', .015); for (let i = 0; i < 4; i++) scrawl(x + 112, y + 200 + i * 56, i === 3 ? 150 : 390 + r() * 80);
  [x, y] = page(2, '#ffffff', 0); for (let i = 0; i < 2; i++) scrawl(x + 112, y + 200 + i * 56, 400 + r() * 60); cell(x + 262, y + 432, 1, true); c.fillStyle = 'rgba(216,89,52,.2)'; c.fillRect(x + 100, y + 612, 480, 104); for (let i = 0; i < 3; i++) scrawl(x + 112, y + 648 + i * 56, i === 2 ? 240 : 420 + r() * 30);
  const [ix, iy, iw, ih] = SPOTS.idea; c.fillStyle = '#ffffff'; c.fillRect(ix, iy, iw, ih); c.fillStyle = ember; c.beginPath(); c.arc(ix + 92, iy + 96, 17, 0, 7); c.fill(); c.fillStyle = '#5b6168'; c.font = `500 46px ${sans}`; c.fillText(from, ix + 130, iy + 112); c.fillStyle = '#1d2125'; c.font = `112px ${serif}`; idea.forEach((line, i) => c.fillText(line, ix + 74, iy + 268 + i * 122)); cell(ix + 830, iy + 548, 1.05, true);
  ['one', 'two', 'three', 'tick'].forEach((name, i) => { const [a, b, w] = SPOTS[name], done = name === 'tick'; c.fillStyle = done ? '#2f7d5b' : '#ffffff'; c.fillRect(a, b, w, w); if (done) { c.strokeStyle = '#fff'; c.lineWidth = 34; c.beginPath(); c.moveTo(a + 92, b + 172); c.lineTo(a + 146, b + 226); c.lineTo(a + 242, b + 112); c.stroke(); } else { c.fillStyle = '#1d2125'; c.font = `220px ${serif}`; c.textAlign = 'center'; c.fillText(String(i + 1), a + w / 2, b + 236); c.textAlign = 'left'; } });
  return canvas;
};
const face = (from, to) => { const z = norm(sub(to, from)), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return [...x, 0, ...y, 0, ...z, 0, ...from, 1]; }; // turns a flat thing toward the camera
const cardsAt = (p, t, eye) => { // three pages in, one idea out, three checks
  const list = [], crop = (n) => SPOTS[n].map((v) => v / 2048);
  for (let i = 0; i < 3; i++) {
    const come = part(p, .49 + i * .012, .535 + i * .012), go = part(p, .592 + (2 - i) * .004, .618), wild = [[-6, 5, -9], [2, 7.5, -10], [8, 1, -7]][i], home = add(FRAME.at, [(i - 1) * 1.23, .06 + .02 * sin(t + i * 2), 0]);
    if (come <= 0 || go >= 1) continue; const spin = 1 - come;
    list.push({ crop: crop('note' + i), model: chain(move(...mixv(mixv(wild, home, come), add(FRAME.at, [.1, 0, -.2]), go)), rotY(spin * (3 + i) + .05 * sin(t * .8 + i)), rotX(spin * (2 - i) * 1.4), rotZ([-.05, .02, .035][i] + spin * 2), size3(1.13 * (1 - go), 1.46 * (1 - go), 1)), bow: [.1 + .5 * spin, .12 * sin(t * .7 + i) * .4, .12 * spin], shape: [1.13, 1.46], round: .03, scan: come < 1 ? -1 : (p - .537) / .05 * 3.4 - i * 1.1, glow: .42 });
  }
  const pop = part(p, .598, .625), send = part(p, .668, .7);
  if (pop > 0 && send < 1) list.push({ crop: crop('idea'), model: chain(move(...mixv(add(FRAME.at, [0, .02 * sin(t), .25 + .25 * pop]), [.4, 1.7, -4], send)), rotY(.02 * sin(t * .7)), rotX(-send * 1.3), size3(3 * pop * (1 - send * .95), 1.74 * pop * (1 - send * .95), 1)), bow: [.04, 0, 0], shape: [3, 1.74], round: .1, scan: -1, glow: .35 });
  STEPS.slice(1, 4).forEach(([y, z], i) => { const show = part(p, .655 + i * .012, .68 + i * .012), hit = HOPS[i] + HOP * .9, done = p > hit, flip = clamp((p - hit) / .014), s = show * (1 + .35 * sin(PI * clamp((p - hit) / .02))) * (1 - part(p, .84, .87)); if (s <= 0) return; list.push({ crop: crop(done ? 'tick' : ['one', 'two', 'three'][i]), model: chain(face([-.98, y + .62 + .02 * sin(t * 1.5 + i), z - .2], eye), rotY(done ? (1 - ease(flip)) * PI * .5 : 0), size3(.58 * s, .58 * s, 1)), bow: [0, 0, 0], shape: [1, 1], round: .5, scan: -1, glow: .5 }); });
  return list;
};
const slabsAt = (p) => STEPS.slice(0, 4).map(([y, z], i) => { const rise = i ? part(p, .625 + i * .014, .665 + i * .014) : part(p, .448, .482), sink = part(p, .85 + i * .006, .885 + i * .006), press = i ? .05 * part(p, HOPS[i - 1] + HOP * .85, HOPS[i - 1] + HOP) * (1 - part(p, HOPS[i - 1] + HOP, HOPS[i - 1] + HOP + .012)) : 0; return { model: chain(move(0, y - .09 - press - (1 - rise) * (3 + i) - sink * 1.4, z), rotY((1 - rise) * .8), size3(max(rise, .001))), show: rise > 0 && sink < 1, lit: i ? part(p, HOPS[i - 1] + HOP * .8, HOPS[i - 1] + HOP * 1.3) : 0 }; });
const pagesAt = track([ // p, how many, how wide, how much of a tunnel, centre, direction of travel
  [0, .1, 9, 0, 0, 4.4, -5, 1, .12, .25], [.14, .14, 8, 0, 0, 4, -3, 1, .3, .2], [.24, .5, 6, .1, 0, 3, -1, .3, 1, .1], [.33, .95, 6, .3, 0, 3.1, -4, .1, .6, 1], [.44, 1, 5.5, .4, 0, 3.1, -5, 0, .1, 1], [.5, .25, 9, 0, .5, 3.4, -9, .3, .1, 1], [.6, .12, 10, 0, 0, 4, -12, 1, .1, .4], [.8, .06, 10, 0, 0, 5, -12, 1, .1, .2], [.9, 0, 12, 0, 0, 5, -14, 1, .1, .2],
]);

export { STORY, KID, CLASSMATES, paletteAt, cameraAt, shiftAt, studentAt, strokeAt, dotAt, wipeAt, SPOTS, drawArt, cardsAt, slabsAt, pagesAt };
