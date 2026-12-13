// Accurate speech-to-text on this computer: OpenAI's Whisper (base.en, int8, ~77 MB) running in WebAssembly through
// transformers.js. Used for what the student SAYS to Classmate; the tiny Vosk model only listens for "Hey Classmate".
// Nothing leaves the computer: the model files are downloaded once by the main process (src/main/voiceModel.ts),
// checked against pinned SHA-256s, and served from disk over classmate-model://whisper/. The ONNX runtime's own
// WebAssembly ships inside the app (resources/ort, copied by scripts/copy-ort.mjs) and is served from classmate-model://ort/.
// Runs only in the ears page, the one page whose security policy allows WebAssembly compilation.
import { cleanTranscript, normalise } from '../../shared/vad.ts';

type Asr = (audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;
let loading: Promise<Asr> | null = null;

export const WHISPER_ID = 'whisper-base.en';

async function load(): Promise<Asr> {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowRemoteModels = false; // never reach out to the internet from here: files come from disk only
  env.allowLocalModels = true;
  env.localModelPath = 'classmate-model://whisper/';
  env.useBrowserCache = false;
  const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown; numThreads?: number; proxy?: boolean } };
  if (onnx.wasm) {
    onnx.wasm.wasmPaths = { mjs: 'classmate-model://ort/ort-wasm-simd-threaded.asyncify.mjs', wasm: 'classmate-model://ort/ort-wasm-simd-threaded.asyncify.wasm' };
    // Pages without cross-origin isolation can't share memory between threads: one thread, stated up front.
    if (!self.crossOriginIsolated) onnx.wasm.numThreads = 1;
  }
  const asr = await pipeline('automatic-speech-recognition', WHISPER_ID, { dtype: 'q8', device: 'wasm' });
  return asr as unknown as Asr;
}

/** Load the model now (in the background) so the first question isn't slower than the rest. */
export function warmUp(): Promise<void> {
  loading ??= load().catch((e) => {
    loading = null;
    throw e;
  });
  return loading.then(() => undefined);
}

/** 16 kHz mono PCM in, cleaned text out ('' when it was silence or noise). */
export async function transcribe(pcm16k: Float32Array): Promise<string> {
  if (pcm16k.length < 16000 * 0.3) return '';
  await warmUp();
  const asr = await loading!;
  const out = await asr(normalise(pcm16k), { chunk_length_s: 30, stride_length_s: 5 });
  const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text;
  return cleanTranscript(text);
}
