// A scene: what the app draws for a diagram, a plot or a figure, already laid out. The layouts in diagram.ts turn the
// model's data (nodes and links, formulas, points of a figure) into these few positioned pieces; the desktop renderer
// (apps/desktop/src/renderer/components/Board.tsx) animates them, and sceneToSvg makes the still copy kept in Notes.
// Every number here was computed by the app and every word is escaped, so nothing the model wrote becomes markup.
// The look is Classmate's light board: warm white paper, sage ink, ember only for what matters most.
// PURE MODULE (unit-tested from apps/desktop/src/shared/__tests__). No React Native imports.

export type Pt = [number, number];

export const TONES = ['sage', 'ember', 'sky', 'amber', 'rose', 'lilac', 'ink', 'gray'] as const;
export type Tone = (typeof TONES)[number];

/** [stroke, soft fill] per tone, tuned for the light board. */
export const TONE_COLORS: Record<Tone, [string, string]> = {
  sage: ['#4F7A62', '#E4EDE6'],
  ember: ['#D85934', '#FBE9E3'],
  sky: ['#3F79A8', '#E1ECF6'],
  amber: ['#A8790F', '#F8EDCF'],
  rose: ['#B8506F', '#F6E0E7'],
  lilac: ['#6F5BA0', '#ECE7F5'],
  ink: ['#2B3035', '#EFEEE9'],
  gray: ['#7C8389', '#F1F0EC'],
};
export const BOARD = { paper: '#FBFBF8', grid: '#E7E9E3', axis: '#8E968F', text: '#1D2125', muted: '#5B6168', line: '#E3E5DF' };

export const toneOf = (v: unknown, fallback: Tone = 'sage'): Tone => {
  const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
  const alias: Record<string, Tone> = { green: 'sage', teal: 'sage', red: 'ember', orange: 'ember', coral: 'ember', blue: 'sky', yellow: 'amber', pink: 'rose', purple: 'lilac', black: 'ink', grey: 'gray' };
  return (TONES as readonly string[]).includes(t) ? (t as Tone) : alias[t] ?? fallback;
};

/** Each piece carries `step`: the order it's drawn in, so a diagram builds up the way a teacher would draw it. */
export type Prim = { step: number } & (
  | { p: 'rect'; x: number; y: number; w: number; h: number; r: number; tone: Tone; fill: 'soft' | 'paper' | 'none'; dashed?: boolean }
  | { p: 'ellipse'; cx: number; cy: number; rx: number; ry: number; tone: Tone; fill: 'soft' | 'paper' | 'none' }
  | { p: 'poly'; pts: Pt[]; tone: Tone; fill: 'soft' | 'paper' | 'none' }
  /** A stroke. `faint` for grid and guide lines, `arrow` for a head at the end. */
  | { p: 'path'; d: string; tone: Tone; arrow?: boolean; dashed?: boolean; width?: number; faint?: boolean }
  | { p: 'dot'; cx: number; cy: number; r: number; tone: Tone }
  /** Text: one or more lines centred on (x, y) for 'middle'. `plate` puts a paper-coloured pad behind it (edge labels). */
  | { p: 'text'; x: number; y: number; lines: string[]; tone: Tone | 'text' | 'muted'; size: number; weight?: 400 | 500 | 600; anchor?: 'start' | 'middle' | 'end'; plate?: boolean }
);

export type Scene = { w: number; h: number; prims: Prim[] };

/** Inter is ~0.56 em wide per character on average; good enough to size boxes and keep labels apart. */
export const textWidth = (s: string, size: number) => s.length * size * 0.56;

/** Words into lines of at most `max` characters (a word longer than that is cut). */
export function wrap(text: string, max: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w0 of words) {
    const w = w0.length > max ? `${w0.slice(0, max - 1)}…` : w0;
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= max) cur += ` ${w}`;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

const f = (n: number) => Math.round(n * 10) / 10;

/** A smooth path through the points (Catmull-Rom as cubic Béziers), or straight segments with `straight`. */
export function smoothPath(pts: Pt[], straight = false): string {
  if (pts.length < 2) return '';
  if (straight || pts.length === 2) return pts.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join(' ');
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function textColor(tone: Tone | 'text' | 'muted'): string {
  return tone === 'text' ? BOARD.text : tone === 'muted' ? BOARD.muted : TONE_COLORS[tone][0];
}
export function fillColor(tone: Tone, fill: 'soft' | 'paper' | 'none'): string {
  return fill === 'soft' ? TONE_COLORS[tone][1] : fill === 'paper' ? BOARD.paper : 'none';
}

/** A still SVG of the scene on the paper background, for Notes and for anything that can't animate. */
export function sceneToSvg(s: Scene): string {
  const out: string[] = [];
  for (const q of [...s.prims].sort((a, b) => a.step - b.step)) {
    switch (q.p) {
      case 'rect':
        out.push(`<rect x="${f(q.x)}" y="${f(q.y)}" width="${f(q.w)}" height="${f(q.h)}" rx="${f(q.r)}" fill="${fillColor(q.tone, q.fill)}" stroke="${TONE_COLORS[q.tone][0]}" stroke-width="1.6"${q.dashed ? ' stroke-dasharray="5 4"' : ''}/>`);
        break;
      case 'ellipse':
        out.push(`<ellipse cx="${f(q.cx)}" cy="${f(q.cy)}" rx="${f(q.rx)}" ry="${f(q.ry)}" fill="${fillColor(q.tone, q.fill)}" stroke="${TONE_COLORS[q.tone][0]}" stroke-width="1.6"/>`);
        break;
      case 'poly':
        out.push(`<path d="${smoothPath(q.pts, true)} Z" fill="${fillColor(q.tone, q.fill)}" stroke="${TONE_COLORS[q.tone][0]}" stroke-width="1.6" stroke-linejoin="round"/>`);
        break;
      case 'path': {
        const color = q.faint ? BOARD.grid : TONE_COLORS[q.tone][0];
        out.push(`<path d="${q.d}" fill="none" stroke="${color}" stroke-width="${q.width ?? 1.6}" stroke-linecap="round" stroke-linejoin="round"${q.dashed ? ' stroke-dasharray="5 4"' : ''}${q.arrow ? ` marker-end="url(#h-${q.tone})"` : ''}/>`);
        break;
      }
      case 'dot':
        out.push(`<circle cx="${f(q.cx)}" cy="${f(q.cy)}" r="${f(q.r)}" fill="${TONE_COLORS[q.tone][0]}"/>`);
        break;
      case 'text': {
        const lh = q.size * 1.25;
        const y0 = q.y - ((q.lines.length - 1) * lh) / 2;
        const anchor = q.anchor ?? 'middle';
        if (q.plate) {
          const w = Math.max(...q.lines.map((l) => textWidth(l, q.size))) + 8;
          const x0 = anchor === 'middle' ? q.x - w / 2 : anchor === 'end' ? q.x - w + 4 : q.x - 4;
          out.push(`<rect x="${f(x0)}" y="${f(y0 - lh / 2 - 1)}" width="${f(w)}" height="${f(q.lines.length * lh + 2)}" rx="4" fill="${BOARD.paper}"/>`);
        }
        const tspans = q.lines.map((l, i) => `<tspan x="${f(q.x)}" y="${f(y0 + i * lh)}">${xml(l)}</tspan>`).join('');
        out.push(`<text font-size="${q.size}" font-weight="${q.weight ?? 500}" fill="${textColor(q.tone)}" text-anchor="${anchor}" dominant-baseline="middle">${tspans}</text>`);
        break;
      }
    }
  }
  const heads = TONES.map((t) => `<marker id="h-${t}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${TONE_COLORS[t][0]}"/></marker>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(s.w)} ${f(s.h)}" width="${f(s.w * 2)}" height="${f(s.h * 2)}" font-family="Inter, -apple-system, Segoe UI, sans-serif"><defs>${heads}</defs><rect width="100%" height="100%" fill="${BOARD.paper}"/>${out.join('')}</svg>`;
}
