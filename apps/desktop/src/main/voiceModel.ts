// Whisper for accurate speech-to-text on this computer. Downloaded once from Hugging Face at a pinned revision, every
// file checked against its SHA-256, so a swapped file fails instead of loading. Served to the ears page from disk over
// classmate-model://whisper/<model id>/… (see serveModel in wakeModel.ts).
//
// Two models, best first:
//  - whisper-small.en (int8, ~249 MB): the default since Dec 2026. On a noisy test set (fast speech, room noise,
//    another person talking: scripts in docs/VOICE.md) it got 6.5% of words wrong vs 11.7% for base.en.
//  - whisper-base.en (int8, ~77 MB): what earlier versions downloaded. Still used until small.en is on disk, so an
//    update never leaves a student without hearing while the bigger model downloads in the background.
import { app, net } from 'electron';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isParakeetId, PARAKEET_MODELS, type ParakeetId } from '../shared/parakeet.ts';

export type WhisperId = 'whisper-small.en' | 'whisper-base.en';
type ModelFiles = { repo: string; revision: string; files: { path: string; size: number; sha256: string }[] };

const JSONS_BASE = [
  { path: 'preprocessor_config.json', size: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
  { path: 'tokenizer.json', size: 2405679, sha256: '5eb60cec1e77aeeb6869a2bb5a8e01a84c3fe5d072d75369343021fe6f5310d0' },
  { path: 'tokenizer_config.json', size: 282662, sha256: '93879c3dccdd4b976f709acd85b44778873f30c275e67026f30ca1e4c975230c' },
];

export const WHISPER_MODELS: Record<WhisperId, ModelFiles> = {
  'whisper-small.en': {
    repo: 'onnx-community/whisper-small.en',
    revision: '482fb8ba081b6e906f92efe103622316b2a0cc69',
    files: [
      { path: 'config.json', size: 2203, sha256: '8825c4174cb86f94d9fa67614942f8aa17bfbbdf2fae5426d4adfd0bc5893c43' },
      { path: 'generation_config.json', size: 1956, sha256: '5490747ca976d6b3765280a0697d66489020c2afa6e754244d9cd093e1639331' },
      ...JSONS_BASE,
      { path: 'onnx/encoder_model_quantized.onnx', size: 92326170, sha256: 'dae677b93ca77f911d858238e277026fa8f95a94cb899ea443ec78ee62726edf' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', size: 156750076, sha256: '29132c41903c252d0f2b9e59ee1e7d75f7d0b64d37f3e36d1ecc4a1a1af62953' },
    ],
  },
  'whisper-base.en': {
    repo: 'onnx-community/whisper-base.en',
    revision: '51eefc0af78b103839eda9e7e4f4186acc6517fe',
    files: [
      { path: 'config.json', size: 2197, sha256: 'c8a0de5ed8a083565a4319db29d0c210fda35b4d6076c2d711cae53ae00f3cb1' },
      { path: 'generation_config.json', size: 1556, sha256: '3479b1f44a07e41db799e22599222fee5816738036def94a39841cb9cdbb4120' },
      ...JSONS_BASE,
      { path: 'onnx/encoder_model_quantized.onnx', size: 23201320, sha256: '6e8001198c490bbae018c0044f630c2915efb826bad957006ce36152d0ab2a10' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', size: 53692803, sha256: 'dd4761a3f7add26afda3512abff4706920404c2517e85a9f2ff090b0c0987909' },
    ],
  },
};
/** What "Accurate hearing" downloads. */
export const BEST_WHISPER: WhisperId = 'whisper-small.en';

export const isWhisperId = (s: string): s is WhisperId => s in WHISPER_MODELS;
export const whisperDir = (id: WhisperId) => join(app.getPath('userData'), 'models', id);
export const modelReady = (id: WhisperId) => WHISPER_MODELS[id].files.every((f) => existsSync(join(whisperDir(id), f.path)) && statSync(join(whisperDir(id), f.path)).size === f.size);
/** The best Whisper on disk, or null. */
export const whisperOnDisk = (): WhisperId | null => (modelReady('whisper-small.en') ? 'whisper-small.en' : modelReady('whisper-base.en') ? 'whisper-base.en' : null);
export const whisperReady = () => whisperOnDisk() !== null;
/** A usable model is here, but not the best one (an update should fetch small.en in the background). */
export const whisperUpgradeAvailable = () => whisperOnDisk() === 'whisper-base.en';
export const megabytes = (id: WhisperId) => Math.round(WHISPER_MODELS[id].files.reduce((n, f) => n + f.size, 0) / 1e6);

let downloading: Promise<void> | null = null;
export function downloadWhisper(onProgress: (pct: number) => void, id: WhisperId = BEST_WHISPER): Promise<void> {
  if (modelReady(id)) return Promise.resolve();
  if (downloading) return downloading;
  const m = WHISPER_MODELS[id];
  const total = m.files.reduce((n, f) => n + f.size, 0);
  downloading = (async () => {
    let done = 0;
    for (const f of m.files) {
      const dest = join(whisperDir(id), f.path);
      if (existsSync(dest) && statSync(dest).size === f.size) {
        done += f.size;
        continue;
      }
      mkdirSync(dirname(dest), { recursive: true });
      const res = await net.fetch(`https://huggingface.co/${m.repo}/resolve/${m.revision}/${f.path}`);
      if (!res.ok || !res.body) throw new Error(`Couldn’t download the voice model (${res.status}). Check your connection and try again.`);
      const hash = createHash('sha256');
      const tmp = `${dest}.part`;
      const src = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream);
      src.on('data', (c: Buffer) => {
        done += c.length;
        hash.update(c);
        onProgress(Math.min(99, Math.round((done / total) * 100)));
      });
      await pipeline(src, createWriteStream(tmp));
      if (hash.digest('hex') !== f.sha256) {
        unlinkSync(tmp);
        throw new Error('A voice model file didn’t match the expected file, so Classmate threw it away. Try again later.');
      }
      renameSync(tmp, dest);
    }
    onProgress(100);
  })().finally(() => (downloading = null));
  return downloading;
}

// ---------- Classmate Voice (Parakeet V2 / V3) ----------
// Same rules as Whisper: pinned revision, every file checked against its SHA-256, kept in userData/models/<id>.
// A download resumes per file (finished files are skipped), and one model downloads at a time.

export const parakeetDir = (id: ParakeetId) => join(app.getPath('userData'), 'models', id);
export const parakeetReady = (id: ParakeetId) => PARAKEET_MODELS[id].files.every((f) => existsSync(join(parakeetDir(id), f.path)) && statSync(join(parakeetDir(id), f.path)).size === f.size);
export { isParakeetId };

const pkDownloads = new Map<ParakeetId, { pct: number; p: Promise<void> }>();
/** Percent done for a model downloading now, or null. */
export const parakeetProgress = (id: ParakeetId) => pkDownloads.get(id)?.pct ?? null;

export function downloadParakeet(id: ParakeetId, onProgress: (pct: number) => void = () => {}): Promise<void> {
  if (parakeetReady(id)) return Promise.resolve();
  const running = pkDownloads.get(id);
  if (running) return running.p;
  const m = PARAKEET_MODELS[id];
  const total = m.files.reduce((n, f) => n + f.size, 0);
  const entry = { pct: 0, p: Promise.resolve() };
  entry.p = (async () => {
    let done = 0;
    const tick = () => {
      entry.pct = Math.min(99, Math.round((done / total) * 100));
      onProgress(entry.pct);
    };
    for (const f of m.files) {
      const dest = join(parakeetDir(id), f.path);
      if (existsSync(dest) && statSync(dest).size === f.size) {
        done += f.size;
        continue;
      }
      mkdirSync(dirname(dest), { recursive: true });
      const res = await net.fetch(`https://huggingface.co/${m.repo}/resolve/${m.revision}/${f.path}`);
      if (!res.ok || !res.body) throw new Error(`Couldn’t download Classmate Voice (${res.status}). Check your connection and try again.`);
      const hash = createHash('sha256');
      const tmp = `${dest}.part`;
      const src = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream);
      let last = 0;
      src.on('data', (c: Buffer) => {
        done += c.length;
        hash.update(c);
        if (Date.now() - last > 250) (tick(), (last = Date.now()));
      });
      await pipeline(src, createWriteStream(tmp));
      if (hash.digest('hex') !== f.sha256) {
        unlinkSync(tmp);
        throw new Error('A Classmate Voice file didn’t match the expected file, so Classmate threw it away. Try again later.');
      }
      renameSync(tmp, dest);
    }
    entry.pct = 100;
    onProgress(100);
  })().finally(() => pkDownloads.delete(id));
  pkDownloads.set(id, entry);
  return entry.p;
}
