// Tests for the wake word (two keys), camera keywords and voice task adding.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptWake, commandFromWakeTurn, confirmsWake, confirmsWakeEarly, isCheckIn, loudEnough, wakeTurnOutcome, type WakeEvidence } from '../wakePhrase.ts';
import { isSnapWord, keywordGrammar, matchKeyword, SNAP_WORDS, CLOSE_CAMERA_WORDS } from '../keywords.ts';
import { parseDesktopIntent as p, taskToAdd } from '../intents.ts';

const ev = (o: Partial<WakeEvidence>): WakeEvidence => ({ grammar: 'hey classmate', final: true, stable: 0, minConf: 0.95, freeHeard: '', loud: true, ...o });

test('wake: needs the phrase, said loud, and sure or backed by the open recognizer', () => {
  assert.equal(acceptWake(ev({})), true); // confident final
  assert.equal(acceptWake(ev({ loud: false })), false); // TV across the room
  assert.equal(acceptWake(ev({ grammar: 'hey' })), false);
  assert.equal(acceptWake(ev({ minConf: 0.6 })), false); // unsure and the open recognizer heard nothing name-like
  assert.equal(acceptWake(ev({ minConf: 0.6, freeHeard: 'hey class mate' })), true);
  assert.equal(acceptWake(ev({ minConf: 0.3, freeHeard: 'hey classmate' })), false);
  // A single partial is never enough (the old false-wake bug); two stable partials plus the name are.
  assert.equal(acceptWake(ev({ final: false, stable: 1, freeHeard: 'classmate' })), false);
  assert.equal(acceptWake(ev({ final: false, stable: 2, freeHeard: 'classmate' })), true);
  assert.equal(acceptWake(ev({ final: false, stable: 2, freeHeard: 'the cat sat' })), false);
  // Steady for three partials: wake even if the open model lagged (the early Whisper check guards the screen).
  assert.equal(acceptWake(ev({ final: false, stable: 3, freeHeard: '' })), true);
  assert.equal(acceptWake(ev({ final: false, stable: 3, freeHeard: '', loud: false })), false);
});

test('wake: loudness is relative to the room', () => {
  assert.equal(loudEnough(0.02, 0.001), true);
  assert.equal(loudEnough(0.01, 0.001), false);
  assert.equal(loudEnough(0.03, 0.01), false); // noisy room: needs 4x the noise floor
});

test('wake: Whisper must confirm the phrase', () => {
  for (const t of ['Hey Classmate, what is mitosis?', 'hey class mate', 'Hey, glass made. Explain this.', 'Classmate, help', 'okay classmate', 'Hey Classmates, what time is it', 'Classmate.']) assert.equal(confirmsWake(t), true, t);
  for (const t of ['They passed the class', 'my classmate said hi', 'hey there', 'Thank you.', '', 'I asked a classmate about it', 'okay classmates, open your books', 'Classmates are so annoying', 'Classmate said the test is friday', 'they had a classmate over']) assert.equal(confirmsWake(t), false, t);
  assert.equal(commandFromWakeTurn('Hey Classmate, what is mitosis?'), 'what is mitosis?');
  assert.equal(commandFromWakeTurn('Hey, glass made. Explain this.'), 'Explain this.');
});

test('camera keywords: longest phrase wins, grammar is deduped', () => {
  const all = [...SNAP_WORDS, ...CLOSE_CAMERA_WORDS];
  assert.equal(matchKeyword('take a picture', all), 'take a picture');
  assert.equal(matchKeyword('ok snap it now', all), 'snap it');
  assert.equal(matchKeyword('close the camera', all), 'close the camera');
  assert.equal(matchKeyword('the [unk]', all), null);
  assert.equal(isSnapWord('cheese'), true);
  assert.equal(isSnapWord('cancel'), false);
  const g = JSON.parse(keywordGrammar(['Snap', 'snap', 'take it'])) as string[];
  assert.deepEqual(g, ['snap', 'take it', '[unk]']);
});

test('intents: camera and snap', () => {
  for (const t of ['pull up the camera', 'open camera', 'camera', 'let me show you my worksheet', 'can you see my paper', 'look at my worksheet']) assert.equal(p(t).kind, 'camera', t);
  for (const t of ['snap', 'take the picture', 'take a photo', 'capture']) assert.equal(p(t).kind, 'capture', t);
});

test('intents: adding tasks by voice', () => {
  assert.deepEqual(p('add finish the chem lab to my tasks'), { kind: 'addTask', text: 'finish the chem lab' });
  assert.deepEqual(p('Add to my daily to-dos, read chapter 5.'), { kind: 'addTask', text: 'read chapter 5' });
  assert.deepEqual(p('add to my to do list'), { kind: 'addTask', text: '' });
  assert.equal(p('todo: lab report thursday').kind, 'addTask');
  assert.equal(p('put essay draft on my to-do list for friday').kind, 'addTask');
  // What Whisper actually heard for "Add finish the chemistry lab report to my tasks for Thursday at 7".
  assert.equal(taskToAdd('I had finished the chemistry lab report to my tasks for Thursday at 7.'), 'finish the chemistry lab report for Thursday at 7');
  // Not tasks.
  assert.equal(p('add salt to the water').kind, 'ask');
  assert.equal(p('add 5 and 7').kind, 'ask');
  assert.equal(p('I had a sandwich').kind, 'ask');
  assert.equal(p('task').kind, 'tasks');
  assert.equal(p('show my daily to-dos').kind, 'tasks');
});

test('open any installed app by what they say', async () => {
  const { matchInstalledApp } = await import('../apps.ts');
  const apps = [
    { name: 'GarageBand', path: '/Applications/GarageBand.app' },
    { name: 'Visual Studio Code', path: '/Applications/Visual Studio Code.app' },
    { name: 'Adobe Photoshop 2026', path: '/Applications/Adobe Photoshop 2026/Adobe Photoshop 2026.app' },
    { name: 'Microsoft Teams', path: 'C:\\...\\Microsoft Teams.lnk' },
    { name: 'zoom.us', path: '/Applications/zoom.us.app' },
    { name: 'Minecraft Launcher', path: '/Applications/Minecraft Launcher.app' },
    { name: 'Minecraft Launcher Helper', path: '/x' },
    { name: 'Notes', path: '/System/Applications/Notes.app' },
    { name: 'Logic Pro', path: '/Applications/Logic Pro.app' },
  ];
  const m = (t: string) => matchInstalledApp(t, apps)?.name ?? null;
  assert.equal(m('garage band'), 'GarageBand');
  assert.equal(m('GarageBand app'), 'GarageBand');
  assert.equal(m('vs code'), 'Visual Studio Code');
  assert.equal(m('photoshop'), 'Adobe Photoshop 2026');
  assert.equal(m('teams'), 'Microsoft Teams');
  assert.equal(m('minecraft'), 'Minecraft Launcher');
  assert.equal(m('logic'), 'Logic Pro');
  assert.equal(m('the notes app'), 'Notes');
  assert.equal(m('a'), null);
  assert.equal(m('my homework'), null);
  assert.equal(m('pro'), null);
});

test('wake: "Hey Classmate" alone, or "are you listening?", keeps listening for the question', () => {
  for (const t of ['Hey Classmate.', 'Hey Classmate', 'Hey, Classmate, are you listening?', 'Hey Classmate, is it listening?', 'hey classmate you there', 'Hey Classmate... um', 'Hey Classmate, can you hear me?', 'Hey classmate, hello?']) {
    assert.deepEqual(wakeTurnOutcome(t), { kind: 'listen' }, t);
  }
  assert.deepEqual(wakeTurnOutcome('Hey Classmate, what is mitosis?'), { kind: 'command', text: 'what is mitosis?' });
  assert.deepEqual(wakeTurnOutcome('Hey Classmate, is it listening to music bad for studying?'), { kind: 'command', text: 'is it listening to music bad for studying?' }, 'a real question that starts the same way');
  assert.deepEqual(wakeTurnOutcome('my classmate said hi'), { kind: 'dismiss' });
  assert.deepEqual(wakeTurnOutcome(''), { kind: 'dismiss' });
  assert.equal(isCheckIn(''), true);
  assert.equal(isCheckIn('explain photosynthesis'), false);
});

test('early wake check: the pill shows nothing until "Hey Classmate" is heard', () => {
  for (const t of ['Hey Classmate', 'hey, class', 'Hey classmate, what', 'Classmate,']) assert.equal(confirmsWakeEarly(t), true, t);
  for (const t of ['I asked a classmate', 'hey can I borrow your class notes', 'my classmate', '']) assert.equal(confirmsWakeEarly(t), false, t);
});
