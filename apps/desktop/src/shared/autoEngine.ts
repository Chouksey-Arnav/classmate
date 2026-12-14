// Which model drives Auto mode. PURE MODULE (unit-tested).
// Classmate is bring-your-own-key: Auto mode runs on the student's own Gemini key (18+), billed to their own Google
// account. Never a key built into the app or the Classmate server's. Claude stays only for a student who picked it in
// Settings and has their own Claude key.

export type AutoEngine = 'claude' | 'gemini';

export function autoEngine(s: { autoProvider?: 'claude' | 'gemini'; gemini18?: boolean }, has: { anthropic: boolean; gemini: boolean }): AutoEngine | null {
  if (s.autoProvider === 'claude' && has.anthropic) return 'claude';
  if (has.gemini && s.gemini18) return 'gemini';
  return null;
}

export const NO_AUTO_ENGINE =
  'Auto mode runs on your own Gemini key. Add it in Settings → AI (free from Google AI Studio, 18+) and Auto mode is ready.';

/** What the student said while Auto works: a question about progress, or something for the agent to take into account. */
export function steerKind(text: string): 'status' | 'steer' {
  return /^\s*(?:what(?:'s| are| is) (?:you|it) (?:doing|up to|working on)|how(?:'s| is) it going|where are you(?: at)?|status|progress|are you (?:done|finished)(?: yet)?|how far|how long)\b/i.test(text) ? 'status' : 'steer';
}
