// Diagrams the app lays out itself, so the model never has to guess where anything goes:
//   diagram:  a flowchart or concept map. The model names the boxes and the arrows; the app puts the boxes in layers,
//             orders each layer so arrows cross as little as possible, routes long arrows around the boxes and loops
//             back along the side, and sizes every box to its words.
//   plot:     a graph of formulas ("x^2 - 3") the app computes itself (expr.ts), with nice axes and marked points.
//   geometry: a figure from named points in the model's own units (y up). The app fits it, measures the angles and
//             draws right-angle marks, so "angle C = 90°" is true on the page, not just in the label.
// Each type has a checker that says exactly what's wrong (for one repair try) and a layout that returns a Scene.
// Same rule as sketch.ts: the model writes DATA in a small schema, the app draws it.
// PURE MODULE (unit-tested from apps/desktop/src/shared/__tests__). No React Native imports.

import { parseExpr } from './expr.ts';
import { smoothPath, textWidth, toneOf, wrap, type Prim, type Pt, type Scene, type Tone } from './scene.ts';

export const DIAGRAM_LIMITS = { nodes: 18, links: 28, text: 60, label: 24, fns: 4, points: 10, gPoints: 16, segments: 24, angles: 8, circles: 4 };

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v) : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const idOf = (v: unknown): string | null => str(v, 16);

// ============================================================ diagram (flowchart / concept map)

export type NodeShape = 'box' | 'round' | 'diamond' | 'circle';
export type DNode = { id: string; text: string; shape: NodeShape; tone: Tone };
export type DLink = { from: string; to: string; label?: string; dashed?: boolean };
export type Diagram = { type: 'diagram'; title?: string; dir: 'down' | 'right'; nodes: DNode[]; links: DLink[] };

const SHAPE_ALIAS: Record<string, NodeShape> = { box: 'box', rect: 'box', step: 'box', process: 'box', round: 'round', pill: 'round', start: 'round', end: 'round', terminal: 'round', diamond: 'diamond', decision: 'diamond', question: 'diamond', circle: 'circle', state: 'circle', oval: 'circle' };

/** What's wrong with a diagram the model wrote, one line each; [] when it can be drawn. */
export function diagramProblems(raw: unknown): string[] {
  const o = obj(raw);
  if (!o) return ['a diagram is an object with nodes and links.'];
  const out: string[] = [];
  const nodes = arr(o.nodes);
  if (nodes.length < 2) out.push('needs nodes: at least 2, each {"id","text"} (shape: box, round, diamond or circle).');
  if (nodes.length > DIAGRAM_LIMITS.nodes) out.push(`has ${nodes.length} nodes; keep it to ${DIAGRAM_LIMITS.nodes} or fewer.`);
  const ids = new Set<string>();
  nodes.forEach((n, i) => {
    const nn = obj(n);
    const id = idOf(nn?.id);
    if (!id) out.push(`node ${i + 1}: needs an "id".`);
    else if (ids.has(id)) out.push(`node ${i + 1}: the id "${id}" is used twice; every id must be different.`);
    else ids.add(id);
    if (!str(nn?.text ?? nn?.label, DIAGRAM_LIMITS.text)) out.push(`node ${i + 1}${id ? ` ("${id}")` : ''}: needs "text".`);
  });
  const links = arr(o.links ?? o.edges);
  if (!links.length) out.push('needs links: each {"from","to"} using node ids (label optional, like "yes").');
  if (links.length > DIAGRAM_LIMITS.links) out.push(`has ${links.length} links; keep it to ${DIAGRAM_LIMITS.links} or fewer.`);
  links.forEach((l, i) => {
    const ll = obj(l);
    for (const end of ['from', 'to'] as const) {
      const id = idOf(ll?.[end]);
      if (!id) out.push(`link ${i + 1}: needs "${end}".`);
      else if (!ids.has(id)) out.push(`link ${i + 1}: "${end}" is "${id}", but no node has that id (ids: ${[...ids].map((x) => `"${x}"`).join(', ')}).`);
    }
  });
  return out;
}

export function toDiagram(raw: unknown): Diagram | null {
  const o = obj(raw);
  if (!o || diagramProblems(raw).length) return null;
  const nodes: DNode[] = arr(o.nodes).map((n) => {
    const nn = obj(n)!;
    return { id: idOf(nn.id)!, text: str(nn.text ?? nn.label, DIAGRAM_LIMITS.text)!, shape: SHAPE_ALIAS[String(nn.shape ?? '').toLowerCase()] ?? 'box', tone: toneOf(nn.tone ?? nn.color, 'sage') };
  });
  const seen = new Set<string>();
  const links: DLink[] = [];
  for (const l of arr(o.links ?? o.edges)) {
    const ll = obj(l)!;
    const from = idOf(ll.from)!, to = idOf(ll.to)!;
    const key = `${from}>${to}`;
    if (from === to || seen.has(key)) continue; // a box pointing at itself, or the same arrow twice, adds nothing
    seen.add(key);
    const label = str(ll.label ?? ll.text, DIAGRAM_LIMITS.label) ?? undefined;
    links.push({ from, to, ...(label ? { label } : {}), ...(ll.dashed === true ? { dashed: true } : {}) });
  }
  const title = str(o.title, 60) ?? undefined;
  const dir = String(o.dir ?? o.direction ?? '').toLowerCase() === 'right' ? 'right' : 'down';
  return { type: 'diagram', ...(title ? { title } : {}), dir, nodes, links };
}

type Placed = { id: string; x: number; y: number; w: number; h: number; lines: string[]; dummy: boolean; node?: DNode };

/** Layers (ranks) after turning the links that close a loop around. Returns the rank of each id and the back links. */
export function rankNodes(nodes: { id: string }[], links: { from: string; to: string }[]): { rank: Map<string, number>; back: Set<number> } {
  const out = new Map<string, number[]>();
  nodes.forEach((n) => out.set(n.id, []));
  links.forEach((l, k) => out.get(l.from)?.push(k));
  // Depth-first from the nodes in the order the model listed them (its first node is usually "Start"): a link to a
  // node still on the stack closes a loop.
  const state = new Map<string, 0 | 1 | 2>();
  const back = new Set<number>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const k of out.get(id) ?? []) {
      const to = links[k].to;
      const st = state.get(to) ?? 0;
      if (st === 1) back.add(k);
      else if (st === 0) visit(to);
    }
    state.set(id, 2);
  };
  const hasIn = new Set(links.map((l) => l.to));
  for (const n of nodes) if (!hasIn.has(n.id) && !state.get(n.id)) visit(n.id);
  for (const n of nodes) if (!state.get(n.id)) visit(n.id);
  // Longest path from the sources over the forward links, so every arrow points down a layer or more.
  const rank = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < nodes.length; pass++) {
    let moved = false;
    links.forEach((l, k) => {
      if (back.has(k)) return;
      const want = (rank.get(l.from) ?? 0) + 1;
      if ((rank.get(l.to) ?? 0) < want) {
        rank.set(l.to, want);
        moved = true;
      }
    });
    if (!moved) break;
  }
  return { rank, back };
}

const NODE_FONT = 12;
const EDGE_FONT = 10.5;

function nodeBox(n: DNode): { w: number; h: number; lines: string[] } {
  // A long word ("Precipitation", "photosynthesis") widens its shape instead of being cut to "Precipitati…".
  const base = n.shape === 'diamond' ? 14 : n.shape === 'circle' ? 12 : 20;
  const longest = Math.max(0, ...n.text.trim().split(/\s+/).map((w) => w.length));
  const lines = wrap(n.text, Math.max(base, Math.min(22, longest)));
  const tw = Math.max(...lines.map((l) => textWidth(l, NODE_FONT)));
  const th = lines.length * NODE_FONT * 1.25;
  if (n.shape === 'diamond') return { w: Math.max(96, tw * 1.55 + 26), h: Math.max(56, th * 1.7 + 20), lines };
  if (n.shape === 'circle') {
    const d = Math.max(60, Math.max(tw, th) + 22);
    return { w: d, h: d, lines };
  }
  return { w: Math.max(84, tw + 28), h: th + 18, lines };
}

/** The diagram laid out as a Scene: layered, crossing-reduced, arrows routed, everything sized to its words. */
export function layoutDiagram(d: Diagram): Scene {
  const right = d.dir === 'right';
  const { rank, back } = rankNodes(d.nodes, d.links);
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const depth = Math.max(...rank.values()) + 1;
  const layers: string[][] = Array.from({ length: depth }, () => []);
  for (const n of d.nodes) layers[rank.get(n.id)!].push(n.id);

  // A forward link that skips layers passes through a placeholder in each layer between, so it gets its own lane.
  const chains: string[][] = d.links.map((l, k) => {
    if (back.has(k)) return [l.from, l.to];
    const chain = [l.from];
    for (let r = rank.get(l.from)! + 1; r < rank.get(l.to)!; r++) {
      const id = `~${k}.${r}`;
      layers[r].push(id);
      chain.push(id);
    }
    chain.push(l.to);
    return chain;
  });
  const up = new Map<string, string[]>(), down = new Map<string, string[]>();
  for (const c of chains.filter((_, k) => !back.has(k))) {
    for (let j = 0; j < c.length - 1; j++) {
      down.set(c[j], [...(down.get(c[j]) ?? []), c[j + 1]]);
      up.set(c[j + 1], [...(up.get(c[j + 1]) ?? []), c[j]]);
    }
  }
  // Fewer crossings: sort each layer by the average position of its neighbours in the layer before (then after).
  const pos = new Map<string, number>();
  const index = () => layers.forEach((l) => l.forEach((id, j) => pos.set(id, j)));
  index();
  for (let sweep = 0; sweep < 6; sweep++) {
    const downward = sweep % 2 === 0;
    const order = downward ? layers.map((_, i) => i).slice(1) : layers.map((_, i) => i).reverse().slice(1);
    for (const r of order) {
      const near = downward ? up : down;
      const want = new Map(layers[r].map((id) => {
        const ns = (near.get(id) ?? []).map((n) => pos.get(n)!).filter((v) => v !== undefined);
        return [id, ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : pos.get(id)!];
      }));
      layers[r].sort((a, b) => want.get(a)! - want.get(b)! || pos.get(a)! - pos.get(b)!);
      index();
    }
  }

  // Sizes in "flow" space: along = the direction arrows go, across = the other way.
  const GAP_ALONG = right ? 58 : 46;
  const GAP_ACROSS = right ? 22 : 26;
  const placed = new Map<string, Placed>();
  const size = (id: string) => {
    const n = byId.get(id);
    if (!n) return { along: 0, across: 0, w: 0, h: 0, lines: [] as string[] };
    const b = nodeBox(n);
    return { along: right ? b.w : b.h, across: right ? b.h : b.w, w: b.w, h: b.h, lines: b.lines };
  };
  let at = 0;
  const layerAlong: number[] = [];
  for (const layer of layers) {
    const thick = Math.max(...layer.map((id) => size(id).along), 10);
    layerAlong.push(at + thick / 2);
    at += thick + GAP_ALONG;
  }
  // Across: pack each layer, then nudge every box toward the middle of what it's linked to, keeping the order and gaps.
  const across = new Map<string, number>();
  const span = (layer: string[]) => layer.reduce((s, id, j) => s + Math.max(size(id).across, 12) + (j ? GAP_ACROSS : 0), 0);
  const widest = Math.max(...layers.map(span));
  for (const layer of layers) {
    let c = (widest - span(layer)) / 2;
    for (const id of layer) {
      const a = Math.max(size(id).across, 12);
      across.set(id, c + a / 2);
      c += a + GAP_ACROSS;
    }
  }
  for (let it = 0; it < 4; it++) {
    for (let r = 0; r < layers.length; r++) {
      const layer = layers[r];
      const want = layer.map((id) => {
        const ns = [...(up.get(id) ?? []), ...(down.get(id) ?? [])].map((n) => across.get(n)!);
        return ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : across.get(id)!;
      });
      // Left to right, then right to left, so no box overlaps the one beside it.
      const next = layer.map((id, j) => (across.get(id)! + want[j]) / 2);
      for (let j = 1; j < layer.length; j++) {
        const min = next[j - 1] + (Math.max(size(layer[j - 1]).across, 12) + Math.max(size(layer[j]).across, 12)) / 2 + GAP_ACROSS;
        if (next[j] < min) next[j] = min;
      }
      layer.forEach((id, j) => across.set(id, next[j]));
    }
  }
  const allAcross = [...across.entries()].map(([id, c]) => [c - Math.max(size(id).across, 12) / 2, c + Math.max(size(id).across, 12) / 2]);
  const minA = Math.min(...allAcross.map((a) => a[0]));
  const maxA = Math.max(...allAcross.map((a) => a[1]));
  const backCount = back.size;
  const PAD = 18;
  const loopRoom = backCount ? 26 + 10 * Math.min(backCount, 4) : 0;
  const titleRoom = 0;
  for (const layer of layers) {
    for (const id of layer) {
      const sz = size(id);
      const a = across.get(id)! - minA + PAD;
      const l = layerAlong[rank.get(id) ?? layers.findIndex((ly) => ly.includes(id))] + PAD + titleRoom;
      placed.set(id, { id, x: right ? l : a, y: right ? a : l, w: sz.w, h: sz.h, lines: sz.lines, dummy: !byId.has(id), node: byId.get(id) });
    }
  }
  // Placeholders sit in the layer they were pushed to (their rank isn't in `rank`).
  layers.forEach((layer, r) => layer.forEach((id) => {
    if (byId.has(id)) return;
    const p = placed.get(id)!;
    const l = layerAlong[r] + PAD + titleRoom;
    if (right) p.x = l;
    else p.y = l;
  }));
  const W = right ? at - GAP_ALONG + PAD * 2 : maxA - minA + PAD * 2 + loopRoom;
  const H = right ? maxA - minA + PAD * 2 + loopRoom : at - GAP_ALONG + PAD * 2 + titleRoom;

  const prims: Prim[] = [];
  let step = 0;
  // Boxes in reading order (layer by layer), each arrow drawn after the box it leaves.
  const ordered = layers.flat().filter((id) => byId.has(id));
  const stepOf = new Map<string, number>();
  for (const id of ordered) {
    const p = placed.get(id)!;
    const n = p.node!;
    stepOf.set(id, step);
    const x = p.x - p.w / 2, y = p.y - p.h / 2;
    if (n.shape === 'diamond') prims.push({ p: 'poly', step, pts: [[p.x, y], [x + p.w, p.y], [p.x, y + p.h], [x, p.y]], tone: n.tone, fill: 'soft' });
    else if (n.shape === 'circle') prims.push({ p: 'ellipse', step, cx: p.x, cy: p.y, rx: p.w / 2, ry: p.h / 2, tone: n.tone, fill: 'soft' });
    else prims.push({ p: 'rect', step, x, y, w: p.w, h: p.h, r: n.shape === 'round' ? p.h / 2 : 9, tone: n.tone, fill: n.shape === 'round' ? 'soft' : 'paper' });
    prims.push({ p: 'text', step: step + 0.5, x: p.x, y: p.y, lines: p.lines, tone: 'text', size: NODE_FONT, weight: 500 });
    step += 1;
  }
  // Where each arrow leaves and enters a box. Several arrows on one side are spread along it, in the order of the
  // boxes they come from or go to, so arrowheads never pile up on one point. A decision (diamond) with two or more
  // ways out sends them from its side corners, the way yes/no branches are drawn by hand.
  const firstHop = (k: number) => chains[k][1];
  const lastHop = (k: number) => chains[k][chains[k].length - 2];
  const acrossOf = (id: string) => (right ? placed.get(id)!.y : placed.get(id)!.x);
  const outs = new Map<string, number[]>(), ins = new Map<string, number[]>();
  d.links.forEach((l, k) => {
    if (back.has(k)) return;
    outs.set(l.from, [...(outs.get(l.from) ?? []), k]);
    ins.set(l.to, [...(ins.get(l.to) ?? []), k]);
  });
  for (const ks of outs.values()) ks.sort((a, b) => acrossOf(firstHop(a)) - acrossOf(firstHop(b)));
  for (const ks of ins.values()) ks.sort((a, b) => acrossOf(lastHop(a)) - acrossOf(lastHop(b)));
  const spread = (i: number, n: number, len: number) => (n <= 1 ? 0 : ((i + 1) / (n + 1) - 0.5) * len * 0.7);
  /** [point, direction the line leaves in] */
  const exitOf = (k: number): [Pt, Pt] => {
    const p = placed.get(d.links[k].from)!;
    const ks = outs.get(p.id)!, i = ks.indexOf(k), n = ks.length;
    if (p.node?.shape === 'diamond' && n >= 2 && (i === 0 || i === n - 1)) {
      const side = i === 0 ? -1 : 1;
      return right ? [[p.x, p.y + (side * p.h) / 2], [0, side]] : [[p.x + (side * p.w) / 2, p.y], [side, 0]];
    }
    if (p.node?.shape === 'diamond' || p.node?.shape === 'circle') return right ? [[p.x + p.w / 2, p.y], [1, 0]] : [[p.x, p.y + p.h / 2], [0, 1]];
    return right ? [[p.x + p.w / 2, p.y + spread(i, n, p.h)], [1, 0]] : [[p.x + spread(i, n, p.w), p.y + p.h / 2], [0, 1]];
  };
  const entryOf = (k: number): Pt => {
    const p = placed.get(d.links[k].to)!;
    const ks = ins.get(p.id)!, i = ks.indexOf(k), n = ks.length;
    const round = p.node?.shape === 'diamond' || p.node?.shape === 'circle';
    const off = round ? spread(i, n, (right ? p.h : p.w) * 0.35) : spread(i, n, right ? p.h : p.w);
    // On a diamond or circle the edge pulls in toward the tip, so an offset entry still lands on the outline.
    const inset = round && off ? Math.abs(off) * (p.node?.shape === 'diamond' ? (right ? p.w / p.h : p.h / p.w) : 0.5) : 0;
    return right ? [p.x - p.w / 2 - 2 + inset, p.y + off] : [p.x + off, p.y - p.h / 2 - 2 + inset];
  };
  /** Smooth curve through the route: it leaves along `dir`, passes each placeholder going with the flow, and comes in
   *  straight along the flow so the arrowhead points into the box. */
  const curve = (pts: Pt[], dir: Pt): string => {
    let dpath = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
    for (let j = 0; j < pts.length - 1; j++) {
      const a = pts[j], b = pts[j + 1];
      const gap = right ? b[0] - a[0] : b[1] - a[1];
      const out: Pt = j === 0 ? dir : right ? [1, 0] : [0, 1];
      const reach = j === 0 && (out[0] !== (right ? 1 : 0) || out[1] !== (right ? 0 : 1)) ? Math.max(Math.abs(right ? b[1] - a[1] : b[0] - a[0]) * 0.6, 18) : Math.max(gap * 0.5, 8);
      const c1: Pt = [a[0] + out[0] * reach, a[1] + out[1] * reach];
      const c2: Pt = right ? [b[0] - Math.max(gap * 0.5, 8), b[1]] : [b[0], b[1] - Math.max(gap * 0.5, 8)];
      dpath += ` C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(b[0])} ${r1(b[1])}`;
    }
    return dpath;
  };
  let loops = 0;
  d.links.forEach((l, k) => {
    const from = placed.get(l.from)!, to = placed.get(l.to)!;
    const s = Math.max(stepOf.get(l.from)!, stepOf.get(l.to) ?? 0) + 0.7;
    const tone: Tone = 'gray';
    let labelAt: Pt;
    if (back.has(k)) {
      // Loops run along the outside edge, so they never cut through the boxes between.
      loops += 1;
      const off = 16 + 10 * Math.min(loops - 1, 3);
      let pts: Pt[];
      if (right) {
        const yOut = H - PAD / 2 - loopRoom + off;
        pts = [[from.x, from.y + from.h / 2], [from.x, yOut], [to.x, yOut], [to.x, to.y + to.h / 2 + 2]];
      } else {
        const xOut = W - loopRoom + off - PAD / 2;
        pts = [[from.x + from.w / 2, from.y], [xOut, from.y], [xOut, to.y], [to.x + to.w / 2 + 2, to.y]];
      }
      labelAt = [(pts[1][0] + pts[2][0]) / 2, (pts[1][1] + pts[2][1]) / 2];
      prims.push({ p: 'path', step: s, d: roundedPath(pts, 10), tone, arrow: true, dashed: l.dashed });
    } else {
      const [start, dir] = exitOf(k);
      const pts: Pt[] = [start, ...chains[k].slice(1, -1).map((id) => [placed.get(id)!.x, placed.get(id)!.y] as Pt), entryOf(k)];
      prims.push({ p: 'path', step: s, d: curve(pts, dir), tone, arrow: true, dashed: l.dashed });
      // The label sits a third of the way along the first stretch, next to where the arrow leaves the box.
      const a = pts[0], b = pts[1];
      labelAt = [a[0] + (b[0] - a[0]) * 0.4, a[1] + (b[1] - a[1]) * 0.4];
    }
    if (l.label) prims.push({ p: 'text', step: s + 0.1, x: labelAt[0], y: labelAt[1], lines: [l.label], tone: 'muted', size: EDGE_FONT, weight: 500, plate: true });
  });
  return { w: Math.max(W, 120), h: Math.max(H, 80), prims };
}

// ============================================================ plot (graphs of formulas)

export type PlotFn = { expr: string; label?: string; tone: Tone };
export type PlotPoint = { x: number; y: number; label?: string };
export type Plot = { type: 'plot'; title?: string; x: [number, number]; y?: [number, number]; fns: PlotFn[]; points: PlotPoint[]; xLabel?: string; yLabel?: string };

const range = (v: unknown): [number, number] | null => {
  const a = arr(v);
  const lo = num(a[0]), hi = num(a[1]);
  return lo !== null && hi !== null && hi > lo && hi - lo < 1e6 ? [lo, hi] : null;
};

export function plotProblems(raw: unknown): string[] {
  const o = obj(raw);
  if (!o) return ['a plot is an object with fns or points.'];
  const out: string[] = [];
  const fns = arr(o.fns ?? o.functions ?? o.plots);
  const points = arr(o.points ?? o.dots);
  if (!fns.length && !points.length) out.push('needs fns (each {"expr":"x^2-3"}) or points (each {"x","y"}).');
  if (fns.length > DIAGRAM_LIMITS.fns) out.push(`has ${fns.length} formulas; keep it to ${DIAGRAM_LIMITS.fns}.`);
  fns.forEach((fn, i) => {
    const e = typeof fn === 'string' ? fn : obj(fn)?.expr;
    if (typeof e !== 'string' || !e.trim()) out.push(`fn ${i + 1}: needs "expr", a formula in x like "2x+1" or "sin(x)".`);
    else {
      try {
        parseExpr(e);
      } catch (err) {
        out.push(`fn ${i + 1} ("${e.slice(0, 40)}"): ${(err as Error).message}`);
      }
    }
  });
  points.forEach((p, i) => {
    const pp = obj(p);
    if (num(pp?.x) === null || num(pp?.y) === null) out.push(`point ${i + 1}: needs numbers "x" and "y".`);
  });
  if (o.x !== undefined && !range(o.x)) out.push('"x" must be [low, high] with low < high, like [-5, 5].');
  if (o.y !== undefined && !range(o.y)) out.push('"y" must be [low, high] with low < high, or left out to fit the curve.');
  return out;
}

export function toPlot(raw: unknown): Plot | null {
  const o = obj(raw);
  if (!o || plotProblems(raw).length) return null;
  const tones: Tone[] = ['sage', 'sky', 'lilac', 'amber']; // ember stays for marked points
  const fns: PlotFn[] = arr(o.fns ?? o.functions ?? o.plots).slice(0, DIAGRAM_LIMITS.fns).map((fn, i) => {
    const ff = typeof fn === 'string' ? { expr: fn } : obj(fn)!;
    const label = str(ff.label, DIAGRAM_LIMITS.label) ?? undefined;
    return { expr: String(ff.expr).trim(), ...(label ? { label } : {}), tone: toneOf(ff.tone ?? ff.color, tones[i % tones.length]) };
  });
  const points: PlotPoint[] = arr(o.points ?? o.dots).slice(0, DIAGRAM_LIMITS.points).map((p) => {
    const pp = obj(p)!;
    const label = str(pp.label, DIAGRAM_LIMITS.label) ?? undefined;
    return { x: num(pp.x)!, y: num(pp.y)!, ...(label ? { label } : {}) };
  });
  let x = range(o.x);
  if (!x) {
    // Formulas get the usual -5..5 (wider if a marked point is outside it); points alone are fitted.
    const xs = points.map((p) => p.x);
    x = fns.length ? [Math.min(-5, ...xs.map((v) => v - 1)), Math.max(5, ...xs.map((v) => v + 1))] : [Math.min(...xs, 0) - 1, Math.max(...xs, 0) + 1];
  }
  const y = range(o.y) ?? undefined;
  const title = str(o.title, 60) ?? undefined;
  const xLabel = str(o.xLabel ?? o.x_label, 20) ?? undefined;
  const yLabel = str(o.yLabel ?? o.y_label, 20) ?? undefined;
  return { type: 'plot', ...(title ? { title } : {}), x, ...(y ? { y } : {}), fns, points, ...(xLabel ? { xLabel } : {}), ...(yLabel ? { yLabel } : {}) };
}

/** Round tick spacing (1, 2 or 5 times a power of ten) for about `n` ticks over [lo, hi]. */
export function niceStep(lo: number, hi: number, n = 5): number {
  const raw = (hi - lo) / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
const tick = (v: number) => {
  const r = Math.round(v * 1000) / 1000;
  return Math.abs(r) < 1e-9 ? '0' : String(r);
};

/** Samples of each formula over the x range: runs of finite points, split where the curve jumps (tan, 1/x). */
export function sampleFn(expr: string, x: [number, number], n = 220): Pt[][] {
  const fn = parseExpr(expr);
  const runs: Pt[][] = [];
  let cur: Pt[] = [];
  let prev: number | null = null;
  for (let i = 0; i <= n; i++) {
    const xv = x[0] + ((x[1] - x[0]) * i) / n;
    const yv = fn(xv);
    if (!Number.isFinite(yv) || Math.abs(yv) > 1e6) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
      prev = null;
      continue;
    }
    if (prev !== null && Math.abs(yv - prev) > 1e3 * Math.max(1, (x[1] - x[0]) / n) && Math.sign(yv) !== Math.sign(prev)) {
      if (cur.length > 1) runs.push(cur);
      cur = [];
    }
    cur.push([xv, yv]);
    prev = yv;
  }
  if (cur.length > 1) runs.push(cur);
  return runs;
}

export function layoutPlot(v: Plot): Scene {
  const W = 420, H = 280;
  const M = { l: 40, r: 18, t: 14, b: 30 };
  const runs = v.fns.map((fn) => sampleFn(fn.expr, v.x));
  let y = v.y;
  if (!y) {
    // Fit the curves, but don't let an asymptote (tan, 1/x) squash everything else flat: use the middle 90% of values.
    const ys = [...runs.flat().flat().map((p) => p[1]), ...v.points.map((p) => p.y)].sort((a, b) => a - b);
    const lo = ys.length ? ys[Math.floor(ys.length * 0.05)] : -5;
    const hi = ys.length ? ys[Math.ceil(ys.length * 0.95) - 1] : 5;
    const pad = Math.max((hi - lo) * 0.12, 0.5);
    y = [lo - pad, hi + pad];
    if (y[0] > 0 && y[0] < (y[1] - y[0]) * 0.4) y[0] = -pad / 2; // show the x axis when it's close
    if (y[1] < 0 && -y[1] < (y[1] - y[0]) * 0.4) y[1] = pad / 2;
  }
  const [x0, x1] = v.x, [y0, y1] = y;
  const sx = (xv: number) => M.l + ((xv - x0) / (x1 - x0)) * (W - M.l - M.r);
  const sy = (yv: number) => H - M.b - ((yv - y0) / (y1 - y0)) * (H - M.t - M.b);
  const prims: Prim[] = [];
  const xs = niceStep(x0, x1, 6), ys = niceStep(y0, y1, 5);
  // Grid, then the axes (at zero when zero is in view, else along the edge), then tick labels.
  for (let t = Math.ceil(x0 / xs) * xs; t <= x1 + 1e-9; t += xs) prims.push({ p: 'path', step: 0, d: `M${sx(t)} ${M.t} L${sx(t)} ${H - M.b}`, tone: 'gray', faint: true, width: 1 });
  for (let t = Math.ceil(y0 / ys) * ys; t <= y1 + 1e-9; t += ys) prims.push({ p: 'path', step: 0, d: `M${M.l} ${sy(t)} L${W - M.r} ${sy(t)}`, tone: 'gray', faint: true, width: 1 });
  const axY = y0 <= 0 && y1 >= 0 ? sy(0) : H - M.b;
  const axX = x0 <= 0 && x1 >= 0 ? sx(0) : M.l;
  prims.push({ p: 'path', step: 0.5, d: `M${M.l} ${axY} L${W - M.r + 6} ${axY}`, tone: 'gray', arrow: true, width: 1.3 });
  prims.push({ p: 'path', step: 0.5, d: `M${axX} ${H - M.b} L${axX} ${M.t - 6}`, tone: 'gray', arrow: true, width: 1.3 });
  for (let t = Math.ceil(x0 / xs) * xs; t <= x1 + 1e-9; t += xs) {
    if (Math.abs(t) < xs / 1000 && y0 <= 0 && y1 >= 0 && x0 <= 0 && x1 >= 0) continue;
    prims.push({ p: 'text', step: 0.6, x: sx(t), y: Math.min(axY + 11, H - 8), lines: [tick(t)], tone: 'muted', size: 9.5, weight: 400 });
  }
  for (let t = Math.ceil(y0 / ys) * ys; t <= y1 + 1e-9; t += ys) {
    if (Math.abs(t) < ys / 1000 && x0 <= 0 && x1 >= 0) continue;
    prims.push({ p: 'text', step: 0.6, x: Math.max(axX - 5, 12), y: sy(t), lines: [tick(t)], tone: 'muted', size: 9.5, weight: 400, anchor: 'end' });
  }
  if (v.xLabel) prims.push({ p: 'text', step: 0.7, x: W - M.r, y: axY - 9, lines: [v.xLabel], tone: 'muted', size: 10, anchor: 'end' });
  if (v.yLabel) prims.push({ p: 'text', step: 0.7, x: axX + 6, y: M.t + 2, lines: [v.yLabel], tone: 'muted', size: 10, anchor: 'start' });
  // Curves, clipped to the box so they never run over the labels.
  const inBox = (p: Pt) => p[1] >= y0 - (y1 - y0) * 0.02 && p[1] <= y1 + (y1 - y0) * 0.02;
  v.fns.forEach((fn, i) => {
    const pieces: Pt[][] = [];
    for (const run of runs[i]) {
      let cur: Pt[] = [];
      for (const p of run) {
        if (inBox(p)) cur.push([sx(p[0]), sy(p[1])]);
        else if (cur.length) {
          pieces.push(cur);
          cur = [];
        }
      }
      if (cur.length > 1) pieces.push(cur);
    }
    for (const pc of pieces) prims.push({ p: 'path', step: 1 + i, d: smoothPath(pc, true), tone: fn.tone, width: 2.2 });
    const last = pieces.flat().at(-1);
    if (fn.label && last) prims.push({ p: 'text', step: 1.5 + i, x: Math.min(last[0], W - M.r - 4), y: Math.max(M.t + 8, Math.min(last[1] - 10, H - M.b - 8)), lines: [fn.label], tone: fn.tone, size: 11, weight: 600, anchor: 'end', plate: true });
  });
  const after = 1 + v.fns.length;
  v.points.forEach((p, i) => {
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return;
    prims.push({ p: 'dot', step: after + i * 0.2, cx: sx(p.x), cy: sy(p.y), r: 3.6, tone: 'ember' });
    if (p.label) prims.push({ p: 'text', step: after + i * 0.2 + 0.1, x: sx(p.x) + 7, y: sy(p.y) - 10, lines: [p.label], tone: 'ember', size: 10.5, weight: 600, anchor: sx(p.x) > W - 90 ? 'end' : 'start', plate: true });
  });
  return { w: W, h: H, prims };
}

// ============================================================ geometry (figures from named points)

export type GPoint = { id: string; x: number; y: number; hidden?: boolean };
export type GSegment = { from: string; to: string; label?: string; dashed?: boolean };
export type GAngle = { at: string; from: string; to: string; label?: string };
export type GCircle = { at: string; r: number };
export type Geometry = { type: 'geometry'; title?: string; points: GPoint[]; segments: GSegment[]; angles: GAngle[]; circles: GCircle[] };

export function geometryProblems(raw: unknown): string[] {
  const o = obj(raw);
  if (!o) return ['a figure is an object with points and segments.'];
  const out: string[] = [];
  const pts = arr(o.points ?? o.vertices);
  if (pts.length < 2) out.push('needs points: at least 2, each {"id":"A","x":0,"y":0} in your own units, y up.');
  if (pts.length > DIAGRAM_LIMITS.gPoints) out.push(`has ${pts.length} points; keep it to ${DIAGRAM_LIMITS.gPoints}.`);
  const ids = new Set<string>();
  pts.forEach((p, i) => {
    const pp = obj(p);
    const id = idOf(pp?.id);
    if (!id) out.push(`point ${i + 1}: needs an "id" like "A".`);
    else if (ids.has(id)) out.push(`point ${i + 1}: the id "${id}" is used twice.`);
    else ids.add(id);
    if (num(pp?.x) === null || num(pp?.y) === null) out.push(`point ${i + 1}${id ? ` ("${id}")` : ''}: needs numbers "x" and "y".`);
  });
  const known = (v: unknown, who: string) => {
    const id = idOf(v);
    if (!id) out.push(`${who}: missing a point id.`);
    else if (!ids.has(id)) out.push(`${who}: no point has the id "${id}" (points: ${[...ids].map((x) => `"${x}"`).join(', ')}).`);
  };
  const segs = arr(o.segments ?? o.lines);
  const circles = arr(o.circles);
  if (!segs.length && !circles.length) out.push('needs segments (each {"from":"A","to":"B"}) or circles (each {"at":"O","r":3}).');
  segs.forEach((s, i) => (known(obj(s)?.from, `segment ${i + 1} "from"`), known(obj(s)?.to, `segment ${i + 1} "to"`)));
  arr(o.angles).forEach((a, i) => {
    const aa = obj(a);
    known(aa?.at, `angle ${i + 1} "at"`), known(aa?.from, `angle ${i + 1} "from"`), known(aa?.to, `angle ${i + 1} "to"`);
    const three = [idOf(aa?.at), idOf(aa?.from), idOf(aa?.to)];
    if (new Set(three).size < 3) out.push(`angle ${i + 1}: "at" (the corner), "from" and "to" (a point on each arm) must be three different points.`);
  });
  circles.forEach((c, i) => {
    known(obj(c)?.at, `circle ${i + 1} "at"`);
    if (!((num(obj(c)?.r) ?? 0) > 0)) out.push(`circle ${i + 1}: "r" must be above 0, in the same units as the points.`);
  });
  return out;
}

export function toGeometry(raw: unknown): Geometry | null {
  const o = obj(raw);
  if (!o || geometryProblems(raw).length) return null;
  const points: GPoint[] = arr(o.points ?? o.vertices).map((p) => {
    const pp = obj(p)!;
    return { id: idOf(pp.id)!, x: num(pp.x)!, y: num(pp.y)!, ...(pp.hidden === true ? { hidden: true } : {}) };
  });
  const segments: GSegment[] = arr(o.segments ?? o.lines).slice(0, DIAGRAM_LIMITS.segments).map((s) => {
    const ss = obj(s)!;
    const label = str(ss.label, DIAGRAM_LIMITS.label) ?? undefined;
    return { from: idOf(ss.from)!, to: idOf(ss.to)!, ...(label ? { label } : {}), ...(ss.dashed === true ? { dashed: true } : {}) };
  });
  const angles: GAngle[] = arr(o.angles).slice(0, DIAGRAM_LIMITS.angles).map((a) => {
    const aa = obj(a)!;
    const label = str(aa.label, DIAGRAM_LIMITS.label) ?? undefined;
    return { at: idOf(aa.at)!, from: idOf(aa.from)!, to: idOf(aa.to)!, ...(label ? { label } : {}) };
  });
  const circles: GCircle[] = arr(o.circles).slice(0, DIAGRAM_LIMITS.circles).map((c) => ({ at: idOf(obj(c)!.at)!, r: num(obj(c)!.r)! }));
  const title = str(o.title, 60) ?? undefined;
  return { type: 'geometry', ...(title ? { title } : {}), points, segments, angles, circles };
}

/** The angle at `at` between the arms to `from` and `to`, in degrees (0–180). */
export function angleDeg(at: Pt, from: Pt, to: Pt): number {
  const a = Math.atan2(from[1] - at[1], from[0] - at[0]);
  const b = Math.atan2(to[1] - at[1], to[0] - at[0]);
  let d = Math.abs(a - b) * (180 / Math.PI);
  if (d > 180) d = 360 - d;
  return d;
}

export function layoutGeometry(g: Geometry): Scene {
  const W = 400, H = 280, M = 34;
  const ext: Pt[] = g.points.map((p) => [p.x, p.y]);
  for (const c of g.circles) {
    const p = g.points.find((q) => q.id === c.at)!;
    ext.push([p.x - c.r, p.y - c.r], [p.x + c.r, p.y + c.r]);
  }
  const minX = Math.min(...ext.map((p) => p[0])), maxX = Math.max(...ext.map((p) => p[0]));
  const minY = Math.min(...ext.map((p) => p[1])), maxY = Math.max(...ext.map((p) => p[1]));
  const k = Math.min((W - 2 * M) / Math.max(maxX - minX, 1e-6), (H - 2 * M) / Math.max(maxY - minY, 1e-6));
  // Centred, same scale both ways (so a right angle stays a right angle), y up.
  const ox = (W - (maxX - minX) * k) / 2, oy = (H - (maxY - minY) * k) / 2;
  const at = new Map<string, Pt>(g.points.map((p) => [p.id, [ox + (p.x - minX) * k, H - (oy + (p.y - minY) * k)]]));
  const cx = [...at.values()].reduce((s, p) => s + p[0], 0) / at.size, cy = [...at.values()].reduce((s, p) => s + p[1], 0) / at.size;
  const prims: Prim[] = [];
  let step = 0;
  for (const c of g.circles) {
    const p = at.get(c.at)!;
    prims.push({ p: 'ellipse', step: step++, cx: p[0], cy: p[1], rx: c.r * k, ry: c.r * k, tone: 'sky', fill: 'none' });
  }
  // Shade a closed shape the segments make (a triangle, a polygon) so the figure reads as a shape, not just lines.
  const ring = closedRing(g.segments);
  if (ring) prims.push({ p: 'poly', step: 0, pts: ring.map((id) => at.get(id)!), tone: 'sage', fill: 'soft' });
  for (const s of g.segments) {
    const a = at.get(s.from)!, b = at.get(s.to)!;
    prims.push({ p: 'path', step: step++, d: `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`, tone: 'sage', width: 2, dashed: s.dashed });
    if (s.label) {
      // Beside the middle of the side, on the outside of the figure.
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      let nx = -(b[1] - a[1]), ny = b[0] - a[0];
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      if ((mx + nx - cx) ** 2 + (my + ny - cy) ** 2 < (mx - nx - cx) ** 2 + (my - ny - cy) ** 2) (nx = -nx), (ny = -ny);
      prims.push({ p: 'text', step: step - 0.5, x: mx + nx * 13, y: my + ny * 13, lines: [s.label], tone: 'ink', size: 11, weight: 500, plate: true });
    }
  }
  for (const a of g.angles) {
    const c = at.get(a.at)!, p = at.get(a.from)!, q = at.get(a.to)!;
    const deg = angleDeg(c, p, q);
    const u = norm([p[0] - c[0], p[1] - c[1]]), v = norm([q[0] - c[0], q[1] - c[1]]);
    const r = 18;
    if (Math.abs(deg - 90) < 0.5) {
      // A right angle gets the little square, the way it's drawn in class.
      const s = 11;
      prims.push({ p: 'path', step, d: `M${c[0] + u[0] * s} ${c[1] + u[1] * s} L${c[0] + (u[0] + v[0]) * s} ${c[1] + (u[1] + v[1]) * s} L${c[0] + v[0] * s} ${c[1] + v[1] * s}`, tone: 'ember', width: 1.6 });
    } else {
      const cross = u[0] * v[1] - u[1] * v[0];
      prims.push({ p: 'path', step, d: `M${c[0] + u[0] * r} ${c[1] + u[1] * r} A${r} ${r} 0 0 ${cross > 0 ? 1 : 0} ${c[0] + v[0] * r} ${c[1] + v[1] * r}`, tone: 'ember', width: 1.6 });
    }
    const bis = norm([u[0] + v[0], u[1] + v[1]]);
    // The measured size, unless the model named it ("x", "θ"); a right angle's square says 90° on its own.
    const text = a.label ?? (Math.abs(deg - 90) < 0.5 ? null : `${Math.round(deg)}°`);
    if (text) prims.push({ p: 'text', step: step + 0.3, x: c[0] + bis[0] * (r + 16), y: c[1] + bis[1] * (r + 14), lines: [text], tone: 'ember', size: 10.5, weight: 600, plate: true });
    step += 1;
  }
  for (const p of g.points) {
    if (p.hidden) continue;
    const q = at.get(p.id)!;
    prims.push({ p: 'dot', step, cx: q[0], cy: q[1], r: 2.8, tone: 'ink' });
    // The point's name outside the figure, away from its middle.
    const d = norm([q[0] - cx, q[1] - cy]);
    const dir = Math.hypot(q[0] - cx, q[1] - cy) < 1 ? ([0, -1] as Pt) : d;
    prims.push({ p: 'text', step: step + 0.2, x: q[0] + dir[0] * 13, y: q[1] + dir[1] * 13, lines: [p.id], tone: 'ink', size: 12, weight: 600 });
  }
  return { w: W, h: H, prims };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Straight runs with rounded corners (for loops along the edge). */
function roundedPath(pts: Pt[], r: number): string {
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const u = norm([b[0] - a[0], b[1] - a[1]]), v = norm([c[0] - b[0], c[1] - b[1]]);
    const rr = Math.min(r, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
    d += ` L${r1(b[0] - u[0] * rr)} ${r1(b[1] - u[1] * rr)} Q${r1(b[0])} ${r1(b[1])} ${r1(b[0] + v[0] * rr)} ${r1(b[1] + v[1] * rr)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L${r1(last[0])} ${r1(last[1])}`;
}

function norm(v: Pt): Pt {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
}

/** If the segments form one closed loop (each point used exactly twice), its points in order; else null. */
export function closedRing(segs: { from: string; to: string }[]): string[] | null {
  if (segs.length < 3) return null;
  const adj = new Map<string, string[]>();
  for (const s of segs) {
    adj.set(s.from, [...(adj.get(s.from) ?? []), s.to]);
    adj.set(s.to, [...(adj.get(s.to) ?? []), s.from]);
  }
  if ([...adj.values()].some((n) => n.length !== 2) || adj.size !== segs.length) return null;
  const start = segs[0].from;
  const ring = [start];
  let prev = start, cur = adj.get(start)![0];
  while (cur !== start) {
    ring.push(cur);
    const next = adj.get(cur)!.find((n) => n !== prev)!;
    prev = cur;
    cur = next;
    if (ring.length > segs.length) return null;
  }
  return ring.length === segs.length ? ring : null;
}

/** The words in any of these, for notes, screen readers and the phone. */
export function diagramWords(v: Diagram | Plot | Geometry): string[] {
  if (v.type === 'diagram') return v.nodes.map((n) => n.text);
  if (v.type === 'plot') return [...v.fns.map((f) => `${f.label ? `${f.label}: ` : ''}y = ${f.expr}`), ...v.points.map((p) => `${p.label ? `${p.label} ` : ''}(${p.x}, ${p.y})`)];
  // Always name the points, so a bare figure (points and sides, nothing labelled) still says something on the phone.
  return [`Points ${v.points.filter((p) => !p.hidden).map((p) => p.id).join(', ')}`, ...v.segments.filter((s) => s.label).map((s) => `${s.from}${s.to} = ${s.label}`), ...v.angles.map((a) => `angle ${a.from}${a.at}${a.to}${a.label ? ` = ${a.label}` : ''}`)];
}
