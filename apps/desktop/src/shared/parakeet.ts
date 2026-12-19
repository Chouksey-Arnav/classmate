// Classmate Voice: NVIDIA Parakeet TDT 0.6B (v2 English, v3 25 European languages) running on this computer.
// This file is the PURE part (unit-tested): which files to download and their pinned hashes, which model fits the
// student, the vocabulary, and the TDT greedy decoder. The ONNX runtime calls live in src/main/asr/parakeetRun.ts.
//
// Model files: the ONNX exports at istupakov/parakeet-tdt-0.6b-{v2,v3}-onnx (CC-BY-4.0, from NVIDIA's NeMo checkpoints),
// int8 encoder + decoder/joint, the NeMo 128-bin mel preprocessor, and the vocab. Pinned revision, SHA-256 per file.
// Re-pinned Dec 19, 2026: the earlier revisions (109a6cd… v2, 36f28a2… v3) are gone from the repos' history (both
// re-uploaded Dec 12-17) and every download 404'd. The revisions below (Feb 17, 2026) serve byte-identical files:
// same sizes, same SHA-256 (checked against Hugging Face's LFS oids and by hashing vocab.txt + nemo128.onnx).

export type ParakeetId = 'parakeet-v2' | 'parakeet-v3';
export type ParakeetFile = { path: string; size: number; sha256: string };
export type ParakeetModel = { id: ParakeetId; name: string; repo: string; revision: string; languages: string; files: ParakeetFile[] };

const PRE: ParakeetFile = { path: 'nemo128.onnx', size: 139764, sha256: 'a9fde1486ebfcc08f328d75ad4610c67835fea58c73ba57e3209a6f6cf019e9f' };
// No config.json: the app never reads it (parakeetRun.ts loads the three .onnx files and vocab.txt), and the 131-byte
// one pinned before no longer exists upstream. Installs that already have it keep it; nothing checks it.

export const PARAKEET_MODELS: Record<ParakeetId, ParakeetModel> = {
  'parakeet-v2': {
    id: 'parakeet-v2',
    name: 'Parakeet V2',
    repo: 'istupakov/parakeet-tdt-0.6b-v2-onnx',
    revision: 'adf8a747f5575a5305f17542fba5c695b2adea18',
    languages: 'English',
    files: [
      PRE,
      { path: 'vocab.txt', size: 9384, sha256: 'ec182b70dd42113aff6c5372c75cac58c952443eb22322f57bbd7f53977d497d' },
      { path: 'decoder_joint-model.int8.onnx', size: 8998286, sha256: 'a449f49acd68979d418651dd2dcb737cc0f1bf0225e009e29ee326354edbf7d3' },
      { path: 'encoder-model.int8.onnx', size: 652184014, sha256: '3e0581fda6ab843888b51e56d7ee78b6d5bc3237ec113af1f732d1d5286aa155' },
    ],
  },
  'parakeet-v3': {
    id: 'parakeet-v3',
    name: 'Parakeet V3',
    repo: 'istupakov/parakeet-tdt-0.6b-v3-onnx',
    revision: '96a516af41686ac16739edcdf3f3292d8cab5789',
    languages: 'English and 24 European languages',
    files: [
      PRE,
      { path: 'vocab.txt', size: 93939, sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d' },
      { path: 'decoder_joint-model.int8.onnx', size: 18202004, sha256: 'eea7483ee3d1a30375daedc8ed83e3960c91b098812127a0d99d1c8977667a70' },
      { path: 'encoder-model.int8.onnx', size: 652183999, sha256: '6139d2fa7e1b086097b277c7149725edbab89cc7c7ae64b23c741be4055aff09' },
    ],
  },
};

export const isParakeetId = (s: unknown): s is ParakeetId => s === 'parakeet-v2' || s === 'parakeet-v3';
export const parakeetMegabytes = (id: ParakeetId) => Math.round(PARAKEET_MODELS[id].files.reduce((n, f) => n + f.size, 0) / 1e6);

// The 25 languages of v3 (ISO 639-1). v2 is English only and a little more accurate on English.
const V3_LANGS = new Set(['bg', 'hr', 'cs', 'da', 'nl', 'en', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'ru', 'uk']);

/** "Yes, I want Classmate Voice" → which model to fetch. English-only computers get v2 (best English WER of the two);
 *  anyone whose system languages include another language v3 covers gets v3. */
export function pickParakeet(systemLanguages: string[]): ParakeetId {
  const langs = systemLanguages.map((l) => l.toLowerCase().split(/[-_]/)[0]).filter(Boolean);
  return langs.some((l) => l !== 'en' && V3_LANGS.has(l)) ? 'parakeet-v3' : 'parakeet-v2';
}

// ---------- vocabulary ----------
export type Vocab = { tokens: string[]; blank: number };

/** vocab.txt: one "<token> <id>" per line; the last id is the blank. */
export function parseVocab(text: string): Vocab {
  const tokens: string[] = [];
  let blank = -1;
  for (const line of text.split('\n')) {
    const m = /^(.*) (\d+)$/.exec(line.replace(/\r$/, ''));
    if (!m) continue;
    const id = Number(m[2]);
    tokens[id] = m[1];
    if (m[1] === '<blk>') blank = id;
  }
  if (blank < 0) blank = tokens.length; // NeMo puts the blank after the last token
  return { tokens, blank };
}

/** SentencePiece pieces → text ("▁" starts a word). Drops <unk> and other <…> control tokens. */
export function detokenize(ids: number[], v: Vocab): string {
  return ids
    .map((i) => v.tokens[i] ?? '')
    .filter((t) => !/^<.*>$/.test(t))
    .join('')
    .replace(/▁/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,!?;:%)])/g, '$1')
    .trim();
}

// ---------- TDT greedy decoding ----------
/** Token-and-Duration Transducer: each step the joint network predicts a token AND how many encoder frames to skip. */
export const TDT_DURATIONS = [0, 1, 2, 3, 4];
export const MAX_TOKENS_PER_FRAME = 10;

export type Step<S> = (frame: number, lastToken: number, state: S) => Promise<{ logits: Float32Array | number[]; state: S }>;

const argmax = (a: ArrayLike<number>, from: number, to: number) => {
  let best = from;
  for (let i = from + 1; i < to; i++) if (a[i] > a[best]) best = i;
  return best - from;
};

/** Greedy TDT over `frames` encoder frames. `step` runs the decoder + joint for one frame and returns logits laid out
 *  as [vocab (blank included) …, durations …]. The decoder state only advances on a real token. */
export async function tdtGreedy<S>(frames: number, vocabSize: number, blank: number, init: S, step: Step<S>): Promise<number[]> {
  const out: number[] = [];
  let state = init;
  let t = 0;
  let emitted = 0;
  let guard = 0;
  while (t < frames) {
    if (++guard > frames * (MAX_TOKENS_PER_FRAME + 1) + 16) break; // never loop forever on a broken model
    const r = await step(t, out.length ? out[out.length - 1] : blank, state);
    const token = argmax(r.logits, 0, vocabSize);
    const skip = r.logits.length > vocabSize ? TDT_DURATIONS[argmax(r.logits, vocabSize, r.logits.length)] ?? 1 : 0;
    if (token !== blank) {
      state = r.state;
      out.push(token);
      emitted++;
    }
    if (skip > 0) {
      t += skip;
      emitted = 0;
    } else if (token === blank || emitted >= MAX_TOKENS_PER_FRAME) {
      t += 1;
      emitted = 0;
    }
  }
  return out;
}
