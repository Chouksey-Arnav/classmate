// Rich replies: the model decides on its own when a picture beats words and emits a <visual>{json}</visual>
// block (and <choices>a|b|c</choices> for one-tap answers). Same idea as Roamies' draw tool: the model only
// writes DATA in a small, validated schema; the app draws it natively. Invalid visuals are dropped silently,
// so a bad block never breaks the answer. PURE MODULE (unit-tested).

import { sketchProblems, toSketch, type Sketch } from './sketch.ts';
import { diagramProblems, geometryProblems, plotProblems, toDiagram, toGeometry, toPlot, type Diagram, type Geometry, type Plot } from './diagram.ts';

export type Visual =
  | { type: 'flow'; title?: string; steps: string[]; cycle?: boolean }
  | { type: 'steps'; title?: string; items: { text: string; minutes?: number }[] }
  | { type: 'timeline'; title?: string; events: { when: string; text: string }[] }
  | { type: 'table'; title?: string; columns: string[]; rows: string[][] }
  | { type: 'mindmap'; title?: string; center: string; branches: { text: string; items?: string[] }[] }
  | { type: 'bars'; title?: string; unit?: string; bars: { label: string; value: number }[] }
  | { type: 'math'; title?: string; steps: { eq: string; note?: string }[] }
  | { type: 'quiz'; title?: string; questions: { q: string; options: string[]; answer: number; explain?: string }[] }
  | Sketch
  | Diagram
  | Plot
  | Geometry;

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
    case 'math': {
      // Roamies' math card: one equation per line, each with a short note on what changed.
      const steps = (Array.isArray(o.steps) ? o.steps : [])
        .map((x) => (typeof x === 'string' ? { eq: str(x, 120) } : { eq: str((x as any)?.eq ?? (x as any)?.tex, 120), note: str((x as any)?.note, 80) ?? undefined }))
        .filter((x): x is { eq: string; note?: string } => !!x.eq)
        .map((x) => (x.note ? x : { eq: x.eq }))
        .slice(0, 10);
      return steps.length >= 2 ? { type: 'math', title, steps } : null;
    }
    case 'quiz': {
      // Roamies' quiz card: tap an option, see right/wrong and why. The answer may be given as the option's text
      // (as Roamies' schema has it) or its index; either way it must be one of the options.
      const questions = (Array.isArray(o.questions) ? o.questions : [])
        .map((x) => {
          const r = (x ?? {}) as Record<string, unknown>;
          const q = str(r.q ?? r.text ?? r.question, 160);
          const options = strs(r.options, 4, 80);
          const a = r.answer;
          const answer = typeof a === 'number' && Number.isInteger(a) ? a : options.findIndex((op) => typeof a === 'string' && op.toLowerCase() === a.trim().toLowerCase());
          if (!q || options.length < 2 || answer < 0 || answer >= options.length) return null;
          const explain = str(r.explain, 200);
          return explain ? { q, options, answer, explain } : { q, options, answer };
        })
        .filter((x): x is { q: string; options: string[]; answer: number; explain?: string } => !!x)
        .slice(0, 10);
      return questions.length >= 1 ? { type: 'quiz', title, questions } : null;
    }
    case 'sketch':
    case 'drawing':
      return toSketch({ ...o, title });
    case 'diagram':
    case 'flowchart':
    case 'graph_diagram':
    case 'concept':
      return toDiagram(o);
    case 'plot':
    case 'graph':
    case 'chart_fn':
      return toPlot(o);
    case 'geometry':
    case 'figure':
      return toGeometry(o);
    default:
      return null;
  }
}

/** Why a visual the model wrote can't be drawn, one line each, for the one repair try (desktop main process).
 *  Only the drawn kinds are checked this way; [] means drawable or not one of those kinds. */
export function visualProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object') return ['the visual is not a JSON object.'];
  const o = raw as Record<string, unknown>;
  switch (o.type) {
    case 'sketch': case 'drawing': return sketchProblems(o);
    case 'diagram': case 'flowchart': case 'graph_diagram': case 'concept': return diagramProblems(o);
    case 'plot': case 'graph': case 'chart_fn': return plotProblems(o);
    case 'geometry': case 'figure': return geometryProblems(o);
    default: return [];
  }
}

/** The <visual> blocks in a finished reply that are a drawn kind but can't be drawn, with what's wrong. `index` counts
 *  every <visual> block in the text (0 = the first), so a fixed one can replace the right block. */
export function brokenVisuals(text: string): { index: number; raw: string; problems: string[] }[] {
  const out: { index: number; raw: string; problems: string[] }[] = [];
  let i = 0;
  // A <visual> that was never closed: the reply ran out of room halfway through the picture.
  const cut = unclosedVisual(text);
  for (const m of text.matchAll(BLOCK('visual'))) {
    const parsed = parseLooseJson(m[1]);
    if (parsed === null || parsed === undefined) {
      if (/"type"\s*:\s*"(?:sketch|drawing|diagram|flowchart|plot|graph|geometry|figure)"/.test(m[1])) out.push({ index: i, raw: m[1].trim(), problems: ['the JSON is broken (check brackets, quotes and commas).'] });
    } else if (!toVisual(parsed)) {
      const problems = visualProblems(parsed);
      if (problems.length) out.push({ index: i, raw: m[1].trim(), problems });
    }
    i += 1;
  }
  if (cut !== null && /"type"\s*:\s*"(?:sketch|drawing|diagram|flowchart|plot|graph|geometry|figure)"/.test(cut)) {
    out.push({ index: i, raw: cut.trim(), problems: ['it was cut off before it finished. Write the whole thing again, shorter (fewer shapes or nodes, shorter labels).'] });
  }
  return out;
}

/** The JSON of a <visual> that opens but never closes (at the end of a finished reply), or null. */
export function unclosedVisual(text: string): string | null {
  const last = text.toLowerCase().lastIndexOf('<visual>');
  if (last === -1 || text.toLowerCase().indexOf('</visual>', last) !== -1) return null;
  return text.slice(last + '<visual>'.length);
}

/** The reply with its `index`-th <visual> block's JSON swapped for `json` (an unclosed last one counts too). */
export function replaceVisual(text: string, index: number, json: string): string {
  let i = 0;
  let hit = false;
  const out = text.replace(BLOCK('visual'), (whole) => {
    if (i++ !== index) return whole;
    hit = true;
    return `<visual>${json}</visual>`;
  });
  if (hit || i !== index || unclosedVisual(out) === null) return out;
  const at = out.toLowerCase().lastIndexOf('<visual>');
  return `${out.slice(0, at)}<visual>${json}</visual>`;
}

// ---- Process narration ("Okay, so the student wants… I'll start by…") ----
// The student wants the answer, not a running commentary on how it's being made. The prompt forbids narration and
// the model's real thinking never reaches the app (client.ts drops thought parts), but fast models still leak a
// preamble now and then. Leading SENTENCES that are about the process, not the subject, are dropped; the first one
// that isn't stops the filter, so nothing in the body of an answer is ever touched. "Okay, I'll ping you in 10."
// is an answer, not narration, and stays (only thinking verbs count).
const PROCESS = '(?:start|begin|first|now|go through|break (?:this|it) down|walk through|think|figure|analy[sz]e|look at|check|consider|work (?:this|it) out|recall|answer|respond|explain|outline|address|tackle|approach|need to|should|want to|have to|must)';
const NARRATION = [
  new RegExp(`^(?:(?:okay|ok|alright|all right|sure|right|so|hmm+|well)[,.!:]?\\s+)?(?:so,?\\s+)?(?:i(?:'ll|’ll| will|'m going to|’m going to| am going to|'m gonna)\\s+(?:now\\s+|first\\s+)?${PROCESS}|i (?:need|should|have|want) to\\b|let me\\s+${PROCESS}|let['’]s (?:see|think|figure|break|work|start|begin)\\b|now,? i\\b|first,? i\\b)`, 'i'),
  /^(?:(?:okay|ok|alright|so|right)[,.!:]?\s+)?(?:so,?\s+)?the (?:user|student)(?:['’]s|\s+(?:is|wants|asked|has|needs|would|seems|just))\b/i,
  /^(?:step \d+|first)[:,]?\s+(?:understand|figure out|identify|determine|analy[sz]e) (?:the|what)\b/i,
];
const HEADER = /^[\s#>]*\*{0,2}(?:thinking|thought process|reasoning|my plan|internal notes?|analysis)\*{0,2}\s*:/i;
// Every way narration can open. Mid-stream, text that is still a prefix of one of these is held back for a moment.
const FILLERS = ['', 'okay, ', 'okay ', 'ok, ', 'ok ', 'okay, so ', 'okay so ', 'ok so ', 'alright, ', 'alright ', 'sure, ', 'so, ', 'so ', 'right, ', 'hmm, ', 'well, '];
const HEADS = ["i'll ", 'i will ', "i'm going to ", 'i am going to ', 'i need to ', 'i should ', 'let me ', "let's ", 'the user', 'the student', 'now i ', 'first i ', 'first, i '];
const OPENERS = [...FILLERS.flatMap((f) => HEADS.map((h) => f + h)), 'thinking:', 'reasoning:', 'my plan:', 'analysis:', 'thought process:'];
const SENTENCE = /^[\s\S]*?(?:[.!?:](?=\s|$)|\n\s*\n)/;
const isNarration = (sentence: string) => NARRATION.some((re) => re.test(sentence.trim().replace(/^[\s*_#>]+/, '')));

/** Drop leading process-narration sentences. `streaming`: the text may stop mid-sentence. Never returns '' for a
 *  finished reply that had words (a reply that was ALL narration is shown as is: better than nothing). */
export function stripNarration(text: string, streaming = false): string {
  let rest = text.replace(/^\s+/, '');
  for (let i = 0; i < 6 && rest; i++) {
    // A "Thinking:" / "My plan:" block goes as a whole paragraph.
    if (HEADER.test(rest)) {
      const brk = rest.search(/\n\s*\n/);
      if (brk < 0) return streaming ? '' : text.trim();
      rest = rest.slice(brk).replace(/^\s+/, '');
      continue;
    }
    const m = SENTENCE.exec(rest);
    const sentence = m ? m[0] : rest; // no sentence end yet: the whole (unfinished) text
    const finished = !!m && (!streaming || m[0].length < rest.length);
    if (isNarration(sentence)) {
      if (!finished && streaming) return ''; // still narrating: show nothing yet
      rest = rest.slice(sentence.length).replace(/^\s+/, '');
      continue;
    }
    // Mid-stream, an opening too short to judge ("Ok", "The stu", "I'll") could still turn into narration: hold it.
    if (streaming && i === 0 && !finished && sentence.length < 32) {
      const low = sentence.toLowerCase().replace(/’/g, "'");
      if (OPENERS.some((op) => op.startsWith(low))) return '';
    }
    break;
  }
  if (!streaming && !rest.trim()) return text.trim();
  return rest;
}

// ---- JSON as models really write it ----
// Ported from Roamies' draw.mjs loosen(): single quotes, True/False/None, unquoted keys and trailing commas are
// turned into JSON (as jsonrepair does). null when the text isn't that. Never eval.
export function loosen(s: string): string | null {
  let out = '';
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      let str = '';
      for (; j < s.length && s[j] !== c; j++) {
        if (s[j] === '\\' && j + 1 < s.length) {
          j++;
          str += s[j] === "'" ? "'" : `\\${s[j]}`;
        } else str += s[j] === '"' ? '\\"' : s[j] < ' ' ? JSON.stringify(s[j]).slice(1, -1) : s[j];
      }
      if (j >= s.length) return null;
      out += `"${str}"`;
      i = j + 1;
    } else if (/[A-Za-z_$]/.test(c)) {
      const word = /^[\w$]+/.exec(s.slice(i))![0];
      const after = s.slice(i + word.length).trimStart()[0];
      const lit = ({ True: 'true', False: 'false', None: 'null', true: 'true', false: 'false', null: 'null' } as Record<string, string>)[word];
      if (after === ':') out += JSON.stringify(word);
      else if (lit) out += lit;
      else return null;
      i += word.length;
    } else if (c === ',' && /^\s*[\]}]/.test(s.slice(i + 1))) i++;
    else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Models sometimes wrap JSON in ``` fences or add trailing commas. Be forgiving, never eval. */
function parseLooseJson(s: string): unknown {
  const body = s.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').replace(/,\s*([}\]])/g, '$1');
  try {
    return JSON.parse(body);
  } catch {
    const fixed = loosen(body);
    if (!fixed) return null;
    try {
      return JSON.parse(fixed);
    } catch {
      return null;
    }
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

export function extractRich(text: string, opts: { streaming?: boolean } = {}): Rich {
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
  // A picture that ran out of room never shows as raw JSON: everything from its opening tag is dropped (the desktop's
  // check pass may still bring it back whole).
  const cut = visible.toLowerCase().lastIndexOf('<visual>');
  if (cut !== -1) visible = visible.slice(0, cut);
  visible = dedupeParagraphs(stripNarration(visible, !!opts.streaming).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')).trim();
  return { visible, memories, visuals, choices, timerMinutes };
}

/** A reply while it's still arriving, shaped like the finished one so the screen never jumps when it ends: text and
 *  finished pictures in order, and `pending` while a <visual> is still being written (the app holds its place with a
 *  same-size card instead of popping it in later). A tag cut mid-word at the very end ("<vis") is held back. */
export function streamingRich(partial: string): Rich & { pending: boolean } {
  let t = partial;
  const tail = t.match(/<\/?([a-z]{0,8})$/i);
  if (tail && TAGS.some((x) => x.startsWith(tail[1].toLowerCase()))) t = t.slice(0, tail.index);
  let pending = false;
  for (const tag of TAGS) {
    const lo = t.toLowerCase();
    const at = lo.lastIndexOf(`<${tag}>`);
    if (at !== -1 && lo.indexOf(`</${tag}>`, at) === -1) {
      if (tag === 'visual') pending = true;
      t = t.slice(0, at);
    }
  }
  return { ...extractRich(t, { streaming: true }), pending };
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
  return stripNarration(out, true).trimEnd();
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
