// Rich replies: the model decides on its own when a picture beats words and emits a <visual>{json}</visual>
// block (and <choices>a|b|c</choices> for one-tap answers). Same idea as Roamies' draw tool: the model only
// writes DATA in a small, validated schema; the app draws it natively. Invalid visuals are dropped silently,
// so a bad block never breaks the answer. PURE MODULE (unit-tested).

export type Visual =
  | { type: 'flow'; title?: string; steps: string[]; cycle?: boolean }
  | { type: 'steps'; title?: string; items: { text: string; minutes?: number }[] }
  | { type: 'timeline'; title?: string; events: { when: string; text: string }[] }
  | { type: 'table'; title?: string; columns: string[]; rows: string[][] }
  | { type: 'mindmap'; title?: string; center: string; branches: { text: string; items?: string[] }[] }
  | { type: 'bars'; title?: string; unit?: string; bars: { label: string; value: number }[] };

const TAGS = ['remember', 'visual', 'choices', 'timer'] as const;
/** Invisible marker left in `visible` where a diagram goes; see segments(). */
const MARK = '\u2063';
const MARK_RE = new RegExp(`${MARK}(\\d+)${MARK}`, 'g');
const BLOCK = (tag: string) => new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'gi');

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const strs = (v: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(v) ? v.map((x) => str(x, maxLen)).filter((x): x is string => !!x).slice(0, maxItems) : [];

/** Validate and normalise one visual. Returns null if it isn't drawable. */
export function toVisual(raw: unknown): Visual | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const title = str(o.title, 60) ?? undefined;
  switch (o.type) {
    case 'flow':
    case 'cycle': {
      const steps = strs(o.steps, 8, 80);
      return steps.length >= 2 ? { type: 'flow', title, steps, cycle: o.type === 'cycle' || o.cycle === true } : null;
    }
    case 'steps': {
      const items = (Array.isArray(o.items) ? o.items : [])
        .map((i) => {
          if (typeof i === 'string') return { text: i.trim().slice(0, 120) };
          const r = i as Record<string, unknown>;
          const text = str(r?.text, 120);
          const minutes = typeof r?.minutes === 'number' && r.minutes > 0 && r.minutes <= 600 ? Math.round(r.minutes) : undefined;
          return text ? { text, minutes } : null;
        })
        .filter((x): x is { text: string; minutes: number | undefined } => !!x && !!x.text)
        .slice(0, 10)
        .map((x) => (x.minutes ? x : { text: x.text }));
      return items.length >= 2 ? { type: 'steps', title, items } : null;
    }
    case 'timeline': {
      const events = (Array.isArray(o.events) ? o.events : [])
        .map((e) => ({ when: str((e as any)?.when, 20), text: str((e as any)?.text, 90) }))
        .filter((e): e is { when: string; text: string } => !!e.when && !!e.text)
        .slice(0, 10);
      return events.length >= 2 ? { type: 'timeline', title, events } : null;
    }
    case 'table':
    case 'compare': {
      // Cells may be empty (a blank corner header is normal), so only non-strings are dropped.
      const cells = (v: unknown, max: number, len: number) =>
        Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim().slice(0, len)).slice(0, max) : [];
      const columns = cells(o.columns, 4, 30);
      const rows = (Array.isArray(o.rows) ? o.rows : [])
        .map((r) => cells(r, columns.length, 80))
        .filter((r) => r.length === columns.length)
        .slice(0, 10);
      return columns.length >= 2 && rows.length >= 1 ? { type: 'table', title, columns, rows } : null;
    }
    case 'mindmap': {
      const center = str(o.center, 40) ?? title;
      const branches = (Array.isArray(o.branches) ? o.branches : [])
        .map((b) => (typeof b === 'string' ? { text: b.trim().slice(0, 50) } : { text: str((b as any)?.text, 50), items: strs((b as any)?.items, 4, 60) }))
        .filter((b): b is { text: string; items?: string[] } => !!b.text)
        .map((b) => (b.items?.length ? b : { text: b.text }))
        .slice(0, 6);
      return center && branches.length >= 2 ? { type: 'mindmap', title, center, branches } : null;
    }
    case 'bars': {
      const bars = (Array.isArray(o.bars) ? o.bars : [])
        .map((b) => ({ label: str((b as any)?.label, 24), value: (b as any)?.value }))
        .filter((b): b is { label: string; value: number } => !!b.label && typeof b.value === 'number' && Number.isFinite(b.value) && b.value >= 0)
        .slice(0, 8);
      return bars.length >= 2 ? { type: 'bars', title, unit: str(o.unit, 10) ?? undefined, bars } : null;
    }
    default:
      return null;
  }
}

/** Models sometimes wrap JSON in ``` fences or add trailing commas. Be forgiving, never eval. */
function parseLooseJson(s: string): unknown {
  const body = s.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').replace(/,\s*([}\]])/g, '$1');
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/** Drop a paragraph that repeats an earlier one (models sometimes restate their answer at the end). */
export function dedupeParagraphs(text: string): string {
  const seen = new Set<string>();
  return text
    .split(/\n{2,}/)
    .filter((p) => {
      const key = p.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (key.length < 25) return true; // short lines ("Nice.") can legitimately repeat
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join('\n\n');
}

/** timerMinutes: the student said they're stepping away ("10 min shower"); the app sets a real timer. */
export type Rich = { visible: string; memories: string[]; visuals: Visual[]; choices: string[]; timerMinutes: number | null };

export function extractRich(text: string): Rich {
  const memories: string[] = [];
  const visuals: Visual[] = [];
  let choices: string[] = [];
  let timerMinutes: number | null = null;
  let visible = text
    .replace(BLOCK('remember'), (_, m: string) => {
      const f = m.trim();
      if (f) memories.push(f);
      return '';
    })
    .replace(BLOCK('visual'), (_, m: string) => {
      const v = toVisual(parseLooseJson(m));
      if (!v || visuals.length >= 2) return '';
      visuals.push(v);
      return `\n\n${MARK}${visuals.length - 1}${MARK}\n\n`; // keeps the diagram where the model put it
    })
    .replace(BLOCK('choices'), (_, m: string) => {
      choices = m
        .split('|')
        .map((c) => c.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 4);
      return '';
    })
    .replace(BLOCK('timer'), (_, m: string) => {
      const n = Number(m.trim().replace(/\s*(m|min|mins|minutes)$/i, ''));
      if (Number.isFinite(n) && n >= 1 && n <= 240) timerMinutes = Math.round(n);
      return '';
    });
  visible = dedupeParagraphs(visible.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')).trim();
  return { visible, memories, visuals, choices, timerMinutes };
}

/** Text and diagrams in the order the model wrote them. */
export type Segment = { text: string } | { visual: number };
export function segments(visible: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of visible.matchAll(MARK_RE)) {
    const text = visible.slice(last, m.index).trim();
    if (text) out.push({ text });
    out.push({ visual: Number(m[1]) });
    last = m.index! + m[0].length;
  }
  const tail = visible.slice(last).trim();
  if (tail) out.push({ text: tail });
  return out;
}

/** `visible` without diagram markers: for copying, history and emptiness checks. */
export const plainText = (visible: string) => visible.replace(MARK_RE, '').replace(/\n{3,}/g, '\n\n').trim();

/** While streaming: hide finished tag blocks, an unfinished block, and a half-typed opening tag. */
export function visibleWhileStreaming(partial: string): string {
  let out = partial;
  for (const t of TAGS) out = out.replace(BLOCK(t), '');
  const open = out.search(new RegExp(`<(?:${TAGS.join('|')})>`, 'i'));
  if (open !== -1) out = out.slice(0, open);
  // A half-typed "<rem", "<vis", "<cho" at the very end.
  const tail = out.match(/<([a-z]{0,8})$/i);
  if (tail && TAGS.some((t) => t.startsWith(tail[1].toLowerCase()))) out = out.slice(0, tail.index);
  return out.trimEnd();
}

/** Plan steps with minutes become schedule blocks, back to back from `start`. */
export function stepsToBlocks(v: Visual, start: number): { title: string; at: number; minutes: number }[] {
  if (v.type !== 'steps') return [];
  let t = start;
  return v.items
    .filter((i) => i.minutes)
    .map((i) => {
      const block = { title: i.text, at: t, minutes: i.minutes! };
      t += i.minutes! * 60_000;
      return block;
    });
}
