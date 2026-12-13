// Words Classmate listens for without "Hey Classmate", only while something is waiting for them (the camera is
// open: "snap", "take a picture"). Heard by a tiny Vosk grammar in the ears page (lib/wake.ts listenFor), so the
// photo is taken the moment they say it, with no Whisper round trip. PURE MODULE (unit-tested).

/** Camera: any of these takes the photo. Multi-word phrases are matched whole. */
export const SNAP_WORDS = ['snap', 'snap it', 'snap now', 'take a picture', 'take the picture', 'take picture', 'take a photo', 'take the photo', 'take it', 'capture', 'cheese', 'shoot', 'got it'];
/** Camera: any of these closes it. */
export const CLOSE_CAMERA_WORDS = ['close camera', 'close the camera', 'cancel', 'never mind'];

/** Vosk grammar for these phrases. "[unk]" soaks up everything else, so "snapchat" or "take a break" never match. */
export const keywordGrammar = (phrases: string[]) => JSON.stringify([...new Set(phrases.map((p) => p.toLowerCase()))].concat(['[unk]']));

/** Which phrase (if any) the grammar recognizer reported. Longest match wins ("take a picture" over "take it"). */
export function matchKeyword(text: string, phrases: string[]): string | null {
  const t = ` ${text.toLowerCase().replace(/\[unk\]/g, ' ').replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  if (!t.trim()) return null;
  const hits = phrases.filter((p) => t.includes(` ${p.toLowerCase()} `));
  return hits.sort((a, b) => b.length - a.length)[0] ?? null;
}

export const isSnapWord = (kw: string) => SNAP_WORDS.includes(kw);
