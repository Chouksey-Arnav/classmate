// After electron-vite builds: Vite also emits a 27 MB copy of the ONNX runtime's wasm into out/renderer/assets because
// transformers.js references it. The app never loads that copy: transcribe.ts points the runtime at
// classmate-model://ort/ (resources/ort, shipped unpacked). Delete it so the DMG doesn't carry it twice.
import { readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const assets = join(dirname(fileURLToPath(import.meta.url)), '..', 'out', 'renderer', 'assets');
for (const f of readdirSync(assets)) {
  if (/^ort-wasm.*\.wasm$/.test(f)) {
    rmSync(join(assets, f));
    console.log(`prune: removed duplicate ${f}`);
  }
}
