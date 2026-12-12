// Speaking replies aloud with the computer's own voice (no audio leaves the machine). Streaming text is fed sentence by
// sentence through the same SentenceFeed the phone app uses, so Classmate starts talking before the reply is done.
import { SentenceFeed, sentencesOf } from '../../../../mobile/src/lib/voice/speakable.ts';

let voice: SpeechSynthesisVoice | null = null;
function pickVoice() {
  const all = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
  const rank = (v: SpeechSynthesisVoice) =>
    (/(samantha|ava|allison|serena|karen|daniel|aria|jenny|zira|natural|premium|enhanced)/i.test(v.name) ? 4 : 0) + (v.localService ? 2 : 0) + (/en-us/i.test(v.lang) ? 1 : 0);
  voice = all.sort((a, b) => rank(b) - rank(a))[0] ?? null;
}
if (typeof speechSynthesis !== 'undefined') {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

const listeners = new Set<(speaking: boolean) => void>();
export const onSpeaking = (fn: (speaking: boolean) => void) => (listeners.add(fn), () => void listeners.delete(fn));
let pending = 0;
const bump = (d: number) => {
  const was = pending > 0;
  pending = Math.max(0, pending + d);
  if (was !== pending > 0) listeners.forEach((f) => f(pending > 0));
};

export function say(sentence: string) {
  if (typeof speechSynthesis === 'undefined' || !sentence.trim()) return;
  const u = new SpeechSynthesisUtterance(sentence);
  if (voice) u.voice = voice;
  u.rate = 1.04;
  u.onend = u.onerror = () => bump(-1);
  bump(1);
  speechSynthesis.speak(u);
}

export function hush() {
  if (typeof speechSynthesis === 'undefined') return;
  speechSynthesis.cancel();
  bump(-pending);
}

export const isSpeaking = () => pending > 0;

/** Feed a growing reply; speaks each sentence once. */
export function speaker() {
  const feed = new SentenceFeed();
  return {
    push: (full: string) => feed.push(full).forEach(say),
    finish: (full: string) => feed.finish(full).forEach(say),
  };
}

export const sayAll = (text: string) => sentencesOf(text).forEach(say);
