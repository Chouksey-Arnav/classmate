/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { systemPrompt } from '../ai/prompts.ts';
import { extractRich } from '../ai/rich.ts';

const shared = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').split('// ---- shared below ----')[1];

test('server and app prompts are identical (no silent drift between proxy and own-key mode)', () => {
  const app = shared('../ai/prompts.ts');
  const server = shared('../../../../web/src/lib/prompts.ts');
  assert.ok(app && server, 'marker line missing');
  assert.equal(server, app);
});

test('every visual example in the prompt parses with the app renderer', () => {
  const p = systemPrompt('auto', { memories: [] });
  const examples = [...p.matchAll(/<visual>(\{.*?\})<\/visual>/g)].map((m) => m[0].replace(/…/g, 'x'));
  assert.ok(examples.length >= 6);
  for (const ex of examples) {
    // A real reply has at least two items in each list: double every one-item array before checking.
    const json = JSON.parse(ex.slice('<visual>'.length, -'</visual>'.length), (_k, v) => (Array.isArray(v) && v.length === 1 && typeof v[0] === 'object' && !Array.isArray(v[0]) ? [v[0], v[0]] : v));
    assert.equal(extractRich(`<visual>${JSON.stringify(json)}</visual>`).visuals.length, 1, ex);
  }
});

test('context lands in the prompt only when present', () => {
  const bare = systemPrompt('ask', { memories: [] });
  assert.ok(!bare.includes('ABOUT THIS STUDENT'));
  const full = systemPrompt('ask', { name: 'Arnav', now: 'Wed 4:05 PM', memories: ['AP Bio: Ms. Rao'], agenda: ['Fri 8:00 AM · Bio test'] });
  for (const s of ['Arnav', 'Wed 4:05 PM', 'Ms. Rao', 'Bio test']) assert.ok(full.includes(s), s);
});
