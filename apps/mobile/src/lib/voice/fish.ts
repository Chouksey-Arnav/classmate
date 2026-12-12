// Fish Audio text-to-speech, with the student's own free key. Constants and the voice-ID parser come from Roamies'
// sidecar/fish.mjs; the transport is different on purpose. Roamies streams raw PCM over Fish's live WebSocket and
// plays it through Web Audio. React Native has no PCM player without a custom native module, so here each sentence
// is one REST request (POST /v1/tts → MP3), fired the moment the sentence is ready and played in order. The first
// sentence is short (speakable.ts cuts it early), so the voice starts about as fast.
//
// Checked against docs.fish.audio, Dec 2026:
// - `model: s3-pro-free` is the $0 developer tier (fair use). `s3-pro` bills API credit and returns 402 without it.
//   An unknown model name silently falls back to the billed `s3-pro`, so only names from FISH_MODELS are ever sent.
// - Pay-as-you-go allows 5 concurrent requests; over that is a 429 with no Retry-After.
// - Terms: 13+, and under-18s need a parent's or guardian's permission (fish.audio/terms).
// PURE MODULE apart from fetch, which is injectable (unit-tested).

export const FISH_API = 'https://api.fish.audio';
/** Where a student makes a key. Free: no card needed for the s3-pro-free model. */
export const FISH_KEYS_URL = 'https://fish.audio/app/api-keys/';
/** Their voice library: any voice's page link (or its 32-character ID) can be pasted into Voice settings. */
export const FISH_VOICES_URL = 'https://fish.audio/';

// Only the free model is offered. The billed `s3-pro` was removed before launch: most users are minors, and a
// setting that spends money bought outside the app is both a liability and an App Review 3.1 question.
export type FishModel = 's3-pro-free';
export const FISH_MODELS: { id: FishModel; name: string; note: string }[] = [{ id: 's3-pro-free', name: 'Free', note: 'No credit needed. Fair-use limits.' }];
export const DEFAULT_FISH_MODEL: FishModel = 's3-pro-free';
export const isFishModel = (v: unknown): v is FishModel => FISH_MODELS.some((m) => m.id === v);

/** Classmate's default voice (Roamies' own warm voice). Any fish.audio voice can replace it in Voice settings. */
export const DEFAULT_FISH_VOICE = '2680da81de8348a68e1f4dbaa79272f1';
/** At most this many sentences are being made at once (Fish allows 5; leave room for a retry). */
export const FISH_PARALLEL = 3;

/** A voice the student picked on fish.audio: its 32-character ID, or a fish.audio link with one in it. null if neither. */
export function fishVoiceId(s: string): string | null {
  const t = String(s ?? '').trim();
  if (/^[0-9a-f]{32}$/i.test(t)) return t.toLowerCase();
  const m = /^https:\/\/(?:www\.)?fish\.audio\/(?:[a-z-]+\/)*([0-9a-f]{32})(?:[/?#]|$)/i.exec(t);
  return m ? m[1].toLowerCase() : null;
}

/** A Fish key pulled out of pasted text (their keys are long tokens, newer ones start with sk-fish-). */
export function findFishKey(s: string): string | null {
  const t = String(s ?? '').trim();
  const m = /\bsk-fish-[A-Za-z0-9_-]{16,}/.exec(t) ?? /^[A-Za-z0-9_-]{24,}$/.exec(t);
  return m ? m[0] : null;
}

export type FishFailure = 'key' | 'credit' | 'busy' | 'network' | 'other';
export class FishError extends Error {
  /** key: bad key (stop using Fish). credit: no credit for a paid model. busy: retry later. network: offline. */
  reason: FishFailure;
  constructor(message: string, reason: FishFailure) {
    super(message);
    this.reason = reason;
  }
}

type FetchLike = (url: string, init?: any) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer>; json(): Promise<any> }>;

export function fishErrorFor(status: number): FishError {
  if (status === 401 || status === 403) return new FishError('Fish Audio rejected the key. Check it in Voice settings.', 'key');
  if (status === 402) return new FishError('Fish Audio’s free voice is over its limit for now.', 'credit');
  if (status === 429) return new FishError('Fish Audio is busy. Trying again.', 'busy');
  return new FishError(`Fish Audio error (${status}).`, 'other');
}

/** The request body for one sentence. Prosody/latency match Roamies' tuned startRequest(). */
export const ttsBody = (text: string, voice: string) => ({
  text,
  reference_id: voice,
  format: 'mp3',
  mp3_bitrate: 64, // speech, on a phone speaker: 64 kbps is half the bytes of the default and sounds the same
  latency: 'balanced',
  temperature: 0.7,
  top_p: 0.7,
  normalize: true,
  prosody: { speed: 1, volume: 0, normalize_loudness: false },
});

/** One sentence as MP3 bytes. Retries a 429 twice with backoff. Throws FishError. */
export async function fishSpeech(
  text: string,
  opts: { key: string; voice?: string; model?: FishModel; signal?: AbortSignal; fetchImpl?: FetchLike; backoffMs?: number },
): Promise<ArrayBuffer> {
  const f = opts.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
  const model = isFishModel(opts.model) ? opts.model : DEFAULT_FISH_MODEL;
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await f(`${FISH_API}/v1/tts`, {
        method: 'POST',
        signal: opts.signal,
        headers: { authorization: `Bearer ${opts.key}`, 'content-type': 'application/json', model },
        body: JSON.stringify(ttsBody(text, opts.voice || DEFAULT_FISH_VOICE)),
      });
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      throw new FishError('Can’t reach Fish Audio.', 'network');
    }
    if (res.ok) return res.arrayBuffer();
    const err = fishErrorFor(res.status);
    if (err.reason !== 'busy' || attempt >= 2) throw err;
    await new Promise((r) => setTimeout(r, (opts.backoffMs ?? 400) * 2 ** attempt));
  }
}

/** Is the key real? GET /apikey/self costs nothing. Never throws. */
export async function validateFishKey(key: string, fetchImpl?: FetchLike): Promise<{ ok: true } | { ok: false; reason: string }> {
  const k = key.trim();
  if (k.length < 20) return { ok: false, reason: 'That’s too short to be a Fish Audio key. Copy the whole key.' };
  const f = fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
  try {
    const res = await f(`${FISH_API}/apikey/self`, { headers: { authorization: `Bearer ${k}` } });
    if (res.ok) return { ok: true };
    if (res.status === 401 || res.status === 403) return { ok: false, reason: 'Fish Audio didn’t accept that key. Copy it again from fish.audio.' };
    return { ok: false, reason: `Fish Audio couldn’t check the key right now (${res.status}). Try again.` };
  } catch {
    return { ok: false, reason: 'Couldn’t reach Fish Audio. Are you online?' };
  }
}
