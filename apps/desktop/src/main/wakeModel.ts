// The on-device speech model for "Hey Classmate" (Vosk small English, ~40 MB, Apache-2.0). Downloaded once on first
// use, then everything runs offline: no audio ever leaves the computer for the wake word.
import { app, net, protocol } from 'electron';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { isWhisperId, WHISPER_MODELS, whisperDir } from './voiceModel.ts';
import { VOSK } from '../shared/voicePins.ts';
import { modelsRoot, storeModelsOnly } from './modelsRoot.ts';
import { STORE_MODEL_MISSING } from '../shared/storeModels.ts';

export const MODEL_URL = VOSK.url;
// Pinned (shared/voicePins.ts): the file comes from a third party's GitHub Pages, so a swapped file must fail, not load.
const MODEL_SHA256 = VOSK.sha256;
const dir = () => modelsRoot();
export const modelFile = () => join(dir(), VOSK.file);
export const modelReady = () => existsSync(modelFile()) && statSync(modelFile()).size > 30_000_000;

let downloading: Promise<void> | null = null;
export function downloadModel(onProgress: (pct: number) => void): Promise<void> {
  if (modelReady()) return Promise.resolve();
  if (storeModelsOnly()) return Promise.reject(new Error(STORE_MODEL_MISSING));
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
  // Whisper on one WebAssembly thread took ~17 s for a 6 s sentence; with threads it needs SharedArrayBuffer, which
  // Chromium only hands to cross-origin-isolated pages unless this feature is on. Only the ears page uses threads.
  app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer');
  protocol.registerSchemesAsPrivileged([{ scheme: 'classmate-model', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
}
/**
 * classmate-model://vosk/…      the wake-word model (one .tar.gz)
 * classmate-model://whisper/…   Whisper's files (voiceModel.ts), only names on the pinned list
 * classmate-model://ort/…       the ONNX runtime's WebAssembly, shipped inside the app (resources/ort)
 * Anything else is a 404: this scheme can only ever hand out these files.
 */
export function serveModel() {
  protocol.handle('classmate-model', (req) => {
    const u = new URL(req.url);
    const path = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    if (u.host === 'vosk') return net.fetch(pathToFileURL(modelFile()).toString());
    if (u.host === 'whisper') {
      const slash = path.indexOf('/');
      const id = path.slice(0, slash);
      const rel = path.slice(slash + 1);
      if (slash > 0 && isWhisperId(id) && WHISPER_MODELS[id].files.some((f) => f.path === rel)) return net.fetch(pathToFileURL(join(whisperDir(id), rel)).toString());
    }
    if (u.host === 'ort' && /^ort-wasm-simd-threaded\.asyncify\.(?:mjs|wasm)$/.test(path)) {
      // Packaged, resources/** is unpacked next to the asar (package.json asarUnpack): read the real file there.
      const file = join(import.meta.dirname, '../../resources/ort', path).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
      return net.fetch(pathToFileURL(file).toString()).then((r) =>
        // Explicit types: .mjs must be JavaScript or the browser refuses to run it; .wasm must be application/wasm to compile.
        new Response(r.body, { status: r.status, headers: { 'content-type': path.endsWith('.mjs') ? 'text/javascript' : 'application/wasm' } }),
      );
    }
    return new Response('Not found', { status: 404 });
  });
}
