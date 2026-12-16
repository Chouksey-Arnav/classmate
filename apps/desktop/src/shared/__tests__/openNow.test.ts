import { test } from 'node:test';
import assert from 'node:assert/strict';
import { macOpenArgs, pageOpenedLine, pageToOpen } from '../openNow.ts';
import { quickChore } from '../chores.ts';
import { parseDesktopIntent } from '../intents.ts';

const LINKS = [{ name: 'Bio notes', url: 'https://example.org/bio' }];

test('quickChore: "open a tab" without "new" is still the one-shortcut new tab', () => {
  for (const s of ['open a tab', 'Open tab', 'open a tab for me', 'Hey Classmate, can you open a tab?', 'open up a tab please', 'open a google tab', 'open a browser tab', 'open a tab in auto mode', 'open a chrome tab', 'pull up a tab']) {
    assert.equal(quickChore(s, 'darwin')?.id, 'new-tab', s);
  }
  assert.equal(quickChore('open a chrome tab', 'darwin')?.app, 'Google Chrome');
  assert.equal(quickChore('open a tab in safari', 'darwin')?.app, 'Safari');
  // Not a new tab: a bare noun, a named tab, or a tab with something in it.
  for (const s of ['tab', 'open the canvas tab', 'open a tab with youtube', 'open tabs']) assert.notEqual(quickChore(s, 'darwin')?.id, 'new-tab', s);
});

test('pageToOpen: one page in a new tab, by the ways students say it', () => {
  const yt = { url: 'https://www.youtube.com', label: 'YouTube' };
  for (const s of ['open youtube in a new tab', 'open a tab with youtube', 'open a new tab and go to youtube', 'open a tab for youtube', 'new tab with youtube', 'hey classmate can you open youtube in another tab for me']) {
    assert.deepEqual(pageToOpen(s), yt, s);
  }
  assert.deepEqual(pageToOpen('open a new tab to google docs'), { url: 'https://docs.google.com', label: 'Google Docs' });
  assert.deepEqual(pageToOpen('open khan academy in a new window'), { url: 'https://www.khanacademy.org', label: 'Khan Academy' });
});

test('pageToOpen: a named browser, at the end or inside the tab words', () => {
  assert.deepEqual(pageToOpen('open google.com in chrome'), { url: 'https://google.com', label: 'google.com', browser: 'Google Chrome' });
  assert.deepEqual(pageToOpen('open youtube in safari'), { url: 'https://www.youtube.com', label: 'YouTube', browser: 'Safari' });
  assert.deepEqual(pageToOpen('open a new chrome tab with quizlet'), { url: 'https://quizlet.com', label: 'Quizlet', browser: 'Google Chrome' });
  assert.deepEqual(pageToOpen('Open YouTube.com in a new Chrome tab please'), { url: 'https://YouTube.com', label: 'youtube.com', browser: 'Google Chrome' });
});

test('pageToOpen: web addresses keep their case and path, saved links open by name', () => {
  assert.equal(pageToOpen('go to https://docs.google.com/document/d/AbC_9 in a new tab')?.url, 'https://docs.google.com/document/d/AbC_9');
  assert.deepEqual(pageToOpen('open bio notes in a new tab', LINKS), { url: 'https://example.org/bio', label: 'Bio notes' });
});

test('pageToOpen: anything it is not sure of goes to the model', () => {
  for (const s of ['open youtube', 'open a tab', 'open a tab with my essay', 'open youtube and quizlet in new tabs', 'open chrome in a new tab', 'open a new tab and play lofi on youtube', 'what is a browser tab', '']) {
    assert.equal(pageToOpen(s, LINKS), null, s);
  }
});

test('macOS opener arguments: `open url`, or `open -a Browser url`', () => {
  assert.deepEqual(macOpenArgs({ url: 'https://quizlet.com', label: 'Quizlet' }), ['https://quizlet.com']);
  assert.deepEqual(macOpenArgs({ url: 'https://quizlet.com', label: 'Quizlet', browser: 'Google Chrome' }), ['-a', 'Google Chrome', 'https://quizlet.com']);
  assert.equal(pageOpenedLine({ url: 'https://quizlet.com', label: 'Quizlet', browser: 'Safari' }), 'Opened Quizlet in Safari');
});

test('parseDesktopIntent: tab requests go to the instant lane, never to "open an app called a tab"', () => {
  for (const s of ['open a tab', 'open a chrome tab', 'open youtube in a new tab', 'open google.com in chrome', 'open a new tab and go to youtube']) {
    assert.equal(parseDesktopIntent(s).kind, 'act', s);
  }
  assert.deepEqual(parseDesktopIntent('open youtube'), { kind: 'open', target: 'youtube' });
});

test('the instant lanes decide in well under a millisecond each', () => {
  const asks = ['open a tab', 'open youtube in a new tab', 'open google.com in chrome', 'open a tab with my essay'];
  const t0 = performance.now();
  for (let i = 0; i < 1000; i++) for (const a of asks) (quickChore(a, 'darwin') ?? pageToOpen(a, LINKS));
  const each = (performance.now() - t0) / (1000 * asks.length);
  assert.ok(each < 1, `${each} ms each`);
});
