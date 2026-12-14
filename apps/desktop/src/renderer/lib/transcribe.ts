// Accurate speech-to-text on this computer: OpenAI's Whisper (small.en int8 ~249 MB, or the older base.en ~77 MB if
// that's what's on disk) running in WebAssembly through
// transformers.js. Used for what the student SAYS to Classmate; the tiny Vosk model only listens for "Hey Classmate".
// Nothing leaves the computer: the model files are downloaded once by the main process (src/main/voiceModel.ts),
// checked against pinned SHA-256s, and served from disk over classmate-model://whisper/. The ONNX runtime's own
// WebAssembly ships inside the app (resources/ort, copied by scripts/copy-ort.mjs) and is served from classmate-model://ort/.
// Runs only in the ears page, the one page whose security policy allows WebAssembly compilation.
import { cleanTranscript, normalise } from '../../shared/vad.ts';

type Asr = (audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;
let loading: Promise<Asr> | null = null;
const bridge = () => (window as unknown as { classmate: { invoke: <T = unknown>(c: string, p?: unknown) => Promise<T> } }).classmate;
let loadedId = '';

/** Which model to load: the main process says which one is on disk and checked (voice:status `model`), and whether
 *  it can run it on the native ONNX runtime (main/asr: ~5x faster). Native errors fall back to WebAssembly here. */
let wantedId = 'whisper-small.en';
let native = false;
export function useModel(id: string | null | undefined, nativeOk = false): void {
  native = nativeOk;
  if (!id || id === wantedId) return;
  wantedId = id;
  if (loadedId && loadedId !== id) loading = null; // next transcribe loads the new one
}

async function load(): Promise<Asr> {
  const id = wantedId;
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowRemoteModels = false; // never reach out to the internet from here: files come from disk only
  env.allowLocalModels = true;
  env.localModelPath = 'classmate-model://whisper/';
  env.useBrowserCache = false;
  const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown; numThreads?: number; proxy?: boolean } };
  if (onnx.wasm) {
    onnx.wasm.wasmPaths = { mjs: 'classmate-model://ort/ort-wasm-simd-threaded.asyncify.mjs', wasm: 'classmate-model://ort/ort-wasm-simd-threaded.asyncify.wasm' };
    // Threads need SharedArrayBuffer (switched on for this app in main/wakeModel.ts). Half the cores, at most 4:
    // the rest stay free for the UI and the student's other apps. Without it, one thread (much slower, still works).
    onnx.wasm.numThreads = typeof SharedArrayBuffer === 'undefined' ? 1 : Math.max(1, Math.min(4, Math.ceil((navigator.hardwareConcurrency || 2) / 2)));
  }
  const asr = await pipeline('automatic-speech-recognition', id, { dtype: 'q8', device: 'wasm' });
  loadedId = id;
  return asr as unknown as Asr;
}

/** Load the model now (in the background) so the first question isn't slower than the rest. */
export function warmUp(): Promise<void> {
  if (wantedId.startsWith('parakeet') && !native) return Promise.reject(new Error('Classmate Voice runs on the native runtime only.'));
  if (native) return bridge().invoke('voice:warm', wantedId).then(() => undefined);
  loading ??= load().catch((e) => {
    loading = null;
    throw e;
  });
  return loading.then(() => undefined);
}

/** 16 kHz mono PCM in, cleaned text out ('' when it was silence or noise). */
export async function transcribe(pcm16k: Float32Array): Promise<string> {
  if (pcm16k.length < 16000 * 0.3) return '';
  if (native) {
    try {
      return await bridge().invoke<string>('voice:transcribe', { pcm: pcm16k, model: wantedId });
    } catch (e) {
      if (wantedId.startsWith('parakeet')) throw e; // Parakeet has no WebAssembly path; the caller falls back to Vosk text
      native = false; // the native runtime failed on this computer: WebAssembly from now on
    }
  }
  await warmUp();
  const asr = await loading!;
  const out = await asr(normalise(pcm16k), { chunk_length_s: 30, stride_length_s: 5 });
  const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text;
  return cleanTranscript(text);
}
