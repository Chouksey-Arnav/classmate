import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeStoreFile, storeModelFiles, STORE_PARAKEET, STORE_WHISPER } from '../storeModels.ts';
import { PARAKEET_MODELS } from '../parakeet.ts';
import { VOSK, WHISPER_MODELS } from '../voicePins.ts';

test('storeModels: the App Store copy builds in the wake word, Whisper small.en and Parakeet V2, every file pinned', () => {
  const files = storeModelFiles();
  assert.equal(STORE_WHISPER, 'whisper-small.en');
  assert.equal(STORE_PARAKEET, 'parakeet-v2');
  assert.ok(files.some((f) => f.dest === VOSK.file));
  assert.equal(files.filter((f) => f.dest.startsWith('whisper-small.en/')).length, WHISPER_MODELS['whisper-small.en'].files.length);
  assert.equal(files.filter((f) => f.dest.startsWith('parakeet-v2/')).length, PARAKEET_MODELS['parakeet-v2'].files.length);
  assert.ok(!files.some((f) => f.dest.startsWith('parakeet-v3/') || f.dest.startsWith('whisper-base.en/')), 'only what fits');
  for (const f of files) assert.ok(safeStoreFile(f), f.dest);
  assert.equal(new Set(files.map((f) => f.dest)).size, files.length, 'no file twice');
  // Layout matches userData/models, so the same readers work on both copies.
  assert.ok(files.every((f) => f.dest === VOSK.file || /^(whisper-small\.en|parakeet-v2)\//.test(f.dest)));
});

test('storeModels: an entry that could write outside build/models or fetch from elsewhere is refused', () => {
  const ok = { dest: 'a/b.onnx', url: 'https://huggingface.co/x/y', sha256: 'a'.repeat(64) };
  assert.ok(safeStoreFile(ok));
  assert.ok(!safeStoreFile({ ...ok, dest: '../etc/x' }));
  assert.ok(!safeStoreFile({ ...ok, dest: '/tmp/x' }));
  assert.ok(!safeStoreFile({ ...ok, url: 'https://evil.example/x' }));
  assert.ok(!safeStoreFile({ ...ok, url: 'http://huggingface.co/x' }));
  assert.ok(!safeStoreFile({ ...ok, sha256: 'nope' }));
});
