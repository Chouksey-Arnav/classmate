import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBrowser, isSmallChore, plainRequest, quickChore } from '../chores.ts';

test('plainRequest strips politeness, the wake name and "in auto mode"', () => {
  assert.equal(plainRequest('Hey Classmate, can you please open a new tab for me in auto mode?'), 'open a new tab');
  assert.equal(plainRequest('Could you just refresh the page, thanks!'), 'refresh the page');
  assert.equal(plainRequest('  NEW TAB  '), 'new tab');
});

test('quickChore: the ways students ask for a new tab, per OS', () => {
  for (const s of ['open a new tab', 'Open new tab', 'new tab', 'can you open up a new tab', 'open a new browser tab please', 'make a new tab', 'Open a new tab in auto mode']) {
    const c = quickChore(s, 'darwin');
    assert.equal(c?.id, 'new-tab', s);
    assert.deepEqual(c?.combo, { mods: ['super'], key: 't' }, s);
  }
  assert.deepEqual(quickChore('open a new tab', 'win32')?.combo, { mods: ['ctrl'], key: 't' });
  assert.equal(quickChore('open a new tab', 'darwin')?.startsBrowser, true);
});

test('quickChore: a named browser is brought to the front', () => {
  assert.equal(quickChore('open a new tab in safari', 'darwin')?.app, 'Safari');
  assert.equal(quickChore('new tab on chrome', 'darwin')?.app, 'Google Chrome');
  assert.equal(quickChore('open a new tab', 'darwin')?.app, undefined);
});

test('quickChore: the other one-shortcut chores', () => {
  const ids = (s: string) => quickChore(s, 'darwin')?.id;
  assert.equal(ids('close this tab'), 'close-tab');
  assert.equal(ids('reopen the tab I just closed'), 'reopen-tab');
  assert.equal(ids('open a new window'), 'new-window');
  assert.equal(ids('refresh'), 'reload');
  assert.equal(ids('reload the page'), 'reload');
  assert.equal(ids('go back'), 'back');
  assert.equal(ids('go forward'), 'forward');
  assert.equal(ids('next tab'), 'next-tab');
  assert.equal(ids('switch to the previous tab'), 'prev-tab');
  assert.deepEqual(quickChore('go back', 'win32')?.combo, { mods: ['alt'], key: 'left' });
});

test('quickChore: anything more than the shortcut goes to the model', () => {
  for (const s of [
    'open a new tab and go to classroom',
    'open a new tab with my essay',
    'close all my tabs',
    'go back to my essay',
    'open my biology assignment',
    'refresh my memory on mitosis',
    'new tab' + ' x'.repeat(60),
    '',
  ]) assert.equal(quickChore(s, 'darwin'), null, s);
});

test('isBrowser', () => {
  for (const a of ['Google Chrome', 'Safari', 'Arc', 'Firefox', 'Microsoft Edge', 'Brave Browser']) assert.ok(isBrowser(a), a);
  for (const a of ['Classmate', 'Finder', 'Microsoft Word', 'Notes', '', null]) assert.ok(!isBrowser(a), String(a));
});

test('isSmallChore: short single steps get the light policy', () => {
  for (const s of ['scroll down', 'open spotify and play my liked songs', 'mute the video', 'go to youtube', 'search for cute cats', 'click the blue button', 'Can you open Notion in auto mode?']) {
    assert.ok(isSmallChore(s), s);
  }
});

test('isSmallChore: real jobs stay on Auto', () => {
  for (const s of [
    'finish my english essay',
    'open my bio assignment and fill in the worksheet',
    'write a summary of chapter 4',
    'open classroom then find the lab then copy the data table',
    'organize my downloads folder',
    'go through all my assignments due this week and make a plan',
    'what is mitosis',
    '',
  ]) assert.ok(!isSmallChore(s), s);
});

test('the pill sends one-shortcut chores to the hands, not to "open an app called a new tab"', async () => {
  const { parseDesktopIntent } = await import('../intents.ts');
  for (const s of ['open a new tab', 'new tab', 'open a new tab in safari', 'reopen the tab I just closed', 'next tab', 'refresh the page']) {
    assert.deepEqual(parseDesktopIntent(s), { kind: 'act', task: s }, s);
  }
  // Unchanged: real app opens and searches.
  assert.deepEqual(parseDesktopIntent('open spotify'), { kind: 'open', target: 'spotify' });
  assert.equal(parseDesktopIntent('search up photosynthesis').kind, 'search');
  assert.equal(parseDesktopIntent('stop').kind, 'stop');
});

test('open: filler words and two-step requests never become an app name', async () => {
  const { parseDesktopIntent } = await import('../intents.ts');
  assert.deepEqual(parseDesktopIntent('can you open chrome for me'), { kind: 'open', target: 'chrome' });
  assert.deepEqual(parseDesktopIntent('Open Spotify please.'), { kind: 'open', target: 'Spotify' });
  assert.equal(parseDesktopIntent('open safari and go to khan academy').kind, 'act');
  assert.deepEqual(parseDesktopIntent('open a new tab and search for photosynthesis'), { kind: 'search', query: 'photosynthesis', site: 'google' });
});
