// Draws one moment of the story with WebGL.
import { sin, PI, clamp, part, mixv, add, sub, cross, norm, hash, srgb, mul, move, size3, rotY, chain, lens, flatLens, lookAt } from './maths';
import { poses, bones, unbind, makeFigure, freeze } from './figure';
import { box, paintOn, deskUnit, sheet, ball, RINGS, SIDES, STROKES, tubeIdx, tube } from './shapes';
import { LIGHT, pack, programs } from './paint';
import { KID, CLASSMATES, paletteAt, cameraAt, shiftAt, studentAt, strokeAt, dotAt, wipeAt, cardsAt, slabsAt, pagesAt } from './story';

const makeWorld = (gl, { art, small = false }) => {
  const inst = gl.getExtension('ANGLE_instanced_arrays'); if (!inst || !gl.getExtension('OES_element_index_uint')) return null;
  const build = (vertex, fragment) => { const p = gl.createProgram(); for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const s = gl.createShader(kind); gl.shaderSource(s, (kind === gl.VERTEX_SHADER ? 'precision highp float;\n' : '') + code); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const places = {}, spots = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p, i), name = u.name.replace('[0]', ''); places[name] = { at: gl.getUniformLocation(p, u.name), type: u.type }; } for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const a = gl.getActiveAttrib(p, i); spots[a.name] = gl.getAttribLocation(p, a.name); } return { p, places, spots }; };
  const prog = {}, cast = {}; for (const [name, [v, f]] of Object.entries(programs)) { prog[name] = build(v, f); if (!['sky', 'wipe', 'tiles'].includes(name)) cast[name] = build(v, pack); }
  const set = (pr, values) => { for (const k in values) { const u = pr.places[k]; if (!u) continue; const v = values[k]; if (u.type === gl.FLOAT) gl.uniform1f(u.at, v); else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.at, v); else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.at, v); else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.at, v); else if (u.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(u.at, false, v); else gl.uniform1i(u.at, v); } };
  const store = (data, kind = gl.ARRAY_BUFFER, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, use); return b; };
  const mesh = ({ v, idx }, layout, seats, seatLayout) => { const stride = layout.reduce((s, x) => s + x[1], 0) * 4; return { vb: store(new Float32Array(v)), ib: store(new Uint32Array(idx), gl.ELEMENT_ARRAY_BUFFER), n: idx.length, layout, stride, seats: seats && store(new Float32Array(seats)), seatLayout, count: seats && seats.length / seatLayout.reduce((s, x) => s + x[1], 0) }; };
  let used = []; const release = () => { for (const a of used) { gl.disableVertexAttribArray(a); inst.vertexAttribDivisorANGLE(a, 0); } used = []; };
  const wire = (pr, buffer, layout, step) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); const stride = layout.reduce((s, x) => s + x[1], 0) * 4; let off = 0; for (const [name, n] of layout) { const a = pr.spots[name]; if (a !== undefined && a >= 0) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, n, gl.FLOAT, false, stride, off); inst.vertexAttribDivisorANGLE(a, step); used.push(a); } off += n * 4; } };
  const draw = (pr, m, values) => { gl.useProgram(pr.p); release(); wire(pr, m.vb, m.layout, 0); if (m.seats) wire(pr, m.seats, m.seatLayout, 1); set(pr, values); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); if (m.seats) inst.drawElementsInstancedANGLE(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, m.count); else gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };

  const plain = [['pos', 3], ['nor', 3], ['col', 3]], seat = [['seat', 3]];
  const student = mesh(makeFigure(KID, small ? .021 : .0155), [['pos', 3], ['nor', 3], ['col', 3], ['bone', 4], ['weight', 4]]);
  const seats = [], floorTiles = []; const across = small ? 7 : 9, deep = small ? 10 : 14; let n = 0;
  for (let z = 0; z < deep; z++) for (let x = -across; x <= across; x++) { if (!z && !x) continue; seats.push(x * 1.9, -z * 2, hash(++n)); }
  for (let z = -15; z <= 9; z++) for (let x = -13; x <= 13; x++) floorTiles.push(x * 2, z * 2, hash(++n));
  const kid = freeze(makeFigure(CLASSMATES, .04, ['headphones', 'pads', 'eyes', 'sole']), poses.sit(), chain(move(0, .55, .1), rotY(PI))), unit = deskUnit();
  const crowd = mesh(kid, plain, seats, seat), desks = mesh(unit, plain, [0, 0, .5, ...seats], seat), tiles = mesh(box(1.985, .12, 1.985, .02, [0, -.06, 0]), [['pos', 3], ['nor', 3]], floorTiles, seat);
  const seeds = []; for (let i = 0; i < (small ? 260 : 460); i++) seeds.push(hash(i + .3), hash(i * 2.7 + 9), hash(i * 5.1 + 3), hash(i * 7.7 + 1) * .94);
  const pages = mesh(sheet(3, 6), [['a', 2]], seeds, [['seed', 4]]), card = mesh(sheet(16, 12), [['a', 2]]), white = [1, 1, 1], slab = mesh(paintOn([[box(1.9, .18, 1.7, .05), white]]), plain), round = mesh(ball(), plain);
  const quad = mesh({ v: [-1, -1, 3, -1, -1, 3], idx: [0, 1, 2] }, [['a', 2]]), strokeData = new Float32Array((RINGS + 8) * SIDES * 6), stroke = mesh({ v: strokeData, idx: tubeIdx }, [['pos', 3], ['nor', 3]]);
  const picture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, picture); if (art.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, art.width, art.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, art.data); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const sharp = gl.getExtension('EXT_texture_filter_anisotropic'); if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  const flatTexture = (w, h, filter) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; };
  const S = small ? 1024 : 2048, shadow = flatTexture(S, S, gl.NEAREST), pad = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, pad); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadow, 0); const deepBuffer = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, deepBuffer); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, S, S); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deepBuffer); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  let shot = null, shotW = 0, shotH = 0; const ember = srgb('#d85934'), inkColor = srgb('#1d2125');

  return (p, t, W, H, { screen = null, tiltX = 0, tiltY = 0 } = {}) => { // draws one moment
    const pal = paletteAt(p), cam = cameraAt(p), aspect = W / H, tall = clamp(1.25 - aspect, 0, .8);
    let eye = cam.slice(0, 3), to = cam.slice(3, 6); const wayBack = norm(sub(eye, to)); eye = add(eye, wayBack, tall * 3.2); eye = add(eye, [tiltX * .35, tiltY * .2 + .03 * sin(t * .5), 0]);
    const fov = (cam[6] + tall * 22) * PI / 180, seen = lookAt(eye, to), view = mul(lens(fov, aspect, .1, 90), seen), who = studentAt(p, t), shift = [0, 0, shiftAt(p)], f = Math.tan(fov / 2);
    const middle = add(who.spot, [0, 0, -2.4]), light = mul(flatLens(7.5, 1, 40), lookAt(add(middle, LIGHT, 20), middle)), joints = bones(who.pose).flatMap((m, b) => chain(who.root, m, unbind[b]));
    const [many, wide, tight, ...rest] = pagesAt(p), along = norm(rest.slice(3)), side = norm(cross(along, [.13, .97, .2])), over = cross(along, side);
    const world = { eye, horizon: pal.slice(0, 3), zenith: pal.slice(3, 6), below: pal.slice(6, 9), sun: [pal[9] * 1.02, pal[9] * .95, pal[9] * .84], air: [pal[10], pal[10], pal[10] * .97], mist: pal[11], t, view, light, shadow: 0, grain: 1 / S * 1.6, shift, many, wide, tight, flow: p * 60, core: rest.slice(0, 3), along, side, over, drop: part(p, .15, .16) * clamp((p - .15) / .17) * (p < .5 ? 1 : 0), joint: joints };
    const slabs = slabsAt(p), cards = cardsAt(p, t, eye), dot = dotAt(p, t), strokes = STROKES.map((s) => [s, strokeAt(s, p, t)]).filter((x) => x[1]);
    const everything = (set2, v, real) => {
      draw(set2.student, student, v);
      if (shift[2] > -40) { draw(set2.crowd, desks, { ...v, kids: 0 }); draw(set2.crowd, crowd, { ...v, kids: 1 }); if (real) draw(set2.tiles, tiles, v); }
      for (const s of slabs) if (s.show) draw(set2.solid, slab, { ...v, model: s.model, tint: mixv(srgb('#f6f3ea'), srgb('#cfe0d2'), s.lit), glow: 0, shine: .05 });
      for (const [name, s] of strokes) { tube(s.points, s.radius, strokeData, 0); gl.bindBuffer(gl.ARRAY_BUFFER, stroke.vb); gl.bufferData(gl.ARRAY_BUFFER, strokeData, gl.DYNAMIC_DRAW); draw(set2.stroke, stroke, { ...v, tint: name === 'arc' ? ember : inkColor, glow: name === 'arc' ? .35 : .1, mist: v.mist * .14 }); }
      if (dot.size > 0) draw(set2.solid, round, { ...v, model: chain(move(...dot.at), size3(dot.size)), tint: ember, glow: .5, shine: .3, mist: v.mist * .14 });
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, picture); gl.activeTexture(gl.TEXTURE0);
      for (const c of cards) draw(set2.card, card, { ...v, ...c, art: 1, fade: 0 });
      if (many > .005) draw(set2.pages, pages, v);
    };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, pad); gl.viewport(0, 0, S, S); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); everything(cast, { ...world, view: light }, false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, screen); gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindTexture(gl.TEXTURE_2D, shadow);
    const ahead = [-seen[2], -seen[6], -seen[10]], right = [seen[0] * f * aspect, seen[4] * f * aspect, seen[8] * f * aspect], high = [seen[1] * f, seen[5] * f, seen[9] * f];
    everything(prog, world, true); gl.depthFunc(gl.LEQUAL); draw(prog.sky, quad, { ...world, ahead, right, high }); gl.depthFunc(gl.LESS);
    const pull = wipeAt(p); if (pull > .004) { if (shotW !== W || shotH !== H) { if (shot) gl.deleteTexture(shot); shot = flatTexture(W, H, gl.LINEAR); shotW = W; shotH = H; } gl.bindTexture(gl.TEXTURE_2D, shot); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H); gl.disable(gl.DEPTH_TEST); draw(prog.wipe, quad, { shot: 0, pull, t }); }
    release();
    return { view, dot };
  };
};

export { makeWorld };
