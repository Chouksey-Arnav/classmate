# Voice: how we chose and test the speech model

## The benchmark (reproducible, no humans needed)
1. Write 10 realistic student sentences (questions with science words, "add … to my tasks", "Hey Classmate, …").
2. Speak each with two piper TTS voices (en_US-ryan-medium, en_GB-alan-medium).
3. Make it hard with ffmpeg: `atempo=1.15` (fast talker), volume 0.45, a short echo, a third piper voice as background
   babble at 0.07, and pink noise at 0.012. A clean set alone flatters every model.
4. Transcribe with transformers.js in Node (CPU), normalise (lowercase, no punctuation, digits → words), and score WER.

Results (hard set, Dec 13 2026):

| Model | WER | Time per clip (4-core CPU) |
| --- | --- | --- |
| whisper-base.en q8 | 11.7% | ~1.0 s |
| whisper-base.en, fp32 encoder | 12.1% | |
| distil-small.en q8 | 12.6% | 2.2 s |
| **whisper-small.en q8 (shipped)** | **6.5%** | 2.2 s |
| whisper-small.en, fp32 encoder | 5.6% | 2.5 s (+~200 MB download) |

Every model heard "Add finish the chemistry lab report to my tasks" as "I had finished…"; the intent parser accepts
that (`src/shared/intents.ts`, `MISHEARD_ADD`).

## Inside the app
Native (onnxruntime-node, utility process) vs WebAssembly, same 6 s sentence, same 4-core box:

| Path | Time |
| --- | --- |
| WebAssembly, 1 thread | 16–18 s |
| WebAssembly, 2 threads (SharedArrayBuffer switch) | 10.5 s |
| Native onnxruntime-node | 2.9 s |

Measure it yourself with the voice self-test in `apps/desktop/CLAUDE.md`; it prints `native ok in N ms`.
`CLASSMATE_WASM_ASR=1` forces the WebAssembly path for comparison.
