// "Hey Classmate", and only "Hey Classmate". A bare "classmate" in conversation ("I asked a classmate") never wakes it.
// The small offline model hears the phrase a few ways ("hay classmate", "hey class mate", "hey classmates").
// PURE MODULE (unit-tested).

const HEY = '(?:hey|hay|hei|heyy)';
const NAME = 'class\\s?mates?';
const WAKE_SRC = `\\b${HEY}[\\s,]+${NAME}\\b[\\s,.!?]*`;

/** Did they say the wake phrase? */
export const hasWakeWord = (text: string) => new RegExp(WAKE_SRC, 'i').test(text);

/** The words after the last time the wake phrase was said. */
export function afterWakeWord(text: string): string {
  let end = -1;
  for (const m of text.matchAll(new RegExp(WAKE_SRC, 'gi'))) end = m.index! + m[0].length;
  return clean(end >= 0 ? text.slice(end) : text);
}

/** From word timings: the words said after `at` seconds, minus a misheard tail of the name ("mate", "the"). */
export function commandAfter(words: { word: string; start: number }[], at: number): string | null {
  if (!words.length || at <= 0) return null;
  const after = words.filter((w) => w.start >= at).map((w) => w.word);
  while (after.length && /^(hey|hay|class|mate|mates|classmate|classmates|the|that's|it's)$/i.test(after[0])) after.shift();
  return clean(after.join(' '));
}

export function clean(text: string) {
  return text.replace(/\[unk\]/g, '').replace(/\s+/g, ' ').trim();
}

/** Grammar for the fast recognizer. "classmate" alone is in it so a bare name is matched as that, never bent into "hey classmate". */
export const WAKE_GRAMMAR = JSON.stringify(['hey classmate', 'hey', 'classmate', '[unk]']);
/** What the grammar recognizer must report to wake. */
export const isGrammarWake = (text: string) => /\bhey classmate\b/.test(text);
