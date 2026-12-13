// Copies the ONNX runtime's WebAssembly (used by Whisper in the ears page) into resources/ort, so the app ships it
// and never fetches code from a CDN at runtime. Runs before every dev/build (package.json "ort").
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// The runtime transformers.js was built against: its own nested copy if it has one, else the hoisted one.
const tf = join(root, 'node_modules', '@huggingface', 'transformers');
const candidates = [join(tf, 'node_modules', 'onnxruntime-web', 'dist'), join(root, 'node_modules', 'onnxruntime-web', 'dist')];
const dist = candidates.find((d) => existsSync(join(d, 'ort-wasm-simd-threaded.asyncify.wasm')));
if (!dist) throw new Error('onnxruntime-web not found. Run npm install.');
const out = join(root, 'resources', 'ort');
mkdirSync(out, { recursive: true });
for (const f of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) {
  copyFileSync(join(dist, f), join(out, f));
  console.log(`ort: ${f} (${(statSync(join(out, f)).size / 1e6).toFixed(1)} MB)`);
}
