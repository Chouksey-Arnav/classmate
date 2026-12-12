/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SentenceFeed, sentencesOf, speakable } from '../voice/speakable.ts';
import { DEFAULT_FISH_MODEL, FishError, findFishKey, fishSpeech, fishVoiceId, validateFishKey } from '../voice/fish.ts';

test('speakable drops markdown, links, emoji and says maths as words', () => {
  assert.equal(speakable('**Mitosis** makes [two cells](https://x.org) 🎉'), 'Mitosis makes two cells');
  assert.equal(speakable('x² + 3x = 0'), 'x squared + 3x equals 0');
  assert.equal(speakable('It is 3/4 of 10 ≈ 7.5'), 'It is 3 over 4 of 10 is about 7.5');
  assert.equal(speakable('See https://khanacademy.org.'), 'See.');
  assert.equal(speakable('🎉 ✓'), '');
});

test('the feed speaks prose sentence by sentence while it streams, never lists', () => {
  const feed = new SentenceFeed();
  const said: string[] = [];
  const full = 'Mitosis splits one cell into two. Each copy is identical.\n- Prophase\n- Metaphase\nWhich phase trips you up?';
  // Stream it a few characters at a time, as tokens arrive.
  for (let i = 1; i <= full.length; i += 3) said.push(...feed.push(full.slice(0, i)));
  said.push(...feed.finish(full));
  assert.deepEqual(said, ['Mitosis splits one cell into two.', 'Each copy is identical.', 'Which phase trips you up?']);
});

test('a decimal point is not a sentence end, and the first chunk goes early at a clause break', () => {
  assert.deepEqual(sentencesOf('Pi is about 3.14 and that is plenty.'), ['Pi is about 3.14 and that is plenty.']);
  const feed = new SentenceFeed();
  const first = feed.push('Photosynthesis happens in the chloroplasts of leaf cells, where light energy is captured');
  assert.equal(first.length, 1, 'starts speaking before the sentence ends');
  assert.match(first[0], /cells,$/);
});

test('flashcards, headings and tables stay on screen', () => {
  assert.deepEqual(sentencesOf('Here are your cards.\nMitosis → 2 cells\n## Next\n| a | b |\nGood luck.'), ['Here are your cards.', 'Good luck.']);
});

test('Fish voice IDs and keys are read from what students paste', () => {
  assert.equal(fishVoiceId('https://fish.audio/m/2680DA81DE8348A68E1F4DBAA79272F1/'), '2680da81de8348a68e1f4dbaa79272f1');
  assert.equal(fishVoiceId('not a voice'), null);
  assert.equal(findFishKey('  sk-fish-abcdefghijklmnop1234  '), 'sk-fish-abcdefghijklmnop1234');
  assert.equal(findFishKey('hello world'), null);
});

const res = (status: number, body: unknown = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
  json: async () => body,
});

test('fishSpeech sends the free model by default and only known model names', async () => {
  const calls: any[] = [];
  const fetchImpl = async (url: string, init: any) => (calls.push({ url, init }), res(200));
  const audio = await fishSpeech('Hi.', { key: 'k', fetchImpl, model: 'evil-model' as any });
  assert.equal(audio.byteLength, 3);
  assert.equal(calls[0].url, 'https://api.fish.audio/v1/tts');
  assert.equal(calls[0].init.headers.model, DEFAULT_FISH_MODEL); // an unknown name would bill the paid model
  assert.equal(calls[0].init.headers.authorization, 'Bearer k');
  assert.equal(JSON.parse(calls[0].init.body).format, 'mp3');
});

test('fishSpeech retries a 429 with backoff, and fails fast on a bad key or no credit', async () => {
  let n = 0;
  const busyThenOk = async () => (++n < 3 ? res(429) : res(200));
  await fishSpeech('Hi.', { key: 'k', fetchImpl: busyThenOk, backoffMs: 1 });
  assert.equal(n, 3);
  await assert.rejects(fishSpeech('Hi.', { key: 'k', fetchImpl: async () => res(402) }), (e: any) => e instanceof FishError && e.reason === 'credit');
  await assert.rejects(fishSpeech('Hi.', { key: 'k', fetchImpl: async () => res(401) }), (e: any) => e instanceof FishError && e.reason === 'key');
  await assert.rejects(fishSpeech('Hi.', { key: 'k', fetchImpl: async () => { throw new Error('offline'); } }), (e: any) => e.reason === 'network');
});

test('validateFishKey checks /apikey/self and explains failures', async () => {
  const urls: string[] = [];
  assert.deepEqual(await validateFishKey('sk-fish-abcdefghijklmnopqrst', async (u) => (urls.push(u), res(200))), { ok: true });
  assert.equal(urls[0], 'https://api.fish.audio/apikey/self');
  const bad = await validateFishKey('sk-fish-abcdefghijklmnopqrst', async () => res(401));
  assert.equal(bad.ok, false);
  assert.equal((await validateFishKey('short')).ok, false);
});
