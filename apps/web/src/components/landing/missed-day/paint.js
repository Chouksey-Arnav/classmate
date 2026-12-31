// The shader programs. Everything is lit by one sun, fades into the sky with distance, and casts one shadow map.
import { norm } from './maths';

const LIGHT = norm([-.52, .8, .36]);
const shared = `precision highp float; uniform vec3 eye, horizon, zenith, below, sun, air; uniform float mist, t;
  vec3 skyAt(vec3 d) { float h = d.y; vec3 c = h > 0. ? mix(horizon, zenith, 1. - exp(-h * 2.6)) : mix(horizon, below, 1. - exp(h * 3.2)); return c + sun * .1 * pow(max(dot(d, vec3(${norm([-.3, .16, -1]).map((v) => v.toFixed(3))})), 0.), 6.); }`;
const shadowPart = `uniform sampler2D shadow; uniform float grain; varying vec4 vs;
  float depthAt(vec2 u) { return dot(texture2D(shadow, u), vec4(1., 1. / 255., 1. / 65025., 1. / 16581375.)); }
  float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float lit(vec3 n) { vec3 q = vs.xyz * .5 + .5; vec2 far = abs(q.xy - .5) * 2.; float edge = smoothstep(1., .82, max(far.x, far.y)); if (edge <= 0. || q.z > 1.) return 1.;
    float bias = .0012 + .003 * (1. - max(dot(n, vec3(${LIGHT.map((v) => v.toFixed(3))})), 0.)), s = 0., a = rand(gl_FragCoord.xy) * 6.283; mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a));
    for (int i = 0; i < 9; i++) { float f = float(i), r = sqrt((f + .5) / 9.) * 2.6 * grain; vec2 o = m * vec2(cos(f * 2.4), sin(f * 2.4)) * r; s += step(q.z - bias, depthAt(q.xy + o)); }
    return mix(1., s / 9., edge); }`;
const finish = `vec3 dress(vec3 base, vec3 n, vec3 p, float thin, float shine) {
    vec3 to = p - eye; float d = length(to); to /= d; if (dot(n, to) > 0. && thin > 0.) n = -n;
    vec3 l = vec3(${LIGHT.map((v) => v.toFixed(3))}); float k = dot(n, l), s = lit(n), key = max(k * .85 + .15, 0.) * s; if (thin > 0.) key = mix(key, s, .35) + thin * max(-k, 0.) * s;
    vec3 around = mix(below * .55 + horizon * .35, zenith * .5 + .5 * air, n.y * .5 + .5);
    float rim = pow(1. - max(dot(n, -to), 0.), 3.); vec3 c = base * (sun * key + around * air) + skyAt(reflect(to, n)) * rim * .22 * (1. - thin);
    c += sun * s * shine * pow(max(dot(normalize(l - to), n), 0.), 60.);
    return mix(skyAt(to), c, exp(-pow(d * mist, 1.7))); }
  vec4 show(vec3 c) { c = c / (1. + max(c - .8, 0.) * .5); return vec4(pow(max(c, 0.), vec3(.4545)) + (rand(gl_FragCoord.xy + fract(t)) - .5) * .008, 1.); }`;
const pack = `precision highp float; void main() { vec4 e = fract(gl_FragCoord.z * vec4(1., 255., 65025., 16581375.)); gl_FragColor = e - e.yzww * vec4(1. / 255., 1. / 255., 1. / 255., 0.); }`;
const place = `uniform mat4 view, light; varying vec3 wp, wn; varying vec4 vs; void put(vec3 p, vec3 n) { wp = p; wn = n; vs = light * vec4(p, 1.); gl_Position = view * vec4(p, 1.); }`;
const turnBy = `vec3 turn(vec3 v, vec3 axis, float a) { return mix(axis * dot(axis, v), v, cos(a)) + cross(axis, v) * sin(a); } float one(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }`;

const programs = {
  sky: [`attribute vec2 a; varying vec2 u; void main() { u = a; gl_Position = vec4(a, .9999, 1.); }`, shared + `varying vec2 u; uniform vec3 right, high, ahead; float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() { vec3 c = skyAt(normalize(ahead + right * u.x + high * u.y)); c = c / (1. + max(c - .8, 0.) * .5); gl_FragColor = vec4(pow(c, vec3(.4545)) + (rand(gl_FragCoord.xy + fract(t)) - .5) * .008, 1.); }`],
  student: [`attribute vec3 pos, nor, col; attribute vec4 bone, weight; uniform mat4 joint[13]; varying vec3 vc; ${place}
    void main() { mat4 m = joint[int(bone.x)] * weight.x + joint[int(bone.y)] * weight.y + joint[int(bone.z)] * weight.z + joint[int(bone.w)] * weight.w; vc = col; put((m * vec4(pos, 1.)).xyz, normalize((m * vec4(nor, 0.)).xyz)); }`,
    shared + shadowPart + finish + `varying vec3 wp, wn, vc; void main() { gl_FragColor = show(dress(vc, normalize(wn), wp, 0., .12)); }`],
  crowd: [`attribute vec3 pos, nor, col, seat; uniform vec3 shift; uniform float kids, t; varying vec3 vc; ${place} ${turnBy}
    void main() { float r = seat.z; vec3 p = pos, n = nor; vc = col;
      if (kids > 0.) { float w = one(r * 91.); vec3 soft = w < .3 ? vec3(.80, .80, .74) : w < .55 ? vec3(.50, .59, .48) : w < .8 ? vec3(.64, .69, .60) : vec3(.42, .50, .47); vc = col.r > .9 ? soft : col; float up = max(p.y - .55, 0.); float s = sin(t * (.5 + r) + r * 40.) * .035 * up; p.x += s; p.z += cos(t * .4 + r * 30.) * .03 * up; p.y *= .95 + .1 * one(r * 7.); }
      put(p + vec3(seat.x, 0., seat.y) + shift, n); }`,
    shared + shadowPart + finish + `varying vec3 wp, wn, vc; void main() { gl_FragColor = show(dress(vc, normalize(wn), wp, 0., .05)); }`],
  tiles: [`attribute vec3 pos, nor, seat; uniform vec3 shift; uniform float drop; varying vec2 flat2; varying float gone; ${place} ${turnBy}
    void main() { float r = seat.z, begin = (1.5 - seat.y) * -.018 + r * .22 + .02; float k = max(drop * 1.25 - begin, 0.) * step(.6, seat.y) * step(.001, drop); vec3 axis = normalize(vec3(one(r * 9.) - .5, .15, one(r * 17.) - .5)); vec3 p = turn(pos, axis, k * (2. + 3. * r)), n = turn(nor, axis, k * (2. + 3. * r)); p += vec3(seat.x, -k * k * 34., seat.y) + shift; flat2 = pos.xz + seat.xy; gone = k; put(p, n); }`,
    shared + shadowPart + finish + `varying vec3 wp, wn; varying vec2 flat2; varying float gone; void main() {
      vec2 g = abs(fract(flat2 / 2. + .5) - .5) * 2.; vec3 base = mix(vec3(.80, .81, .74), vec3(.74, .77, .69), step(.5, fract((floor(flat2.x / 2. + .5) + floor(flat2.y / 2. + .5)) * .5)));
      vec2 c = vec2(mod(flat2.x + .95, 1.9) - .95, mod(flat2.y + 1., 2.) - 1.); float shade = .42 * exp(-dot(c * vec2(1.9, 1.5), c * vec2(1.9, 1.5)) * 1.6) * step(flat2.y, .9) * smoothstep(.2, 0., gone); vec3 n = normalize(wn);
      gl_FragColor = show(dress(base * (1. - shade * step(.5, n.y)), n, wp, 0., .1)); }`],
  pages: [`attribute vec2 a; attribute vec4 seed; uniform vec3 core, along, side, over; uniform float t, many, flow, wide, tight; varying vec2 uv; varying float tone; ${place} ${turnBy}
    void main() { float r = seed.x, keep = smoothstep(seed.w, seed.w + .06, many); uv = a; tone = seed.y; float ang = seed.y * 6.283 + t * (.05 + .08 * r) + seed.z * 3., len = 30., z = mod(seed.z * len + flow * (1. + .5 * r) + t * .12, len) - len * .5, rad = mix(2.3, wide, mix(sqrt(r), r * .35, tight));
      vec3 mid = core + along * z + (side * cos(ang) + over * sin(ang)) * rad; float size = (.34 + .3 * seed.y) * keep; vec2 q = (a - .5) * vec2(.77, 1.); float curl = .28 * sin(t * (.8 + r) + r * 20.) + .22; vec3 p = vec3(q, curl * (q.y * q.y * 1.6 + .5 * q.x * q.y)); vec3 n = normalize(vec3(-curl * .5 * q.y, -curl * (3.2 * q.y + .5 * q.x), 1.));
      vec3 axis = normalize(vec3(r - .5, seed.y - .3, seed.z - .5)); float s = t * (.35 + .5 * seed.z) + r * 40. + flow * .25; p = turn(p, axis, s); n = turn(n, axis, s); put(mid + p * size, n); }`,
    shared + shadowPart + finish + `varying vec3 wp, wn; varying vec2 uv; varying float tone; void main() { vec3 base = vec3(.93, .93, .89); float y = uv.y * 13., wob = sin(uv.x * 60. + tone * 90.) * .05 + sin(uv.x * 23. + floor(y) * 3.) * .07;
      float rule = smoothstep(.06, .0, abs(fract(y) - .1)) * .35, ink = smoothstep(.09, .03, abs(fract(y) - .42 + wob)) * step(.17, uv.x) * step(uv.x, .55 + .38 * fract(sin(floor(y) * 91.7 + tone * 50.) * 437.)) * step(uv.y, .86) * step(.1, uv.y) * step(.18, fract(uv.x * 7. + floor(y) * .37));
      base = mix(base, vec3(.55, .66, .62), rule); base = mix(base, vec3(.80, .22, .10), smoothstep(.012, .004, abs(uv.x - .13)) * .7); base = mix(base, vec3(.10, .12, .15), ink * .75); gl_FragColor = show(dress(base, normalize(wn), wp, .45, 0.)); }`],
  solid: [`attribute vec3 pos, nor, col; uniform mat4 model; uniform vec3 tint; varying vec3 vc; ${place} void main() { vc = col * tint; put((model * vec4(pos, 1.)).xyz, normalize((model * vec4(nor, 0.)).xyz)); }`,
    shared + shadowPart + finish + `varying vec3 wp, wn, vc; uniform float glow, shine; void main() { vec3 c = dress(vc, normalize(wn), wp, 0., shine); gl_FragColor = show(mix(c, vc * 1.05, glow)); }`],
  stroke: [`attribute vec3 pos, nor; ${place} void main() { put(pos, normalize(nor)); }`,
    shared + shadowPart + finish + `varying vec3 wp, wn; uniform vec3 tint; uniform float glow; void main() { vec3 c = dress(tint, normalize(wn), wp, 0., .35); gl_FragColor = show(mix(c, tint * 1.05, glow)); }`],
  card: [`attribute vec2 a; uniform mat4 model; uniform vec4 crop; uniform vec3 bow; varying vec2 uv, on; ${place}
    void main() { vec2 q = a - .5; uv = crop.xy + vec2(a.x, 1. - a.y) * crop.zw; on = a; float h = bow.x * (q.x * q.x - .08) + bow.y * q.y * q.y + bow.z * q.x * q.y; vec3 n = normalize(vec3(-2. * bow.x * q.x - bow.z * q.y, -2. * bow.y * q.y - bow.z * q.x, 1.)); put((model * vec4(q, h, 1.)).xyz, normalize((model * vec4(n, 0.)).xyz)); }`,
    shared + shadowPart + finish + `varying vec3 wp, wn; varying vec2 uv, on; uniform sampler2D art; uniform float scan, glow, round, fade; uniform vec2 shape; void main() { vec2 q = abs(on - .5) * shape - shape * .5 + round; float e = length(max(q, 0.)) - round; if (e > 0.) discard; vec4 tex = texture2D(art, uv); vec3 ink = pow(tex.rgb, vec3(2.2)); vec3 c = dress(ink, normalize(wn), wp, .3, 0.); c = mix(c, ink, glow);
      float line = scan - on.x; c += vec3(.85, .22, .06) * (smoothstep(.02, 0., abs(line)) * .8 + step(0., line) * smoothstep(.45, 0., line) * .22) * step(-.02, scan) * step(scan, 1.4); gl_FragColor = show(mix(c, skyAt(normalize(wp - eye)), fade)); }`],
  wipe: [`attribute vec2 a; varying vec2 u; void main() { u = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }`, `precision highp float; varying vec2 u; uniform sampler2D shot; uniform float pull, t; float r1(float n) { return fract(sin(n * 91.7) * 4375.5); } float nz(float x) { float i = floor(x), f = fract(x); f *= f * (3. - 2. * f); return mix(r1(i), r1(i + 1.), f); }
    void main() { float col = nz(u.x * 26.) * .6 + nz(u.x * 90. + 7.) * .4, k = pull * (.35 + .9 * col); float top = smoothstep(0., 1., k); vec2 q = vec2(u.x, mix(u.y, u.y * (1. - .82 * top) + .16 * col * top, top)); float s = .014 * pull * (.4 + col); gl_FragColor = vec4(texture2D(shot, q + vec2(s, s * 1.5)).r, texture2D(shot, q).g, texture2D(shot, q - vec2(s, s * 1.5)).b, 1.); }`],
};

export { LIGHT, pack, programs };
