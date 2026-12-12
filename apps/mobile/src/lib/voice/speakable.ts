// What gets said out loud. Ported from Roamies' sidecar/speech.mjs (the Jarvis voice pipeline): the reply streams
// in as text, and this picks out the spoken part a sentence at a time so speech starts before the reply finishes.
// - Prose is spoken. List lines, headings, tables, code and diagrams are for the screen only.
// - Markdown, links, URLs, emoji and code are dropped; maths symbols are said as words (Fish reads "3²" oddly).
// PURE MODULE (unit-tested).

const SENTENCE_END = /[.!?…]+["'”’)\]]*(?=\s)/g;
const SCREEN_ONLY = /^\s*(?:[-*•+]\s|\d{1,2}[.)]\s|>|#{1,6}\s|\||```|sources?\s*:|q\s*→|\w[^→]{0,60}→)/i;
/** Speak a run-on sentence in pieces rather than wait for its end. */
const LONG = 220;
/** The first chunk goes early (at a clause break) so the voice starts sooner. */
const EARLY_MIN = 40;

const SUPERSCRIPT: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
const power = (minus: string | undefined, n: string) => (minus ? ` to the power of minus ${n} ` : n === '2' ? ' squared ' : n === '3' ? ' cubed ' : ` to the power of ${n} `);
const MATH_WORDS: [RegExp, string][] = [
  [/(?<=\d)\s*°\s*C\b/g, ' degrees Celsius'], [/(?<=\d)\s*°\s*F\b/g, ' degrees Fahrenheit'], [/°/g, ' degrees'],
  [/÷/g, ' divided by '], [/[×✕]/g, ' times '], [/(?<=\d)\s*[*·⋅]\s*(?=\d)/g, ' times '], [/−/g, ' minus '],
  [/±/g, ' plus or minus '], [/\bsqrt\(/g, ' the square root of ('], [/√/g, ' the square root of '],
  [/≈/g, ' is about '], [/≠/g, ' is not equal to '], [/≤/g, ' is less than or equal to '], [/≥/g, ' is greater than or equal to '],
  [/π/g, ' pi '], [/∞/g, ' infinity '], [/½/g, ' one half '], [/¼/g, ' one quarter '], [/¾/g, ' three quarters '],
  [/(?<=\d)\s*\/\s*(?=\d)/g, ' over '], [/(?<=\w)\s*=\s*(?=[\w(-])/g, ' equals '], [/→/g, ' to '],
];

function mathWords(s: string): string {
  s = s
    .replace(/(⁻)?([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, m: string | undefined, d: string) => power(m, [...d].map((c) => SUPERSCRIPT[c]).join('')))
    .replace(/(?<=[\p{L}\p{N})])\^(-)?(\d+)/gu, (_, m: string | undefined, n: string) => power(m, n));
  for (const [re, word] of MATH_WORDS) s = s.replace(re, word);
  return s;
}

/** One line of a reply as it should be said, or '' when nothing in it is worth saying. */
export function speakable(text: string): string {
  let s = String(text ?? '');
  s = s
    .replace(/\[([^\]]*)\]\((?:https?:|mailto:)[^)]*\)/g, '$1') // [name](url) → name
    .replace(/<?\b(?:https?:\/\/|www\.)\S+/gi, (u) => (u.match(/[.,!?;:)>]*$/)?.[0] ?? '').replace(/>/g, '')) // bare URLs
    .replace(/`([^`]*)`/g, (_, c: string) => (c.length > 24 || /[/\\{}();=<>]/.test(c) ? '' : c)) // code: short words only
    .replace(/(\*\*|__|\*|~~)(?=\S)([^*~]*?\S)\1/g, '$2') // bold, italic, strike
    .replace(/<\/?[a-z]+>/gi, '') // stray tags
    .replace(/\[([^\]]{1,40})\]/g, '$1') // [placeholders] lose their brackets
    .replace(/[\s\S]+/, mathWords)
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return /[\p{L}\p{N}]/u.test(s) ? s : '';
}

/** Is this whole line for the screen only (a list item, heading, table row, flashcard)? */
export const screenOnly = (line: string) => SCREEN_ONLY.test(line);

/**
 * Streaming: feed it the reply's visible text as it grows (the whole text each time) and it returns the sentences
 * that are now complete and worth saying. finish() returns what's left. Handles the text being rewritten under it
 * (a tag block removed) by never going back before what it has already taken.
 */
export class SentenceFeed {
  private taken = 0; // characters of the text already handled
  private early = true; // nothing said yet: the first chunk may go at a clause break

  push(full: string): string[] {
    return this.take(full, false);
  }

  finish(full: string): string[] {
    return this.take(full, true);
  }

  private take(full: string, final: boolean): string[] {
    const out: string[] = [];
    if (full.length < this.taken) this.taken = full.length;
    for (;;) {
      const rest = full.slice(this.taken);
      if (!rest) return out;
      const nl = rest.indexOf('\n');
      const done = nl >= 0 || final; // the line is complete
      const line = nl >= 0 ? rest.slice(0, nl) : rest;
      // Work a line at a time: a line is either spoken (prose) or screen-only (a list item, heading, table…).
      if (!line.trim() || screenOnly(line)) {
        if (!done) return out; // could still become anything: wait
        this.taken += nl >= 0 ? nl + 1 : line.length;
        continue;
      }
      const cut = this.cutAt(line, done);
      if (!cut) return out;
      const said = speakable(line.slice(0, cut));
      if (said) {
        out.push(said);
        this.early = false;
      }
      let adv = cut;
      while (adv < line.length && /\s/.test(line[adv])) adv++;
      if (adv >= line.length && nl >= 0) adv = nl + 1;
      this.taken += adv;
    }
  }

  /** Where the next spoken chunk of an (unfinished) line ends, or 0 to wait for more. */
  private cutAt(line: string, lineDone: boolean): number {
    let last = 0;
    for (const m of line.matchAll(SENTENCE_END)) {
      last = m.index! + m[0].length;
      break;
    }
    if (last) return last;
    if (this.early && line.length >= EARLY_MIN) {
      const clause = /[,;:—–]\s/g;
      for (const m of line.matchAll(clause)) if (m.index! >= EARLY_MIN - 10) return m.index! + 1;
    }
    if (line.length > LONG) {
      const space = line.lastIndexOf(' ', LONG);
      return space > 0 ? space : LONG;
    }
    return lineDone ? line.length : 0;
  }
}

/** Everything worth saying in a finished reply, sentence by sentence (the 🔊 button on a past reply). */
export function sentencesOf(text: string): string[] {
  return new SentenceFeed().finish(text);
}
