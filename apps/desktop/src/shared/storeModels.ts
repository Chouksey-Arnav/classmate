// The speech models built into the Mac App Store copy. PURE MODULE (tested).
//
// Why built in: App Review Guideline 2.4.5(iv) says Mac App Store apps may not download "additional code, or resources
// to add functionality". Speech models are arguably that, so the App Store copy ships them inside the app and never
// downloads one (main/modelsRoot.ts). The direct download keeps downloading them on first use.
//
// What ships (~950 MB): the "Hey Classmate" wake word (Vosk), Whisper small.en (questions you say), and Parakeet V2
// (Classmate Voice, English). Parakeet V3 (25 languages, another ~670 MB) and Whisper base.en are not built in.
// scripts/fetch-store-models.mts downloads exactly these, checks every SHA-256, and writes build/models/manifest.json;
// build/mas.cjs refuses a signed build if that folder doesn't match the manifest.
import { PARAKEET_MODELS, type ParakeetId } from './parakeet.ts';
import { VOSK, WHISPER_MODELS, type WhisperId } from './voicePins.ts';

export const STORE_WHISPER: WhisperId = 'whisper-small.en';
export const STORE_PARAKEET: ParakeetId = 'parakeet-v2';

/** One file to put in build/models: where it goes (relative, same layout as userData/models) and where it comes from. */
export type StoreModelFile = { dest: string; url: string; sha256: string; size?: number };

const hf = (repo: string, revision: string, path: string) => `https://huggingface.co/${repo}/resolve/${revision}/${path}`;

export function storeModelFiles(): StoreModelFile[] {
  const w = WHISPER_MODELS[STORE_WHISPER];
  const p = PARAKEET_MODELS[STORE_PARAKEET];
  return [
    { dest: VOSK.file, url: VOSK.url, sha256: VOSK.sha256 },
    ...w.files.map((f) => ({ dest: `${STORE_WHISPER}/${f.path}`, url: hf(w.repo, w.revision, f.path), sha256: f.sha256, size: f.size })),
    ...p.files.map((f) => ({ dest: `${STORE_PARAKEET}/${f.path}`, url: hf(p.repo, p.revision, f.path), sha256: f.sha256, size: f.size })),
  ];
}

/** Only pinned hosts and plain relative paths: a bad edit here must not write outside build/models or fetch elsewhere. */
export function safeStoreFile(f: StoreModelFile): boolean {
  return /^https:\/\/(huggingface\.co|ccoreilly\.github\.io)\//.test(f.url) && /^[a-f0-9]{64}$/.test(f.sha256) && !f.dest.startsWith('/') && !f.dest.split('/').includes('..');
}

export const STORE_MODEL_MISSING = 'The speech models that come with Classmate are missing. Reinstall Classmate from the App Store.';
