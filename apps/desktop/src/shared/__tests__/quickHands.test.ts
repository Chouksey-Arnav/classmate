import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionsOf, stripActions } from '../actions.ts';
import { parseDesktopIntent } from '../intents.ts';
import { checkKeys, MAX_TYPED, splitKeys, typedText } from '../quickHands.ts';
import { desktopSystemBlocks } from '../prompts.ts';

test('quickHands: the shortcuts a reply asks for become real combos on each OS', () => {
  assert.deepEqual(checkKeys('cmd+t', 'darwin'), { ok: true, combo: { mods: ['super'], key: 't' } });
  assert.deepEqual(checkKeys('cmd+t', 'win32'), { ok: true, combo: { mods: ['ctrl'], key: 't' } });
  assert.deepEqual(checkKeys('ctrl+t', 'darwin'), { ok: true, combo: { mods: ['super'], key: 't' } }, 'muscle-memory ctrl+t is cmd+t on a Mac');
  assert.deepEqual(checkKeys('⌘⇧T', 'darwin'), { ok: true, combo: { mods: ['super', 'shift'], key: 't' } });
  assert.deepEqual(checkKeys('Cmd + L', 'darwin'), { ok: true, combo: { mods: ['super'], key: 'l' } });
  assert.deepEqual(checkKeys('return', 'darwin'), { ok: true, combo: { mods: [], key: 'return' } });
  assert.deepEqual(checkKeys('cmd+l', 'linux'), { ok: true, combo: { mods: ['ctrl'], key: 'l' } }, 'cmd+l on Linux is the address bar, not super+l (lock)');
});

test('quickHands: never quits, locks, logs out or deletes with no undo', () => {
  for (const k of ['cmd+q', 'cmd+shift+q', 'cmd+alt+esc', 'cmd+backspace', 'cmd+delete', 'cmd+shift+delete', 'ctrl+cmd+q']) assert.equal(checkKeys(k, 'darwin').ok, false, k);
  for (const k of ['alt+f4', 'ctrl+alt+delete', 'shift+delete']) assert.equal(checkKeys(k, 'win32').ok, false, k);
  // Off a Mac, cmd/win always becomes ctrl, so the Windows key (win+l locks) can never be pressed at all.
  for (const k of ['win+l', 'cmd+l', 'super+d']) {
    const c = checkKeys(k, 'win32');
    assert.ok(c.ok && !c.combo.mods.includes('super'), k);
  }
  for (const k of ['', 'cmd+', 'cmd+banana', 'x'.repeat(60)]) assert.equal(checkKeys(k, 'darwin').ok, false, JSON.stringify(k));
});

test('quickHands: several keys per tag, capped at five; typed text trimmed and capped', () => {
  assert.deepEqual(splitKeys(['cmd+a cmd+c']), ['cmd+a', 'cmd+c']);
  assert.deepEqual(splitKeys(['cmd + t', 'return']), ['cmd+t', 'return']);
  assert.equal(splitKeys(['a b c d e f g']).length, 5);
  assert.equal(typedText('\n  Photosynthesis turns light into sugar.\n'), '  Photosynthesis turns light into sugar.');
  assert.equal(typedText('   '), null);
  assert.equal(typedText('x'.repeat(MAX_TYPED + 10))!.length, MAX_TYPED);
});

test('reply tags: <keys>, <type> and <do> are actions, and never shown or spoken', () => {
  const r = 'Opened a new tab. <keys>cmd+t</keys><type>khan academy</type><keys>return</keys>';
  const a = actionsOf(r);
  assert.deepEqual(a.keys, ['cmd+t', 'return']);
  assert.equal(a.type, 'khan academy');
  assert.equal(a.do, null);
  assert.equal(stripActions(r).trim(), 'Opened a new tab.');
  assert.equal(actionsOf('On it. <do>click the Submit draft button in Google Docs</do>').do, 'click the Submit draft button in Google Docs');
  // Mid-stream, a half-written <type> never reaches the speaker.
  assert.equal(stripActions('Typing it now. <type>The mitochondria is', true).trim(), 'Typing it now.');
  assert.equal(stripActions('Typing it now. <ty', true).trim(), 'Typing it now.');
});

test('prompts: every reply (light ones too) knows it has hands and must not say it cannot', () => {
  for (const slim of [true, false]) {
    const text = desktopSystemBlocks('ask', { memories: [], slim }).stable;
    assert.match(text, /<keys>cmd\+t<\/keys>/, `slim=${slim}`);
    assert.match(text, /NEVER say you can't open/, `slim=${slim}`);
    assert.match(text, /<do>/, `slim=${slim}`);
  }
  // Auto acts through tool calls: tag instructions there would be written out and never run.
  for (const mode of ['auto', 'act'] as const) assert.doesNotMatch(desktopSystemBlocks(mode, { memories: [] }).stable, /<keys>/, mode);
});

test('routing: "type …" and "press …" go to the chat model (instant tags), not the screenshot loop', () => {
  assert.equal(parseDesktopIntent('type a paragraph about photosynthesis').kind, 'ask');
  assert.equal(parseDesktopIntent('press command t').kind, 'ask');
  assert.equal(parseDesktopIntent('click the blue button').kind, 'act');
  assert.equal(parseDesktopIntent('open a new tab').kind, 'act', 'one-shortcut chores still skip the model');
});

test('chores: a browser named inside the phrase still gets the instant shortcut', async () => {
  const { quickChore } = await import('../chores.ts');
  assert.equal(quickChore('open a new chrome tab', 'darwin')?.app, 'Google Chrome');
  assert.equal(quickChore('new safari tab', 'darwin')?.id, 'new-tab');
  assert.equal(quickChore('open a new safari window', 'darwin')?.id, 'new-window');
  assert.equal(quickChore('close this chrome tab', 'darwin')?.app, 'Google Chrome');
  assert.equal(parseDesktopIntent('can you open a new chrome tab').kind, 'act');
});
