// Auto mode on Gemini: its on-screen tools, and how each call becomes the same computer action the Claude loop runs
// (so every safety check in agent.ts and shared/safety.ts applies unchanged). PURE MODULE (unit-tested).
// Gemini points on a 0-999 grid over the screenshot (its native convention), so the screen size never matters to it.

export const GEMINI_GRID = 1000;

type Schema = { type: string; description?: string; properties?: Record<string, Schema>; required?: string[]; enum?: string[]; items?: Schema };
export type FunctionDecl = { name: string; description: string; parameters: Schema };

const N = (d: string): Schema => ({ type: 'INTEGER', description: d });
export const SCREEN_TOOLS: FunctionDecl[] = [
  {
    name: 'click',
    description: 'Click on the screen. x and y are 0-999 across the latest screenshot (0,0 top-left, 999,999 bottom-right).',
    parameters: { type: 'OBJECT', properties: { x: N('0-999 from the left'), y: N('0-999 from the top'), button: { type: 'STRING', enum: ['left', 'right'] }, clicks: { type: 'INTEGER', description: '1, 2 (double) or 3 (triple, selects a line)' } }, required: ['x', 'y'] },
  },
  {
    name: 'type_text',
    description: 'Type text where the cursor is. Give x and y to click into a field first. Type a paragraph or one answer at a time.',
    parameters: { type: 'OBJECT', properties: { text: { type: 'STRING' }, x: N('optional: click here first'), y: N('optional: click here first'), press_enter: { type: 'BOOLEAN' } }, required: ['text'] },
  },
  {
    name: 'press_keys',
    description: 'Press a key or shortcut, e.g. "enter", "tab", "cmd+l" (Mac) / "ctrl+l" (Windows), "cmd+shift+t".',
    parameters: { type: 'OBJECT', properties: { keys: { type: 'STRING' } }, required: ['keys'] },
  },
  {
    name: 'scroll',
    description: 'Scroll the page under (x, y).',
    parameters: { type: 'OBJECT', properties: { x: N('0-999'), y: N('0-999'), direction: { type: 'STRING', enum: ['up', 'down', 'left', 'right'] }, amount: { type: 'INTEGER', description: 'notches, 1-15 (default 5)' } }, required: ['direction'] },
  },
  {
    name: 'drag',
    description: 'Drag from (x1, y1) to (x2, y2), 0-999 grid.',
    parameters: { type: 'OBJECT', properties: { x1: N(''), y1: N(''), x2: N(''), y2: N('') }, required: ['x1', 'y1', 'x2', 'y2'] },
  },
  {
    name: 'wait',
    description: 'Wait for a page to load, 1-10 seconds. A fresh screenshot follows.',
    parameters: { type: 'OBJECT', properties: { seconds: { type: 'INTEGER' } }, required: ['seconds'] },
  },
];
// Every screen action says what it's for ("click Turn in", "type the answer to question 3"). That line is what the
// "this looks final, ask first" gate reads (shared/safety.ts needsStudent), so a model that acts without narrating
// can't slip a submit past it.
const INTENT: Schema = { type: 'STRING', description: 'What this does, in a few plain words, naming the button or field, e.g. "click Turn in", "type answer 3", "open the rubric".' };
for (const t of SCREEN_TOOLS) {
  t.parameters.properties = { intent: INTENT, ...t.parameters.properties };
  t.parameters.required = ['intent', ...(t.parameters.required ?? [])];
}
export const SCREEN_TOOL_NAMES = new Set(SCREEN_TOOLS.map((t) => t.name));

/** What a turn says it will do: the model's words plus every screen action's intent (and typed text is NOT included:
 *  an essay that mentions "send" mustn't trip the gate). */
export function turnIntent(narration: string, calls: { name: string; args?: Record<string, unknown> }[]): string {
  const intents = calls.filter((c) => SCREEN_TOOL_NAMES.has(c.name)).map((c) => (typeof c.args?.intent === 'string' ? c.args.intent : `${c.name}`));
  return [narration, ...intents].filter(Boolean).join('. ');
}

/** 0-999 grid → pixels on a w×h screenshot. Out-of-range values are clamped onto the screen. */
export function gridToShot(x: unknown, y: unknown, w: number, h: number): [number, number] | null {
  const nx = Number(x), ny = Number(y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
  const c = (v: number) => Math.min(GRID_MAX, Math.max(0, v));
  return [Math.round((c(nx) / GEMINI_GRID) * w), Math.round((c(ny) / GEMINI_GRID) * h)];
}
const GRID_MAX = GEMINI_GRID - 1;

/** The Claude computer-toolset action(s) for one Gemini call. Throws with a message the model can act on. */
export function toComputerActions(name: string, args: Record<string, unknown>, w: number, h: number): { name: string; input: Record<string, unknown> }[] {
  const at = (x: unknown, y: unknown) => {
    const p = gridToShot(x, y, w, h);
    if (!p) throw new Error('x and y must be numbers on the 0-999 grid.');
    return p;
  };
  switch (name) {
    case 'click': {
      const clicks = Math.min(3, Math.max(1, Math.round(Number(args.clicks ?? 1)) || 1));
      const kind = args.button === 'right' ? 'right_click' : clicks === 2 ? 'double_click' : clicks === 3 ? 'triple_click' : 'left_click';
      return [{ name: kind, input: { coordinate: at(args.x, args.y) } }];
    }
    case 'type_text': {
      const text = String(args.text ?? '');
      if (!text) throw new Error('Nothing to type.');
      const out: { name: string; input: Record<string, unknown> }[] = [];
      if (args.x !== undefined && args.y !== undefined) out.push({ name: 'left_click', input: { coordinate: at(args.x, args.y) } });
      out.push({ name: 'type', input: { text } });
      if (args.press_enter === true) out.push({ name: 'key', input: { text: 'Return' } });
      return out;
    }
    case 'press_keys': {
      const keys = String(args.keys ?? '').trim();
      if (!keys) throw new Error('Which keys?');
      return [{ name: 'key', input: { text: keys } }];
    }
    case 'scroll': {
      const dir = ['up', 'down', 'left', 'right'].includes(String(args.direction)) ? String(args.direction) : 'down';
      const amount = Math.min(15, Math.max(1, Math.round(Number(args.amount ?? 5)) || 5));
      const coordinate = args.x !== undefined && args.y !== undefined ? at(args.x, args.y) : at(500, 500);
      return [{ name: 'scroll', input: { coordinate, scroll_direction: dir, scroll_amount: amount } }];
    }
    case 'drag':
      return [{ name: 'left_click_drag', input: { start_coordinate: at(args.x1, args.y1), coordinate: at(args.x2, args.y2) } }];
    case 'wait':
      return [{ name: 'wait', input: { duration: Math.min(10, Math.max(1, Number(args.seconds ?? 2) || 2)) } }];
    default:
      throw new Error(`Unknown screen action ${name}.`);
  }
}

/** A JSON Schema (as the Claude tools are written) → Gemini's schema dialect (UPPERCASE types, no extras). */
export function toGeminiSchema(s: Record<string, unknown>): Schema {
  const out: Schema = { type: String(s.type ?? 'string').toUpperCase() };
  if (typeof s.description === 'string') out.description = s.description;
  if (Array.isArray(s.enum)) out.enum = s.enum.map(String);
  if (Array.isArray(s.required)) out.required = s.required.map(String);
  if (s.properties && typeof s.properties === 'object') out.properties = Object.fromEntries(Object.entries(s.properties as Record<string, Record<string, unknown>>).map(([k, v]) => [k, toGeminiSchema(v)]));
  if (s.items && typeof s.items === 'object') out.items = toGeminiSchema(s.items as Record<string, unknown>);
  return out;
}

/** Keep only the newest `keep` screenshots in the conversation (each is ~1,000+ tokens; old ones are stale anyway).
 *  Parts in `keepAlways` (photos of the student's paper) are never dropped. */
export function trimScreenshots<T extends { parts: Record<string, unknown>[] }>(contents: T[], keep: number, keepAlways: Set<unknown> = new Set()): T[] {
  let seen = 0;
  for (let i = contents.length - 1; i >= 0; i--) {
    const parts = contents[i].parts;
    for (let j = parts.length - 1; j >= 0; j--) {
      if (!('inlineData' in parts[j]) || keepAlways.has(parts[j])) continue;
      if (++seen > keep) parts[j] = { text: '(an earlier screenshot, removed to save space)' };
    }
  }
  return contents;
}
