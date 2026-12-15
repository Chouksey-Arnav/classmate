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

// ---------------------------------------------------------------------------------------------------------------
// Two keys before Classmate wakes (why: "it comes up randomly when I didn't say it").
// The fast grammar recognizer only knows four words, so ANY speech gets bent into the closest one, and its partial
// guesses change every ~100 ms. Waking on one partial guess woke it on "hey, can I borrow your class notes" or a
// YouTube video. Now:
//   Key 1 (instant, Vosk): the grammar guess must hold for 2 partials in a row (or be a confident final result),
//          the open-vocabulary recognizer must have heard something name-like at the same time, and the audio must
//          be actual nearby speech (loud enough above the room's noise).
//   Key 2 (Whisper, after they stop talking): the recording, which starts ~2 s before the wake, must contain
//          "Hey Classmate". If it doesn't, the turn is dropped silently: nothing is sent to the AI, nothing is said.
// ---------------------------------------------------------------------------------------------------------------

/** Something the open-vocabulary model might write for "classmate": "classmate", "class mate", "glass made"... */
const NAME_LIKE = /\b(?:class|glass|clas|klass)\s?(?:mates?|made|mate's|mitt?)?\b|\bclassmates?\b/i;

export type WakeEvidence = {
  /** The grammar recognizer's text (partial or final). */
  grammar: string;
  /** A final result (Vosk decided the phrase ended) rather than a live partial. */
  final: boolean;
  /** How many partials in a row have said "hey classmate" (this one included). */
  stable: number;
  /** Lowest word confidence in a final result, when Vosk gave one. */
  minConf: number | null;
  /** What the open-vocabulary recognizer heard in the last ~2.5 s. */
  freeHeard: string;
  /** The last ~1.5 s held real nearby speech (loud enough above the room's noise). */
  loud: boolean;
};

/** Key 1: is this the wake phrase, said to this computer? */
export function acceptWake(e: WakeEvidence): boolean {
  if (!e.loud || !isGrammarWake(e.grammar)) return false;
  const named = NAME_LIKE.test(e.freeHeard);
  if (e.final) {
    if (e.minConf !== null && e.minConf >= 0.9) return true; // Vosk is sure of every word
    return named && (e.minConf === null || e.minConf >= 0.5);
  }
  // Three steady partials in a row is enough on its own: the early check (Whisper on the held audio) now runs before
  // anything shows, so a false key 1 costs one quiet transcription, not a pill on screen. Requiring the open model to
  // also hear the name made a real "Hey Classmate" miss whenever that model lagged ("it doesn't respond").
  return (e.stable >= 2 && named) || e.stable >= 3;
}

/** Loud enough to be someone talking to this computer, not a TV across the room or a fan. */
export const loudEnough = (peakRms: number, noise: number) => peakRms >= Math.max(0.015, noise * 4);

// Only greetings count before the name. "a classmate" / "my classmate" / "the classmates" never do: "I asked a
// classmate" used to pass key 2. A plural is accepted only straight after "hey" (Whisper sometimes hears "Hey
// Classmates"); "okay classmates" is a teacher talking to a room.
// Whisper also splits or misspells the name: "Class, mate", "Klassmate", "Clasmate".
const SPOKEN_NAME = '(?:class|glass|clas|klass)[\\s,.-]{0,2}';
const CONFIRM = new RegExp(`(?:^|[^a-z'])(?:(?:hey|hay|hei|heyy)[\\s,.!?-]+${SPOKEN_NAME}(?:mates?|made)|(?:hi|okay|ok)[\\s,.!?-]+${SPOKEN_NAME}(?:mate|made))(?![a-z'])`, 'i');
// The recording can start a beat late and lose the "hey" (or Whisper writes it as "A" / "Eh"): then it must OPEN with
// the name, said on its own ("Classmate, what's…" / "Classmate."), or straight into a question or a request
// ("Classmate what is…", Whisper often drops the comma). Never "Classmates are…" or "Classmate said…".
const ASKS = '(?:what|what\'s|whats|how|why|who|whose|when|where|which|can|could|would|will|should|do you|explain|tell|help|open|show|make|write|give|solve|define|quiz|set|start|search|look|find|translate|summari[sz]e|please|remind|read|check|calculate|compare|describe|add)';
const LEADING_NAME = new RegExp(`^[\\s,.!?-]*(?:(?:a|ah|ay|eh|hey|hay|hi|okay|ok)[\\s,.!?-]+)?(?:class|glass|klass)[\\s,.-]?(?:mate|made)(?:\\s*[,.!?]+|\\s*$|\\s+(?=${ASKS}\\b))`, 'i');

/** The early check (wake.ts): what's heard in the first ~1.2 s after the wake (with the ~2 s before it) must already
 *  hold "Hey Classmate" before the pill shows anything. */
export const confirmsWakeEarly = (text: string) => CONFIRM.test(text) || LEADING_NAME.test(text) || /^[\s,.!?-]*(?:hey|hay|hi)[\s,.!?-]+(?:class|glass)\s*$/i.test(text);

/** Key 2: did Whisper hear "Hey Classmate" in the recording (which starts ~2 s before the wake)? A cut-off "hey"
 *  still counts when the recording starts with the name itself. */
export const confirmsWake = (text: string) => CONFIRM.test(text) || LEADING_NAME.test(text);

/** The command, from Whisper's text of a wake turn: everything after the last "Hey Classmate" (or a leading name). */
export function commandFromWakeTurn(text: string): string {
  if (hasWakeWord(text)) return afterWakeWord(text);
  const m = text.match(CONFIRM);
  if (m) return clean(text.slice(m.index! + m[0].length).replace(/^[\s,.!?-]+/, ''));
  return clean(text.replace(LEADING_NAME, '').replace(/^[\s,.!?-]+/, ''));
}

// "Hey Classmate." (then a pause to think) or "Hey Classmate, are you listening?": a real wake with no question yet.
// Classmate answers by listening for the question straight away, with no second "Hey Classmate" needed.
// Whisper also invents a few words in the quiet after "Hey Classmate." ("Thank you.", "you", "Bye."): those are a
// pause to think, not a question. Sent to the AI they came back as "You're welcome!".
const CHECK_IN = /^(?:(?:are|r) (?:you|u) (?:listening|there|awake|on|ready|working)|thank you|thanks|thanks for watching|thank you for watching|please subscribe|bye|you|(?:is it|is this|it's|its) (?:listening|on|working)|(?:you|u) (?:there|listening|awake|up)|(?:can|do) you hear me|hello|hi|hey|yo|um+|uh+|hmm+|so|okay|ok|yes|yeah|wait|one sec(?:ond)?|listen(?:ing)?)(?: classmate)?$/i;
/** The words of a wake turn are only a check-in ("are you listening?") or nothing at all. */
export const isCheckIn = (command: string) => {
  const t = command.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return !t || CHECK_IN.test(t);
};

export type WakeTurn = { kind: 'dismiss' } | { kind: 'listen' } | { kind: 'command'; text: string };
/** What to do with Whisper's text of a wake turn: drop it (no "Hey Classmate" in it), keep listening, or act on it. */
export function wakeTurnOutcome(whisper: string): WakeTurn {
  if (!confirmsWake(whisper)) return { kind: 'dismiss' };
  const text = commandFromWakeTurn(whisper).replace(/^[\s,.!?-]+/, '').trim();
  return isCheckIn(text) ? { kind: 'listen' } : { kind: 'command', text };
}
