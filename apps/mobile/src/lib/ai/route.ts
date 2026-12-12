// Decide how much model to spend on a request. PURE MODULE (unit-tested).
// Simple questions ("define osmosis") must feel instant → fast tier, no thinking, short answer.

/** fast: instant facts. smart: real explanations, photos. deep: Auto mode, where quality beats speed. */
export type Tier = 'fast' | 'smart' | 'deep';

const SIMPLE_START =
  /^(what('?s| is| are| does)|who('?s| is| was)|when (is|was|did)|where (is|was)|define|definition of|meaning of|synonym|antonym|spell|how do you spell|translate|convert|what does .+ mean)\b/i;
const HEAVY =
  /\b(explain (why|how)|step[- ]by[- ]step|prove|essay|outline|compare|analy[sz]e|solve|derive|plan|study guide|summari[sz]e|rewrite|feedback)\b/i;
// From Roamies' route.mjs JOB_PATTERNS.draw: a request for a picture or a quiz needs room for a <visual> block, so it
// never goes to the small fast tier even when it's short ("quiz me on cells").
const DRAW = /\b(draw|diagram|sketch|flow ?chart|mind ?map|timeline|chart|graph|visuali[sz]e|quiz me|test me|flashcards?|practice (questions|problems))\b/i;

export function chooseTier(input: { text: string; hasImage?: boolean; mode?: 'ask' | 'learn' | 'auto' }): Tier {
  const text = input.text.trim();
  if (input.mode === 'auto') return 'deep';
  if (input.hasImage) return 'smart';
  if (HEAVY.test(text) || DRAW.test(text)) return 'smart';
  if (text.length <= 140 && (SIMPLE_START.test(text) || text.split(/\s+/).length <= 6)) return 'fast';
  return 'smart';
}
