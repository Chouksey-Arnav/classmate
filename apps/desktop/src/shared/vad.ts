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
};

export const DEFAULT_ENDPOINT: EndpointConfig = { silenceMs: 1400, noSpeechMs: 6500, maxMs: 30_000, minSpeechMs: 350 };

export type EndpointState = {
  startedAt: number;
  /** Room noise level (RMS), learned while waiting; speech must be clearly above it. */
  noise: number;
  speechMs: number;
  lastSpeechAt: number;
  heardSpeech: boolean;
};

export const newEndpoint = (now: number, noise = 0.004): EndpointState => ({ startedAt: now, noise: Math.max(0.002, noise), speechMs: 0, lastSpeechAt: 0, heardSpeech: false });

/** Is this chunk speech? Clearly above the noise floor, and above an absolute floor so a silent room isn't "speech". */
export const isSpeech = (rms: number, noise: number) => rms > Math.max(0.012, noise * 3.2);

/** Track the room's noise level while nobody is talking: slow to rise, quick to fall. */
export function updateNoise(noise: number, rms: number): number {
  const k = rms < noise ? 0.2 : 0.02;
  return Math.min(0.08, Math.max(0.002, noise + (rms - noise) * k));
}

export type EndpointVerdict = 'listening' | 'done' | 'no-speech' | 'max';

/** Feed one chunk (its RMS and duration). Returns whether the turn is over. Mutates `st`. */
export function stepEndpoint(st: EndpointState, rms: number, chunkMs: number, now: number, cfg: EndpointConfig = DEFAULT_ENDPOINT): EndpointVerdict {
  if (isSpeech(rms, st.noise)) {
    st.speechMs += chunkMs;
    st.lastSpeechAt = now;
    if (st.speechMs >= cfg.minSpeechMs) st.heardSpeech = true;
  } else if (!st.heardSpeech) {
    st.noise = updateNoise(st.noise, rms);
  }
  if (now - st.startedAt >= cfg.maxMs) return st.heardSpeech ? 'max' : 'no-speech';
  if (!st.heardSpeech) return now - st.startedAt >= cfg.noSpeechMs ? 'no-speech' : 'listening';
  return now - st.lastSpeechAt >= cfg.silenceMs ? 'done' : 'listening';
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
