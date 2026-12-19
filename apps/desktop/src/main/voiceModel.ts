// Whisper for accurate speech-to-text on this computer. Downloaded once from Hugging Face at a pinned revision, every
// file checked against its SHA-256, so a swapped file fails instead of loading. Served to the ears page from disk over
// classmate-model://whisper/<model id>/… (see serveModel in wakeModel.ts).
//
// Two models, best first:
//  - whisper-small.en (int8, ~249 MB): the default since Dec 2026. On a noisy test set (fast speech, room noise,
//    another person talking: scripts in docs/VOICE.md) it got 6.5% of words wrong vs 11.7% for base.en.
//  - whisper-base.en (int8, ~77 MB): what earlier versions downloaded. Still used until small.en is on disk, so an
//    update never leaves a student without hearing while the bigger model downloads in the background.
import { net } from 'electron';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isParakeetId, PARAKEET_MODELS, type ParakeetId } from '../shared/parakeet.ts';

import { WHISPER_MODELS, type WhisperId } from '../shared/voicePins.ts';
import { STORE_MODEL_MISSING, STORE_PARAKEET } from '../shared/storeModels.ts';
import { modelsRoot, storeModelsOnly } from './modelsRoot.ts';
export { WHISPER_MODELS, type WhisperId };

/** What "Accurate hearing" downloads. */
export const BEST_WHISPER: WhisperId = 'whisper-small.en';

export const isWhisperId = (s: string): s is WhisperId => s in WHISPER_MODELS;
export const whisperDir = (id: WhisperId) => join(modelsRoot(), id);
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
  if (storeModelsOnly()) return Promise.reject(new Error(STORE_MODEL_MISSING)); // App Store copy: built in, never downloaded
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

export const parakeetDir = (id: ParakeetId) => join(modelsRoot(), id);
export const parakeetReady = (id: ParakeetId) => PARAKEET_MODELS[id].files.every((f) => existsSync(join(parakeetDir(id), f.path)) && statSync(join(parakeetDir(id), f.path)).size === f.size);
export { isParakeetId };

const pkDownloads = new Map<ParakeetId, { pct: number; p: Promise<void> }>();
/** Percent done for a model downloading now, or null. */
export const parakeetProgress = (id: ParakeetId) => pkDownloads.get(id)?.pct ?? null;

export function downloadParakeet(id: ParakeetId, onProgress: (pct: number) => void = () => {}): Promise<void> {
  if (parakeetReady(id)) return Promise.resolve();
  // App Store copy: only the built-in model (Parakeet V2), never a download.
  if (storeModelsOnly()) return Promise.reject(new Error(id === STORE_PARAKEET ? STORE_MODEL_MISSING : 'The App Store version of Classmate Voice understands English only.'));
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
