// Classmate's voice. Two engines behind one queue:
//  - Fish Audio (recommended): a natural neural voice. Each sentence is made by the main process (the key never
//    reaches a page), fetched the moment the sentence is ready, and played strictly in order.
//  - The computer's own voice (Web Speech): the fallback when there's no Fish key or Fish fails. Classmate picks the
//    best installed voice (Premium/Enhanced/Natural first, never the novelty voices) and speaks at a natural pace.
// Streaming replies are fed sentence by sentence (SentenceFeed, shared with the phone app), so it starts talking
// before the reply is finished.
import { SentenceFeed, sentencesOf, speakable } from '../../../../mobile/src/lib/voice/speakable.ts';
import type { Settings } from '../../shared/types.ts';
import { invoke } from './api.ts';

type VoiceCfg = Pick<Settings, 'voice' | 'fishVoice' | 'systemVoice' | 'speechRate'>;
let cfg: VoiceCfg = { voice: 'system', fishVoice: '', systemVoice: '', speechRate: 1 };
/** Set when Fish rejected the key or ran out: use the computer voice until settings change. */
let fishDown = false;
export function configureVoice(s: VoiceCfg) {
  if (s.voice !== cfg.voice || s.fishVoice !== cfg.fishVoice) fishDown = false;
  cfg = { voice: s.voice, fishVoice: s.fishVoice, systemVoice: s.systemVoice, speechRate: s.speechRate };
  pickVoice();
}

// ---------- the computer's voice ----------
// Voices that ship with macOS for fun, and old robotic ones. Never chosen automatically.
const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|junior|kathy|organ|pipe organ|ralph|superstar|trinoids|whisper|wobble|zarvox|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
const GOOD = /\b(ava|zoe|allison|samantha|evan|nathan|joelle|susan|tom|serena|daniel|karen|moira|tessa|aria|jenny|guy|libby|sonia|ryan|michelle|emma|brian|andrew)\b/i;

export function rankVoice(v: Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>): number {
  if (!/^en/i.test(v.lang) || NOVELTY.test(v.name)) return -100;
  let r = 0;
  if (/premium/i.test(v.name)) r += 12;
  if (/natural|neural/i.test(v.name)) r += 11;
  if (/enhanced/i.test(v.name)) r += 9;
  if (GOOD.test(v.name)) r += 5;
  if (/^google/i.test(v.name)) r += 3; // clear, but needs the network
  if (/zira|david|mark/i.test(v.name)) r += 1; // old Windows voices: usable, flat
  if (v.localService) r += 1;
  if (/en[-_]us/i.test(v.lang)) r += 2;
  else if (/en[-_](gb|au|ie|ca)/i.test(v.lang)) r += 1;
  return r;
}

let voice: SpeechSynthesisVoice | null = null;
function pickVoice() {
  if (typeof speechSynthesis === 'undefined') return;
  const all = speechSynthesis.getVoices();
  const chosen = cfg.systemVoice ? all.find((v) => v.name === cfg.systemVoice) : undefined;
  voice = chosen ?? [...all].sort((a, b) => rankVoice(b) - rankVoice(a)).find((v) => rankVoice(v) > -100) ?? null;
}
if (typeof speechSynthesis !== 'undefined') {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

/** English voices installed on this computer, best first (Settings → Voice). */
export function listVoices(): { name: string; lang: string; quality: 'great' | 'good' | 'basic' }[] {
  if (typeof speechSynthesis === 'undefined') return [];
  return speechSynthesis
    .getVoices()
    .filter((v) => rankVoice(v) > -100)
    .sort((a, b) => rankVoice(b) - rankVoice(a))
    .map((v) => ({ name: v.name, lang: v.lang, quality: rankVoice(v) >= 10 ? 'great' : rankVoice(v) >= 5 ? 'good' : 'basic' }));
}
export const currentSystemVoice = () => voice?.name ?? null;

function speakSystem(text: string, gen: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof speechSynthesis === 'undefined' || gen !== generation) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    // Premium/neural voices already sound natural at 1.0; the basic ones read better a touch slower.
    const base = voice && rankVoice(voice) >= 9 ? 1.0 : 0.96;
    u.rate = Math.max(0.7, Math.min(1.4, base * (cfg.speechRate || 1)));
    u.pitch = 1;
    u.volume = 1;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.speak(u);
    // Chromium sometimes stalls a queued utterance; a resume nudges it.
    window.setTimeout(() => speechSynthesis.paused && speechSynthesis.resume(), 250);
  });
}

// ---------- Fish Audio ----------
let current: HTMLAudioElement | null = null;
function fetchFish(text: string): Promise<string | null> {
  return invoke<string>('tts:fish', { text, voice: cfg.fishVoice })
    .then((b64) => URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' })))
    .catch((e: Error) => {
      // A bad key or no free quota: stop trying until settings change. Busy/offline: just this sentence.
      if (/rejected the key|over its limit|no Fish Audio key/i.test(String(e?.message))) {
        fishDown = true;
        listeners.forEach((f) => f(pending > 0));
        notices.forEach((f) => f('Fish Audio isn’t working right now, so I’m using this computer’s voice. Check your key in Settings → Voice.'));
      }
      return null;
    });
}
function playUrl(url: string, gen: number): Promise<void> {
  return new Promise((resolve) => {
    if (gen !== generation) return (URL.revokeObjectURL(url), resolve());
    const a = new Audio(url);
    a.playbackRate = Math.max(0.8, Math.min(1.3, cfg.speechRate || 1));
    current = a;
    const done = () => {
      URL.revokeObjectURL(url);
      if (current === a) current = null;
      resolve();
    };
    a.onended = a.onerror = done;
    a.play().catch(done);
  });
}

// ---------- the queue ----------
const listeners = new Set<(speaking: boolean) => void>();
const notices = new Set<(text: string) => void>();
export const onSpeaking = (fn: (speaking: boolean) => void) => (listeners.add(fn), () => void listeners.delete(fn));
/** Something the student should know about the voice (Fish failed and Classmate fell back). */
export const onVoiceNotice = (fn: (text: string) => void) => (notices.add(fn), () => void notices.delete(fn));
let pending = 0;
const bump = (d: number) => {
  const was = pending > 0;
  pending = Math.max(0, pending + d);
  if (was !== pending > 0) listeners.forEach((f) => f(pending > 0));
};
let generation = 0;
let chain: Promise<void> = Promise.resolve();
const useFish = () => cfg.voice === 'fish' && !fishDown;

export function say(sentence: string) {
  const text = speakable(sentence).trim();
  if (!text) return;
  const gen = generation;
  bump(1);
  // Start making the audio now (in parallel with what's playing), but play strictly in order.
  const audio = useFish() ? fetchFish(text) : null;
  chain = chain
    .then(async () => {
      if (gen !== generation) return;
      const url = audio ? await audio : null;
      if (url) await playUrl(url, gen);
      else await speakSystem(text, gen);
    })
    .finally(() => gen === generation && bump(-1));
}

export function hush() {
  generation++;
  chain = Promise.resolve();
  current?.pause();
  current = null;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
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
