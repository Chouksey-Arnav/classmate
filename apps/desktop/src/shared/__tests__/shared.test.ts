import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDesktopIntent as p, wantsAnswerNow } from '../intents.ts';
import { depthFor, briefingInstruction, clampImportance } from '../importance.ts';
import { credentialMatchesUrl, normaliseOrigin, findCredential, describeForModel } from '../vault.ts';
import { checkAction, handsOffReason, needsStudent } from '../safety.ts';
import { planOpen, findDesktopApp } from '../apps.ts';
import { desktopSystemPrompt, SAFETY } from '../prompts.ts';
import { fitScreenshot, toScreen, POLICY } from '../agentPolicy.ts';

test('intents: tasks, notes, sketch, camera capture', () => {
  assert.equal(p('Hey Classmate, open my tasks').kind, 'tasks');
  assert.equal(p('tasks').kind, 'tasks');
  assert.equal(p('open my schedule').kind, 'tasks');
  assert.equal(p('open my notes').kind, 'notes');
  assert.equal(p('quick sketch').kind, 'sketch');
  assert.equal(p('click the picture').kind, 'capture');
  assert.equal(p('take the picture').kind, 'capture');
  assert.equal(p("I'm working through some math problems on paper").kind, 'camera');
  assert.equal(p('stop').kind, 'stop');
  assert.equal(p('done').kind, 'done');
  assert.equal(p('I did it!').kind, 'done');
});

test('intents: curly apostrophes (Mac/iPhone smart punctuation)', () => {
  assert.equal(p('I’m working through math on paper').kind, 'camera');
  assert.equal(p('I’m working through math on paper').kind, p("I'm working through math on paper").kind);
  assert.equal(p('what’s on my screen').kind, 'screen');
});

test('intents: pomodoro asks when bare, starts with numbers', () => {
  assert.equal(p('Pomodoro timer').kind, 'pomodoroSetup');
  assert.equal(p('hey classmate pomodoro').kind, 'pomodoroSetup');
  const x = p('pomodoro 50/10');
  assert.equal(x.kind, 'pomodoro');
  if (x.kind === 'pomodoro') assert.deepEqual([x.work, x.rest], [50, 10]);
  assert.deepEqual(p('set a timer for 10 minutes'), { kind: 'timer', minutes: 10 });
});

test('intents: links, open, reminders, memory', () => {
  assert.deepEqual(p('Hey Classmate, save this'), { kind: 'saveLink', name: null, url: null });
  assert.deepEqual(p('save this link as TED Talk link'), { kind: 'saveLink', name: 'TED Talk link', url: null });
  assert.deepEqual(p('open TED Talk link'), { kind: 'open', target: 'TED Talk link' });
  assert.deepEqual(p('open Perplexity'), { kind: 'open', target: 'Perplexity' });
  assert.equal(p('remind me at 9pm to finish bio').kind, 'reminder');
  assert.equal(p('remember that my chem teacher is Mr. Lee').kind, 'remember');
});

test('intents: auto needs the word or an away hint; act is for on-screen chores; screen reads the screen', () => {
  assert.deepEqual(p('auto mode: organize my bio notes'), { kind: 'auto', task: 'organize my bio notes', direct: true });
  assert.equal(p('take care of my history reading notes while I shower').kind, 'auto');
  assert.equal(p('scroll down').kind, 'act');
  assert.equal(p('click the submit button').kind, 'act');
  assert.equal(p('look at my screen and help me with this question').kind, 'screen');
  assert.equal(p('what is osmosis').kind, 'ask');
  assert.equal(p('define photosynthesis').kind, 'ask');
});

test('intents: real homework requests reach Auto mode, never the chat model', () => {
  // These used to go to the chat model, which can only talk: the hands never moved.
  for (const t of ['do my homework', 'can you do my assignment', 'write my essay for me', 'complete my Classroom assignment', 'finish my english essay on google docs', 'fill out this worksheet for me', 'do this for me']) {
    const r = p(t);
    assert.equal(r.kind, 'auto', t);
    assert.ok(!('direct' in r && r.direct), `${t}: inferred, so it asks once`);
  }
  // "open X and do Y" is a job, not an app called "X and do Y".
  assert.equal(p('open google docs and write my essay').kind, 'auto');
  assert.deepEqual(p('open spotify'), { kind: 'open', target: 'spotify' });
  // Said "Auto" themselves: starts straight away; with no job yet it asks what to do.
  assert.deepEqual(p('use auto mode to finish my homework'), { kind: 'auto', task: 'finish my homework', direct: true });
  assert.deepEqual(p('turn on auto mode'), { kind: 'auto', task: '', direct: true });
  assert.deepEqual(p('start auto mode'), { kind: 'auto', task: '', direct: true });
  // Still a question for the tutor, not Auto.
  for (const t of ['help me with my homework', 'explain my homework', 'what is my homework', 'do I have homework']) assert.equal(p(t).kind, 'ask', t);
});

test('intents: timers and tasks never wait on the model', () => {
  for (const [t, m] of [['set a timer for ten minutes', 10], ['set a timer for one hour', 60], ['start a timer for five minutes', 5], ['set an alarm for 10 minutes', 10], ['set a timer for twenty five minutes', 25], ['timer for an hour and a half', 90]] as const) {
    assert.deepEqual(p(t), { kind: 'timer', minutes: m }, t);
  }
  assert.equal(p('set an alarm for 7am').kind, 'ask'); // a clock time, not a countdown
  assert.equal(p('start a timer').kind, 'timerSetup'); // never "open an app called a timer"
  assert.deepEqual(p('stop the timer'), { kind: 'timerControl', action: 'stop' });
  assert.deepEqual(p('cancel my pomodoro'), { kind: 'timerControl', action: 'stop' });
  assert.deepEqual(p('pause the timer'), { kind: 'timerControl', action: 'pause' });
  assert.deepEqual(p('resume the timer'), { kind: 'timerControl', action: 'resume' });
  assert.deepEqual(p('how much time is left'), { kind: 'timerControl', action: 'left' });
  assert.deepEqual(p('stop'), { kind: 'stop' });
  assert.deepEqual(p('save a task to finish my essay'), { kind: 'addTask', text: 'finish my essay' });
  assert.deepEqual(p('save a task called study chemistry'), { kind: 'addTask', text: 'study chemistry' });
  assert.deepEqual(p('Add "study for the chem quiz" to my to-do list.'), { kind: 'addTask', text: 'study for the chem quiz' });
  assert.deepEqual(p('I need to finish my lab report by friday, add that'), { kind: 'addTask', text: 'finish my lab report by friday' });
  assert.equal(p('do you know photosynthesis, add that').kind, 'ask');
  assert.equal(p('call one friend tomorrow').kind, 'ask'); // "one" isn't turned into a number away from a time word
});

test('tone: wants the answer now', () => {
  assert.ok(wantsAnswerNow('ugh just tell me the answer'));
  assert.ok(wantsAnswerNow("idk i'm so lost"));
  assert.ok(wantsAnswerNow('this is due in 10 minutes'));
  assert.ok(!wantsAnswerNow('can you explain how mitosis works'));
});

test('importance scales the briefing', () => {
  assert.equal(depthFor(1).level, 'receipt');
  assert.equal(depthFor(5).level, 'key-points');
  assert.equal(depthFor(10).level, 'study-sheet');
  assert.ok(depthFor(10).maxWords > depthFor(5).maxWords && depthFor(5).maxWords > depthFor(2).maxWords);
  assert.equal(clampImportance('99'), 10);
  assert.equal(clampImportance('x'), 5);
  assert.ok(!briefingInstruction(2, 'Spanish').includes('Flashcards'));
  assert.ok(briefingInstruction(9, 'APUSH').includes('Flashcards'));
  assert.ok(briefingInstruction(9, 'APUSH').includes('Try it yourself'));
});

test('vault: fills only on the saved https site or its subdomains', () => {
  assert.equal(normaliseOrigin('canvas.wcbs.org'), 'canvas.wcbs.org');
  assert.equal(normaliseOrigin('https://Accounts.Google.com/signin'), 'accounts.google.com');
  assert.equal(normaliseOrigin('http://canvas.wcbs.org'), null);
  assert.equal(normaliseOrigin('localhost'), null);
  assert.ok(credentialMatchesUrl('canvas.wcbs.org', 'https://canvas.wcbs.org/login'));
  assert.ok(credentialMatchesUrl('wcbs.org', 'https://canvas.wcbs.org/login'));
  assert.ok(!credentialMatchesUrl('canvas.wcbs.org', 'https://wcbs.org/'));
  assert.ok(!credentialMatchesUrl('canvas.wcbs.org', 'https://canvas.wcbs.org.evil.com/'));
  assert.ok(!credentialMatchesUrl('canvas.wcbs.org', 'https://evil.com/?u=canvas.wcbs.org'));
  assert.ok(!credentialMatchesUrl('canvas.wcbs.org', 'http://canvas.wcbs.org/'));
  assert.ok(!credentialMatchesUrl('canvas.wcbs.org', null));
  assert.ok(!credentialMatchesUrl('canvas.wcbs.org', 'https://canvas.wcbs.org@evil.com/login')); // userinfo trick
  assert.ok(!credentialMatchesUrl('wcbs.org', 'https://evilwcbs.org/')); // prefix lookalike
  assert.ok(credentialMatchesUrl('canvas.wcbs.org', 'https://CANVAS.wcbs.org./')); // case + trailing dot
  const creds = [
    { id: '1', label: 'School Google', origin: 'accounts.google.com', username: 'secret-user', allowInAuto: true },
    { id: '2', label: 'Canvas', origin: 'canvas.wcbs.org', username: 'x', allowInAuto: false },
  ];
  assert.equal(findCredential('my canvas login', creds)?.id, '2');
  assert.equal(findCredential('school google', creds)?.id, '1');
  assert.ok(!describeForModel(creds).includes('secret-user'));
});

test('safety: hands off password managers, terminals, settings; no secrets typed', () => {
  assert.ok(handsOffReason('1Password 8'));
  assert.ok(handsOffReason('Terminal'));
  assert.ok(handsOffReason('System Settings'));
  assert.equal(handsOffReason('Google Chrome'), null);
  assert.deepEqual(checkAction({ kind: 'screenshot', frontApp: 'Terminal' }), { ok: true });
  assert.equal(checkAction({ kind: 'left_click', frontApp: 'Terminal' }).ok, false);
  assert.equal(checkAction({ kind: 'type', text: 'my pw is hunter22', frontApp: 'Chrome', knownSecrets: ['hunter22'] }).ok, false);
  assert.equal(checkAction({ kind: 'type', text: 'sk-ant-abcdefghijklmnopqrstuv', frontApp: 'Chrome' }).ok, false);
  assert.equal(checkAction({ kind: 'type', text: 'The mitochondria', frontApp: 'Google Chrome' }).ok, true);
  assert.ok(needsStudent('Click Submit Assignment'));
  assert.ok(!needsStudent('Open the rubric'));
  assert.ok(needsStudent('Now I will start the quiz'));
  assert.ok(needsStudent('Click Begin attempt'));
  assert.ok(!needsStudent('Type the second paragraph of the essay'));
});

test('apps: installed app first, else web with a spoken reason', () => {
  const none = planOpen('Perplexity', () => false);
  assert.equal(none.how, 'web');
  assert.match(none.say, /Perplexity AI/);
  assert.equal(planOpen('perplexity app', () => true).how, 'app');
  assert.equal(planOpen('wikipedia.org', () => false).how, 'web');
  // Unknown: search for it, never tell the student how to talk ("say save this as…").
  const blorp = planOpen('the blorp app', () => false);
  assert.equal(blorp.how, 'search');
  assert.ok(blorp.how === 'search' && blorp.url.endsWith('q=blorp'));
  assert.doesNotMatch(blorp.say, /next time|say "/i);
  assert.equal(findDesktopApp('my email')?.name, 'Gmail');
});

test('prompts: safety identical to the phone app; logins only in hands modes; tone hint', () => {
  const mobile = readFileSync(new URL('../../../../mobile/src/lib/ai/prompts.ts', import.meta.url), 'utf8');
  assert.ok(mobile.includes(SAFETY), 'SAFETY drifted from apps/mobile/src/lib/ai/prompts.ts');
  const ctx = { memories: [], logins: '- "Canvas" (for canvas.wcbs.org)', wantsAnswer: true };
  assert.ok(!desktopSystemPrompt('ask', ctx).includes('canvas.wcbs.org'));
  assert.ok(desktopSystemPrompt('auto', ctx).includes('canvas.wcbs.org'));
  assert.ok(desktopSystemPrompt('learn', ctx).includes('give the answer straight away'));
  assert.ok(!desktopSystemPrompt('auto', ctx).includes('give the answer straight away'));
  assert.match(desktopSystemPrompt('auto', ctx), /ask_student/);
});

test('agent policy: quick is low effort, auto is high; screenshots fit the API limit', () => {
  assert.equal(POLICY.ask.effort, 'low');
  assert.equal(POLICY.auto.effort, 'high');
  for (const [w, h] of [[5120, 2880], [3024, 1964], [1920, 1080], [1280, 800]]) {
    const f = fitScreenshot(w, h, 2576);
    assert.ok(Math.max(f.width, f.height) <= 2576);
    assert.ok(Math.ceil(f.width / 28) * Math.ceil(f.height / 28) <= 4784, `${w}x${h} -> ${f.width}x${f.height}`);
  }
  const f = fitScreenshot(2880, 1800, 1440);
  assert.deepEqual(toScreen([720, 450], f.scale), [1440, 900]);
});

import { parseCombo, forMac, toXdotool } from '../keys.ts';
test('keys: combos normalise across OSes', () => {
  assert.deepEqual(parseCombo('ctrl+s'), { mods: ['ctrl'], key: 's' });
  assert.deepEqual(parseCombo('Return'), { mods: [], key: 'return' });
  assert.deepEqual(parseCombo('cmd+shift+4'), { mods: ['super', 'shift'], key: '4' });
  assert.deepEqual(parseCombo('alt+Tab'), { mods: ['alt'], key: 'tab' });
  assert.deepEqual(forMac(parseCombo('ctrl+c')), { mods: ['super'], key: 'c' });
  // Switching apps: alt+tab means cmd+tab on a Mac; ctrl+tab (next browser tab) stays as it is.
  assert.deepEqual(forMac(parseCombo('alt+tab')), { mods: ['super'], key: 'tab' });
  assert.deepEqual(forMac(parseCombo('alt+shift+tab')), { mods: ['super', 'shift'], key: 'tab' });
  assert.deepEqual(forMac(parseCombo('ctrl+tab')), { mods: ['ctrl'], key: 'tab' });
  assert.equal(toXdotool(parseCombo('ctrl+Return')), 'ctrl+Return');
  assert.equal(toXdotool(parseCombo('Page_Down')), 'Next');
});

test('wake word: the command is what follows the name', async () => {
  const { afterWakeWord, commandAfter, hasWakeWord, isGrammarWake } = await import('../wakePhrase.ts');
  assert.equal(afterWakeWord('hey classmate open my tasks'), 'open my tasks');
  assert.equal(afterWakeWord('hey class mate open my tasks'), 'open my tasks');
  assert.equal(afterWakeWord('hay classmates pomodoro timer'), 'pomodoro timer');
  assert.equal(afterWakeWord('hey classmate'), '');
  assert.ok(!hasWakeWord('open my tasks'));
  // Only "Hey Classmate" wakes it: the bare name in conversation never does.
  assert.ok(!hasWakeWord('classmate open my tasks'));
  assert.ok(!hasWakeWord('i asked a classmate about the homework'));
  assert.ok(!hasWakeWord('my classmates are loud'));
  assert.ok(hasWakeWord('okay so hey classmate what is osmosis'));
  assert.ok(isGrammarWake('hey classmate'));
  assert.ok(!isGrammarWake('classmate'));
  // Misheard name ("the mate") before the wake moment is dropped by timing; a leftover "mate" is trimmed.
  const words = [{ word: 'the', start: 0.4 }, { word: 'mate', start: 0.7 }, { word: 'open', start: 1.4 }, { word: 'my', start: 1.7 }, { word: 'tasks', start: 1.9 }];
  assert.equal(commandAfter(words, 1.0), 'open my tasks');
  assert.equal(commandAfter(words, 0.6), 'open my tasks');
  assert.equal(commandAfter([], 1), null);
});

import { actionsOf, stripActions } from '../actions.ts';
import { visionNeed } from '../vision.ts';

test('actions: tags become app actions and are never shown or spoken', () => {
  const r = 'Hold your paper up.<look>camera</look> <savelink>Khan quadratics|https://khanacademy.org/q</savelink><auto>Organise my Drive</auto><event>{"title":"Bio test","start":"2026-12-15T09:00","minutes":50}</event><open>https://desmos.com</open>';
  const a = actionsOf(r);
  assert.equal(a.look, 'camera');
  assert.deepEqual(a.links, [{ name: 'Khan quadratics', url: 'https://khanacademy.org/q' }]);
  assert.equal(a.auto, 'Organise my Drive');
  assert.deepEqual(a.events, [{ title: 'Bio test', start: '2026-12-15T09:00', minutes: 50 }]);
  assert.deepEqual(a.open, ['https://desmos.com']);
  assert.equal(stripActions(r).trim(), 'Hold your paper up.');
  // Bad input is dropped, not guessed.
  assert.deepEqual(actionsOf('<savelink>x|javascript:alert(1)</savelink><event>{"title":"x","start":"soon"}</event><look>mic</look>'), { look: null, auto: null, links: [], open: [], events: [], notes: [], quiz: null, tasks: [], keys: [], type: null, do: null });
  // Streaming: a half-written tag never reaches the voice.
  assert.equal(stripActions('Sure. <look>cam', true), 'Sure. ');
  assert.equal(stripActions('Sure. <sav', true), 'Sure. ');
});

test('vision: camera for paper, screen for screen, nothing for plain questions', () => {
  assert.equal(visionNeed("I'm stuck on number 4 on my worksheet"), 'camera');
  assert.equal(visionNeed('can you check my work on paper'), 'camera');
  assert.equal(visionNeed('what does this question on my screen mean'), 'screen');
  assert.equal(visionNeed('is this right?'), 'screen');
  assert.equal(visionNeed('is this right?', 'camera'), 'camera');
  assert.equal(visionNeed('what is osmosis'), null);
  assert.equal(visionNeed('no camera, just tell me what a mitochondrion is'), null);
  // "On paper" and real pages open the camera; an essay called a "paper" does not.
  for (const t of ['I did it on paper, is it right?', 'can you check my paper', 'look at my paper', 'I wrote it down, does this look right', 'help me with number 3 in my textbook', 'what is wrong with my notebook answer', 'read this paper', 'I’m working through this on paper']) {
    assert.equal(visionNeed(t), 'camera', t);
  }
  for (const t of ['help me write my research paper on WW2', 'my english paper is due friday', 'give me a thesis for my paper about climate', 'how do I cite a paper in APA', 'can you outline my paper', 'what was in the newspaper today', 'fix the bug in my jupyter notebook', 'make me a paper airplane', 'who wins rock paper scissors']) {
    assert.equal(visionNeed(t), null, t);
  }
});

test('intents: yes/no answer a pending question; search opens a search', () => {
  assert.equal(p('yeah').kind, 'yes');
  assert.equal(p('Do it.').kind, 'yes');
  assert.equal(p('not now').kind, 'no');
  assert.deepEqual(p('search up photosynthesis'), { kind: 'search', query: 'photosynthesis', site: 'google' });
  assert.deepEqual(p('look up mitosis on youtube'), { kind: 'search', query: 'mitosis', site: 'youtube' });
  assert.equal(p('find the due date on this page').kind, 'act');
});
