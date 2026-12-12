// Decide how much model to spend on a request. PURE MODULE (unit-tested).
// Simple questions ("define osmosis") must feel instant → fast tier, no thinking, short answer.

export type Tier = 'fast' | 'smart';

const SIMPLE_START =
  /^(what('?s| is| are| does)|who('?s| is| was)|when (is|was|did)|where (is|was)|define|definition of|meaning of|synonym|antonym|spell|how do you spell|translate|convert|what does .+ mean)\b/i;
const HEAVY =
  /\b(explain (why|how)|step[- ]by[- ]step|prove|essay|outline|compare|analy[sz]e|solve|derive|plan|study guide|summari[sz]e|rewrite|feedback)\b/i;

export function chooseTier(input: { text: string; hasImage?: boolean }): Tier {
  const text = input.text.trim();
  if (input.hasImage) return 'smart';
  if (HEAVY.test(text)) return 'smart';
  if (text.length <= 140 && (SIMPLE_START.test(text) || text.split(/\s+/).length <= 6)) return 'fast';
  return 'smart';
}
