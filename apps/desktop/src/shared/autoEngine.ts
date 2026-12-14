// Which model drives Auto mode. PURE MODULE (unit-tested).
// Every student's own setup decides, never a key built into the app: their own Claude key, their own Gemini key (18+),
// or, with neither, their Classmate account through the Classmate server (POST /api/agent, the server's key).
// The pick in Settings wins when its key is there; otherwise Auto uses what they do have, instead of failing on a
// provider they never set up (the default pick was Gemini, so a student with only a Claude key always got
// "needs your Gemini key").

export type AutoEngine = 'claude' | 'gemini' | 'classmate';

export function autoEngine(s: { autoProvider?: 'claude' | 'gemini'; gemini18?: boolean }, has: { anthropic: boolean; gemini: boolean; server?: boolean }): AutoEngine | null {
  const claude = has.anthropic;
  const gemini = has.gemini && !!s.gemini18;
  if (s.autoProvider === 'claude' && claude) return 'claude';
  if (s.autoProvider === 'gemini' && gemini) return 'gemini';
  if (claude) return 'claude';
  if (gemini) return 'gemini';
  if (has.server) return 'classmate';
  return null;
}

export const NO_AUTO_ENGINE =
  'Auto mode needs an AI to drive it. Add your own Claude key (or a Gemini key, 18+) in Settings → AI and Auto mode is ready.';

/** What the student said while Auto works: a question about progress, or something for the agent to take into account. */
export function steerKind(text: string): 'status' | 'steer' {
  return /^\s*(?:what(?:'s| are| is) (?:you|it) (?:doing|up to|working on)|how(?:'s| is) it going|where are you(?: at)?|status|progress|are you (?:done|finished)(?: yet)?|how far|how long)\b/i.test(text) ? 'status' : 'steer';
}
