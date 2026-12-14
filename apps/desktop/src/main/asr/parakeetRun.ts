// Parakeet TDT on onnxruntime-node: preprocessor (NeMo 128-bin log-mel) → Conformer encoder → TDT greedy decode with
// the decoder/joint network. Runs inside the speech utility process (worker.ts), never in the main process.
// The pure parts (vocab, decoding rules, model list) are in src/shared/parakeet.ts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { detokenize, parseVocab, tdtGreedy, type Vocab } from '../../shared/parakeet.ts';

type Ort = typeof import('onnxruntime-node');
type Session = import('onnxruntime-node').InferenceSession;
type Tensor = import('onnxruntime-node').Tensor;

export type Parakeet = { transcribe(pcm16k: Float32Array): Promise<string>; vocab: Vocab };

export async function loadParakeet(ort: Ort, dir: string): Promise<Parakeet> {
  const opts = { executionProviders: ['cpu'], graphOptimizationLevel: 'all' as const, intraOpNumThreads: 0 };
  const [pre, enc, dec] = await Promise.all([
    ort.InferenceSession.create(join(dir, 'nemo128.onnx'), opts),
    ort.InferenceSession.create(join(dir, 'encoder-model.int8.onnx'), opts),
    ort.InferenceSession.create(join(dir, 'decoder_joint-model.int8.onnx'), opts),
  ]);
  const vocab = parseVocab(readFileSync(join(dir, 'vocab.txt'), 'utf8'));
  const vocabSize = vocab.tokens.length; // blank included
  return { vocab, transcribe: (pcm) => run(ort, pre, enc, dec, vocab, vocabSize, pcm) };
}

async function run(ort: Ort, pre: Session, enc: Session, dec: Session, vocab: Vocab, vocabSize: number, pcm: Float32Array): Promise<string> {
  if (pcm.length < 1600) return '';
  const p = await pre.run({
    waveforms: new ort.Tensor('float32', pcm, [1, pcm.length]),
    waveforms_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(pcm.length)]), [1]),
  });
  const e = await enc.run({ audio_signal: p.features, length: p.features_lens });
  const out = e.outputs as Tensor; // [1, D, T]
  const [, D, T] = out.dims as number[];
  const frames = Math.min(T, Number((e.encoded_lengths as Tensor).data[0]));
  const data = out.data as Float32Array;
  // Frame t as a [1, D, 1] tensor: column t of the [D, T] matrix.
  const frame = (t: number) => {
    const v = new Float32Array(D);
    for (let d = 0; d < D; d++) v[d] = data[d * T + t];
    return new ort.Tensor('float32', v, [1, D, 1]);
  };
  const zeros = () => new ort.Tensor('float32', new Float32Array(2 * 640), [2, 1, 640]);
  const ids = await tdtGreedy<[Tensor, Tensor]>(frames, vocabSize, vocab.blank, [zeros(), zeros()], async (t, last, [s1, s2]) => {
    const r = await dec.run({
      encoder_outputs: frame(t),
      targets: new ort.Tensor('int32', Int32Array.from([last]), [1, 1]),
      target_length: new ort.Tensor('int32', Int32Array.from([1]), [1]),
      input_states_1: s1,
      input_states_2: s2,
    });
    return { logits: (r.outputs as Tensor).data as Float32Array, state: [r.output_states_1 as Tensor, r.output_states_2 as Tensor] };
  });
  return detokenize(ids, vocab);
}
