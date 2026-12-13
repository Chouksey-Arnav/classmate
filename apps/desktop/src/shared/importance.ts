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

/** The instruction appended to the briefing request. Kept short so the model follows it exactly. */
export function briefingInstruction(importance: number, title: string): string {
  const d = depthFor(importance);
  const parts = [
    `Write the briefing for "${title}" as a note the student will read later. Importance ${clampImportance(importance)}/10, so stay under ${d.maxWords} words.`,
    `Start with "## What's done" (2-4 bullets, plain facts about what was finished and what still needs the student, especially anything they must submit or check themselves).`,
    `Then "## Key learning points": exactly ${d.learningPoints}, each a bold term or idea followed by ${d.explain} in simple words a 15-year-old understands.`,
  ];
  if (d.flashcards) parts.push(`Then "## Flashcards": ${d.flashcards} lines formatted "Q → A".`);
  if (d.practice) parts.push(`Then "## Try it yourself": ${d.practice} short practice questions with answers at the very end under "Answers".`);
  parts.push('No intro sentence, no sign-off, no repeating yourself.');
  return parts.join('\n');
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
