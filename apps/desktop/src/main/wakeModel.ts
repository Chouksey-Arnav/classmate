// The on-device speech model for "Hey Classmate" (Vosk small English, ~40 MB, Apache-2.0). Downloaded once on first
// use, then everything runs offline: no audio ever leaves the computer for the wake word.
import { app, net, protocol } from 'electron';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';

export const MODEL_URL = 'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz';
// Pinned: the file comes from a third party's GitHub Pages, so a swapped file must fail, not load.
const MODEL_SHA256 = 'f0b24bb92a48ca575b6a96500d6b543f0f079c573dfe85bbe16001fc0404e1d8';
const dir = () => join(app.getPath('userData'), 'models');
export const modelFile = () => join(dir(), 'vosk-model-small-en-us-0.15.tar.gz');
export const modelReady = () => existsSync(modelFile()) && statSync(modelFile()).size > 30_000_000;

let downloading: Promise<void> | null = null;
export function downloadModel(onProgress: (pct: number) => void): Promise<void> {
  if (modelReady()) return Promise.resolve();
  if (downloading) return downloading;
  downloading = (async () => {
    mkdirSync(dir(), { recursive: true });
    const res = await net.fetch(MODEL_URL);
    if (!res.ok || !res.body) throw new Error(`Couldn’t download the voice model (${res.status}).`);
    const total = Number(res.headers.get('content-length') ?? 41_000_000);
    let got = 0;
    const hash = createHash('sha256');
    const tmp = `${modelFile()}.part`;
    const src = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream);
    src.on('data', (c: Buffer) => {
      got += c.length;
      hash.update(c);
      onProgress(Math.min(99, Math.round((got / total) * 100)));
    });
    await pipeline(src, createWriteStream(tmp));
    if (hash.digest('hex') !== MODEL_SHA256) {
      unlinkSync(tmp);
      throw new Error('The voice model download didn’t match the expected file, so Classmate threw it away. Try again later.');
    }
    renameSync(tmp, modelFile());
    onProgress(100);
  })().finally(() => (downloading = null));
  return downloading;
}

/** classmate-model://vosk serves the model to the renderer's speech worker. Must be registered before app ready. */
export function registerModelScheme() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'classmate-model', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
}
export function serveModel() {
  protocol.handle('classmate-model', () => net.fetch(pathToFileURL(modelFile()).toString()));
}
