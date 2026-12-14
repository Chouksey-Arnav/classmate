// How much model a request deserves. Students mostly ask small things ("what's a mitochondria", "12% of 80"), and
// those should come back in a second or two on the cheapest model. Only the hard ones (step-by-step, essays, a photo
// of a worksheet, long pasted text) get the stronger model and real thinking. Decided by words, like the job routing
// idea in Jarvis's route.mjs: no extra model call, so grading costs nothing and adds no delay. A wrong guess is cheap:
// a hard question on the light tier still gets an answer, and a light one on the heavy tier only costs a little more.
// PURE MODULE (unit-tested). ai.ts applies the budget.

import type { DesktopMode } from './prompts.ts';

export type Grade = 'light' | 'standard' | 'heavy';

/** What a grade is allowed to spend. `thinking` is Gemini's thinkingLevel; Claude gets `effort`. */
export type Budget = { grade: Grade; maxTokens: number; thinking: 'minimal' | 'low' | 'high'; effort: 'low' | 'medium'; slimPrompt: boolean };

// Words that mean "this takes real thought". Specific on purpose: a miss only means the standard tier.
const HEAVY = [
  /\b(step[- ]by[- ]step|walk me through|in detail|detailed|thorough(ly)?|deep ?dive)\b/i,
  /\b(prove|proof|derive|derivation|integrate|integral|derivative|differentiate|limit of|solve for|system of equations)\b/i,
  /\b(essay|thesis|outline|paragraph|rewrite|revise|edit my|feedback on|grade my|rubric|cite|citations?|annotated)\b/i,
  /\b(compare|contrast|analy[sz]e|evaluate|argue|critique|pros and cons|cause and effect|significance of)\b/i,
  /\b(study guide|cheat ?sheet|summari[sz]e (?:this|the|chapter|unit)|practice (?:problems|questions)|flash ?cards)\b/i,
  /\b(code|program|function|debug|algorithm|python|java(?:script)?)\b/i,
];
// Asking for a picture: never the light tier. The light prompt has no drawing rules and a 2,048-token cap, so a short
// "draw the water cycle" came back as raw code (the model improvised SVG or Mermaid, or its diagram JSON was cut off).
const DRAW = /\b(draw|sketch|diagram|flow ?chart|flow ?diagram|graph(?:ing)?|plot|chart|visuali[sz]e|illustrat\w*|map (?:it )?out|concept map|mind ?map|picture of|show me (?:a |the )?(?:picture|diagram|graph)|label(?:led|ed)? (?:diagram|picture))\b/i;
// Small talk and one-line lookups: never worth more than the light tier.
const CHITCHAT = /^\s*(thanks?( you)?|thx|ty|ok(ay)?|cool|nice|great|got it|perfect|awesome|yes|yep|yeah|no|nope|sure|hi|hello|hey|good (morning|night|afternoon)|lol|bye)\b[\s.!?]*$/i;
const LOOKUP = /^\s*(what(?:'s| is| are| was| were| does)|who(?:'s| is| was)|when (?:is|was|did)|where (?:is|was)|define|definition of|meaning of|how many|how much|how do you spell|spell|translate|convert|is it|is a|are)\b/i;
const ARITHMETIC = /^[\s\d+\-*/x×÷^().,%=?]+$|\b\d+(?:\.\d+)?\s*(?:%|percent)\s*of\s*\d/i;

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** Grade one request from what they said, whether a picture came with it, and the mode the pill picked. */
export function gradeRequest(text: string, opts: { mode?: DesktopMode; hasImage?: boolean; turns?: number } = {}): Grade {
  const t = String(text ?? '').trim();
  const n = words(t);
  if (opts.mode === 'quiz' || opts.mode === 'auto' || opts.mode === 'briefing') return 'heavy';
  // A photo of a worksheet or the screen is never a one-liner, but it rarely needs the heavy model either.
  if (opts.hasImage) return HEAVY.some((re) => re.test(t)) ? 'heavy' : 'standard';
  if (!t || CHITCHAT.test(t)) return 'light';
  if (n > 80 || HEAVY.some((re) => re.test(t))) return 'heavy';
  if (DRAW.test(t)) return 'standard';
  if (opts.mode === 'learn') return 'standard';
  if (ARITHMETIC.test(t)) return 'light';
  if (n <= 14 && LOOKUP.test(t)) return 'light';
  if (n <= 8) return 'light';
  return 'standard';
}

/** Is this a request for a picture (a diagram, graph, drawing)? Such a reply needs the drawing rules and room. */
export const wantsDrawing = (text: string) => DRAW.test(String(text ?? ''));

/** The spending limits for a grade. Token caps include Gemini's thinking, so they leave room for it.
 *  A standard question in Ask that isn't a drawing thinks at the lowest level: the student is waiting for the first
 *  words, and an explanation of a concept doesn't get better with a long think first. Drawings keep a short think,
 *  because a picture's structure (what connects to what) has to be right the first time. */
export function budgetFor(grade: Grade, mode: DesktopMode, opts: { draw?: boolean } = {}): Budget {
  if (grade === 'light') return { grade, maxTokens: 2048, thinking: 'minimal', effort: 'low', slimPrompt: mode === 'ask' };
  if (grade === 'standard') return { grade, maxTokens: mode === 'learn' ? 8000 : 4000, thinking: mode === 'ask' && !opts.draw ? 'minimal' : 'low', effort: 'low', slimPrompt: false };
  return { grade, maxTokens: mode === 'quiz' ? 16_000 : 12_000, thinking: 'high', effort: 'medium', slimPrompt: false };
}

// ---------- what was spent (shown in Settings → AI) ----------
export type UsageDay = { day: string; answers: number; byGrade: Record<Grade, number>; tokens: number; byModel: Record<string, number> };

export const dayKey = (d: Date = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Add one answer to today's tally (a new day starts a new tally). Never throws on junk. */
export function addUsage(prev: UsageDay | null | undefined, e: { grade: Grade; model: string; tokens: number }, now: Date = new Date()): UsageDay {
  const day = dayKey(now);
  const base: UsageDay = prev && prev.day === day ? structuredClone(prev) : { day, answers: 0, byGrade: { light: 0, standard: 0, heavy: 0 }, tokens: 0, byModel: {} };
  const tokens = Number.isFinite(e.tokens) && e.tokens > 0 ? Math.round(e.tokens) : 0;
  base.answers += 1;
  base.byGrade[e.grade] = (base.byGrade[e.grade] ?? 0) + 1;
  base.tokens += tokens;
  const model = String(e.model || 'unknown').slice(0, 80);
  base.byModel[model] = (base.byModel[model] ?? 0) + tokens;
  return base;
}
