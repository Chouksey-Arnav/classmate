// What Classmate can read of the student's notes on each question, so "what did my bio notes say about osmosis?"
// or "quiz me on my history notes" works without them pasting anything. Small on purpose: titles of the newest
// notes, plus the full text of the few that match the question's words (pinned ones count as more relevant).
// PURE MODULE (unit-tested). main/context.ts calls it with the question being asked.

export type NoteLike = { title: string; body: string; updatedAt: number; pinned?: boolean };

const STOP = new Set('a an and are about as at be by can could did do does for from had has have how i in is it its me my of on or our so that the their them then there these this to was we were what when where which who why will with you your notes note'.split(' '));

const terms = (t: string) =>
  String(t ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => w.replace(/(?:es|s)$/, ''));

/** How well a note matches a question: shared words, with title words worth more. 0 = no match. */
export function noteScore(note: NoteLike, query: string): number {
  const q = new Set(terms(query));
  if (!q.size) return 0;
  const title = new Set(terms(note.title));
  const body = new Set(terms(note.body.slice(0, 4000)));
  let score = 0;
  for (const w of q) score += title.has(w) ? 3 : body.has(w) ? 1 : 0;
  return score && note.pinned ? score + 1 : score;
}

/** Lines for the model: "Notes you can use" (matches, with text) and the newest titles. Bounded in size. */
export function notesForModel(notes: NoteLike[], query: string, opts: { maxFull?: number; maxTitles?: number; maxChars?: number } = {}): string[] {
  const { maxFull = 3, maxTitles = 12, maxChars = 1500 } = opts;
  if (!notes.length) return [];
  const matches = notes
    .map((n) => ({ n, s: noteScore(n, query) }))
    .filter((x) => x.s >= 2)
    .sort((a, b) => b.s - a.s || b.n.updatedAt - a.n.updatedAt)
    .slice(0, maxFull)
    .map((x) => x.n);
  const full = matches.map((n) => `"${n.title}":\n${n.body.trim().slice(0, maxChars)}${n.body.length > maxChars ? '\n…' : ''}`);
  const titles = [...notes]
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt)
    .filter((n) => !matches.includes(n))
    .slice(0, maxTitles)
    .map((n) => `"${n.title}"`);
  return [...full, ...(titles.length ? [`Other notes (titles only): ${titles.join(', ')}`] : [])];
}
