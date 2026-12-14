// How deep a briefing goes, from the student's 1-10 importance. PURE MODULE (unit-tested).
// 1-3: a quick receipt. 4-7: the key points to actually know. 8-10: a study sheet (flashcards, practice, pitfalls).

export type Depth = {
  level: 'receipt' | 'key-points' | 'study-sheet';
  maxWords: number;
  learningPoints: number;
  flashcards: number;
  practice: number;
  explain: 'one line' | 'two or three sentences' | 'a short paragraph with an example';
};

export const clampImportance = (n: unknown): number => {
  const v = typeof n === 'number' ? n : Number(n);
  return Number.isFinite(v) ? Math.min(10, Math.max(1, Math.round(v))) : 5;
};

export function depthFor(importance: number): Depth {
  const i = clampImportance(importance);
  if (i <= 3) return { level: 'receipt', maxWords: 90, learningPoints: 2, flashcards: 0, practice: 0, explain: 'one line' };
  if (i <= 7) return { level: 'key-points', maxWords: 220 + (i - 4) * 40, learningPoints: 3 + (i - 4), flashcards: i >= 6 ? 3 : 0, practice: 0, explain: 'two or three sentences' };
  return { level: 'study-sheet', maxWords: 450 + (i - 8) * 100, learningPoints: 6 + (i - 8), flashcards: 5 + (i - 8) * 2, practice: 2 + (i - 8), explain: 'a short paragraph with an example' };
}

/** The instruction appended to the briefing request. Kept short so the model follows it exactly.
 *  `grounded`: the run's real material (pages it read, notes it wrote) is in the request, so every learning point
 *  must come from it. Without it the note sticks to what was done and doesn't invent subject matter. */
export function briefingInstruction(importance: number, title: string, grounded = false): string {
  const d = depthFor(importance);
  const parts = [
    `Write the notes for "${title}" as a study note the student will read later. Importance ${clampImportance(importance)}/10, so stay under ${d.maxWords} words.`,
    'First line: "# " and a specific title of at most 8 words naming the subject, not the chore (good: "# Causes of the French Revolution"; bad: "# Auto mode task").',
    `Then one line starting "**In one line:**" with the single most important takeaway.`,
    `Then "## What's done" (2-4 bullets: what was finished, and what the student still has to check or submit themselves).`,
    `Then "## Key learning points": exactly ${d.learningPoints}, each a **bold term or idea** followed by ${d.explain} in simple words a 15-year-old understands.`,
  ];
  if (d.level !== 'receipt') parts.push('Then "## Key terms": up to 6 lines formatted "**term**: plain-words meaning", only terms that appear in the material.');
  if (d.flashcards) parts.push(`Then "## Flashcards": ${d.flashcards} lines formatted "Q → A".`);
  if (d.practice) parts.push(`Then "## Try it yourself": ${d.practice} short practice questions with answers at the very end under "Answers".`);
  parts.push(
    grounded
      ? 'Every learning point, term and flashcard must come from WHAT WAS READ AND WRITTEN above. Don\'t add facts that aren\'t there; if the material is thin, write fewer points rather than invent them. Name the source in brackets after a point when there were several, e.g. "(Britannica)".'
      : 'Nothing was read word for word during this task, so keep learning points to what the task and its steps show; don\'t invent facts about the subject.',
  );
  parts.push('No intro sentence, no sign-off, no repeating yourself.');
  return parts.join('\n');
}

/** The run's material as one block for the briefing request, capped so the request stays small. */
export function briefingMaterial(material: { title: string; text: string }[], max = 14_000): string {
  let out = '';
  for (const m of material) {
    const block = `--- ${m.title.replace(/\s+/g, ' ').trim()} ---\n${m.text.trim()}\n\n`;
    if (out.length + block.length > max) {
      out += block.slice(0, Math.max(0, max - out.length));
      break;
    }
    out += block;
  }
  return out.trim();
}

/** The model's "# Title" line becomes the note's title (body without it). No usable title → the task, shortened. */
export function splitNoteTitle(raw: string, fallback: string): { title: string; body: string } {
  const text = raw.trim();
  const m = /^#\s+(.+)\n?/.exec(text);
  const title = m?.[1].replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (m && title) return { title, body: text.slice(m[0].length).trim() };
  return { title: fallback.replace(/\s+/g, ' ').trim().slice(0, 70) || 'Notes', body: text };
}

/** "How long do you want your notes?" Short, medium or a full study sheet, as an importance (3 / 6 / 9).
 *  Students rarely want to read much, so a plain "yes" (or anything without a length) means short. null = not an answer. */
export const NOTE_LENGTHS = [
  { label: 'Short', importance: 3, hint: 'what got done and 2 key points' },
  { label: 'Medium', importance: 6, hint: 'the key points, plus flashcards' },
  { label: 'Full study sheet', importance: 9, hint: 'key points, flashcards and practice' },
] as const;

export function notesLengthFrom(text: string): number | null {
  const t = text.toLowerCase();
  if (/\b(no|nope|nah|don'?t|do not|skip|not now|no thanks)\b/.test(t)) return null;
  if (/\b(full|long|longer|detailed|everything|study sheet|in depth|in-depth|all of it|thorough|big)\b/.test(t)) return 9;
  if (/\b(medium|middle|normal|regular|some|moderate|mid)\b/.test(t)) return 6;
  if (/\b(short|quick|brief|small|tiny|little|summary|yes|yeah|yep|sure|ok|okay|please|go ahead|do it)\b/.test(t)) return 3;
  return null;
}
