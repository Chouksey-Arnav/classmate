// Voice capture logic: when has the student finished talking, and is what Whisper heard real speech?
// PURE MODULE (unit-tested). No DOM, no audio APIs: the ears page feeds it numbers.
//
// Why this exists: the old capture ended on the small Vosk model's first "result", i.e. the first short pause, and
// gave up after 9 seconds. A student saying "so for number four... I don't get why the derivative is negative" got
// cut off after "number four". Now the turn ends after a real silence (adaptive to the room's noise), and can run
// up to 30 seconds, which is also Whisper's window.

export type EndpointConfig = {
  /** Silence after speech that ends the turn. */
  silenceMs: number;
  /** Give up if they never start talking. */
  noSpeechMs: number;
  /** Hard cap (Whisper hears 30 s at a time). */
  maxMs: number;
  /** Minimum speech before a silence may end the turn (a lone "um" shouldn't). */
  minSpeechMs: number;
  /** Once we know how loud the student is, sound quieter than this share of their voice isn't them still talking. */
  voiceShare: number;
  /** A sound must last this long to count as "still talking" (a click, a cough-chunk or a door doesn't). */
  minRunMs: number;
};

// Dec 2026: "when I'm done speaking it takes a lot of time". The old turn end compared every chunk with the room
// noise learned BEFORE the student spoke, and stopped learning once they did. Classmates talking, music or a TV across
// the room kept counting as "still talking", so a turn ran to the 30 s cap and only then went to Whisper. Now:
//  - the student's own voice level is learned during the turn, and sound well under it (other people, further away)
//    doesn't keep the turn open;
//  - the room's noise keeps being learned during the turn (a fan that comes on mid-question);
//  - a single short burst (a click, a desk knock) doesn't reset the silence timer;
//  - 1.2 s of silence ends the turn (was 1.4 s). Target: an answer starting ~4 s after the student stops.
export const DEFAULT_ENDPOINT: EndpointConfig = { silenceMs: 1200, noSpeechMs: 6500, maxMs: 30_000, minSpeechMs: 350, voiceShare: 0.3, minRunMs: 150 };
/** Classmate Voice dictation: people pause to think mid-sentence, so it waits longer and runs up to 2 minutes. The
 *  shortcut pressed again ends it at once. */
export const DICTATION_ENDPOINT: EndpointConfig = { silenceMs: 3000, noSpeechMs: 8000, maxMs: 120_000, minSpeechMs: 300, voiceShare: 0.3, minRunMs: 150 };

export type EndpointState = {
  startedAt: number;
  /** Room noise level (RMS), learned while waiting; speech must be clearly above it. */
  noise: number;
  speechMs: number;
  lastSpeechAt: number;
  heardSpeech: boolean;
  /** The student's own speaking level (RMS), learned from their speech in this turn. 0 until known. */
  voice: number;
  /** How long the current run of loud-enough chunks has lasted. */
  runMs: number;
};

export const newEndpoint = (now: number, noise = 0.004): EndpointState => ({ startedAt: now, noise: Math.max(0.002, noise), speechMs: 0, lastSpeechAt: 0, heardSpeech: false, voice: 0, runMs: 0 });

/** Is this chunk speech? Clearly above the noise floor, and above an absolute floor so a silent room isn't "speech". */
export const isSpeech = (rms: number, noise: number) => rms > Math.max(0.012, noise * 3.2);

/** Track the room's noise level while nobody is talking: slow to rise, quick to fall. */
export function updateNoise(noise: number, rms: number): number {
  const k = rms < noise ? 0.2 : 0.02;
  return Math.min(0.08, Math.max(0.002, noise + (rms - noise) * k));
}

/** Is this chunk the student still talking (not the room, not someone else further away)? */
export function isStudent(st: EndpointState, rms: number, cfg: EndpointConfig = DEFAULT_ENDPOINT): boolean {
  if (!isSpeech(rms, st.noise)) return false;
  return st.voice === 0 || rms >= st.voice * cfg.voiceShare;
}

export type EndpointVerdict = 'listening' | 'done' | 'no-speech' | 'max';

/** Feed one chunk (its RMS and duration). Returns whether the turn is over. Mutates `st`. */
export function stepEndpoint(st: EndpointState, rms: number, chunkMs: number, now: number, cfg: EndpointConfig = DEFAULT_ENDPOINT): EndpointVerdict {
  if (isStudent(st, rms, cfg)) {
    st.runMs += chunkMs;
    st.speechMs += chunkMs;
    // Their level: a slow average of their speech, learned once there's enough of it to trust.
    st.voice = st.speechMs < cfg.minSpeechMs ? 0 : st.voice === 0 ? rms : st.voice + (rms - st.voice) * 0.08;
    // A burst shorter than minRunMs (a click) doesn't count as still talking, except at the very start of the turn.
    if (st.runMs >= cfg.minRunMs || !st.heardSpeech) st.lastSpeechAt = now;
    if (st.speechMs >= cfg.minSpeechMs) st.heardSpeech = true;
  } else {
    st.runMs = 0;
    // Keep learning the room, during the turn too (a fan that comes on mid-question), but never from loud chunks
    // that are probably the student's own quieter syllables.
    if (!st.heardSpeech || rms < Math.max(0.012, st.noise * 3.2)) st.noise = updateNoise(st.noise, rms);
  }
  if (now - st.startedAt >= cfg.maxMs) return st.heardSpeech ? 'max' : 'no-speech';
  if (!st.heardSpeech) return now - st.startedAt >= cfg.noSpeechMs ? 'no-speech' : 'listening';
  return now - st.lastSpeechAt >= cfg.silenceMs ? 'done' : 'listening';
}

/**
 * A turn that starts with audio already in hand: what they said while Classmate was still checking the last turn
 * ("Hey Classmate." … pause … the question, said while Whisper was busy). The held audio is run through the
 * endpointer as if it had been heard live, so a question that's already finished ends the turn at once instead of
 * waiting for speech that already happened (and giving up: the question used to be lost). With no speech in it, the
 * wait for the question starts now. Returns the endpoint and how many seconds of the recording come before its start.
 */
export function endpointFromHeld(held: { rms: number; ms: number }[], now: number, noise: number, cfg: EndpointConfig = DEFAULT_ENDPOINT): { ep: EndpointState; leadS: number } {
  const heldMs = held.reduce((n, c) => n + c.ms, 0);
  const ep = newEndpoint(now - heldMs, noise);
  let t = ep.startedAt;
  for (const c of held) {
    t += c.ms;
    stepEndpoint(ep, c.rms, c.ms, t, cfg);
  }
  if (ep.heardSpeech) return { ep, leadS: 0 };
  // Nothing (or only a click) yet: the clock for "they never started" runs from now, and the held audio is lead-in.
  return { ep: { ...newEndpoint(now, ep.noise), speechMs: ep.speechMs, voice: ep.voice }, leadS: heldMs / 1000 };
}

/** How much of the recording to send to Whisper: up to the last real speech plus a short tail (trailing room noise
 * is where Whisper invents words). Returns a sample count, or the full length when nothing's known. */
export function keepSamples(total: number, sampleRate: number, st: { startedAt: number; lastSpeechAt: number } | null, startOffsetS: number, tailMs = 350): number {
  if (!st || st.lastSpeechAt <= st.startedAt) return total;
  const keepS = startOffsetS + (st.lastSpeechAt - st.startedAt + tailMs) / 1000;
  return Math.min(total, Math.max(0, Math.ceil(keepS * sampleRate)));
}

export const rms = (buf: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return buf.length ? Math.sqrt(s / buf.length) : 0;
};

/** Join chunks and resample to 16 kHz mono (Whisper's input) with a simple averaging low-pass. */
export function to16k(chunks: Float32Array[], fromRate: number): Float32Array {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const all = new Float32Array(total);
  let o = 0;
  for (const c of chunks) all.set(c, (o += c.length) - c.length);
  if (fromRate === 16000) return all;
  const ratio = fromRate / 16000;
  const out = new Float32Array(Math.floor(total / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.min(total, Math.max(a + 1, Math.floor((i + 1) * ratio)));
    let s = 0;
    for (let j = a; j < b; j++) s += all[j];
    out[i] = s / (b - a);
  }
  return out;
}

/** Normalise quiet recordings (a laptop mic across the room) so Whisper hears them at a healthy level. */
export function normalise(pcm: Float32Array, target = 0.9): Float32Array {
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
  if (peak < 1e-4 || peak >= target) return pcm;
  const g = Math.min(12, target / peak);
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] * g;
  return out;
}

// Whisper "hears" these in silence or noise. Alone, they're never what a student said to Classmate.
const HALLUCINATIONS = /^(?:thank you\.?|thanks for watching!?|thank you for watching\.?|you|bye\.?|\.+|okay\.?|so\.?|please subscribe\.?|subtitles by .*|transcribed by .*)$/i;

/** Clean Whisper's text: drop non-speech markers ([BLANK_AUDIO], (music)), and known silence hallucinations. */
export function cleanTranscript(text: string): string {
  const t = text
    .replace(/\[[^\]]*\]|\([^)]*(?:music|silence|noise|applause|laugh|inaudible|blank)[^)]*\)|♪+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return HALLUCINATIONS.test(t) ? '' : t;
}
