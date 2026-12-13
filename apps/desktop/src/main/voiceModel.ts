// Whisper (base.en, int8) for accurate speech-to-text on this computer. ~77 MB, downloaded once from Hugging Face at
// a pinned revision, every file checked against its SHA-256, so a swapped file fails instead of loading.
// Served to the ears page from disk over classmate-model://whisper/ (see serveModels in wakeModel.ts).
import { app, net } from 'electron';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const WHISPER_ID = 'whisper-base.en';
const REPO = 'onnx-community/whisper-base.en';
const REVISION = '51eefc0af78b103839eda9e7e4f4186acc6517fe';
export const WHISPER_FILES: { path: string; size: number; sha256: string }[] = [
  { path: 'config.json', size: 2197, sha256: 'c8a0de5ed8a083565a4319db29d0c210fda35b4d6076c2d711cae53ae00f3cb1' },
  { path: 'generation_config.json', size: 1556, sha256: '3479b1f44a07e41db799e22599222fee5816738036def94a39841cb9cdbb4120' },
  { path: 'preprocessor_config.json', size: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
  { path: 'tokenizer.json', size: 2405679, sha256: '5eb60cec1e77aeeb6869a2bb5a8e01a84c3fe5d072d75369343021fe6f5310d0' },
  { path: 'tokenizer_config.json', size: 282662, sha256: '93879c3dccdd4b976f709acd85b44778873f30c275e67026f30ca1e4c975230c' },
  { path: 'onnx/encoder_model_quantized.onnx', size: 23201320, sha256: '6e8001198c490bbae018c0044f630c2915efb826bad957006ce36152d0ab2a10' },
  { path: 'onnx/decoder_model_merged_quantized.onnx', size: 53692803, sha256: 'dd4761a3f7add26afda3512abff4706920404c2517e85a9f2ff090b0c0987909' },
];
const TOTAL = WHISPER_FILES.reduce((n, f) => n + f.size, 0);

export const whisperDir = () => join(app.getPath('userData'), 'models', WHISPER_ID);
export const whisperReady = () => WHISPER_FILES.every((f) => existsSync(join(whisperDir(), f.path)) && statSync(join(whisperDir(), f.path)).size === f.size);

let downloading: Promise<void> | null = null;
export function downloadWhisper(onProgress: (pct: number) => void): Promise<void> {
  if (whisperReady()) return Promise.resolve();
  if (downloading) return downloading;
  downloading = (async () => {
    let done = 0;
    for (const f of WHISPER_FILES) {
      const dest = join(whisperDir(), f.path);
      if (existsSync(dest) && statSync(dest).size === f.size) {
        done += f.size;
        continue;
      }
      mkdirSync(dirname(dest), { recursive: true });
      const res = await net.fetch(`https://huggingface.co/${REPO}/resolve/${REVISION}/${f.path}`);
      if (!res.ok || !res.body) throw new Error(`Couldn’t download the voice model (${res.status}). Check your connection and try again.`);
      const hash = createHash('sha256');
      const tmp = `${dest}.part`;
      const src = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream);
      src.on('data', (c: Buffer) => {
        done += c.length;
        hash.update(c);
        onProgress(Math.min(99, Math.round((done / TOTAL) * 100)));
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
