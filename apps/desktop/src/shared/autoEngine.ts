// Which model drives Auto mode. PURE MODULE (unit-tested).
// Auto mode controls the student's computer, so it needs a model with computer use on the student's own key: the
// Classmate account can answer questions but can't drive a computer. The student's pick in Settings wins when its key
// is there; otherwise Auto uses whichever key they do have, instead of failing on a provider they never set up
// (the default pick was Gemini, so a student with only a Claude key got "needs your Gemini key" every time).

export type AutoEngine = 'claude' | 'gemini';

export function autoEngine(s: { autoProvider?: AutoEngine; gemini18?: boolean }, has: { anthropic: boolean; gemini: boolean }): AutoEngine | null {
  const claude = has.anthropic;
  const gemini = has.gemini && !!s.gemini18;
  if (s.autoProvider === 'claude' && claude) return 'claude';
  if (s.autoProvider === 'gemini' && gemini) return 'gemini';
  if (claude) return 'claude';
  if (gemini) return 'gemini';
  return null;
}

export const NO_AUTO_ENGINE =
  'Auto mode works your computer, so it needs your own Claude key (or a Gemini key, 18+). Add one in Settings → AI and Auto mode is ready.';

/** What the student said while Auto works: a question about progress, or something for the agent to take into account. */
export function steerKind(text: string): 'status' | 'steer' {
  return /^\s*(?:what(?:'s| are| is) (?:you|it) (?:doing|up to|working on)|how(?:'s| is) it going|where are you(?: at)?|status|progress|are you (?:done|finished)(?: yet)?|how far|how long)\b/i.test(text) ? 'status' : 'steer';
}
