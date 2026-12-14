// Whisper on the native ONNX runtime (onnxruntime-node), in its own Electron utility process so a 1-2 s inference
// never stalls the main process. ~5x faster than the WebAssembly path in the ears page (measured: 2 s vs 10.5 s for a
// 6 s sentence). Started by src/main/asr/native.ts; models come from userData (voiceModel.ts), never the network.
// Also runs Classmate Voice (Parakeet, model ids "parakeet-v2"/"parakeet-v3": see parakeetRun.ts).
import { join } from 'node:path';
import { isParakeetId } from '../../shared/parakeet.ts';
import { cleanTranscript, normalise } from '../../shared/vad.ts';
import { loadParakeet, type Parakeet } from './parakeetRun.ts';

type Asr = (audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;
type Msg = { type: 'warm'; model: string } | { type: 'transcribe'; id: number; model: string; pcm: Float32Array };

const port = process.parentPort;
const modelsDir = process.argv[2] ?? '';
let loading: Promise<Asr> | null = null;
let loadedId = '';

let pk: { id: string; p: Promise<Parakeet> } | null = null;
function parakeet(model: string): Promise<Parakeet> {
  if (pk?.id === model) return pk.p;
  const p = import('onnxruntime-node').then((ort) => loadParakeet(((ort as unknown as { default?: typeof ort }).default ?? ort) as typeof ort, join(modelsDir, model)));
  pk = { id: model, p };
  p.catch(() => pk?.p === p && (pk = null));
  return p;
}

async function load(model: string): Promise<Asr> {
  if (isParakeetId(model)) {
    const p = await parakeet(model);
    return async (audio) => ({ text: await p.transcribe(audio) });
  }
  if (loading && loadedId === model) return loading;
  loadedId = model;
  loading = (async () => {
    const { pipeline, env } = await import('@huggingface/transformers');
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = modelsDir.endsWith('/') ? modelsDir : `${modelsDir}/`;
    env.useFSCache = false;
    const asr = await pipeline('automatic-speech-recognition', model, { dtype: 'q8', device: 'cpu' });
    return asr as unknown as Asr;
  })();
  loading.catch(() => ((loading = null), (loadedId = '')));
  return loading;
}

port.on('message', async (e: { data: Msg }) => {
  const m = e.data;
  if (m.type === 'warm') return void load(m.model).then(() => port.postMessage({ type: 'warm', ok: true }), (err: unknown) => port.postMessage({ type: 'warm', ok: false, error: String(err) }));
  try {
    const asr = await load(m.model);
    const pcm = m.pcm instanceof Float32Array ? m.pcm : new Float32Array(m.pcm);
    // Parakeet takes the raw level (its preprocessor normalises per feature) and up to ~6 minutes in one go.
    const out = isParakeetId(m.model) ? await asr(pcm) : await asr(normalise(pcm), { chunk_length_s: 30, stride_length_s: 5 });
    const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text;
    port.postMessage({ type: 'result', id: m.id, text: cleanTranscript(text) });
  } catch (err) {
    port.postMessage({ type: 'result', id: m.id, error: String(err) });
  }
});
