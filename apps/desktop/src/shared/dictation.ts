// What Classmate Voice types after Parakeet hears you: the same words, minus the sounds people make while thinking
// ("um", "uh", "erm", "hmm"). PURE MODULE, tested in __tests__/classmateVoice.test.ts.
//
// Only hesitation sounds go. Real words that are sometimes filler ("like", "you know", "so", "yeah") stay: removing
// them changes meaning ("I like it" → "I it"), and a student's essay is the worst place to guess.

const FILLER = String.raw`(?:u+h+m*|u+m+|e+r+m+|e+h+|a+h+m*|h+m+|m+h*m+)`;
// A filler with the comma/ellipsis/dash that usually follows (or precedes) it.
// ", um," in the middle of a sentence: the commas only existed for the filler, so all of it goes.
const BETWEEN = new RegExp(String.raw`\s*,\s*${FILLER}(?:\s*,\s*${FILLER})*\s*,(?=\s)`, 'gi');
const AROUND = new RegExp(String.raw`(^|[\s,;:.!?…—–-])${FILLER}(?=$|[\s,;:.!?…—–-])[,;…—–-]*`, 'gi');

export function cleanDictation(raw: string): string {
  let s = ` ${raw.replace(/\s+/g, ' ').trim()} `;
  s = s.replace(BETWEEN, '');
  let prev = '';
  while (prev !== s) {
    prev = s;
    s = s.replace(AROUND, '$1');
  }
  s = s
    .replace(/\s+([,;:.!?])/g, '$1') // "word , next" → "word, next"
    .replace(/([,;:])(?:\s*[,;:])+/g, '$1') // ", ," → ","
    .replace(/^[\s,;:.…—–-]+/, '') // nothing hanging at the start
    .replace(/\s{2,}/g, ' ')
    .trim();
  // "um, so we…" became "so we…": keep the sentence capitalized if the original was.
  if (s && /^[A-Z]/.test(raw.trim()) && /^[a-z]/.test(s)) s = s[0].toUpperCase() + s.slice(1);
  if (/^[,;:.…—–-]+$/.test(s)) return '';
  return s;
}
