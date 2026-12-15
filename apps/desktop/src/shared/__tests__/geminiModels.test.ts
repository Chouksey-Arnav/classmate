// Gemini models per job, and moving to the next model when one is at its limit (shared/geminiModels.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backoffMs, cleanPicks, createLimits, extraFallbacks, GEMINI_DEFAULTS, geminiLimitFrom, isDailyQuota, isModelId, jobFor, modelChain, parseGeminiCatalog, retryDelayMs, usable, waitLine } from '../geminiModels.ts';

test('gemini models: each kind of request is its own job', () => {
  assert.equal(jobFor('ask'), 'quick');
  assert.equal(jobFor('learn'), 'learn');
  assert.equal(jobFor('ask', true), 'vision', 'a photo or screenshot is a vision job');
  assert.equal(jobFor('learn', true), 'vision');
  assert.equal(jobFor('quiz'), 'writing');
  assert.equal(jobFor('briefing'), 'writing');
  assert.equal(jobFor('auto'), 'auto');
  assert.equal(jobFor('act', true), 'auto');
});

test('gemini models: only safe ids are kept (they go into a URL)', () => {
  assert.ok(isModelId('gemini-3.8-flash'));
  for (const bad of ['', 'x', '../models', 'gemini-3.8-flash:generateContent', 'gemini 3', 'Gemini-3', 'a'.repeat(90), 3, null]) assert.equal(isModelId(bad), false, String(bad));
  const p = cleanPicks({ quick: 'gemini-3.1-pro-preview', learn: '../../evil', bogus: 'gemini-x' });
  assert.equal(p.quick, 'gemini-3.1-pro-preview');
  assert.equal(p.learn, GEMINI_DEFAULTS.learn, 'a bad pick falls back to the default');
  assert.equal(p.auto, GEMINI_DEFAULTS.auto, 'a missing job gets its default');
  assert.deepEqual(Object.keys(p).sort(), Object.keys(GEMINI_DEFAULTS).sort());
  assert.deepEqual(cleanPicks(null), GEMINI_DEFAULTS);
});

test('gemini models: Google’s list keeps only chat models, newest first', () => {
  const raw = { models: [
    { name: 'models/gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash Lite', supportedGenerationMethods: ['generateContent', 'countTokens'] },
    { name: 'models/gemini-3.8-flash-tts', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/text-embedding-005', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.1-pro-preview', displayName: 'Gemini 3.1 Pro Preview', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.8-flash-live', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/imagen-5', supportedGenerationMethods: ['predict'] },
    null, { nope: 1 },
  ] };
  assert.deepEqual(parseGeminiCatalog(raw).map((m) => m.id), ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-pro-preview']);
  assert.equal(parseGeminiCatalog(raw)[0].name, 'Gemini 3.8 Flash');
  for (const junk of [null, {}, { models: 'x' }, 'oops']) assert.deepEqual(parseGeminiCatalog(junk), []);
});

test('gemini models: the chain is your pick, then the fallbacks, never twice', () => {
  const picks = { ...GEMINI_DEFAULTS, learn: 'gemini-3.1-pro-preview' };
  // Learn defaults to the light model now, so it comes right after the pick.
  assert.deepEqual(modelChain('learn', picks), ['gemini-3.1-pro-preview', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  assert.deepEqual(modelChain('quick', picks), ['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  // A fallback the key doesn't have is skipped; the student's own pick is always tried.
  assert.deepEqual(modelChain('learn', picks, ['gemini-3.8-flash']), ['gemini-3.1-pro-preview', 'gemini-3.8-flash']);
  assert.deepEqual(modelChain('learn', { learn: 'bad id!' }), ['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  assert.deepEqual(modelChain('deep', {}), ['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
});

test('gemini models: a limit moves the request on, then the model comes back', () => {
  let now = 1_000_000;
  const limits = createLimits(() => now);
  const chain = ['gemini-3.1-pro-preview', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
  const hit = geminiLimitFrom(429, '{"error":{"status":"RESOURCE_EXHAUSTED","details":[{"retryDelay":"37s"}]}}', now)!;
  assert.deepEqual(hit, { kind: 'limit', until: now + 37_000 });
  limits.mark(chain[0], hit.until, hit.kind);
  assert.deepEqual(usable(chain, limits), chain.slice(1));
  now += 38_000;
  assert.deepEqual(usable(chain, limits), chain, 'back after the reset');
  // Everyone resting: try them all anyway rather than refuse.
  for (const m of chain) limits.mark(m, now + 60_000, 'limit');
  assert.deepEqual(usable(chain, limits), chain);
});

test('gemini models: which failures mean "try another model"', () => {
  const now = 0;
  assert.equal(geminiLimitFrom(429, '', now)?.kind, 'limit');
  assert.equal(geminiLimitFrom(503, 'The model is overloaded', now)?.kind, 'busy');
  assert.equal(geminiLimitFrom(404, 'models/gemini-9 is not found for API version v1beta', now)?.kind, 'missing');
  assert.equal(geminiLimitFrom(400, 'API key not valid. Please pass a valid API key.', now), null, 'a bad key is not a limit');
  assert.equal(geminiLimitFrom(400, 'Invalid JSON payload', now), null);
  // Waits are kept sensible: at least 15 s, at most a day.
  assert.equal(geminiLimitFrom(429, 'Please retry in 0.2s', now)?.until, 15_000);
  assert.equal(geminiLimitFrom(429, 'Please retry in 400h', now)?.until, 24 * 3600_000);
});

test('gemini models: reads the wait Google asks for', () => {
  assert.equal(retryDelayMs('"retryDelay": "12s"'), 12_000);
  assert.equal(retryDelayMs('Please retry in 37.5s.'), 37_500);
  assert.equal(retryDelayMs('retry in 2m'), 120_000);
  assert.equal(retryDelayMs('no idea'), null);
});

test('a per-day quota is told apart from a per-minute one', () => {
  assert.equal(isDailyQuota('{"error":{"status":"RESOURCE_EXHAUSTED","details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}'), true);
  assert.equal(isDailyQuota('{"error":{"status":"RESOURCE_EXHAUSTED","details":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}}'), false);
  assert.equal(isDailyQuota('The model is overloaded'), false);
});

test('backoff doubles from 2 s, caps at 30 s, and follows what Google asked for', () => {
  const none = () => 0;
  assert.equal(backoffMs(0, null, none), 2000);
  assert.equal(backoffMs(1, null, none), 4000);
  assert.equal(backoffMs(10, null, none), 30_000);
  assert.equal(backoffMs(0, 37_000, none), 37_000);
  assert.equal(backoffMs(0, 10 * 60_000, none), 60_000); // never a ten-minute nap
  assert.equal(backoffMs(0, null, () => 1), 2500); // jitter adds up to a quarter
});

test('extra fallbacks are other Flash models the key has, never Pro or speech', () => {
  const known = ['gemini-3.8-pro', 'gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-tts'];
  assert.deepEqual(extraFallbacks(['gemini-3.8-flash', 'gemini-3.5-flash-lite'], known), ['gemini-3.8-flash-lite', 'gemini-3.5-flash']);
  assert.deepEqual(extraFallbacks(['x'], null), []);
});

test('the wait line is in whole seconds', () => {
  assert.equal(waitLine(7600), 'Google is busy right now. Trying again in 8 s.');
});
