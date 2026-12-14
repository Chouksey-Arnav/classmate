import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detokenize, isParakeetId, PARAKEET_MODELS, parakeetMegabytes, parseVocab, pickParakeet, tdtGreedy } from '../parakeet.ts';
import { decodeEntities, readableText, readableUrl } from '../readable.ts';
import { briefingInstruction, briefingMaterial, splitNoteTitle } from '../importance.ts';

test('Classmate Voice picks v2 for English computers, v3 when another covered language is set up', () => {
  assert.equal(pickParakeet(['en-US']), 'parakeet-v2');
  assert.equal(pickParakeet(['en-GB', 'en']), 'parakeet-v2');
  assert.equal(pickParakeet([]), 'parakeet-v2');
  assert.equal(pickParakeet(['en-US', 'es-MX']), 'parakeet-v3');
  assert.equal(pickParakeet(['de-DE']), 'parakeet-v3');
  assert.equal(pickParakeet(['en-US', 'zh-CN']), 'parakeet-v2'); // v3 has no Chinese: v2 is the better English model
});

test('every Parakeet file is pinned with a size and a SHA-256', () => {
  for (const m of Object.values(PARAKEET_MODELS)) {
    assert.match(m.revision, /^[0-9a-f]{40}$/);
    for (const f of m.files) {
      assert.match(f.sha256, /^[0-9a-f]{64}$/, f.path);
      assert.ok(f.size > 0, f.path);
    }
    assert.ok(m.files.some((f) => f.path === 'encoder-model.int8.onnx'));
  }
  assert.ok(parakeetMegabytes('parakeet-v2') > 600 && parakeetMegabytes('parakeet-v2') < 700);
  assert.equal(isParakeetId('parakeet-v3'), true);
  assert.equal(isParakeetId('whisper-small.en'), false);
});

test('vocab + detokenize', () => {
  const v = parseVocab('<unk> 0\n▁hello 1\n▁wor 2\nld 3\n, 4\n▁there 5\n<blk> 6\n');
  assert.equal(v.blank, 6);
  assert.equal(detokenize([1, 4, 2, 3, 0], v), 'hello, world');
  assert.equal(detokenize([1, 5, 4], v), 'hello there,');
});

test('TDT greedy: tokens, frame skips, blank advances, decoder state only moves on a token', async () => {
  // vocab of 3 (blank = 2), durations [0,1,2,3,4] appended after the vocab logits.
  const script: Record<number, number[][]> = {
    0: [[9, 0, 0, 9, 0, 0, 0, 0], [0, 0, 9, 0, 9, 0, 0, 0]], // frame 0: token 0 (dur 0), then blank (dur 1)
    1: [[0, 9, 0, 0, 0, 9, 0, 0]], // frame 1: token 1, skip 2 frames → frame 3
    3: [[0, 0, 9, 0, 9, 0, 0, 0]], // frame 3: blank, dur 1 → end
  };
  const seen: number[] = [];
  const states: number[] = [];
  const calls: Record<number, number> = {};
  const out = await tdtGreedy(4, 3, 2, 0, async (t, last, st) => {
    seen.push(t);
    states.push(st);
    const i = (calls[t] = (calls[t] ?? -1) + 1);
    void last;
    return { logits: script[t][i], state: st + 1 };
  });
  assert.deepEqual(out, [0, 1]);
  assert.deepEqual(seen, [0, 0, 1, 3]);
  assert.deepEqual(states, [0, 1, 1, 2]); // the blank at frame 0 didn't advance the state
});

test('TDT greedy never loops forever on a model that only says "stay"', async () => {
  const out = await tdtGreedy(3, 3, 2, null, async () => ({ logits: [9, 0, 0, 9, 0, 0, 0, 0], state: null }));
  assert.ok(out.length <= 3 * 10);
});

test('read_page: keeps the article, drops the chrome', () => {
  const html = `<html><head><title>Photosynthesis &amp; light | Bio</title><style>p{}</style></head><body>
    <nav>Home About Login</nav><header>Site header</header>
    <article><h1>Photosynthesis</h1><p>Plants turn <b>light</b> into sugar.</p><ul><li>Chlorophyll absorbs red &amp; blue</li><li>Oxygen is released</li></ul>
    <p>${'More detail about the Calvin cycle. '.repeat(20)}</p><script>alert(1)</script></article>
    <footer>© 2026</footer></body></html>`;
  const r = readableText(html);
  assert.equal(r.title, 'Photosynthesis & light | Bio');
  assert.match(r.text, /## Photosynthesis/);
  assert.match(r.text, /- Chlorophyll absorbs red & blue/);
  assert.doesNotMatch(r.text, /Home About Login|Site header|alert|© 2026/);
  assert.equal(r.truncated, false);
  const long = readableText(`<p>${'word '.repeat(5000)}</p>`, 1000);
  assert.equal(long.truncated, true);
  assert.ok(long.text.length <= 1001);
  assert.equal(decodeEntities('&#8217;&#x2014;&nbsp;'), '’— ');
});

test('read_page only fetches public web pages', () => {
  assert.ok(readableUrl('https://en.wikipedia.org/wiki/Mitosis'));
  for (const bad of ['file:///etc/passwd', 'http://localhost:3000', 'http://192.168.1.1/admin', 'http://10.0.0.5', 'http://172.20.1.1', 'javascript:alert(1)', 'not a url', 'http://printer.local']) assert.equal(readableUrl(bad), null, bad);
});

test('notes: grounded in what was read, with a real title', () => {
  assert.match(briefingInstruction(6, 'x', true), /must come from WHAT WAS READ/);
  assert.match(briefingInstruction(6, 'x', false), /don't invent facts/);
  assert.match(briefingInstruction(6, 'x'), /Key terms/);
  assert.doesNotMatch(briefingInstruction(2, 'x'), /Key terms/);
  const m = briefingMaterial([{ title: 'A', text: 'x'.repeat(50) }, { title: 'B', text: 'y'.repeat(50) }], 80);
  assert.ok(m.length <= 80 && m.startsWith('--- A ---'));
  assert.deepEqual(splitNoteTitle('# **Causes of WW1**\n**In one line:** alliances.', 'do my hw'), { title: 'Causes of WW1', body: '**In one line:** alliances.' });
  assert.deepEqual(splitNoteTitle('No heading here', 'finish   the bio lab'), { title: 'finish the bio lab', body: 'No heading here' });
});

import { clashes, recordShortcut, shortcutLabel, validAccelerator } from '../accelerator.ts';
const k = (code: string, key: string, m: Partial<{ meta: boolean; ctrl: boolean; alt: boolean; shift: boolean }> = {}) => ({ code, key, metaKey: !!m.meta, ctrlKey: !!m.ctrl, altKey: !!m.alt, shiftKey: !!m.shift });

test('shortcuts: press the keys, get the shortcut', () => {
  assert.deepEqual(recordShortcut(k('KeyD', '∂', { alt: true, shift: true }), true), { ok: true, accelerator: 'Alt+Shift+D' });
  assert.deepEqual(recordShortcut(k('Space', ' ', { ctrl: true, alt: true }), false), { ok: true, accelerator: 'Control+Alt+Space' });
  assert.deepEqual(recordShortcut(k('KeyK', 'k', { meta: true, shift: true }), true), { ok: true, accelerator: 'Command+Shift+K' });
  assert.deepEqual(recordShortcut(k('F5', 'F5'), true), { ok: true, accelerator: 'F5' });
  assert.equal(recordShortcut(k('ShiftLeft', 'Shift', { shift: true }), true).ok, false); // still holding
  assert.equal((recordShortcut(k('ShiftLeft', 'Shift', { shift: true }), true) as { waiting: boolean }).waiting, true);
  for (const bad of [k('KeyA', 'a'), k('KeyA', 'A', { shift: true }), k('KeyC', 'c', { meta: true }), k('KeyV', 'v', { meta: true })]) assert.equal(recordShortcut(bad, true).ok, false);
  assert.equal(recordShortcut(k('KeyC', 'c', { ctrl: true }), false).ok, false);
});

test('shortcuts: labels, validation, clashes', () => {
  assert.equal(shortcutLabel('Alt+Shift+Space', true), '⌥⇧Space');
  assert.equal(shortcutLabel('Shift+Command+Control+K', true), '⌃⇧⌘K');
  assert.equal(shortcutLabel('Control+Alt+Escape', false), 'Ctrl+Alt+Escape');
  for (const ok of ['Alt+Shift+Space', 'Alt+Shift+Escape', 'Command+Shift+K', 'F5', 'Control+Alt+num1', 'Alt+Shift+D']) assert.equal(validAccelerator(ok), true, ok);
  for (const bad of ['', 'D', 'Alt+Alt+D', 'Hyper+D', 'Alt+Shift+Space+Q+W', 'Alt+😀', 42, 'Alt+Shift+DD']) assert.equal(validAccelerator(bad), false, String(bad));
  const cur = { summonShortcut: 'Alt+Shift+Space', voiceShortcut: 'Alt+Shift+D', stopShortcut: 'Alt+Shift+Escape', tasksShortcut: 'Alt+Shift+T' };
  assert.equal(clashes('voiceShortcut', 'Shift+Alt+Space', cur), 'summonShortcut');
  assert.equal(clashes('voiceShortcut', 'Alt+Shift+D', cur), null);
});

test('dictation: hesitation sounds go, real words stay', async () => {
  const { cleanDictation } = await import('../dictation.ts');
  const eq = (a: string, b: string) => assert.equal(cleanDictation(a), b);
  eq('Um, yeah, let’s align on three priorities.', 'Yeah, let’s align on three priorities.');
  eq('So, uh, the essay is due Friday.', 'So the essay is due Friday.');
  eq('The mitochondria is, um, the powerhouse of the cell.', 'The mitochondria is the powerhouse of the cell.');
  eq('I think uh we should, erm, start with the intro', 'I think we should start with the intro');
  eq('Hmm.', '');
  eq('We need, um, uh, three sources.', 'We need three sources.');
  eq('Uh, um, okay.', 'Okay.');
  // Words that only look like fillers stay.
  eq('I like the drum and the umbrella, uhura and hummus.', 'I like the drum and the umbrella, uhura and hummus.');
  eq('Ahmed said hmmm no', 'Ahmed said no');
  eq('', '');
});
