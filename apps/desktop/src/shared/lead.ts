// The answer line. Classmate's replies open with one line that answers the question on its own (shared/prompts.ts,
// "Shape"), and the pill sets that line slightly heavier so the eye lands on it first. PURE MODULE (unit-tested).
// Decided from the text alone and never undone: while a reply streams in, the first line is the lead from its first
// word, and what comes after the first line break is the rest. So nothing changes style halfway through (no jump).

const NOT_PROSE = /^\s*(?:[-*•+]\s|\d{1,2}[.)]\s|#{1,6}\s|>|\||```)/;

/** The reply's first line when it's a sentence (not a list, heading, table, quote or code), and everything after it. */
export function splitLead(text: string): { lead: string; rest: string } {
  const t = String(text ?? '').replace(/^\s+/, '');
  if (!t || NOT_PROSE.test(t)) return { lead: '', rest: t };
  const nl = t.indexOf('\n');
  if (nl < 0) return { lead: t, rest: '' };
  return { lead: t.slice(0, nl).trimEnd(), rest: t.slice(nl + 1).replace(/^\s*\n/, '') };
}
