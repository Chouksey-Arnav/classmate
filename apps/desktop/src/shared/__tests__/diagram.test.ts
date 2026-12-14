// Tests for the drawn visuals the app lays out itself (Dec 14 2026): flowcharts, plots, geometry, the formula reader,
// label placement in drawings, the checker messages used for the one repair try, and the light-board SVG copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exprProblem, parseExpr } from '../../../../mobile/src/lib/ai/expr.ts';
import { angleDeg, closedRing, diagramProblems, diagramWords, geometryProblems, layoutDiagram, layoutGeometry, layoutPlot, niceStep, plotProblems, rankNodes, sampleFn, toDiagram, toGeometry, toPlot } from '../../../../mobile/src/lib/ai/diagram.ts';
import { sceneToSvg, wrap, type Prim } from '../../../../mobile/src/lib/ai/scene.ts';
import { labelBox, placeLabels, toSketch } from '../../../../mobile/src/lib/ai/sketch.ts';
import { brokenVisuals, extractRich, replaceVisual, streamingRich, toVisual, unclosedVisual } from '../../../../mobile/src/lib/ai/rich.ts';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('formula reader: precedence, implicit multiplication, functions and constants', () => {
  close(parseExpr('x^2 - 3')(2), 1);
  close(parseExpr('2x + 1')(3), 7);
  close(parseExpr('-x^2')(3), -9);
  close(parseExpr('2^3^2')(0), 512);
  close(parseExpr('3(x+1)')(1), 6);
  close(parseExpr('2sin(x)')(Math.PI / 2), 2);
  close(parseExpr('sqrt(x)/2')(16), 2);
  close(parseExpr('e^(-x)')(0), 1);
  close(parseExpr('2pi')(0), 2 * Math.PI);
  close(parseExpr('y = 1/2 x')(4), 2);
  close(parseExpr('f(x) = x * x')(5), 25);
  close(parseExpr('2e5')(0), 200000);
  close(parseExpr('2e')(0), 2 * Math.E);
  close(parseExpr('abs(-x)')(-3), 3);
  close(parseExpr('ln(e)')(0), 1);
});

test('formula reader: refuses anything that isn\'t maths, with a message', () => {
  assert.match(exprProblem('alert(1)') ?? '', /isn't something a plot understands/);
  assert.match(exprProblem('x + ') ?? '', /ends too early/);
  assert.match(exprProblem('(x + 1') ?? '', /never closed/);
  assert.match(exprProblem('x; 2') ?? '', /can't be used/);
  assert.match(exprProblem('') ?? '', /empty/);
  assert.match(exprProblem('x'.repeat(200)) ?? '', /too long/);
  assert.equal(exprProblem('constructor'), "\"constructor\" isn't something a plot understands. Use x, numbers, pi, e, + - * / ^ and sin, cos, tan, asin, acos, atan, sqrt, abs, ln, log, exp, floor, ceil.");
});

const quadratic = { type: 'diagram', title: 'Solve a quadratic', nodes: [
  { id: 's', text: 'Start', shape: 'round' },
  { id: 'd', text: 'Is the discriminant negative?', shape: 'diamond' },
  { id: 'n', text: 'No real roots' },
  { id: 'f', text: 'Use the quadratic formula' },
  { id: 'c', text: 'Check both answers', shape: 'box' },
  { id: 'e', text: 'Done', shape: 'round', tone: 'ember' },
], links: [
  { from: 's', to: 'd' }, { from: 'd', to: 'n', label: 'yes' }, { from: 'd', to: 'f', label: 'no' }, { from: 'f', to: 'c' },
  { from: 'c', to: 'f', label: 'wrong' }, { from: 'c', to: 'e' }, { from: 'n', to: 'e' }, { from: 's', to: 'e' },
] };

test('diagram: checker names the exact problem so the model can fix it', () => {
  assert.deepEqual(diagramProblems(quadratic), []);
  const bad = { nodes: [{ id: 'a', text: 'A' }, { id: 'a', text: 'B' }, { text: 'C' }], links: [{ from: 'a', to: 'zz' }] };
  const p = diagramProblems(bad);
  assert.ok(p.some((l) => /node 2: the id "a" is used twice/.test(l)), p.join('\n'));
  assert.ok(p.some((l) => /node 3: needs an "id"/.test(l)));
  assert.ok(p.some((l) => /link 1: "to" is "zz", but no node has that id/.test(l)));
  assert.equal(toDiagram(bad), null);
  assert.match(diagramProblems({ nodes: [{ id: 'a', text: 'A' }] }).join(' '), /at least 2/);
});

test('diagram: loops are found and every forward arrow points down a layer', () => {
  const d = toDiagram(quadratic)!;
  assert.equal(d.dir, 'down');
  assert.equal(d.nodes[1].shape, 'diamond');
  assert.equal(d.nodes[5].tone, 'ember');
  const { rank, back } = rankNodes(d.nodes, d.links);
  assert.deepEqual([...back], [4]); // "check → formula" closes the loop
  d.links.forEach((l, k) => {
    if (!back.has(k)) assert.ok(rank.get(l.to)! > rank.get(l.from)!, `${l.from}→${l.to}`);
  });
  assert.equal(rank.get('s'), 0);
  assert.equal(rank.get('e'), 4); // longest path s→d→f→c→e
  // A self-link and a repeated link are dropped.
  const dd = toDiagram({ nodes: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], links: [{ from: 'a', to: 'a' }, { from: 'a', to: 'b' }, { from: 'a', to: 'b' }] })!;
  assert.equal(dd.links.length, 1);
});

const boxes = (prims: Prim[]) => prims.flatMap((q) => (q.p === 'rect' ? [{ x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h }] : q.p === 'poly' ? [{ x0: Math.min(...q.pts.map((p) => p[0])), y0: Math.min(...q.pts.map((p) => p[1])), x1: Math.max(...q.pts.map((p) => p[0])), y1: Math.max(...q.pts.map((p) => p[1])) }] : q.p === 'ellipse' ? [{ x0: q.cx - q.rx, y0: q.cy - q.ry, x1: q.cx + q.rx, y1: q.cy + q.ry }] : []));

test('diagram layout: no two boxes overlap, all inside the board, both directions', () => {
  for (const dir of ['down', 'right'] as const) {
    const s = layoutDiagram({ ...toDiagram(quadratic)!, dir });
    const bs = boxes(s.prims);
    assert.equal(bs.length, 6);
    for (const b of bs) assert.ok(b.x0 >= 0 && b.y0 >= 0 && b.x1 <= s.w && b.y1 <= s.h, `${dir} inside ${JSON.stringify(b)} in ${s.w}x${s.h}`);
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), `${dir}: boxes ${i} and ${j} overlap`);
    }
    const arrows = s.prims.filter((q) => q.p === 'path' && q.arrow);
    assert.equal(arrows.length, 8);
    assert.ok(s.prims.some((q) => q.p === 'text' && q.lines.join(' ') === 'wrong' && q.plate));
    // Text in a box is wrapped, never one long line.
    assert.ok(s.prims.some((q) => q.p === 'text' && q.lines.length > 1));
  }
  assert.deepEqual(wrap('Use the quadratic formula', 12), ['Use the', 'quadratic', 'formula']);
});

test('diagram layout: a long link gets its own lane instead of running through a box', () => {
  const d = toDiagram({ nodes: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }], links: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'a', to: 'c' }] })!;
  const s = layoutDiagram(d);
  const bBox = boxes(s.prims)[1];
  const skip = s.prims.filter((q) => q.p === 'path' && q.arrow)[2] as Extract<Prim, { p: 'path' }>;
  // The a→c arrow passes the middle layer beside B, not through it.
  const xs = [...skip.d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const mid = xs.filter(([, y]) => y > bBox.y0 && y < bBox.y1);
  assert.ok(mid.length > 0 && mid.every(([x]) => x < bBox.x0 || x > bBox.x1), JSON.stringify({ bBox, mid }));
});

test('plot: checker, ranges, sampling across an asymptote, nice ticks', () => {
  assert.deepEqual(plotProblems({ fns: [{ expr: 'x^2-3' }] }), []);
  assert.match(plotProblems({ fns: [{ expr: 'x^^2' }] }).join(' '), /fn 1/);
  assert.match(plotProblems({}).join(' '), /needs fns/);
  assert.match(plotProblems({ fns: ['x'], x: [5, 1] }).join(' '), /low < high/);
  const p = toPlot({ title: 'Parabola', fns: ['x^2-3', { expr: '2x', label: 'g(x)', tone: 'blue' }], points: [{ x: 1.732, y: 0, label: 'root' }] })!;
  assert.deepEqual(p.x, [-5, 5]);
  assert.equal(p.fns[0].tone, 'sage');
  assert.equal(p.fns[1].tone, 'sky');
  const runs = sampleFn('1/x', [-2, 2]);
  assert.ok(runs.length >= 2, 'the curve breaks at x = 0');
  close(niceStep(0, 10, 5), 2);
  close(niceStep(-5, 5, 6), 2);
  close(niceStep(0, 1, 5), 0.2);
  const s = layoutPlot(p);
  assert.ok(s.prims.filter((q) => q.p === 'path' && !q.faint && !q.arrow).length >= 2);
  assert.ok(s.prims.some((q) => q.p === 'dot' && q.tone === 'ember'));
  // tan doesn't squash the plot flat: the range comes from the middle of the values.
  const t = layoutPlot(toPlot({ fns: ['tan(x)'], x: [-3, 3] })!);
  const ticks = t.prims.filter((q) => q.p === 'text').map((q) => Number((q as Extract<Prim, { p: 'text' }>).lines[0])).filter(Number.isFinite);
  assert.ok(Math.max(...ticks.map(Math.abs)) < 100, `y range stays readable: ${ticks.join(',')}`);
});

test('geometry: checker, fit, real angles and the right-angle mark', () => {
  const tri = { type: 'geometry', points: [{ id: 'A', x: 0, y: 0 }, { id: 'B', x: 4, y: 0 }, { id: 'C', x: 0, y: 3 }], segments: [{ from: 'A', to: 'B', label: '4 cm' }, { from: 'B', to: 'C', label: '5 cm' }, { from: 'C', to: 'A', label: '3 cm' }], angles: [{ at: 'A', from: 'B', to: 'C' }, { at: 'B', from: 'A', to: 'C' }] };
  assert.deepEqual(geometryProblems(tri), []);
  assert.match(geometryProblems({ ...tri, angles: [{ at: 'A', from: 'A', to: 'C' }] }).join(' '), /three different points/);
  assert.match(geometryProblems({ ...tri, segments: [{ from: 'A', to: 'Z' }] }).join(' '), /no point has the id "Z"/);
  const g = toGeometry(tri)!;
  close(angleDeg([0, 0], [4, 0], [0, 3]), 90);
  close(angleDeg([4, 0], [0, 0], [0, 3]), (Math.atan2(3, 4) * 180) / Math.PI);
  assert.deepEqual(closedRing(g.segments), ['A', 'B', 'C']);
  // A bare figure (no labels, no angles) still has words for the phone and screen readers.
  assert.deepEqual(diagramWords(toGeometry({ points: tri.points, segments: [{ from: 'A', to: 'B' }] })!), ['Points A, B, C']);
  const s = layoutGeometry(g);
  const texts = s.prims.filter((q) => q.p === 'text').map((q) => (q as Extract<Prim, { p: 'text' }>).lines[0]);
  assert.ok(texts.includes('37°'), texts.join(','));
  assert.ok(!texts.includes('90°'), 'a right angle gets the square, not a number');
  assert.ok(s.prims.some((q) => q.p === 'poly'), 'the triangle is shaded');
  for (const q of s.prims) if (q.p === 'dot') assert.ok(q.cx >= 0 && q.cx <= s.w && q.cy >= 0 && q.cy <= s.h);
  // y is up: C (y = 3) is drawn above A (y = 0).
  const dots = s.prims.filter((q) => q.p === 'dot') as Extract<Prim, { p: 'dot' }>[];
  assert.ok(dots[2].cy < dots[0].cy);
});

test('drawings: labels are moved apart and kept on the canvas', () => {
  const shapes = toSketch({ shapes: [
    { kind: 'circle', x: 200, y: 130, r: 60 },
    { kind: 'label', x: 120, y: 60, text: 'Nucleus', to: [190, 120] },
    { kind: 'label', x: 120, y: 62, text: 'Cytoplasm', to: [170, 150] },
    { kind: 'label', x: 398, y: 255, text: 'Cell membrane', to: [255, 140] },
  ] })!.shapes;
  const labels = shapes.filter((s) => s.kind === 'label') as Extract<typeof shapes[number], { kind: 'label' }>[];
  const [a, b, c] = labels.map(labelBox);
  assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1), 'first two labels no longer overlap');
  for (const box of [a, b, c]) assert.ok(box.x0 >= 0 && box.x1 <= 400 && box.y0 >= 0 && box.y1 <= 260, JSON.stringify(box));
  assert.deepEqual(labels[0].to, [190, 120], 'the leader line still ends on the same part');
  assert.equal(placeLabels([]).length, 0);
});

test('replies: new kinds parse, broken ones are found for one repair try, and the fix slots back in', () => {
  const ok = `Here's the plan.\n<visual>${JSON.stringify(quadratic)}</visual>\nThen practise.`;
  assert.equal(extractRich(ok).visuals[0]?.type, 'diagram');
  assert.equal(toVisual({ type: 'graph', fns: ['x'] })?.type, 'plot');
  assert.equal(toVisual({ type: 'figure', points: [{ id: 'A', x: 0, y: 0 }, { id: 'B', x: 1, y: 0 }], segments: [{ from: 'A', to: 'B' }] })?.type, 'geometry');
  const broken = `One.<visual>{"type":"flow","steps":["a","b"]}</visual> Two.<visual>{"type":"diagram","nodes":[{"id":"a","text":"A"},{"id":"b","text":"B"}],"links":[{"from":"a","to":"c"}]}</visual>`;
  const found = brokenVisuals(broken);
  assert.equal(found.length, 1);
  assert.equal(found[0].index, 1);
  assert.match(found[0].problems[0], /no node has that id/);
  assert.equal(brokenVisuals('<visual>{"type":"table" oops</visual>').length, 0, 'only drawn kinds are repaired');
  assert.equal(brokenVisuals('<visual>{"type":"diagram", "nodes": [</visual>')[0]?.problems[0], 'the JSON is broken (check brackets, quotes and commas).');
  const fixed = replaceVisual(broken, 1, '{"type":"diagram","nodes":[{"id":"a","text":"A"},{"id":"b","text":"B"}],"links":[{"from":"a","to":"b"}]}');
  assert.equal(extractRich(fixed).visuals.length, 2);
  assert.ok(fixed.startsWith('One.<visual>{"type":"flow"'), 'the other block is untouched');
});

test('scene SVG: light board, escaped words, no model text as markup', () => {
  const d = toDiagram({ nodes: [{ id: 'a', text: '<script>alert(1)</script>' }, { id: 'b', text: 'B & C' }], links: [{ from: 'a', to: 'b', label: '"x"' }] })!;
  const svg = sceneToSvg(layoutDiagram(d));
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('&lt;script&gt;'));
  assert.ok(svg.includes('B &amp; C'));
  assert.ok(svg.includes('#FBFBF8'), 'paper background');
  assert.ok(svg.includes('#4F7A62'), 'sage ink');
});

test('a picture that ran out of room never shows as raw JSON, and the check pass can bring it back', () => {
  const cut = 'The water cycle has four stages.\n<visual>{"type":"diagram","nodes":[{"id":"a","text":"Evaporation"},{"id":"b","te';
  assert.equal(extractRich(cut).visible, 'The water cycle has four stages.');
  assert.ok(unclosedVisual(cut)?.startsWith('{"type":"diagram"'));
  const found = brokenVisuals(cut);
  assert.equal(found.length, 1);
  assert.equal(found[0].index, 0);
  assert.match(found[0].problems[0], /cut off/);
  const fixed = replaceVisual(cut, 0, '{"type":"diagram","nodes":[{"id":"a","text":"Evaporation"},{"id":"b","text":"Rain"}],"links":[{"from":"a","to":"b"}]}');
  assert.equal(extractRich(fixed).visuals[0]?.type, 'diagram');
  assert.equal(unclosedVisual('done <visual>{}</visual>'), null);
});

test('streaming: the reply is shaped like the finished one, a picture being written holds its place', () => {
  const head = 'Here is how it works.\n<visual>{"type":"diagram","nodes":[{"id":"a","text":"A"},';
  const a = streamingRich(head);
  assert.equal(a.pending, true);
  assert.equal(a.visible, 'Here is how it works.');
  const done = `${head}{"id":"b","text":"B"}],"links":[{"from":"a","to":"b"}]}</visual>\nThen practise`;
  const b = streamingRich(done);
  assert.equal(b.pending, false);
  assert.equal(b.visuals[0]?.type, 'diagram', 'a finished picture shows before the reply ends');
  assert.deepEqual(extractRich(done).visuals.length, b.visuals.length);
  assert.equal(streamingRich('Sure thing <vis').visible, 'Sure thing', 'a half-typed tag is held back');
  assert.equal(streamingRich('Noted. <remember>likes bio').visible, 'Noted.');
});

// ---------- the Classmate server's copy of the drawing rules ----------
import { readFileSync as readBoard } from 'node:fs';
import { BOARD } from '../prompts.ts';

test('server drawing rules: byte-identical to the desktop BOARD (no drift)', () => {
  const web = readBoard(new URL('../../../../web/src/lib/boardPrompt.ts', import.meta.url), 'utf8');
  assert.equal(web.match(/export const BOARD = `([\s\S]*?)`;/)?.[1], BOARD);
  for (const kind of ['"diagram"', '"plot"', '"geometry"', '"sketch"']) assert.ok(BOARD.includes(`"type":${kind}`), kind);
});

test('layoutDiagram: a long word widens its node instead of being cut', async () => {
  const { layoutDiagram, toDiagram } = await import('../../../../mobile/src/lib/ai/diagram.ts');
  const d = toDiagram({ type: 'diagram', nodes: [{ id: 'p', text: 'Precipitation', shape: 'circle' }, { id: 'e', text: 'Evaporation', shape: 'circle' }], links: [{ from: 'p', to: 'e' }] });
  assert.ok(d);
  const words = JSON.stringify(layoutDiagram(d!));
  assert.match(words, /Precipitation/);
  assert.doesNotMatch(words, /…/);
});
