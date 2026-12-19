// Native Whisper: owns the utility process in worker.ts. Used when this computer has an onnxruntime-node binary
// (Apple Silicon Macs, Windows x64/arm64, Linux); Intel Macs have none, so the ears page keeps its WebAssembly path.
// If the worker can't start or crashes, nativeAsrAvailable() turns false for this run and the ears fall back.
import { modelsRoot } from '../modelsRoot.ts';
import { app, utilityProcess, type UtilityProcess } from 'electron';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

let child: UtilityProcess | null = null;
let broken = false;
let nextId = 1;
const pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();

function binaryPresent(): boolean {
  try {
    const root = dirname(createRequire(import.meta.url).resolve('onnxruntime-node/package.json'));
    const dir = join(root, 'bin', 'napi-v6', process.platform, process.arch);
    return existsSync(join(dir.replace('app.asar', 'app.asar.unpacked'), 'onnxruntime_binding.node'));
  } catch {
    return false;
  }
}
let present: boolean | null = null;
export function nativeAsrAvailable(): boolean {
  if (process.env.CLASSMATE_WASM_ASR) return false; // for measuring the fallback path
  present ??= binaryPresent();
  return present && !broken;
}

function start(): UtilityProcess {
  if (child) return child;
  const c = utilityProcess.fork(join(import.meta.dirname, 'asrWorker.js'), [modelsRoot()], { serviceName: 'Classmate speech', stdio: 'inherit' });
  c.on('message', (m: { type: string; id?: number; text?: string; error?: string }) => {
    if (m.type !== 'result' || m.id === undefined) return;
    const p = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) p?.reject(new Error(m.error));
    else p?.resolve(m.text ?? '');
  });
  c.on('exit', (code) => {
    child = null;
    if (code !== 0) broken = true;
    for (const p of pending.values()) p.reject(new Error('The speech process stopped.'));
    pending.clear();
  });
  child = c;
  return c;
}

export function warmNative(model: string): void {
  if (nativeAsrAvailable()) start().postMessage({ type: 'warm', model });
}

/** 16 kHz mono PCM → cleaned text. Rejects if the worker fails, so the caller can fall back to WebAssembly. */
export function transcribeNative(pcm: Float32Array, model: string): Promise<string> {
  if (!nativeAsrAvailable()) return Promise.reject(new Error('Native speech is not available here.'));
  const id = nextId++;
  const t0 = Date.now();
  return new Promise<string>((resolve, reject) => {
    const log = (what: string) => process.env.CLASSMATE_VOICE_SELFTEST && console.log(`[voice-selftest] native ${what} in ${Date.now() - t0} ms`);
    pending.set(id, { resolve: (t) => (log('ok'), resolve(t)), reject: (e) => (log(`failed (${e.message})`), reject(e)) });
    start().postMessage({ type: 'transcribe', id, model, pcm });
    setTimeout(() => pending.has(id) && (pending.delete(id), reject(new Error('Speech took too long.'))), 60_000);
  });
}

export function stopNative(): void {
  child?.kill();
  child = null;
}
