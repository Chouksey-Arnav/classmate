// "Set it up, I write it" is the default everywhere, and someone who picks "Finish it for me" keeps it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AUTO_SCOPE_VERSION, DEFAULT_AUTO_SCOPE, moveToSetUp } from '../autoScope.ts';
import { applySynced, syncedSettings } from '../account.ts';
import { autoOffer, parseDesktopIntent } from '../intents.ts';
import { desktopSystemPrompt } from '../prompts.ts';
import type { Settings } from '../types.ts';

const saved = (autoScope: 'finish' | 'prep', layoutVersion: number) => ({ autoScope, layoutVersion });
const DO_IT = 'if they ask you to do it, do it well';
const TEACH = "don't write it for them";

test('auto scope: an old saved file moves to "Set it up, I write it" once', () => {
  assert.equal(DEFAULT_AUTO_SCOPE, 'prep');
  const s = saved('finish', 7);
  moveToSetUp(s);
  assert.deepEqual(s, saved('prep', AUTO_SCOPE_VERSION));
});

test('auto scope: "Finish it for me" picked after the move survives every restart', () => {
  const s = saved('finish', AUTO_SCOPE_VERSION);
  moveToSetUp(s);
  moveToSetUp(s);
  assert.equal(s.autoScope, 'finish');
});

test('auto scope: the store starts new copies on the default, with no old version to move from', () => {
  // store.ts needs Electron, so its defaults are read as text.
  const store = readFileSync(new URL('../../main/store.ts', import.meta.url), 'utf8');
  assert.match(store, /autoScope: DEFAULT_AUTO_SCOPE,/);
  assert.match(store, new RegExp(`layoutVersion: ${AUTO_SCOPE_VERSION},`));
  assert.match(store, /moveToSetUp\(state\.settings\)/);
});

test('auto scope: another computer, or an older copy, can never switch it', () => {
  const s = { autoScope: 'prep', sounds: true } as unknown as Settings;
  assert.equal('autoScope' in syncedSettings(s), false);
  const next = applySynced(s, { autoScope: 'finish', sounds: false });
  assert.equal(next.autoScope, 'prep');
  assert.equal(next.sounds, false, 'the rest still syncs');
});

test('auto scope: Auto sets up by default and never claims the work is ready to submit', () => {
  const p = desktopSystemPrompt('auto', { memories: [] });
  assert.match(p, /PREP ONLY/);
  assert.doesNotMatch(p, /FINISH IT/);
  assert.ok(p.includes(TEACH) && !p.includes(DO_IT));
  assert.doesNotMatch(p, /Read it over, then submit it yourself/);
});

test('auto scope: with "Finish it for me" Auto is not told two opposite things', () => {
  const p = desktopSystemPrompt('auto', { memories: [], autoScope: 'finish' });
  assert.match(p, /FINISH IT/);
  assert.ok(p.includes(DO_IT) && !p.includes(TEACH));
  assert.match(p, /Read it over, then submit it yourself/);
});

test('chat: coaches on homework whatever Auto is set to, in the full and the short prompt', () => {
  for (const autoScope of ['prep', 'finish'] as const)
    for (const mode of ['ask', 'learn'] as const)
      for (const slim of [false, true])
        for (const noHands of [false, true]) {
          const p = desktopSystemPrompt(mode, { memories: [], autoScope, slim, noHands });
          assert.ok(p.includes(TEACH), `${mode} ${autoScope} slim=${slim} noHands=${noHands}`);
          assert.ok(!p.includes(DO_IT));
        }
});

test('chat: typing into their document is never a way round it', () => {
  assert.match(desktopSystemPrompt('ask', { memories: [] }), /never use <type> to put a finished essay/);
});

test('"do my homework" offers to set it up, or to finish it only if they chose that', () => {
  for (const t of ['do my homework', 'write my essay for me', 'finish my english essay on google docs', 'open google docs and write my essay']) {
    const i = parseDesktopIntent(t);
    assert.equal(i.kind, 'auto', t);
    assert.match(autoOffer(t, 'prep'), /set it up so you can write it/, t);
    assert.equal(autoOffer(t, 'finish'), 'Want me to run this on Auto?');
  }
  assert.equal(autoOffer('open google docs and research mitosis', 'prep'), 'Want me to run this on Auto?');
});

test('homework Auto guessed from looser words says it will be set up too', () => {
  for (const t of ['take care of my bio assignment', 'handle my history essay', 'get my math homework done', 'work on my lab report for me', 'answer the worksheet questions while I am in the shower']) {
    assert.equal(parseDesktopIntent(t).kind, 'auto', t);
    assert.match(autoOffer(t, 'prep'), /set it up so you can write it/, t);
  }
  for (const t of ['take care of my calendar', 'handle my downloads folder']) assert.equal(autoOffer(t, 'prep'), 'Want me to run this on Auto?', t);
});

test('auto scope: leaving the writing to them counts as done, and only then', () => {
  const prep = desktopSystemPrompt('auto', { memories: [] });
  assert.doesNotMatch(prep, /NEVER HAND THE JOB BACK/);
  assert.match(prep, /SETTING IT UP IS THE WHOLE JOB/);
  const finish = desktopSystemPrompt('auto', { memories: [], autoScope: 'finish' });
  assert.match(finish, /NEVER HAND THE JOB BACK/);
  assert.doesNotMatch(finish, /SETTING IT UP/);
  for (const p of [prep, finish]) assert.doesNotMatch(p, /SCOPE_LINE|FINISH_LINE|HAND_BACK_LINE/);
});
