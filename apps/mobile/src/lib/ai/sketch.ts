// Drawings: a small labelled picture Classmate draws on its own when a topic is something you can SEE (a plant for
// photosynthesis, a cell, the heart, a circuit, forces on a box). Same rule as every other visual (and as Roamies'
// draw tool): the model writes DATA in a small schema, the app draws it. No model-written SVG, markup or code is ever
// rendered, so a reply can't inject anything; shapes outside the schema are dropped, numbers are clamped.
// PURE MODULE (unit-tested from apps/desktop/src/shared/__tests__). No React Native imports.

/** The canvas every drawing is made on: 400 wide, 260 tall, (0,0) top-left. */
export const SKETCH_W = 400;
export const SKETCH_H = 260;

export const SKETCH_COLORS = ['green', 'leaf', 'brown', 'blue', 'sky', 'yellow', 'orange', 'red', 'pink', 'purple', 'gray', 'ink', 'ember'] as const;
export type SketchColor = (typeof SKETCH_COLORS)[number];

export type Pt = [number, number];
export type SketchShape =
  | { kind: 'circle'; x: number; y: number; r: number; color: SketchColor; fill: boolean }
  | { kind: 'ellipse'; x: number; y: number; rx: number; ry: number; color: SketchColor; fill: boolean }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: SketchColor; fill: boolean; round: number }
  /** line: straight segments; arrow: same with a head at the end; curve: smooth through the points; shape: a closed,
   *  filled outline (a leaf, a mountain, a cell membrane). */
  | { kind: 'line' | 'arrow' | 'curve' | 'shape'; points: Pt[]; color: SketchColor; fill: boolean; dashed: boolean }
  | { kind: 'text'; x: number; y: number; text: string; color: SketchColor; size: number }
  /** A callout: the text at (x, y) with a thin leader line to the part it names. */
  | { kind: 'label'; x: number; y: number; text: string; to: Pt | null; color: SketchColor };

export type Sketch = { type: 'sketch'; title?: string; shapes: SketchShape[] };

export const SKETCH_LIMITS = { shapes: 60, points: 40, text: 40 };

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const clampX = (v: number) => Math.round(Math.min(SKETCH_W + 20, Math.max(-20, v)) * 10) / 10;
const clampY = (v: number) => Math.round(Math.min(SKETCH_H + 20, Math.max(-20, v)) * 10) / 10;
const size = (v: unknown, lo: number, hi: number): number | null => {
  const n = num(v);
  return n === null || n <= 0 ? null : Math.min(hi, Math.max(lo, Math.round(n * 10) / 10));
};
const color = (v: unknown, fallback: SketchColor): SketchColor => {
  const c = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return (SKETCH_COLORS as readonly string[]).includes(c) ? (c as SketchColor) : fallback;
};
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, SKETCH_LIMITS.text) : null);
function point(v: unknown): Pt | null {
  if (Array.isArray(v) && v.length >= 2) {
    const x = num(v[0]), y = num(v[1]);
    return x === null || y === null ? null : [clampX(x), clampY(y)];
  }
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const x = num(o.x), y = num(o.y);
    return x === null || y === null ? null : [clampX(x), clampY(y)];
  }
  return null;
}

/** One shape from what the model wrote, or null. Accepts the short keys models like too (k, c, t, pts). */
export function toShape(raw: unknown): SketchShape | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const kind = String(o.kind ?? o.k ?? o.type ?? '').toLowerCase();
  const c = o.color ?? o.c;
  const fill = o.fill === true || o.filled === true;
  const x = num(o.x), y = num(o.y);
  switch (kind) {
    case 'circle': {
      const r = size(o.r ?? o.radius, 1, 200);
      return x === null || y === null || r === null ? null : { kind, x: clampX(x), y: clampY(y), r, color: color(c, 'ink'), fill };
    }
    case 'ellipse': case 'oval': {
      const rx = size(o.rx, 1, 220), ry = size(o.ry, 1, 160);
      return x === null || y === null || rx === null || ry === null ? null : { kind: 'ellipse', x: clampX(x), y: clampY(y), rx, ry, color: color(c, 'ink'), fill };
    }
    case 'rect': case 'box': {
      const w = size(o.w ?? o.width, 1, SKETCH_W + 40), h = size(o.h ?? o.height, 1, SKETCH_H + 40);
      return x === null || y === null || w === null || h === null ? null : { kind: 'rect', x: clampX(x), y: clampY(y), w, h, color: color(c, 'ink'), fill, round: size(o.round ?? o.radius, 0, 40) ?? 0 };
    }
    case 'line': case 'arrow': case 'curve': case 'shape': case 'polygon': case 'path': {
      const pts = (Array.isArray(o.points ?? o.pts) ? (o.points ?? o.pts) as unknown[] : []).map(point).filter((p): p is Pt => !!p).slice(0, SKETCH_LIMITS.points);
      const k = kind === 'polygon' ? 'shape' : kind === 'path' ? 'curve' : kind;
      if (pts.length < (k === 'shape' ? 3 : 2)) return null;
      return { kind: k as 'line' | 'arrow' | 'curve' | 'shape', points: pts, color: color(c, 'ink'), fill: k === 'shape' ? o.fill !== false : fill, dashed: o.dashed === true };
    }
    case 'text': {
      const t = text(o.text ?? o.t);
      return x === null || y === null || !t ? null : { kind, x: clampX(x), y: clampY(y), text: t, color: color(c, 'ink'), size: size(o.size, 9, 22) ?? 12 };
    }
    case 'label': {
      const t = text(o.text ?? o.t);
      return x === null || y === null || !t ? null : { kind, x: clampX(x), y: clampY(y), text: t, to: point(o.to), color: color(c, 'ink') };
    }
    default:
      return null;
  }
}

/** Validate a whole drawing. Needs at least 2 shapes, at least one of them not text: a picture, not a caption.
 *  Labels are then moved apart by the app (placeLabels), so two callouts never print on top of each other. */
export function toSketch(raw: unknown): Sketch | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const shapes = (Array.isArray(o.shapes) ? o.shapes : []).slice(0, SKETCH_LIMITS.shapes * 2).map(toShape).filter((s): s is SketchShape => !!s).slice(0, SKETCH_LIMITS.shapes);
  if (shapes.length < 2 || !shapes.some((s) => s.kind !== 'text' && s.kind !== 'label')) return null;
  const title = typeof o.title === 'string' && o.title.trim() ? o.title.trim().slice(0, 60) : undefined;
  const placed = placeLabels(shapes);
  return title ? { type: 'sketch', title, shapes: placed } : { type: 'sketch', shapes: placed };
}

/** What's wrong with a drawing the model wrote, one line each; [] when it can be drawn. */
export function sketchProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') return ['a drawing is an object with shapes.'];
  const list = Array.isArray((raw as Record<string, unknown>).shapes) ? ((raw as Record<string, unknown>).shapes as unknown[]) : [];
  const out: string[] = [];
  const bad = list.map((s, i) => (toShape(s) ? null : i + 1)).filter((n): n is number => n !== null);
  if (bad.length) out.push(`shapes ${bad.slice(0, 8).join(', ')} can't be drawn: each needs "kind" (circle, ellipse, rect, line, arrow, curve, shape, text, label) and the numbers that kind needs (x, y, r / w, h / points [[x,y],…]).`);
  const good = list.map(toShape).filter((s): s is SketchShape => !!s);
  if (good.length < 2 || !good.some((s) => s.kind !== 'text' && s.kind !== 'label')) out.push('needs at least 2 shapes, and at least one that is a picture (not only text and labels).');
  return out;
}

const LABEL_SIZE = 11.5;
type Box = { x0: number; y0: number; x1: number; y1: number };
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** The box a label's text covers (its anchor side follows where its leader line points, as the renderers do). */
export function labelBox(s: Extract<SketchShape, { kind: 'label' }>): Box {
  const w = s.text.length * LABEL_SIZE * 0.56 + 6;
  const right = s.to ? s.to[0] >= s.x : true; // text ends at x and the line runs right
  return right ? { x0: s.x - w, y0: s.y - 8, x1: s.x + 2, y1: s.y + 8 } : { x0: s.x - 2, y0: s.y - 8, x1: s.x + w, y1: s.y + 8 };
}

/** Labels nudged so none overlaps another or runs off the canvas. The leader line still ends on the same part, so
 *  the model only has to say WHAT a label points at; the app decides where the words sit. Pure; order kept. */
export function placeLabels(shapes: SketchShape[]): SketchShape[] {
  const taken: Box[] = [];
  const fits = (b: Box) => b.x0 >= 0 && b.x1 <= SKETCH_W && b.y0 >= 0 && b.y1 <= SKETCH_H && !taken.some((t) => overlaps(t, b));
  return shapes.map((s) => {
    if (s.kind !== 'label') return s;
    const tries: [number, number][] = [];
    for (const dy of [0, -18, 18, -36, 36, -54, 54]) for (const dx of [0, -24, 24]) tries.push([dx, dy]);
    for (const [dx, dy] of tries) {
      const cand = { ...s, x: s.x + dx, y: s.y + dy };
      const b = labelBox(cand);
      // Pull a label that pokes off the edge back in before judging it.
      const shift = b.x0 < 0 ? -b.x0 + 2 : b.x1 > SKETCH_W ? SKETCH_W - b.x1 - 2 : 0;
      const shiftY = b.y0 < 0 ? -b.y0 + 1 : b.y1 > SKETCH_H ? SKETCH_H - b.y1 - 1 : 0;
      const moved = { ...cand, x: cand.x + shift, y: cand.y + shiftY };
      const mb = labelBox(moved);
      if (fits(mb)) {
        taken.push(mb);
        return moved;
      }
    }
    taken.push(labelBox(s));
    return s;
  });
}

/** The words in a drawing (its labels), for notes, screen readers and a phone that can't draw it. */
export const sketchLabels = (s: Sketch): string[] => s.shapes.flatMap((sh) => (sh.kind === 'label' || sh.kind === 'text' ? [sh.text] : []));

/** SVG path for a list of points. Curves use Catmull-Rom → cubic Béziers so they pass through every point. */
export function pathOf(points: Pt[], kind: 'line' | 'arrow' | 'curve' | 'shape'): string {
  const f = (n: number) => Math.round(n * 10) / 10;
  if (kind !== 'curve' && kind !== 'shape') return points.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join(' ');
  const pts = kind === 'shape' ? [...points, points[0]] : points;
  if (pts.length < 3) return pts.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join(' ');
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? (kind === 'shape' ? pts[pts.length - 2] : pts[i]);
    const p1 = pts[i], p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? (kind === 'shape' ? pts[1] : p2);
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return kind === 'shape' ? `${d} Z` : d;
}

/** Stroke and soft fill for each colour. Soft fills keep labels readable. */
export const SKETCH_PALETTE: Record<SketchColor, [string, string]> = {
  green: ['#2F7D5B', '#BFE3CF'],
  leaf: ['#4E9F3D', '#D6EFC7'],
  brown: ['#8A5A3B', '#E8D3C2'],
  blue: ['#3D63A8', '#CFDDF5'],
  sky: ['#3A93C9', '#DCEFFA'],
  yellow: ['#C99700', '#FBEDB3'],
  orange: ['#D97A1E', '#FBDDBF'],
  red: ['#C2413B', '#F6CFCB'],
  pink: ['#C2588F', '#F6D3E6'],
  purple: ['#6E4BA3', '#E3D8F3'],
  gray: ['#6B7280', '#E5E7EB'],
  ink: ['#2B2B2B', '#E9E6E1'],
  ember: ['#D85934', '#F8D9CE'],
};

const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A still SVG of the drawing (white background), to keep in Notes. Built only from validated numbers, escaped text
 *  and the fixed palette above, so nothing the model wrote can become markup. */
export function sketchToSvg(v: Sketch): string {
  const parts: string[] = [];
  const order = [...v.shapes.filter((s) => s.kind !== 'label' && s.kind !== 'text'), ...v.shapes.filter((s) => s.kind === 'label' || s.kind === 'text')];
  for (const s of order) {
    const [stroke, soft] = SKETCH_PALETTE[s.color];
    const st = `stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;
    const fill = (f: boolean) => `fill="${f ? soft : 'none'}"`;
    switch (s.kind) {
      case 'circle': parts.push(`<circle cx="${s.x}" cy="${s.y}" r="${s.r}" ${st} ${fill(s.fill)}/>`); break;
      case 'ellipse': parts.push(`<ellipse cx="${s.x}" cy="${s.y}" rx="${s.rx}" ry="${s.ry}" ${st} ${fill(s.fill)}/>`); break;
      case 'rect': parts.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.round}" ${st} ${fill(s.fill)}/>`); break;
      case 'line': case 'arrow': case 'curve': case 'shape':
        parts.push(`<path d="${pathOf(s.points, s.kind)}" ${st} ${fill(s.fill)}${s.dashed ? ' stroke-dasharray="5 5"' : ''}${s.kind === 'arrow' ? ' marker-end="url(#a)"' : ''}/>`);
        break;
      case 'text': parts.push(`<text x="${s.x}" y="${s.y}" font-size="${s.size}" font-weight="600" fill="${stroke}" text-anchor="middle" dominant-baseline="middle">${xml(s.text)}</text>`); break;
      case 'label': {
        const right = s.to ? s.to[0] >= s.x : true;
        if (s.to) parts.push(`<path d="M${s.x + (right ? 4 : -4)} ${s.y} L${s.to[0]} ${s.to[1]}" stroke="#2B2B2B" stroke-opacity="0.45" stroke-width="1.2" fill="none"/><circle cx="${s.to[0]}" cy="${s.to[1]}" r="2.2" fill="#2B2B2B"/>`);
        parts.push(`<text x="${s.x}" y="${s.y}" font-size="11.5" font-weight="600" fill="${stroke}" text-anchor="${right ? 'end' : 'start'}" dominant-baseline="middle" paint-order="stroke" stroke="#fff" stroke-width="3">${xml(s.text)}</text>`);
        break;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SKETCH_W} ${SKETCH_H}" width="${SKETCH_W * 2}" height="${SKETCH_H * 2}" font-family="-apple-system, Segoe UI, sans-serif"><defs><marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#2B2B2B"/></marker></defs><rect width="100%" height="100%" fill="#fff"/>${parts.join('')}</svg>`;
}
