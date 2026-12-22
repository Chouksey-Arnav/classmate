// Classmate desktop: main process. Owns storage, secrets, the model calls, the hands, reminders and windows.
import { addMemory } from './memory.ts';
import { connectGmail, startGmailSync, stopGmail, syncGmail } from './gmail.ts';
import { factsFrom } from '../shared/learn.ts';
import { cleanRoutine, findMemory, findTask, firstWeekday, focusPlan, nextRepeat, repeatFrom, routineFor, routineLine, splitRepeat, taskLines, type Repeat, type Routine } from '../shared/assist.ts';
import { randomInt } from 'node:crypto';
import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, powerMonitor, screen, session, shell, systemPreferences, Tray } from 'electron';
import { join } from 'node:path';
import { looksSensitive, redact } from '../../../mobile/src/lib/guardrails.ts';
import { sortPastedLinks } from '../shared/pasteLinks.ts';
import { autoSetupMissing, cleanSheet, passwordInSheet, setupNeededText, SHEET_MIN } from '../shared/autoSetup.ts';
import { fishSpeech, fishVoiceId, validateFishKey } from '../../../mobile/src/lib/voice/fish.ts';
import { formatWhen, parseWhen } from '../../../mobile/src/lib/plan/when.ts';
import { brokenVisuals, toVisual } from '../../../mobile/src/lib/ai/rich.ts';
import { wantsDrawing } from '../shared/effort.ts';
import { stripActions } from '../shared/actions.ts';
import { splitTasks } from '../shared/intents.ts';
import { isBrowser, isSmallChore, quickChore, type Chore } from '../shared/chores.ts';
import { openedLine, openLane, type OpenLane, type OpenStep } from '../shared/openLane.ts';
import { checkKeys, typedText } from '../shared/quickHands.ts';
import { checkAction } from '../shared/safety.ts';
import { parseCombo } from '../shared/keys.ts';
import { briefingInstruction, briefingMaterial, clampImportance, splitNoteTitle } from '../shared/importance.ts';
import { normaliseOrigin } from '../shared/vault.ts';
import { quizRequest } from '../shared/prompts.ts';
import { balanceQuiz, parseQuizReply, reviewNote, rng, type Quiz, type QuizDraft } from '../shared/quiz.ts';
import { GeminiAgent } from './geminiAgent.ts';
import { connectClassroom, startClassroomSync, syncClassroom } from './classroom.ts';
import { pullTasks, pushAllPending, pushTask, pushToday, removeTaskEvent, taskSyncError, tasksChangedElsewhere } from './taskCalendar.ts';
import type { Cue, Run, State, Task } from '../shared/types.ts';
import { Agent } from './agent.ts';
import { ClassmateError, complete, geminiCatalog, geminiLimits, streamAnswer, validateAnthropicKey, validateGeminiKey, warmClaude, type Turn } from './ai.ts';
import { cleanPicks } from '../shared/geminiModels.ts';
import { buildContext } from './context.ts';
import { addEvent, calendarConfigured, calendarConnected, connectCalendar, disconnectCalendar, setGoogleClient, upcomingEvents } from './calendar.ts';
import { getHands, pointerByClassmate, pressedByClassmate } from './hands/index.ts';
import { NO_HANDS_REASON } from './hands/store.ts';
import { STORE_PARAKEET } from '../shared/storeModels.ts';
import { openPage, openTarget, openUrl } from './launcher.ts';
import { pageOpenedLine, pageToOpen, type PageOpen } from '../shared/openNow.ts';
import { pageAsk, type PageAsk } from '../shared/pageAsk.ts';
import { ACCESSIBILITY_OFF, pageLane } from './pageLane.ts';
import { pageLastProblem, readBrowserPage } from './hands/page.ts';
import { handsSelftest } from './handsSelftest.ts';
import { checkHands } from './handsCheck.ts';
import { installedApps } from './installedApps.ts';
import { matchInstalledApp } from '../shared/apps.ts';
import { linksNoteBody, linksNoteTitle, wantsLinks, withNoteLinks } from '../shared/linksNote.ts';
import { CONTROL_DECLINED, HANDS_STALE, helpWithAccessibility, pageHandsMissing, handsMissing, missingPermissions, permissionStatusLive, requestAll, screenNeedsRestart, requestPermission, resetPermission, initBrowsersAsked, revokeControl, whenControlAllowed, type PermissionKind } from './permissions.ts';
import { captureScreen } from './screen.ts';
import { accountsConfigured, deleteAccount, devices, exportAccount, finishSignUp, recordFocus, refreshAccount, revokeDevice, setProfile, signOut, startAccountSync, startSignIn, verifyCode } from './account.ts';
import { allVaultPasswords, encryptionWorks, getSecret, hasSecret, initSecrets, secureAvailable, setSecret, unlockVault } from './secrets.ts';
import { fadeOnQuit } from './fade.ts';
import { can, capabilityOf, distributionInfo, isMas } from './distribution.ts';
import { checkForUpdates, installNow, installOnQuit, nudgeUpdater, onUpdateState, startUpdater, updateNow, updateState } from './updater.ts';
import { osNotify, reschedule, startPomodoro, startScheduler, stopPomodoro } from './scheduler.ts';
import { setRemoteTaskHook } from './sync.ts';
import { flush, getState, id, loadStore, onChange, update } from './store.ts';
import { downloadModel, modelReady, registerModelScheme, serveModel } from './wakeModel.ts';
import { nativeAsrAvailable, stopNative, transcribeNative, warmNative } from './asr/native.ts';
import { BEST_WHISPER, downloadParakeet, downloadWhisper, isWhisperId, megabytes, parakeetDir, parakeetProgress, parakeetReady, whisperOnDisk, whisperReady, whisperUpgradeAvailable } from './voiceModel.ts';
import { isParakeetId, PARAKEET_MODELS, parakeetMegabytes, pickParakeet, type ParakeetId } from '../shared/parakeet.ts';
import { clashes, doubleTapMod, isDoubleTap, shortcutHowTo, SHORTCUTS, validAccelerator, type ShortcutName } from '../shared/accelerator.ts';
import { tapsSupported, tapStatus, watchTaps } from './modTaps.ts';
import { cleanDictation } from '../shared/dictation.ts';
import { rmSync } from 'node:fs';
import { appWindow, broadcast, closeQuizWindow, closeTimerWindow, quizWindow, earsWindow, handsBusy, pinWindow, placePresence, presence, presenceGrab, presencePassThrough, reassertFloating, sendTo, setPlacement, surfaces, sizePresence, sketchWindow, tasksWindow, timerWindow, copyChipWindow } from './windows.ts';
import { typingFocus } from '../shared/typingFocus.ts';
import { mmss, pause as pausePomo, phaseAt, resume as resumePomo } from '../../../mobile/src/lib/plan/pomodoro.ts';
import { CLASSMATE_VOICE_PAUSED } from '../shared/features.ts';
import { autoEngine, NO_AUTO_ENGINE } from '../shared/autoEngine.ts';

registerModelScheme();
if (!app.requestSingleInstanceLock()) app.quit();

// ---------- helpers ----------
type WakeTiming = { key1: number; shown: number | null; speechEnd: number | null; transcribed: number | null; outcome: string };
let lastWakeTiming: (WakeTiming & { at: number }) | null = null;
const cue = (c: Cue) => sendTo('presence', 'cue', c);
const say = (text: string) => sendTo('presence', 'speak', text);
function summon(reason: 'shortcut' | 'reminder' | 'auto' | 'ask' | 'pomodoro' = 'shortcut', card?: unknown) {
  const win = presence();
  if (!win.isVisible()) placePresence();
  win.showInactive();
  if (reason === 'shortcut') win.focus();
  win.webContents.send('presence:show', { reason, card });
}
/** The little Classmate icon in the bottom-right corner, there whenever Classmate isn't talking. */
function showOrb() {
  const s = getState().settings;
  if (!s.onboarded || !s.showOrb) return;
  const win = presence();
  if (!win.isVisible()) {
    placePresence();
    win.showInactive();
  }
}
function applyLoginItem() {
  const on = getState().settings.onboarded && getState().settings.openAtLogin;
  // Opened at login: start quietly as the corner icon (macOS reports it; Windows gets an argument).
  app.setLoginItemSettings({ openAtLogin: on, args: ['--login'] });
}
const openedAtLogin = () => process.argv.includes('--login') || (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin);
const publicState = (s: State) => s; // secrets never live in State, so the whole thing is safe to send

// ---------- Auto / hands runs ----------
const agents = new Map<string, Agent>();
const pendingPhoto = new Map<string, (img: string | null) => void>();
/** Ask the hub to open the camera, wait for a steady page, and hand back the photo (null if they closed it). */
function takePhoto(reason: string): Promise<string | null> {
  const reqId = id();
  return new Promise((resolve) => {
    pendingPhoto.set(reqId, resolve);
    handsBusy(false);
    summon('auto', undefined);
    sendTo('presence', 'camera:request', { reqId, reason });
    setTimeout(() => {
      if (pendingPhoto.has(reqId)) {
        pendingPhoto.delete(reqId);
        resolve(null);
      }
    }, 90_000);
  }).finally(() => agents.size && handsBusy(true)) as Promise<string | null>;
}
const pendingAsk = new Map<string, (answer: string) => void>();
const pendingConfirm = new Map<string, (ok: boolean) => void>();
const pendingLogin = new Map<string, (label: string | null) => void>();

function patchRun(runId: string, fn: (r: Run) => void) {
  update((s) => {
    const r = s.runs.find((x) => x.id === runId);
    if (r) fn(r);
  });
}

/** Who runs Auto mode. Gemini needs nothing but a Gemini key; Claude runs it only when the student picked Claude AND
 *  saved an Anthropic key. "Claude" picked with no Anthropic key never blocks Auto: it runs on Gemini. */
// ---------- guests ----------
// Without an account (a guest), Notes and Tasks work and that's it: asking Classmate, Auto mode, quizzes, Classmate
// Voice, links and logins need a free account. Checked here, in main, so no window can get round it. A build with
// no account server switched on can't sign anyone in, so it never locks anything.
export const isGuest = () => accountsConfigured() && !getState().account;
function requireAccount(what: string) {
  if (!isGuest()) return;
  openAppTab('home');
  throw new ClassmateError(`${what} needs a free Classmate account. It takes 30 seconds: your email and a code. Notes and Tasks work without one.`);
}

/** Is this front-app name Classmate itself? (The dev build runs as "Electron".) */
const ownApp = (name: string | null) => !!name && (name === app.getName() || /^classmate$/i.test(name) || (!app.isPackaged && /^electron$/i.test(name)));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The run was started from Classmate's own window, so Classmate is the front app and the hands-off list refuses every
 * click and key ("Classmate doesn't touch Classmate itself"). On macOS minimizing our window (handsBusy) does NOT hand
 * focus to the app underneath; hiding the app does. The pill comes straight back without taking focus.
 */
async function handFocusBack(front: string | null): Promise<string | null> {
  const pill = presence();
  // The pill is a non-activating panel: typing in it leaves the browser the front app, but the pill keeps the keyboard.
  // Let go of it, or our own cmd+T lands in the pill instead of the browser.
  if (pill.isFocused()) {
    pill.blur();
    await sleep(60);
  }
  if (!ownApp(front)) return front;
  const pillShown = pill.isVisible();
  if (process.platform === 'darwin') app.hide();
  else for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.isFocused()) w.minimize();
  await sleep(350);
  if (pillShown && !pill.isDestroyed()) pill.showInactive();
  return getHands().frontApp().catch(() => null);
}

/** A browser chore that is one shortcut ("open a new tab"): the app presses the keys. No model, no screenshot. */
async function runChore(task: string, chore: Chore): Promise<string> {
  for (const a of agents.values()) a.stop(); // one pair of hands at a time
  const run: Run = { id: id(), mode: 'act', task, status: 'running', startedAt: Date.now(), steps: [] };
  update((s) => {
    s.runs.unshift(run);
    s.runs = s.runs.slice(0, 50);
  });
  const hands = getHands();
  try {
    let front = await handFocusBack(await hands.frontApp().catch(() => null));
    if (chore.app && front !== chore.app) {
      await hands.openApp(chore.app);
      await sleep(450);
      front = await hands.frontApp().catch(() => null);
    }
    let done = chore.done;
    if (isBrowser(front)) {
      const check = checkAction({ kind: 'key', frontApp: front });
      if (!check.ok) throw new ClassmateError(check.reason);
      await hands.key(chore.combo);
    } else if (chore.startsBrowser) {
      // No browser in front: a new tab or window is the browser opening on a fresh page.
      await openUrl('https://www.google.com');
      done = 'Opened your browser on a new page';
    } else {
      throw new ClassmateError(`Your browser isn’t in front${front ? ` (${front} is)` : ''}, so there’s no page for that. Click into the browser and ask again.`);
    }
    patchRun(run.id, (r) => {
      r.status = 'done';
      r.summary = `${done}.`;
      r.endedAt = Date.now();
      r.steps.push({ at: Date.now(), kind: 'action', text: done });
    });
    cue('answer-handoff');
    summon('ask', { type: 'done', runId: run.id, text: `${done}.` });
  } catch (e) {
    const msg = (e as Error).message;
    patchRun(run.id, (r) => {
      r.status = 'error';
      r.endedAt = Date.now();
      r.steps.push({ at: Date.now(), kind: 'error', text: msg });
    });
    cue('retry');
    summon('ask', { type: 'error', runId: run.id, text: msg });
  }
  return run.id;
}

/**
 * The chat reply's own hands (<keys>, <type>; shared/quickHands.ts): press a shortcut or paste text the model wrote
 * into the app under Classmate. No model call, no screenshot. Same gates as Auto: Accessibility, the hands-off apps,
 * and never typing a saved password or key.
 */
async function quickHands({ keys = [], text = null }: { keys?: string[]; text?: string | null }): Promise<string> {
  const combos = [];
  for (const k of keys.slice(0, 5)) {
    const c = checkKeys(String(k), process.platform);
    if (!c.ok) throw new ClassmateError(c.reason);
    combos.push(c.combo);
  }
  const words = typedText(text);
  if (!combos.length && !words) return '';
  const missing = await handsMissing();
  if (missing) {
    // Without Accessibility macOS drops every key silently. Leave the text on the clipboard so it isn't lost.
    if (words) await clipboard.writeText(words);
    if (!isMas()) openAppTab('settings:permissions'); // App Store copy: nothing there to switch on
    throw new ClassmateError(words ? `${missing} I copied the text, so ⌘V pastes it.` : missing);
  }
  for (const a of agents.values()) a.stop(); // one pair of hands at a time
  const hands = getHands();
  let front = await handFocusBack(await hands.frontApp().catch(() => null));
  if (words && getState().credentials.length) await unlockVault().catch(() => {});
  const known = getState().credentials.length ? allVaultPasswords(getState().credentials.map((c) => c.id)) : [];
  for (const combo of combos) {
    const check = checkAction({ kind: 'key', frontApp: front, text: [...combo.mods, combo.key].join('+'), knownSecrets: known });
    if (!check.ok) throw new ClassmateError(check.reason);
    await hands.key(combo);
    await sleep(140); // let a new tab or window open before the next key or the paste lands
    front = await hands.frontApp().catch(() => front);
  }
  if (words) {
    const check = checkAction({ kind: 'type', frontApp: front, text: words, knownSecrets: known });
    if (!check.ok) throw new ClassmateError(check.reason);
    // Paste: a whole essay lands at once and exactly (typing it key by key takes minutes and drops characters in
    // web editors). The student's clipboard comes back afterwards.
    const before = await clipboard.readText();
    await clipboard.writeText(words);
    await hands.key(parseCombo(process.platform === 'darwin' ? 'cmd+v' : 'ctrl+v'));
    setTimeout(() => void (async () => (await clipboard.readText()) === words && (await clipboard.writeText(before)))(), 800);
  }
  return front ?? '';
}

/** Open each target the way "open X" always has (launcher.ts: saved link, installed app, else the website). */
async function openAll(opens: OpenStep[]): Promise<string[]> {
  const done: string[] = [];
  for (const o of opens) {
    if (o.kind === 'url' || o.kind === 'link') await openUrl(o.target);
    else await openTarget(o.target);
    done.push(o.label);
  }
  return done;
}

/** "Open Classroom and Quizlet" with nothing else to do: no model, no screenshot, no key, no account. */
const runOpens = (task: string, lane: OpenLane) =>
  runInstant(task, async () => {
    await openAll(lane.opens);
    return openedLine(lane.opens);
  });

/** "Open YouTube in a new tab", "open google.com in Chrome": one page, opened by the system (shared/openNow.ts). */
const runPage = (task: string, page: PageOpen) =>
  runInstant(task, async () => {
    const note = await openPage(page);
    return note ? note.replace(/\.$/, '') : pageOpenedLine(page);
  });

/** Something the app does itself in well under a second, kept in the run history like any other job. */
async function runInstant(task: string, act: () => Promise<string>): Promise<string> {
  const run: Run = { id: id(), mode: 'act', task, status: 'running', startedAt: Date.now(), steps: [] };
  update((s) => {
    s.runs.unshift(run);
    s.runs = s.runs.slice(0, 50);
  });
  try {
    const done = await act();
    patchRun(run.id, (r) => {
      r.status = 'done';
      r.summary = `${done}.`;
      r.endedAt = Date.now();
      r.steps.push({ at: Date.now(), kind: 'action', text: done });
    });
    cue('answer-handoff');
    summon('ask', { type: 'done', runId: run.id, text: `${done}.` });
  } catch (e) {
    const msg = (e as Error).message;
    patchRun(run.id, (r) => {
      r.status = 'error';
      r.endedAt = Date.now();
      r.steps.push({ at: Date.now(), kind: 'error', text: msg });
    });
    cue('retry');
    summon('ask', { type: 'error', runId: run.id, text: msg });
  }
  return run.id;
}

// ---------- helper tools (Auto mode's list_tasks, complete_task, remind_me, snooze_reminder, forget, start_focus,
// save_routine). Rules in shared/assist.ts; these do the saving. Each returns one line for the model. ----------
function completeTask(taskId: string): Task | undefined {
  let done: Task | undefined;
  update((s) => {
    const t = s.tasks.find((x) => x.id === taskId);
    if (t && !t.done) ((t.done = true), (t.doneAt = Date.now()), (done = t));
  });
  if (done) queueNextRepeat(done);
  reschedule();
  if (done) void pushTask(done.id);
  return done;
}

/** A repeating reminder's next time, as a new task (sync-safe: the old one stays as it is everywhere). Once only:
 *  ringing and then being checked off doesn't queue two. */
function queueNextRepeat(t: Task) {
  if (!t.repeat || !t.at) return;
  const already = getState().tasks.some((x) => x.id !== t.id && !x.done && x.repeat === t.repeat && x.title === t.title && (x.at ?? 0) > t.at!);
  if (already) return;
  const next: Task = { id: id(), title: t.title, at: nextRepeat(t.at, t.repeat, Date.now()), dayOnly: t.dayOnly, done: false, createdAt: Date.now(), source: t.source, repeat: t.repeat };
  update((s) => s.tasks.unshift(next));
  reschedule();
  void pushTask(next.id);
}

const helperHooks = {
  listTasks: () => taskLines(getState().tasks, (at) => formatWhen(at, new Date())),
  completeTask: (asked: string) => {
    const t = findTask(getState().tasks, asked);
    if (!t) return `No single open task matches “${asked}”. Call list_tasks and use the exact title.`;
    completeTask(t.id);
    cue('seal');
    return `Checked off “${t.title}”.`;
  },
  remindMe: (what: string, when: string, repeat?: string) => {
    const { task, say } = addTask(`${what} ${when}`.trim(), 'auto', repeatFrom(repeat));
    return task.at ? say : `${say} It had no time I could read, so there's no reminder. Give a time like "8pm" or "fri 7am".`;
  },
  snooze: (asked: string, minutes: number) => {
    const t = findTask(getState().tasks, asked);
    if (!t) return `No single open task matches “${asked}”. Call list_tasks and use the exact title.`;
    const m = Math.min(24 * 60, Math.max(1, Math.round(Number(minutes) || 10)));
    update((s) => void s.tasks.forEach((x) => x.id === t.id && ((x.at = Date.now() + m * 60_000), (x.dayOnly = undefined), (x.remindedAt = undefined))));
    reschedule();
    void pushTask(t.id);
    return `Snoozed “${t.title}” for ${m} minutes.`;
  },
  forget: (asked: string) => {
    const m = findMemory(getState().memories, asked);
    if (!m) return `Nothing in Memory matches “${asked}” on its own. The student can remove it in the Memory tab.`;
    update((s) => void (s.memories = s.memories.filter((x) => x.id !== m.id)));
    return `Forgot “${m.text}”.`;
  },
  startFocus: (minutes: number, rounds: number, label?: string) => {
    const p = focusPlan(minutes, rounds);
    startPomodoro(p.work, p.rest, p.rounds, label?.slice(0, 40) || undefined, false, getState().settings.pomodoroFloat === 'float');
    syncTimer();
    return p.rounds > 1 ? `Started ${p.rounds} rounds of ${p.work} minutes focus, 5-minute breaks between.` : `Started a ${p.work}-minute focus timer.`;
  },
  saveRoutine: (name: string, steps: string[]) => saveRoutine(name, steps),
};

function saveRoutine(name: string, steps: string[]): string {
  const r = cleanRoutine(name, steps);
  if ('error' in r) return r.error;
  update((s) => {
    const rest = (s.routines ?? []).filter((x) => x.name.toLowerCase() !== r.name.toLowerCase());
    s.routines = [{ id: id(), name: r.name, steps: r.steps, createdAt: Date.now() }, ...rest].slice(0, 20);
  });
  return `Saved “${r.name}”: ${routineLine(r)}. Say “${r.name}” any time and it runs at once.`;
}

/** A saved routine, replayed by Classmate itself: no model, no credits, a second or two. */
async function runRoutine(task: string, r: Routine): Promise<string> {
  const run: Run = { id: id(), mode: 'act', task, status: 'running', startedAt: Date.now(), steps: [] };
  update((s) => void ((s.runs = [run, ...s.runs].slice(0, 50))));
  const log = (text: string, kind: 'action' | 'error' = 'action') => patchRun(run.id, (x) => x.steps.push({ at: Date.now(), kind, text }));
  const failed: string[] = [];
  for (const st of r.steps) {
    if ('open' in st) {
      try {
        log(await openTarget(st.open));
        await new Promise((res) => setTimeout(res, 350)); // let each app/tab come up before the next
      } catch (e) {
        failed.push(st.open);
        log((e as Error).message, 'error');
      }
    } else {
      log(helperHooks.startFocus(st.focus, 1, r.name));
      openAppTab('pomodoro');
    }
  }
  const summary = failed.length ? `Ran “${r.name}”, but couldn’t open ${failed.join(', ')}.` : `Ran “${r.name}”: ${routineLine(r)}.`;
  patchRun(run.id, (x) => ((x.status = failed.length === r.steps.length ? 'error' : 'done'), (x.summary = summary), (x.endedAt = Date.now())));
  cue('answer-handoff');
  summon('ask', { type: 'done', runId: run.id, text: summary });
  return run.id;
}

/** A page click or copy with no model. Returns the run's id, or null to hand the request to the model. */
async function runPageLane(task: string, ask: PageAsk): Promise<string | null> {
  if (process.platform !== 'darwin') return null;
  if (!can('pageAccessibility')) {
    // Mac App Store copy: the sandbox has no page tree, so this goes to act mode (which asks for the yes and the
    // PostEvent privilege itself). Logged, and listed in Settings → Permissions; never a hidden switch.
    console.log(`[page-lane] App Store copy, handing “${task.slice(0, 80)}” to act mode`);
    return null;
  }
  const missing = await pageHandsMissing();
  if (missing === 'control') throw new ClassmateError(CONTROL_DECLINED);
  const retry = () => {
    // The student just switched Accessibility on for this: do what they asked, once, without asking them again.
    osNotify('Classmate can click now', 'Accessibility is on. Doing what you asked.', () => undefined);
    void startRun('act', task).catch((e) => osNotify('Classmate couldn’t do that', (e as Error).message, () => undefined));
  };
  if (missing === 'accessibility') {
    void helpWithAccessibility(retry);
    throw new ClassmateError(ACCESSIBILITY_OFF);
  }
  if (missing === 'stale') {
    openAppTab('settings:permissions');
    throw new ClassmateError(HANDS_STALE);
  }
  for (const a of agents.values()) a.stop(); // one pair of hands at a time
  const front = await getHands().frontApp().catch(() => null);
  const r = await pageLane(ask, front);
  if ('fallback' in r) {
    console.log(`[page-lane] handing “${task.slice(0, 80)}” to the model: ${r.fallback}`);
    return null;
  }
  if ('problem' in r) {
    console.warn(`[page-lane] ${r.fix}: ${r.problem}`);
    if (r.fix === 'accessibility') void helpWithAccessibility(retry);
    else openAppTab('settings:permissions');
    throw new ClassmateError(r.problem);
  }
  return runInstant(task, async () => r.done);
}

async function startRun(mode: 'auto' | 'act', task: string): Promise<string> {
  // "Open a new tab" is one shortcut: no model, no screenshot, no key and no account needed (shared/chores.ts). The
  // account check used to come first, so a guest saying "open a new tab" got a sign-up card instead of a tab.
  const chore = quickChore(task, process.platform);
  // "Open YouTube in a new tab", "open google.com in Chrome": one page, opened by the system with no model at all.
  // These used to reach the model (and on Auto, a screenshot loop that could take minutes for one tab).
  const page = chore ? null : pageToOpen(task, getState().links);
  if (page) return runPage(task, page);
  // A saved routine ("homework time") replays its steps with no model at all.
  const routine = chore ? null : routineFor(task, getState().routines ?? []);
  if (routine) return runRoutine(task, routine);
  // "Click the Unit 3 link", "open the second link", "copy the paragraph about mitosis": the app reads the page in
  // front and does it, no model (main/pageLane.ts). Only when the words don't pick out one thing does it go on to the
  // model below. Works the same on Auto and off it.
  // A saved link or app by that name ("open TED Talk link") is the launcher's, below, not something on the page.
  const onPage = chore || page || openLane(task, getState().links, (n) => !!matchInstalledApp(n, installedApps()))?.opens.length ? null : pageAsk(task);
  if (onPage) {
    const done = await runPageLane(task, onPage);
    if (done) return done;
  }
  // "Open Classroom and Quizlet, then …": the opens need no model (shared/openLane.ts). With nothing after them it's
  // done here, like a chore; otherwise the rest goes to the model once the gates below pass, on the page it needs.
  const lane = chore ? null : openLane(task, getState().links, (n) => !!matchInstalledApp(n, installedApps()));
  if (lane && !lane.rest) return runOpens(task, lane);
  // Mac App Store copy: everything past here takes the mouse and keyboard, which that copy never does. Refused here,
  // before the account, setup and AI checks, so the reason is the real one (shared/distribution.ts pointerKeyboard).
  if (isMas()) throw new ClassmateError(NO_HANDS_REASON);
  if (lane) {
    task = `${openedLine(lane.opens)} for the student already (it's on screen now; don't open it again). ${lane.rest}`;
    if (mode === 'auto' && isSmallChore(lane.rest)) mode = 'act';
  }
  if (!chore) requireAccount(mode === 'auto' ? 'Auto mode' : 'Doing things on your computer');
  if (chore) {
    const missingHands = await handsMissing();
    if (missingHands) {
      openAppTab('settings:permissions');
      throw new ClassmateError(missingHands);
    }
    return runChore(task, chore);
  }
  // A short single step sent to Auto ("scroll down", "open Spotify") gets the quick "act" policy, not the long-job one.
  if (mode === 'auto' && isSmallChore(task)) mode = 'act';
  // A real Auto job needs the one-time setup first: sign-ins and the sheet (links, teachers, about them).
  if (mode === 'auto') {
    const gaps = autoSetupMissing(getState().autoProfile, getState().credentials.length);
    if (gaps.length) {
      openAppTab('auto');
      throw new ClassmateError(setupNeededText(gaps));
    }
  }
  const engine = autoEngine(getState().settings, { anthropic: hasSecret('anthropic'), gemini: hasSecret('gemini') });
  if (!engine) {
    openAppTab('settings:ai');
    throw new ClassmateError(NO_AUTO_ENGINE);
  }
  const onGemini = engine === 'gemini';
  // No Accessibility = macOS drops every click and keystroke without an error. Stop here and say so.
  const missing = await handsMissing();
  if (missing) {
    openAppTab('settings:permissions');
    throw new ClassmateError(missing);
  }
  // Saved school passwords: open the Keychain now, while the student is here to answer its prompt, not mid-run.
  if (getState().credentials.length) await unlockVault();
  for (const a of agents.values()) a.stop(); // one pair of hands at a time
  const run: Run = { id: id(), mode, task, status: 'running', startedAt: Date.now(), steps: [] };
  update((s) => {
    s.runs.unshift(run);
    s.runs = s.runs.slice(0, 50);
  });
  const step = (st: Omit<Run['steps'][number], 'at'>) => patchRun(run.id, (r) => r.steps.push({ ...st, at: Date.now() }));
  const agent = new (onGemini ? GeminiAgent : Agent)(
    run,
    buildContext(),
    {
      step,
      setStatus: (status) => {
        patchRun(run.id, (r) => void (r.status = status));
        if (status === 'paused') {
          handsBusy(false);
          summon('auto', { type: 'paused', runId: run.id });
        }
        if (status === 'running') handsBusy(true);
      },
      ask: (question) =>
        new Promise((resolve) => {
          handsBusy(false);
          // Asking for links: make a note for this job and open it, so they can paste a whole mess of links there and
          // just say "okay" (shared/linksNote.ts). The links in the note go to Auto with whatever they answer.
          const noteId = mode === 'auto' && wantsLinks(question) ? addNote(linksNoteTitle(task), linksNoteBody(task, question), 'classmate') : null;
          if (noteId) openAppTab(`notes:${noteId}`);
          const withNote = (a: string) => {
            const body = noteId ? getState().notes.find((n) => n.id === noteId)?.body : undefined;
            return body ? withNoteLinks(a, body) : a;
          };
          pendingAsk.set(run.id, (a) => (resolve(withNote(a)), agents.size && handsBusy(true)));
          patchRun(run.id, (r) => void (r.question = question));
          update((s) => s.inbox.unshift({ id: id(), kind: 'needs-you', title: 'Classmate needs you', body: question, at: Date.now(), read: false, ref: run.id }));
          cue('guardrail');
          summon('auto', { type: 'ask', runId: run.id, question });
          osNotify('Classmate needs you', question, () => summon('auto', { type: 'ask', runId: run.id, question }));
        }),
      confirm: (question) =>
        new Promise((resolve) => {
          handsBusy(false);
          pendingConfirm.set(run.id, (ok) => (resolve(ok), agents.size && handsBusy(true)));
          cue('guardrail');
          summon('auto', { type: 'confirm', runId: run.id, question });
          osNotify('Classmate needs a yes or no', question, () => summon('auto', { type: 'confirm', runId: run.id, question }));
        }),
      requestLogin: (site, reason) =>
        new Promise((resolve) => {
          handsBusy(false);
          pendingLogin.set(run.id, (label) => (resolve(label), agents.size && handsBusy(true)));
          cue('guardrail');
          const card = { type: 'login-request', runId: run.id, site, reason };
          summon('auto', card);
          osNotify('Classmate needs you to sign in', `${site}: ${reason}`, () => summon('auto', card));
        }),
      saveNote: (title, body) => addNote(title, body, 'briefing'),
      photo: takePhoto,
      saveLink: (name, url) => saveLink(name, url),
      addEvent: async (title, start, minutes) => {
        const e = await addEvent(title, start, minutes);
        return `Added “${e.title}” to Google Calendar, ${formatWhen(e.start, new Date())}.`;
      },
      calendarConnected,
      addTask: (title, when) => addTask(when ? `${title} ${when}` : title, 'auto').say,
      remember: (fact) => addMemory(fact, 'auto'),
      saveLinksFrom: (text) => saveLinksFrom(text).summary,
      yieldFocus: handFocusBack,
      ...helperHooks,
    },
    () => getState().credentials,
  );
  agents.set(run.id, agent);
  cue('think-start');
  handsBusy(true);
  // Gemini looks before it acts: hand the screen back first so its first screenshot isn't Classmate's own window.
  await handFocusBack(await getHands().frontApp().catch(() => null));
  if (lane) {
    try {
      await openAll(lane.opens);
      step({ kind: 'action', text: openedLine(lane.opens) });
      await sleep(1200); // let the page draw before the model's first look
    } catch (e) {
      step({ kind: 'blocked', text: (e as Error).message });
    }
  }
  void agent
    .start()
    .then((summary) => {
      const stopped = agent.stopped;
      patchRun(run.id, (r) => {
        r.status = stopped ? 'stopped' : 'done';
        r.summary = summary;
        if (agent.material.length) r.material = agent.material.slice();
        r.endedAt = Date.now();
        r.question = undefined;
      });
      cue('think-stop');
      if (stopped) return;
      // Classmate writes its own notes on what it did (Settings → General → "Write notes after Auto mode").
      const pref = getState().settings.autoNotes ? 'always' : getState().settings.briefingDefault;
      if (mode === 'act') {
        cue('answer-handoff');
        summon('ask', { type: 'done', runId: run.id, text: summary });
        // A real piece of work (not "scroll down"): offer the takeaways on Home and in Notifications, quietly.
        const steps = getState().runs.find((r) => r.id === run.id)?.steps.length ?? 0;
        if (pref === 'ask' && steps >= 6) update((s) => s.inbox.unshift({ id: id(), kind: 'auto-done', title: 'Done on your screen', body: summary, at: Date.now(), read: false, ref: run.id, ask: 'notes' }));
        return;
      }
      cue('seal');
      // Until it's answered, the question also waits on Home and in Notifications (the pill card goes away).
      update((s) => s.inbox.unshift({ id: id(), kind: 'auto-done', title: 'Auto mode finished', body: summary, at: Date.now(), read: false, ref: run.id, ask: pref === 'ask' ? 'notes' : undefined }));
      if (pref === 'never') {
        osNotify('Auto mode finished', summary, () => summon('auto', { type: 'done', runId: run.id, text: summary }));
        return;
      }
      if (pref === 'always') {
        void writeBriefing(run.id, 6)
          .then((noteId) => osNotify('Auto mode finished ✓', `${summary}\nYour notes are in Notes.`, () => (appWindow().show(), appWindow().webContents.send('app:tab', 'notes'), noteId)))
          .catch(() => osNotify('Auto mode finished', summary, () => appWindow().show()));
        summon('auto', { type: 'done', runId: run.id, text: `${summary} Writing your notes now.` });
        return;
      }
      const card = { type: 'briefing-offer', runId: run.id, text: summary };
      osNotify('Auto mode finished ✓', `${summary}\nWant notes on the key points?`, () => summon('auto', card));
      summon('auto', card);
      say(`Auto mode is done. ${summary} Want notes on the key points? Short, medium, or a full study sheet?`);
    })
    .catch((e: Error) => {
      patchRun(run.id, (r) => {
        r.status = 'error';
        r.endedAt = Date.now();
        r.steps.push({ at: Date.now(), kind: 'error', text: e.message });
      });
      cue('retry');
      summon('auto', { type: 'error', runId: run.id, text: e.message });
      osNotify('Classmate hit a problem', e.message, () => appWindow().show());
    })
    .finally(() => {
      agents.delete(run.id);
      if (!agents.size) handsBusy(false);
    });
  return run.id;
}

async function writeBriefing(runId: string, importanceRaw: number): Promise<string> {
  const run = getState().runs.find((r) => r.id === runId);
  if (!run) throw new Error('That run is gone.');
  const importance = clampImportance(importanceRaw);
  const log = run.steps
    .filter((s) => s.kind !== 'action' || !/^(Clicked|Scrolled|Moved|Pressed)/.test(s.text))
    .map((s) => `- ${s.kind}: ${s.text}`)
    .slice(-80)
    .join('\n');
  const material = briefingMaterial(run.material ?? []);
  const raw = await complete('briefing', [{ role: 'user', text: `The task was: ${run.task}\n\nWhat happened:\n${log}\n\nResult: ${run.summary ?? ''}${material ? `\n\nWHAT WAS READ AND WRITTEN DURING THE TASK (the source for every learning point):\n${material}` : ''}\n\n${briefingInstruction(importance, run.task, !!material)}` }], buildContext());
  const { title, body } = splitNoteTitle(raw, run.task);
  const noteId = addNote(title, body, 'briefing', importance);
  patchRun(runId, (r) => {
    r.importance = importance;
    r.briefingNoteId = noteId;
  });
  update((s) => {
    for (const i of s.inbox) if (i.ask && i.ref === runId && !i.answered) (i.answered = 'yes'), (i.read = true);
    s.inbox.unshift({ id: id(), kind: 'briefing', title: 'Notes saved', body: run.task, at: Date.now(), read: false, ref: noteId });
  });
  cue('seal');
  return noteId;
}

// ---------- notes / tasks / links ----------
function saveLink(name: string, url: string, school?: boolean): string {
  if (!/^https?:\/\//i.test(url)) throw new Error('That isn’t a web link.');
  update((s) => {
    const was = s.links.find((l) => l.name.toLowerCase() === name.toLowerCase());
    s.links = s.links.filter((l) => l !== was);
    s.links.unshift({ id: id(), name, url, createdAt: Date.now(), school: school ?? was?.school });
  });
  return `Saved. Say “open ${name}” any time.`;
}

/** Everything pasted at once (Links → Paste, or an answer to Auto mode): each link saved and named, school sites
 *  marked, teachers it could read kept in Memory. */
function saveLinksFrom(text: string): { links: number; facts: number; summary: string } {
  const { links, facts } = sortPastedLinks(text);
  for (const l of links) {
    const same = getState().links.find((x) => x.url.replace(/\/+$/, '') === l.url.replace(/\/+$/, ''));
    if (same) continue; // already saved, under the name they chose
    saveLink(l.name, l.url, l.school || undefined);
  }
  let kept = 0;
  for (const f of facts) if (/^(Remembered|Updated)\.$/.test(addMemory(f, 'you'))) kept++;
  const summary = [links.length ? `Saved ${links.length} link${links.length === 1 ? '' : 's'}${links.some((l) => l.school) ? ' (school ones marked, so Auto goes straight there)' : ''}` : '', kept ? `remembered ${kept} teacher${kept === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
  return { links: links.length, facts: kept, summary };
}

function addNote(title: string, body: string, source: 'you' | 'briefing' | 'sketch' | 'camera' | 'classmate', importance?: number, image?: string): string {
  const nid = id();
  update((s) => s.notes.unshift({ id: nid, title, body, source, importance, image, createdAt: Date.now(), updatedAt: Date.now() }));
  return nid;
}

function addTask(raw: string, source: Task['source'] = 'you', forceRepeat: Repeat | null = null): { task: Task; say: string } {
  // "study every day at 8pm": the repeat comes out first, so the title is "study" and the time is still read.
  const split = splitRepeat(raw);
  const text = split.text;
  const parsed = parseWhen(text, new Date());
  const repeat = (parsed.at ? forceRepeat ?? split.repeat : null) ?? undefined;
  const at = parsed.at && repeat === 'weekdays' ? firstWeekday(parsed.at) : parsed.at;
  const task: Task = { id: id(), title: parsed.title || text, at, dayOnly: parsed.dayOnly || undefined, done: false, createdAt: Date.now(), source, repeat };
  update((s) => s.tasks.unshift(task));
  reschedule();
  void pushTask(task.id); // on Google Calendar too, when it has a day or time and Calendar is connected
  if (!task.at) return { task, say: `Added “${task.title}” to your tasks.` };
  if (repeat) return { task, say: `Got it. I’ll remind you ${repeat === 'daily' ? 'every day' : repeat === 'weekdays' ? 'every school day' : 'every week'}, starting ${formatWhen(task.at, new Date())}: ${task.title}.` };
  const day = formatWhen(task.at, new Date()).split(' ')[0];
  return { task, say: task.dayOnly ? `Added “${task.title}”, due ${day}. I’ll remind you that morning.` : `Got it. I’ll remind you ${formatWhen(task.at, new Date())}: ${task.title}.` };
}

// ---------- quizzes ----------
type QuizResult = { ok: true; quizId: string } | { ok: false; ask: string; noteId?: string };
const patchQuiz = (quizId: string, fn: (q: Quiz) => void) => update((s) => {
  const q = s.quizzes.find((x) => x.id === quizId);
  if (q) fn(q);
});

/** Opens the quiz panel straight away (it shows "Building your quiz…"), asks the model, checks every question, and
 *  sets a fair A/B/C/D key in code. If the model says it doesn't know enough, the panel closes and the question goes
 *  back to the student instead (with a study guide in Notes when the model wrote one). */
/** The check pass for drawn visuals: when a finished reply has a diagram, plot, figure or drawing the app can't draw
 *  (an arrow to a box that isn't there, a formula with a typo), ask the model once to fix exactly what the checker
 *  found, and swap the fixed one in (chat:visualFix). The answer itself is already on screen; this only adds the
 *  picture. One try per block; a fix that still doesn't check out is dropped, as before. */
async function fixVisuals(chatId: string, reply: string, question: string, sender: Electron.WebContents, signal: AbortSignal) {
  // They asked for a picture and the answer came back as words only: ask once more for just the picture, and add it
  // under the answer (chat:visualAdd). A request for a drawing always ends with a drawing when the model can make one.
  if (wantsDrawing(question) && !/<visual>/i.test(reply) && !signal.aborted) {
    const ask = [
      `The student asked: "${question.slice(0, 400)}"`,
      `Your answer was: "${stripActions(reply).slice(0, 1_500)}"`,
      'They asked for a picture, but the answer had none. Reply with ONLY one <visual>{…}</visual> on one line that draws it, using the shapes in your instructions (diagram, plot, geometry, sketch, flow, cycle, timeline, table, mindmap, bars, steps or math). Never code, SVG or Mermaid. No other words.',
    ].join('\n');
    try {
      const text = await complete('ask', [{ role: 'user', text: ask }], buildContext({}, question));
      const json = /<visual>([\s\S]*?)<\/visual>/i.exec(text)?.[1]?.trim() ?? /(\{[\s\S]*\})/.exec(text)?.[1]?.trim();
      let parsed: unknown = null;
      try {
        parsed = json ? JSON.parse(json) : null;
      } catch {}
      if (parsed && toVisual(parsed) && !signal.aborted && !sender.isDestroyed()) sender.send('chat:visualAdd', { chatId, json: JSON.stringify(parsed) });
    } catch {
      /* the answer stands on its own */
    }
    return;
  }
  for (const b of brokenVisuals(reply).slice(0, 2)) {
    if (signal.aborted || sender.isDestroyed()) return;
    const ask = [
      `You wrote this <visual> for the question "${question.slice(0, 300)}", but the app can't draw it:`,
      b.raw.slice(0, 5_000),
      'What the app found:',
      ...b.problems.slice(0, 8).map((p) => `- ${p}`),
      'Reply with ONLY the corrected <visual>{…}</visual> on one line, same type and same content, with those problems fixed. No other words.',
    ].join('\n');
    try {
      const text = await complete('ask', [{ role: 'user', text: ask }], buildContext({}, question));
      const m = /<visual>([\s\S]*?)<\/visual>/i.exec(text) ?? /(\{[\s\S]*\})/.exec(text);
      const json = m?.[1]?.trim();
      if (!json || signal.aborted || sender.isDestroyed()) continue;
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(json);
      } catch {
        continue;
      }
      if (toVisual(parsed)) sender.send('chat:visualFix', { chatId, index: b.index, json: JSON.stringify(parsed) });
    } catch {
      /* the picture just stays out, as it would have without this pass */
    }
  }
}

async function createQuiz(p: QuizDraft & { material?: string }, reuseId?: string): Promise<QuizResult> {
  requireAccount('Quizzes');
  const count = Math.min(20, Math.max(3, Math.round(Number(p.count) || 8)));
  const draft: QuizDraft = { topic: String(p.topic ?? '').slice(0, 160), level: String(p.level ?? '').slice(0, 80), count, focus: p.focus ? String(p.focus).slice(0, 400) : undefined };
  if (draft.topic.trim().length < 2) throw new Error('What should the quiz be on?');
  // Redacted before it's kept: it's stored (for "Try again") in the plain state file, unlike the chat itself.
  const material = redact(String(p.material ?? '').slice(-12_000));
  const quizId = reuseId ?? id();
  update((s) => {
    const fresh: Quiz = { id: quizId, title: draft.topic, topic: draft.topic, level: draft.level, createdAt: Date.now(), status: 'generating', questions: [], picks: [], request: { count, focus: draft.focus, material } };
    s.quizzes = [fresh, ...s.quizzes.filter((q) => q.id !== quizId)].slice(0, 20);
  });
  quizWindow(quizId);
  cue('think-start');
  try {
    const ctx = buildContext();
    // The Classmate server takes at most 8,000 characters per turn: fit the request (and the repair turn) under it.
    const backend = getState().settings.provider === 'classmate';
    const first: Turn = { role: 'user', text: quizRequest(draft, material, backend, backend ? 7_800 : Infinity) };
    let text = await complete('quiz', [first], ctx);
    let r = parseQuizReply(text);
    if (!r) {
      // One repair attempt: models occasionally wrap the JSON in prose or drop a field.
      text = await complete('quiz', [first, { role: 'assistant', text: text.slice(0, backend ? 7_800 : 20_000) }, { role: 'user', text: 'That wasn’t in the required shape. Reply again with ONLY the JSON object, exactly as specified.' }], ctx);
      r = parseQuizReply(text);
    }
    if (!r) throw new Error('I couldn’t build a quiz I’d trust that time. Try again.');
    if (!r.ok) {
      update((s) => void (s.quizzes = s.quizzes.filter((q) => q.id !== quizId)));
      closeQuizWindow();
      cue('think-stop');
      const noteId = r.studyGuide ? addNote(`Study guide: ${draft.topic}`.slice(0, 120), r.studyGuide, 'classmate') : undefined;
      return { ok: false, ask: r.ask, noteId };
    }
    const questions = balanceQuiz(r.questions.slice(0, count), rng(randomInt(1, 2 ** 31)));
    patchQuiz(quizId, (q) => {
      q.status = 'ready';
      q.title = r.title || draft.topic;
      q.level = r.level || draft.level;
      q.questions = questions;
      q.picks = questions.map(() => null);
      q.error = undefined;
    });
    cue('seal');
    return { ok: true, quizId };
  } catch (e) {
    const msg = e instanceof ClassmateError ? e.message : (e as Error).message || 'Something went wrong building the quiz.';
    patchQuiz(quizId, (q) => ((q.status = 'error'), (q.error = msg)));
    cue('retry');
    throw new Error(msg);
  }
}

/** The tiny top-left Pomodoro clock follows the timer: there while one runs with "keep it on screen", gone otherwise. */
function syncTimer() {
  const p = getState().pomodoro;
  const live = !!p && phaseAt(p, Date.now()).phase !== 'done';
  if (live && p.float) timerWindow();
  else closeTimerWindow();
}

/** Bring up the app window on a page ("pomodoro", "settings:permissions"), or as it was (null). */
function openAppTab(tab: string | null) {
  const w = appWindow();
  w.show();
  w.focus();
  if (!tab) return;
  // A window created just now hasn't loaded its page yet: a message sent now would be dropped.
  if (w.webContents.isLoading()) w.webContents.once('did-finish-load', () => w.webContents.send('app:tab', tab));
  else w.webContents.send('app:tab', tab);
}

// ---------- IPC ----------
type Handler = (payload: any, sender: Electron.WebContents) => unknown;
const handle = (ch: string, fn: Handler) => ipcMain.handle(ch, (e, p) => fn(p, e.sender));

const chats = new Map<string, AbortController>();

function registerIpc() {
  handle('state:get', () => publicState(getState()));
  handle('settings:set', (p: Partial<State['settings']>) => {
    if (typeof p.fishVoice === 'string' && p.fishVoice.trim()) {
      const v = fishVoiceId(p.fishVoice);
      if (!v) throw new Error('Paste a fish.audio voice link or its 32-character ID.');
      p.fishVoice = v;
    }
    // Shortcuts only change through shortcut:set (checked, and tested against other apps first).
    for (const k of ['summonShortcut', 'voiceShortcut', 'stopShortcut', 'tasksShortcut'] as const) delete p[k];
    // Model ids go into request URLs: only well-formed ones, merged over what's saved.
    if (p.geminiModels) p.geminiModels = cleanPicks({ ...getState().settings.geminiModels, ...p.geminiModels });
    update((s) => Object.assign(s.settings, p));
    if (p.orbPlacement) setPlacement(p.orbPlacement);
    if ('openAtLogin' in p || 'onboarded' in p) applyLoginItem();
    if (p.onboarded || p.showOrb) showOrb();
    if (p.showOrb === false && presence().isVisible()) presence().webContents.send('presence:orb', false);
    if (p.calendarTasks) void pushAllPending().then(pullTasks);
    return getState().settings;
  });
  // Gemini: the models this key can use, which job runs on which, and which are resting after a limit.
  handle('gemini:models', async (refresh?: boolean) => ({ models: await geminiCatalog(!!refresh), resting: geminiLimits.list() }));
  handle('secret:has', (name: string) => hasSecret(name));
  handle('secret:storage', () => ({ encryption: encryptionWorks(), strong: secureAvailable() }));
  handle('secret:set', async ({ name, value }: { name: 'anthropic' | 'gemini' | 'fish'; value: string | null }) => {
    if (name !== 'anthropic' && name !== 'gemini' && name !== 'fish') throw new Error('Unknown key');
    if (value && name === 'anthropic') {
      const v = await validateAnthropicKey(value);
      if (!v.ok) return v;
    }
    if (value && name === 'gemini') {
      const v = await validateGeminiKey(value);
      if (!v.ok) return v;
    }
    if (value && name === 'fish') {
      const v = await validateFishKey(value);
      if (!v.ok) return v;
    }
    await setSecret(name, value?.trim() || null);
    // A Fish key is the recommended voice: switch to it as soon as it's saved; removing it falls back.
    if (name === 'fish') update((s) => void (s.settings.voice = value ? 'fish' : 'system'));
    return { ok: true, weak: !!value && !secureAvailable() };
  });
  handle('tts:fish', async ({ text, voice }: { text: string; voice?: string }) => {
    const key = getSecret('fish');
    if (!key) throw new Error('There’s no Fish Audio key saved.');
    const t = String(text ?? '').slice(0, 600);
    const buf = await fishSpeech(t, { key, voice: voice || undefined });
    return Buffer.from(buf).toString('base64');
  });

  handle('calendar:status', () => ({ configured: calendarConfigured(), connected: calendarConnected(), account: getState().settings.calendarAccount }));
  handle('calendar:connect', async () => {
    const who = await connectCalendar();
    appWindow().show();
    void pushAllPending().then(pullTasks);
    return who;
  });
  handle('calendar:disconnect', async () => {
    await disconnectCalendar();
    // A different account later must not try to edit this one's events.
    update((s) => s.tasks.forEach((t) => ((t.calendarEventId = undefined), (t.calendarSynced = undefined))));
  });
  handle('classroom:connect', async () => {
    const said = await connectClassroom();
    appWindow().show();
    void pushAllPending().then(pullTasks);
    return said;
  });
  handle('classroom:sync', () => syncClassroom());
  // Gmail, read-only: assignments → Tasks, teachers → Memory, all on this computer (main/gmail.ts).
  handle('gmail:connect', async () => {
    const said = await connectGmail();
    appWindow().show();
    return said;
  });
  handle('gmail:sync', () => syncGmail());
  handle('gmail:off', () => stopGmail());
  // Memory tab: edit or forget one fact, or forget everything. Adding goes through memory:add.
  handle('memory:edit', ({ memoryId, text }: { memoryId: string; text: string }) => {
    const t = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!t) throw new ClassmateError('Write the fact first, or press Forget.');
    if (looksSensitive(t)) throw new ClassmateError('That looks like a password or code. Save logins in the Logins tab instead.');
    update((s) => void s.memories.forEach((m) => m.id === memoryId && (m.text = t)));
    return true;
  });
  handle('routines:save', ({ name, steps }: { name: string; steps: string[] }) => {
    const said = saveRoutine(name, steps);
    if (!said.startsWith('Saved')) throw new ClassmateError(said);
    return said;
  });
  handle('routines:remove', (routineId: string) => update((s) => void (s.routines = (s.routines ?? []).filter((r) => r.id !== routineId))) && true);
  handle('routines:run', (routineId: string) => {
    const r = (getState().routines ?? []).find((x) => x.id === routineId);
    if (!r) throw new ClassmateError('That routine is gone.');
    return runRoutine(r.name, r);
  });
  handle('memory:forgetAll', () => update((s) => void (s.memories = [])) && true);
  handle('calendar:client', ({ clientId, clientSecret }: { clientId: string; clientSecret: string | null }) => setGoogleClient(clientId, clientSecret));
  handle('calendar:events', ({ days, fresh }: { days?: number; fresh?: boolean } = {}) => upcomingEvents(days ?? 7, !!fresh));
  handle('calendar:add', async ({ title, start, minutes }: { title: string; start: string; minutes: number }) => {
    const e = await addEvent(title, start, minutes);
    cue('seal');
    return `Added “${e.title}” to your calendar, ${formatWhen(e.start, new Date())}.`;
  });
  handle('camera:result', ({ reqId, base64 }: { reqId: string; base64: string | null }) => {
    pendingPhoto.get(reqId)?.(base64);
    pendingPhoto.delete(reqId);
  });
  handle('open:search', ({ query, site }: { query: string; site: 'google' | 'youtube' }) => {
    const q = encodeURIComponent(String(query).slice(0, 300));
    void shell.openExternal(site === 'youtube' ? `https://www.youtube.com/results?search_query=${q}` : `https://www.google.com/search?q=${q}`);
  });
  handle('update:get', () => updateState());
  handle('update:check', () => checkForUpdates(true));
  handle('update:install', () => installNow(flush));
  handle('update:now', () => updateNow(flush));
  handle('app:relaunch', () => {
    flush();
    app.relaunch();
    app.exit(0);
  });

  handle('chat:start', async ({ chatId, mode, history, wantsAnswer }: { chatId: string; mode: 'ask' | 'learn'; history: Turn[]; wantsAnswer?: boolean }, sender) => {
    const ac = new AbortController();
    chats.set(chatId, ac);
    try {
      requireAccount('Asking Classmate');
      // A picture must be one the models read, and small enough to send (the pill shrinks photos before this).
      for (const t of history) {
        if (!t.imageBase64) continue;
        if (!['image/jpeg', 'image/png'].includes(String(t.imageType ?? 'image/jpeg'))) throw new ClassmateError('I can read JPG and PNG pictures. Save it as one of those and try again.');
        if (typeof t.imageBase64 !== 'string' || t.imageBase64.length > 14_000_000) throw new ClassmateError('That picture is too big to send. Try a smaller one or a screenshot of the part you need.');
      }
      const question = [...history].reverse().find((t) => t.role === 'user')?.text ?? '';
      // Facts the student just said about themselves ("my bio teacher is Ms. Ortiz"): kept with no model call.
      if (getState().settings.learnFromChats !== false) for (const f of factsFrom(question)) addMemory(f, 'chat');
      let reply = '';
      for await (const d of streamAnswer({ mode, history, context: buildContext({ wantsAnswer }, question), signal: ac.signal })) {
        reply += d;
        sender.send('chat:delta', { chatId, text: d });
      }
      sender.send('chat:done', { chatId });
      await fixVisuals(chatId, reply, question, sender, ac.signal);
    } catch (e) {
      if (!ac.signal.aborted) sender.send('chat:error', { chatId, error: e instanceof ClassmateError ? e.message : 'Something went wrong. Try again.' });
    } finally {
      chats.delete(chatId);
    }
  });
  handle('chat:cancel', (chatId: string) => chats.get(chatId)?.abort());
  handle('chat:warm', (mode: string) => warmClaude(mode === 'learn' ? 'learn' : 'ask', buildContext({})));

  handle('screen:capture', async () => {
    const shot = await captureScreen(1568);
    cue('vision-drop');
    return { base64: shot.base64, mediaType: shot.mediaType };
  });
  handle('browser:tab', async () => (await getHands().browserTab().catch(() => null)) ?? clipboardUrl());
  handle('open:target', (target: string) => openTarget(target));
  handle('open:url', (url: string) => openUrl(url));
  handle('open:external', (url: string) => /^https:\/\//.test(url) && shell.openExternal(url));

  handle('notes:add', ({ title, body, source, image }: { title: string; body: string; source?: 'you' | 'sketch' | 'camera' | 'classmate'; image?: string }) => addNote(String(title ?? '').slice(0, 120) || 'Note', String(body ?? ''), source ?? 'you', undefined, image));
  handle('notes:pin', ({ noteId, pinned }: { noteId: string; pinned: boolean }) => update((s) => {
      const n = s.notes.find((x) => x.id === noteId);
      if (n) n.pinned = !!pinned;
    }) && true);
  handle('notes:update', ({ noteId, title, body }: { noteId: string; title?: string; body?: string }) =>
    update((s) => {
      const n = s.notes.find((x) => x.id === noteId);
      if (n) Object.assign(n, title !== undefined ? { title } : {}, body !== undefined ? { body } : {}, { updatedAt: Date.now() });
    }) && true,
  );
  handle('notes:remove', (noteId: string) => update((s) => void (s.notes = s.notes.filter((n) => n.id !== noteId))) && true);

  handle('tasks:add', (text: string) => {
    const items = splitTasks(String(text ?? ''));
    if (items.length <= 1) return addTask(String(text ?? ''));
    const added = items.map((t) => addTask(t));
    return { task: added[0].task, say: `Added ${added.length} tasks: ${added.map((a) => a.task.title).join(', ')}.` };
  });
  // "Add X to my tasks" by voice: add it, slide the sidebar in without stealing focus, and point at the new task.
  handle('tasks:addAndShow', (input: string | { title: string; when?: string }[]) => {
    // One line can hold several tasks ("essay MON and read ch 4 fri"); the model sends a clean list (<task> tags).
    const items = Array.isArray(input) ? input.slice(0, 12).map((t) => `${String(t.title ?? '').slice(0, 120)} ${String(t.when ?? '').slice(0, 40)}`.trim()).filter(Boolean) : splitTasks(String(input ?? ''));
    if (!items.length) throw new Error('What should I add?');
    const added = items.map((t) => addTask(t));
    const w = tasksWindow({ focus: false });
    const send = () => !w.isDestroyed() && w.webContents.send('tasks:highlight', added[0].task.id);
    if (w.webContents.isLoading()) w.webContents.once('did-finish-load', send);
    else send();
    cue('seal');
    return added.length === 1 ? added[0] : { task: added[0].task, say: `Added ${added.length} tasks: ${added.map((a) => a.task.title).join(', ')}.` };
  });
  handle('tasks:show', () => void tasksWindow({ focus: false }));
  handle('tasks:toggle', (taskId: string) => {
    const t0 = getState().tasks.find((x) => x.id === taskId);
    if (t0 && !t0.done && t0.repeat) {
      completeTask(taskId); // brings the next one back (shared/assist.ts nextRepeat)
      cue('seal');
      return true;
    }
    let nowDone = false;
    update((s) => {
      const t = s.tasks.find((x) => x.id === taskId);
      if (t) {
        nowDone = t.done = !t.done;
        t.doneAt = nowDone ? Date.now() : undefined;
      }
    });
    if (nowDone) cue('seal');
    reschedule();
    void pushTask(taskId); // ✓ on the calendar event too (two-way: shared/taskSync.ts)
    return nowDone;
  });
  handle('tasks:snooze', ({ taskId, minutes }: { taskId: string; minutes: number }) => {
    update((s) => {
      const t = s.tasks.find((x) => x.id === taskId);
      if (t) {
        t.at = Date.now() + minutes * 60_000;
        t.dayOnly = undefined;
        t.remindedAt = undefined;
      }
    });
    reschedule();
    void pushTask(taskId);
  });
  handle('tasks:remove', (taskId: string) => {
    const eventId = getState().tasks.find((t) => t.id === taskId)?.calendarEventId;
    update((s) => void (s.tasks = s.tasks.filter((t) => t.id !== taskId)));
    reschedule();
    void removeTaskEvent(taskId, eventId);
  });
  handle('tasks:pushToday', async () => {
    const r = await pushToday();
    cue('seal');
    return r;
  });
  handle('tasks:sync', async () => ({ changed: await pullTasks(), error: taskSyncError() }));

  handle('links:add', ({ name, url, school }: { name: string; url: string; school?: boolean }) => (requireAccount('Saving links'), saveLink(name, url, school)));
  handle('links:school', ({ linkId, school }: { linkId: string; school: boolean }) => update((s) => {
    const l = s.links.find((x) => x.id === linkId);
    if (l) l.school = !!school || undefined;
  }) && true);

  // ----- quizzes -----
  handle('quiz:create', (p: QuizDraft & { material?: string }) => createQuiz(p));
  handle('quiz:retry', (quizId: string) => {
    const q = getState().quizzes.find((x) => x.id === quizId);
    if (!q) throw new Error('That quiz is gone.');
    return createQuiz({ topic: q.topic, level: q.level, count: q.request?.count ?? 8, focus: q.request?.focus, material: q.request?.material }, quizId);
  });
  handle('quiz:answer', ({ quizId, index, choice }: { quizId: string; index: number; choice: number }) => {
    let right = false;
    update((s) => {
      const q = s.quizzes.find((x) => x.id === quizId);
      if (!q || q.status !== 'ready' || !q.questions[index] || q.picks[index] !== null || !(choice >= 0 && choice <= 3)) return;
      q.picks[index] = choice; // first pick is final
      right = q.questions[index].answer === choice;
    });
    return right;
  });
  handle('quiz:reset', (quizId: string) => update((s) => {
    const q = s.quizzes.find((x) => x.id === quizId);
    if (q) q.picks = q.questions.map(() => null);
  }) && true);
  handle('quiz:open', (quizId?: string) => {
    const q = quizId ? getState().quizzes.find((x) => x.id === quizId) : getState().quizzes[0];
    if (!q) throw new Error('No quiz yet. Ask Classmate to quiz you on something.');
    quizWindow(q.id);
  });
  handle('quiz:close', () => closeQuizWindow());
  handle('quiz:save', (quizId: string) => {
    const q = getState().quizzes.find((x) => x.id === quizId);
    if (!q) throw new Error('That quiz is gone.');
    addNote(`Quiz review: ${q.title}`, reviewNote(q), 'classmate');
    cue('seal');
    return 'Saved your review to Notes.';
  });
  handle('links:remove', (linkId: string) => update((s) => void (s.links = s.links.filter((l) => l.id !== linkId))) && true);

  handle('memory:add', (text: string) => {
    const r = addMemory(text, 'chat');
    return r === 'Remembered.' || r === 'Updated.' || r === 'Already remembered.' ? 'Got it, I’ll remember that.' : r.startsWith('Not kept: that looks') ? 'That looks like a password or code, so I didn’t keep it. Save logins in the Logins tab instead.' : r;
  });
  handle('links:paste', (text: string) => {
    requireAccount('Saving links');
    if (typeof text !== 'string' || !text.trim()) throw new ClassmateError('Paste your links first.');
    const r = saveLinksFrom(text);
    if (!r.links && !r.facts) throw new ClassmateError('No links in there. Paste the full addresses (https://…).');
    return r;
  });
  // Auto mode's setup sheet: everything about them in one paste. Links and teachers are sorted out of it; the sheet
  // itself goes to Auto with each job. Never a password: the AI reads this sheet, and passwords go in the vault.
  handle('auto:setup', (text: string) => {
    requireAccount('Auto mode');
    const sheet = cleanSheet(text);
    if (sheet.length < SHEET_MIN) throw new ClassmateError('Paste your links and tell it about your classes and teachers first.');
    const secret = passwordInSheet(sheet);
    if (secret) throw new ClassmateError(`Take the password out of “${secret}”. The AI reads this page. Put passwords in Sign-ins above, where it can’t.`);
    update((s) => void (s.autoProfile = { sheet, savedAt: Date.now() }));
    const sorted = sortPastedLinks(sheet);
    const r = sorted.links.length || sorted.facts.length ? saveLinksFrom(sheet) : { links: 0, facts: 0, summary: '' };
    return { ...r, ready: autoSetupMissing(getState().autoProfile, getState().credentials.length).length === 0 };
  });
  // Your school: school name, grade, each class and its teacher. Kept in Memory so every answer and Auto run knows.
  handle('school:save', (p: { school?: string; grade?: string; classes?: { name: string; teacher: string }[] }) => {
    const facts: string[] = [];
    if (p?.school?.trim()) facts.push(`School: ${p.school.trim().slice(0, 80)}`);
    if (p?.grade?.trim()) facts.push(`Grade: ${p.grade.trim().slice(0, 20)}`);
    for (const c of (Array.isArray(p?.classes) ? p.classes : []).slice(0, 12)) {
      const name = String(c?.name ?? '').trim().slice(0, 60);
      const teacher = String(c?.teacher ?? '').trim().slice(0, 60);
      if (name) facts.push(teacher ? `${name} teacher: ${teacher}` : `Takes ${name}`);
    }
    update((s) => {
      // Replace what this form said last time instead of piling up old versions.
      const mine = (t: string) => /^(School|Grade): /.test(t) || facts.some((f) => f.split(' teacher: ')[0].toLowerCase() === t.split(' teacher: ')[0].toLowerCase() && / teacher: /.test(t));
      s.memories = s.memories.filter((m) => !mine(m.text));
    });
    for (const f of facts.reverse()) addMemory(f, 'school');
    return facts.length;
  });
  // ---------- Classmate account (main/account.ts) ----------
  // Errors reach the page as plain sentences (AccountError messages); the email is only ever sent to our server.
  handle('account:configured', () => ({ configured: accountsConfigured(), site: getState().settings.backendUrl || '' }));
  handle('account:start', ({ email }: { email: string }) => startSignIn(String(email ?? '')));
  handle('account:verify', ({ email, code }: { email: string; code: string }) => verifyCode(String(email ?? ''), String(code ?? '')));
  handle('account:signup', ({ email, ticket, ageBand, agree }: { email: string; ticket: string; ageBand: string; agree: boolean }) => finishSignUp(String(email ?? ''), String(ticket ?? ''), String(ageBand ?? ''), agree === true));
  handle('account:signout', () => signOut());
  handle('account:refresh', () => refreshAccount());
  handle('account:profile', (p: { grade?: string | null; focusGoalMin?: number | null }) => setProfile({ ...(p && 'grade' in p ? { grade: p.grade } : {}), ...(p && 'focusGoalMin' in p ? { focusGoalMin: p.focusGoalMin } : {}) }));
  handle('account:devices', () => devices());
  handle('account:revoke', (sessionId: string) => revokeDevice(String(sessionId)));
  handle('account:delete', () => deleteAccount());
  handle('account:export', async () => {
    const r = await dialog.showSaveDialog({ title: 'Save your Classmate account data', defaultPath: join(app.getPath('downloads'), 'classmate-account.json'), filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return false;
    await exportAccount(r.filePath);
    return true;
  });
  handle('memory:remove', (memId: string) => update((s) => void (s.memories = s.memories.filter((m) => m.id !== memId))) && true);

  handle('vault:add', (c: { label: string; origin: string; username: string; password: string; allowInAuto: boolean }) => (requireAccount('Saving logins'), saveCredential(c)));
  handle('agent:login', async ({ runId, login }: { runId: string; login: { label: string; origin: string; username: string; password: string } | null }) => {
    const done = pendingLogin.get(runId);
    if (!done) return null;
    if (!login) {
      pendingLogin.delete(runId);
      return void done(null);
    }
    await saveCredential({ ...login, allowInAuto: true }); // throws to the card (bad site, no password): it stays open
    pendingLogin.delete(runId);
    done(login.label.trim());
  });
  async function saveCredential({ label, origin, username, password, allowInAuto }: { label: string; origin: string; username: string; password: string; allowInAuto: boolean }) {
    const host = normaliseOrigin(origin);
    if (!host) throw new Error('Enter the site as it appears in the address bar, like canvas.myschool.org (https only).');
    if (!label.trim() || !password) throw new Error('A login needs a name and a password.');
    if (!secureAvailable()) throw new Error('This computer has no secure storage, so Classmate won’t save passwords here.');
    const cid = id();
    await setSecret(`vault:${cid}:username`, username);
    await setSecret(`vault:${cid}:password`, password);
    update((s) => s.credentials.unshift({ id: cid, label: label.trim(), origin: host, username: username ? `${username.slice(0, 2)}•••` : '', allowInAuto }));
    return cid;
  }
  handle('vault:update', ({ credId, allowInAuto }: { credId: string; allowInAuto: boolean }) =>
    update((s) => {
      const c = s.credentials.find((x) => x.id === credId);
      if (c) c.allowInAuto = allowInAuto;
    }) && true,
  );
  handle('vault:remove', async (credId: string) => {
    await setSecret(`vault:${credId}:username`, null);
    await setSecret(`vault:${credId}:password`, null);
    update((s) => void (s.credentials = s.credentials.filter((c) => c.id !== credId)));
  });
  handle('vault:copyUsername', async (credId: string) => {
    await unlockVault();
    const u = getSecret(`vault:${credId}:username`);
    if (u) clipboard.writeText(u);
  });

  handle('agent:start', ({ mode, task }: { mode: 'auto' | 'act'; task: string }) => startRun(mode, task));
  handle('hands:quick', (p: { keys?: string[]; text?: string | null }) => quickHands({ keys: Array.isArray(p?.keys) ? p.keys.map(String) : [], text: typeof p?.text === 'string' ? p.text : null }));
  handle('agent:stop', (runId?: string) => {
    for (const [rid, a] of agents) {
      if (runId && rid !== runId) continue;
      a.stop();
      // A run waiting on the student must not hang forever after Stop.
      pendingAsk.get(rid)?.('The student stopped the run.');
      pendingConfirm.get(rid)?.(false);
      pendingLogin.get(rid)?.(null);
      for (const m of [pendingAsk, pendingConfirm, pendingLogin]) m.delete(rid);
    }
    cue('dismiss');
  });
  // The student talks while Auto works: the running agent reads it on its next turn. False if nothing is running.
  handle('agent:tell', (text: string) => {
    const running = [...agents.values()].filter((a) => !a.stopped);
    for (const a of running) a.tell(String(text ?? ''));
    return running.length > 0;
  });
  handle('agent:pause', (runId: string) => agents.get(runId)?.pause('Paused. Say “keep going” or press Resume.'));
  handle('agent:resume', (runId?: string) => {
    for (const [rid, a] of agents) if (!runId || rid === runId) a.resume();
  });
  handle('agent:answer', ({ runId, answer }: { runId: string; answer: string }) => {
    pendingAsk.get(runId)?.(answer);
    pendingAsk.delete(runId);
    patchRun(runId, (r) => void (r.question = undefined));
  });
  handle('agent:confirm', ({ runId, ok }: { runId: string; ok: boolean }) => {
    pendingConfirm.get(runId)?.(ok);
    pendingConfirm.delete(runId);
  });
  handle('briefing:write', ({ runId, importance }: { runId: string; importance: number }) => writeBriefing(runId, importance));

  handle('pomodoro:start', ({ work, rest, rounds, label, save, float }: { work: number; rest: number; rounds: number; label?: string; save?: boolean; float?: boolean }) => {
    const ok = (n: unknown, lo: number, hi: number) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;
    if (!ok(work, 1, 240) || !ok(rest, 0, 60) || !ok(rounds, 1, 12)) throw new Error('That timer doesn’t look right.');
    const pref = getState().settings.pomodoroFloat;
    startPomodoro(Math.round(work), Math.round(rest), Math.round(rounds), label, !!save, float ?? pref === 'float');
    syncTimer();
    cue('answer-start');
    // A Pomodoro tab opens in the app with the big clock; it goes away by itself when the timer ends.
    openAppTab('pomodoro');
    if (rounds === 1) return `${label ?? 'Timer'} set for ${work} minutes. I’ll chime when it’s up.`;
    return `Focus ${work} minutes, then a ${rest}-minute break, ${rounds} rounds.${save ? ' Saved as your normal.' : ''} Go.`;
  });
  handle('pomodoro:stop', () => (stopPomodoro(), syncTimer()));
  handle('pomodoro:pause', (paused: boolean) => {
    update((s) => {
      const cur = s.pomodoro;
      if (!cur) return;
      // resume() drops pausedAt and moves startedAt on by the pause, so the paused minutes don't count.
      s.pomodoro = { ...(paused ? pausePomo(cur, Date.now()) : resumePomo(cur, Date.now())), float: cur.float };
    });
    reschedule();
  });
  handle('pomodoro:float', (on: boolean) => (update((s) => void (s.pomodoro && (s.pomodoro.float = !!on))), syncTimer()));

  handle('inbox:read', (itemId?: string) => update((s) => s.inbox.forEach((i) => (!itemId || i.id === itemId) && (i.read = true))) && true);
  handle('inbox:clear', () => update((s) => void (s.inbox = [])) && true);
  // "Add the takeaways to your notes?" answered from Home, Notifications or the pill. Yes writes them (length from
  // the button), no just closes the question. Answering twice does nothing.
  handle('inbox:answer', async ({ itemId, runId, yes, importance }: { itemId?: string; runId?: string; yes: boolean; importance?: number }) => {
    const item = getState().inbox.find((i) => i.ask && !i.answered && ((itemId && i.id === itemId) || (runId && i.ref === runId)));
    const ref = item?.ref ?? runId;
    if (!yes || !ref) {
      update((s) => s.inbox.forEach((i) => i.ask && !i.answered && ((itemId && i.id === itemId) || (runId && i.ref === runId)) && ((i.answered = 'no'), (i.read = true))));
      return null;
    }
    return writeBriefing(ref, typeof importance === 'number' ? importance : 3);
  });

  handle('window:open', (name: 'app' | 'tasks' | 'sketch' | 'notes' | 'settings' | 'auto' | 'voice' | 'calendar' | 'permissions' | 'pomodoro') => {
    if (name === 'tasks') return void tasksWindow();
    if (name === 'sketch') return void sketchWindow();
    if (name === 'app') return void openAppTab(null);
    openAppTab(name === 'voice' || name === 'permissions' ? `settings:${name}` : name === 'calendar' ? 'settings:integrations' : name);
  });
  handle('window:pin', (visualJson: string) => void pinWindow(visualJson));
  handle('window:hide', (_p, sender) => {
    const win = BrowserWindow.fromWebContents(sender);
    if (!win) return;
    if (win === presence()) {
      // The hub folds back into the corner icon; it only disappears if the icon is turned off.
      if (!getState().settings.showOrb || !getState().settings.onboarded) win.hide();
      else win.blur();
    } else win.close();
  });
  handle('presence:escape', ({ active }: { active?: boolean } = {}) => armEscape(!!active));
  handle('agents:stopAll', () => {
    for (const a of agents.values()) a.stop();
  });
  handle('presence:size', ({ width, height }: { width: number; height: number }) => sizePresence(width, height));
  handle('presence:passThrough', ({ on }: { on?: boolean } = {}) => presencePassThrough(!!on));
  // The Stop strip while Auto works: never right after Classmate's own pointer move (that's Auto, not the student).
  handle('presence:grab', ({ on }: { on?: boolean } = {}) => (on && pointerByClassmate() ? false : presenceGrab(!!on)));
  handle('presence:focus', ({ focus }: { focus?: boolean } = {}) => {
    const w = presence();
    if (!w.isVisible()) placePresence();
    if (focus) {
      w.show();
      w.focus();
    } else w.showInactive();
  });

  handle('permissions:status', () => permissionStatusLive());
  handle('permissions:screenRestart', () => screenNeedsRestart());
  handle('permissions:request', (kind: PermissionKind) => requestPermission(kind));
  handle('permissions:missing', () => missingPermissions());
  handle('permissions:requestAll', () => requestAll());
  handle('permissions:reset', (kind: PermissionKind) => resetPermission(kind));
  // Direct download or Mac App Store, and what this copy can do (shared/distribution.ts), so pages say it plainly.
  handle('app:distribution', () => distributionInfo());
  // Settings → Permissions → Test: read the page in the browser the way a click does, and say in plain words what
  // happened. On a real install this is how "clicking does nothing" turns into a cause the student can fix.
  handle('permissions:testPage', async (): Promise<{ ok: boolean; line: string; fix?: 'accessibility' | 'accessibility-stale' }> => {
    if (process.platform !== 'darwin') return { ok: true, line: 'Clicking on web pages without the mouse is Mac only for now; Auto mode uses the screen here.' };
    const store = capabilityOf('pageAccessibility');
    if (store.state === 'unavailable') return { ok: false, line: store.reason };
    // First the real thing: does a pointer event Classmate posts reach the screen? (Moves the pointer a few points.)
    const hands = await checkHands();
    console.log(`[permissions] hands test: ${hands.state}${hands.detail ? ` (${hands.detail})` : ''}`);
    if (hands.state === 'off') return { ok: false, fix: 'accessibility', line: 'Accessibility is off for Classmate, so macOS ignores its clicks and typing. Click Turn on next to Accessibility above.' };
    if (hands.state === 'stale') return { ok: false, fix: 'accessibility-stale', line: 'Accessibility shows on, but macOS is still ignoring Classmate’s clicks and typing (it’s holding the switch for an older copy of Classmate). Click Fix it to clear the old switch, then switch Classmate on again in the window that opens.' };
    const r = await readBrowserPage();
    if ('page' in r) {
      const n = r.page.controls.filter((c) => c.role === 'link' || c.role === 'button').length;
      return { ok: true, line: `Works. The mouse and keyboard reach your apps, and Classmate read “${(r.page.title || r.page.url).slice(0, 70)}” in ${r.page.app}: ${n} links and buttons in ${(r.page.ms / 1000).toFixed(1)} s. Saying “click …” will press them.` };
    }
    console.warn(`[permissions] page test: ${r.error} ${pageLastProblem}`);
    if (r.error === 'no-accessibility') return { ok: false, fix: 'accessibility-stale', line: 'Accessibility shows on, but macOS is holding it for an older copy of Classmate, so clicks are ignored. Click Fix it to clear the old switch, then switch Classmate on again in the window that opens.' };
    if (r.error === 'no-browser') return { ok: true, line: 'The mouse and keyboard reach your apps. To test clicking on a page too, open Chrome or Safari on any web page, then test again.' };
    if (r.error === 'no-page') return { ok: false, line: `Couldn’t find a web page in the browser. Click once inside the page (not the address bar), then test again.${pageLastProblem ? ` Details: ${pageLastProblem}.` : ''}` };
    return { ok: false, line: `Reading the page failed${pageLastProblem ? `: ${pageLastProblem}` : ''}. Try again with the browser in front.` };
  });
  handle('permissions:revokeControl', () => {
    for (const a of agents.values()) a.stop(); // turned off mid-run: let go of the mouse now
    revokeControl();
  });
  handle('wake:status', () => ({ ready: modelReady(), enabled: getState().settings.wakeWord }));
  handle('wake:download', async (_p, sender) => {
    await downloadModel((pct) => sender.send('wake:progress', pct));
    sendTo('ears', 'ears:command', { type: 'recheck' });
    return true;
  });
  handle('voice:timing', () => lastWakeTiming);
  handle('copy:get', () => copyChipText);
  handle('copy:copy', async () => {
    if (!copyChipText) return false;
    await clipboard.writeText(copyChipText);
    return true;
  });
  handle('copy:close', (_p, sender) => BrowserWindow.fromWebContents(sender)?.close());
  handle('voice:status', () => {
    // Classmate Voice on, its model on disk, and the native runtime here: Parakeet hears everything (wake check,
    // questions, dictation). Otherwise Whisper, as before.
    const pk = classmateVoiceModel();
    if (pk) return { ready: true, model: pk, native: true, best: BEST_WHISPER, upgrade: false, mb: megabytes(BEST_WHISPER), enabled: true };
    return { ready: whisperReady(), model: whisperOnDisk(), native: nativeAsrAvailable(), best: BEST_WHISPER, upgrade: whisperUpgradeAvailable(), mb: megabytes(BEST_WHISPER), enabled: getState().settings.accurateVoice };
  });
  handle('voice:download', async (_p, sender) => {
    await downloadWhisper((pct) => sender.send('voice:progress', pct));
    sendTo('ears', 'ears:command', { type: 'recheck' });
    return true;
  });
  // Native Whisper (main/asr): the ears page sends 16 kHz PCM, gets text back. It falls back to WebAssembly on error.
  handle('voice:transcribe', (p: { pcm: Float32Array; model: string }) => {
    const pk = isParakeetId(String(p?.model));
    // Questions are ≤ 30 s; Classmate Voice dictation runs up to 2 minutes (Parakeet takes it in one pass).
    if (!(p?.pcm instanceof Float32Array) || p.pcm.length > 16000 * (pk ? 125 : 40) || !(pk || isWhisperId(String(p.model)))) throw new Error('Bad audio.');
    if (pk && !parakeetReady(p.model as ParakeetId)) throw new Error('Classmate Voice isn’t downloaded.');
    return transcribeNative(p.pcm, p.model);
  });
  handle('voice:warm', (model: string) => (isWhisperId(String(model)) || (isParakeetId(String(model)) && parakeetReady(model as ParakeetId)) ? warmNative(model) : undefined));

  // ----- Classmate Voice (Parakeet on this computer; nothing you say leaves it) -----
  handle('cvoice:status', () => {
    const s = getState().settings;
    const models = (Object.keys(PARAKEET_MODELS) as ParakeetId[]).filter((id) => !isMas() || id === STORE_PARAKEET).map((id) => ({ id, name: PARAKEET_MODELS[id].name, languages: PARAKEET_MODELS[id].languages, mb: parakeetMegabytes(id), ready: parakeetReady(id), progress: parakeetProgress(id) }));
    return { setting: s.classmateVoice, model: s.classmateVoiceModel, models, supported: nativeAsrAvailable(), active: !!classmateVoiceModel(), shortcut: s.voiceShortcut, error: cvoiceError, builtIn: isMas() }; // builtIn: inside the app, read-only, nothing to remove
  });
  // "Do you want Classmate Voice?" → Yes: pick the model for this computer's languages and get it in the background.
  handle('cvoice:answer', (yes: boolean) => {
    if (CLASSMATE_VOICE_PAUSED) return;
    if (!yes) return void update((s) => void (s.settings.classmateVoice = 'off'));
    requireAccount('Classmate Voice'); // saying no works for anyone; the download only for an account
    // App Store copy: Parakeet V2 is the one built in (shared/storeModels.ts), whatever the system languages.
    const id = isMas() ? STORE_PARAKEET : pickParakeet(app.getPreferredSystemLanguages?.() ?? [app.getLocale()]);
    update((s) => {
      s.settings.classmateVoice = 'on';
      s.settings.classmateVoiceModel = id;
    });
    fetchClassmateVoice(id);
    return id;
  });
  handle('cvoice:set', (on: boolean) => {
    if (CLASSMATE_VOICE_PAUSED) return;
    if (on) requireAccount('Classmate Voice');
    update((s) => void (s.settings.classmateVoice = on ? 'on' : 'off'));
    if (on) fetchClassmateVoice(getState().settings.classmateVoiceModel);
    sendTo('ears', 'ears:command', { type: 'recheck' });
  });
  handle('cvoice:download', (id: string) => {
    if (CLASSMATE_VOICE_PAUSED) return;
    if (!isParakeetId(id)) throw new Error('Unknown model.');
    requireAccount('Classmate Voice');
    fetchClassmateVoice(id, false);
  });
  handle('cvoice:use', (id: string) => {
    if (CLASSMATE_VOICE_PAUSED) return;
    if (!isParakeetId(id)) throw new Error('Unknown model.');
    if (isMas() && id !== STORE_PARAKEET) throw new Error('The App Store version of Classmate Voice understands English only.');
    if (!parakeetReady(id)) requireAccount('Classmate Voice');
    update((s) => void (s.settings.classmateVoiceModel = id));
    if (!parakeetReady(id)) fetchClassmateVoice(id);
    sendTo('ears', 'ears:command', { type: 'recheck' });
  });
  handle('cvoice:remove', (id: string) => {
    if (!isParakeetId(id)) throw new Error('Unknown model.');
    if (isMas()) throw new Error('The App Store version keeps Classmate Voice built in.'); // read-only, inside the app
    rmSync(parakeetDir(id), { recursive: true, force: true });
    sendTo('ears', 'ears:command', { type: 'recheck' });
  });
  handle('cvoice:dictate', () => dictate());
  handle('cvoice:forget', (which?: string) => update((s) => void (s.dictations = which ? (s.dictations ?? []).filter((d) => d.id !== which) : [])) && true);
  handle('shortcut:set', ({ name, accelerator }: { name: ShortcutName; accelerator: string }) => setShortcut(name, accelerator));
  handle('shortcut:reset', (name: ShortcutName) => setShortcut(name, SHORTCUT_DEFAULTS[name]));
  handle('shortcuts:pause', (on: boolean) => {
    shortcutsPaused = !!on;
    registerShortcuts();
  });
  handle('shortcuts:status', () => ({ taken: [...shortcutTaken], taps: tapStatus(), tapsSupported: tapsSupported() }));
  handle('platform', () => process.platform);
  // The ears page and the hub talk through here (they're separate pages; see windows.ts).
  handle('ears:event', (p: { type: string; text?: string }) => {
    if (p.type === 'timing') {
      // How long each stage of the last "Hey Classmate" took (Settings → Voice). Never leaves this computer.
      lastWakeTiming = { ...(p as unknown as WakeTiming), at: Date.now() };
      console.log(`[wake-timing] ${JSON.stringify(lastWakeTiming)}`);
      return;
    }
    if (p.type === 'dictation') void typeDictation(String(p.text ?? ''));
    if (p.type === 'dictation-unavailable' || p.type === 'dictation-stopping' && !dictatingSince) dictatingSince = 0;
    sendTo('presence', 'ears', p);
    if (process.env.CLASSMATE_VOICE_SELFTEST) {
      // Voice self-test (CI / development only): print what the ears report; quit once a command comes back.
      if (p.type !== 'level') console.log(`[voice-selftest] ${JSON.stringify(p)}`);
      if (p.type === 'command') setTimeout(() => app.exit(p.text ? 0 : 3), 200);
      if (p.type === 'dismiss') setTimeout(() => app.exit(5), 200);
    }
  });
  handle('ears:command', (p: { type: string }) => sendTo('ears', 'ears:command', p));
}

async function clipboardUrl() {
  const t = (await clipboard.readText()).trim();
  return /^https?:\/\/\S+$/i.test(t) ? { url: t, title: '' } : null;
}

// ---------- Classmate Voice ----------
/** The Parakeet model Classmate Voice runs on now, or null (off, not downloaded, or no native runtime here). */
function classmateVoiceModel(): ParakeetId | null {
  const s = getState().settings;
  // While Classmate Voice is paused, dictation anywhere is off, but a model already on this computer keeps doing the
  // hearing for "Hey Classmate" and spoken questions: pausing must not leave the ears with nothing accurate to use.
  if (s.classmateVoice !== 'on' || !nativeAsrAvailable()) return null;
  if (parakeetReady(s.classmateVoiceModel)) return s.classmateVoiceModel;
  const other: ParakeetId = s.classmateVoiceModel === 'parakeet-v2' ? 'parakeet-v3' : 'parakeet-v2';
  return parakeetReady(other) ? other : null; // the other one works while the chosen one downloads
}
let cvoiceError: string | null = null;
/** Download in the background (no prompt, no blocking). Progress goes to the app window; the ears switch over when done. */
function fetchClassmateVoice(id: ParakeetId, quiet = true) {
  cvoiceError = null;
  void downloadParakeet(id, (pct) => broadcast('cvoice:progress', { id, pct }))
    .then(() => {
      broadcast('cvoice:progress', { id, pct: 100 });
      sendTo('ears', 'ears:command', { type: 'recheck' });
      if (!quiet) return;
      const s = getState().settings;
      if (s.classmateVoice === 'on' && s.classmateVoiceModel === id) osNotify('Classmate Voice is ready', `${shortcutHowTo(s.voiceShortcut, process.platform === 'darwin')} in any app, talk, then do it again. Your words are typed for you.`, () => openAppTab('settings:cvoice'));
    })
    .catch((e: Error) => {
      cvoiceError = e.message;
      broadcast('cvoice:progress', { id, pct: -1, error: e.message });
    });
}

let dictatingSince = 0;
/** The Classmate Voice shortcut: start dictating, or stop and type. */
function dictate(): 'started' | 'stopping' | 'unavailable' {
  if (CLASSMATE_VOICE_PAUSED) return 'unavailable';
  if (isGuest() && !dictatingSince) {
    summon('shortcut');
    sendTo('presence', 'presence:flash', 'Classmate Voice needs a free Classmate account. Make one in the Classmate window.');
    openAppTab('voice');
    return 'unavailable';
  }
  if (!classmateVoiceModel()) {
    const s = getState().settings;
    summon('shortcut');
    sendTo('presence', 'presence:flash', s.classmateVoice === 'on' && !nativeAsrAvailable() ? 'Classmate Voice needs an Apple Silicon Mac or a Windows PC.' : s.classmateVoice === 'on' ? 'Classmate Voice is still getting ready. It’ll work in a few minutes.' : 'Turn on Classmate Voice first: it’s one click.');
    if (s.classmateVoice !== 'on') openAppTab('voice');
    return 'unavailable';
  }
  const stopping = dictatingSince > 0;
  dictatingSince = stopping ? 0 : Date.now();
  sendTo('ears', 'ears:command', { type: 'dictate' });
  return stopping ? 'stopping' : 'started';
}

/** Put dictated words where the student's cursor is: paste (fast, exact), then give their clipboard back. */
async function typeDictation(text: string) {
  dictatingSince = 0;
  const words = cleanDictation(text);
  if (!words) return;
  // The last 7, on this computer only (Classmate Voice tab: read them again, copy one). Never synced.
  update((s) => void (s.dictations = [{ id: id(), text: words, at: Date.now() }, ...(s.dictations ?? [])].slice(0, 7)));
  // Mac App Store copy: never pastes into another app. The words go on the clipboard and the Copy chip shows them,
  // as Settings → Permissions says ("Classmate Voice copies what you say instead of typing it").
  if (!can('pointerKeyboard')) {
    await clipboard.writeText(words);
    showCopyChip(words);
    sendTo('presence', 'presence:flash', 'Copied what you said. Press ⌘V to paste it.');
    return;
  }
  const hands = getHands();
  // Typing somewhere? Then the words are pasted there. Not typing (or can't tell): a Copy chip at the bottom of the
  // screen for 5 s, so the words are one click away instead of in the Classmate Voice tab (shared/typingFocus.ts).
  const focus = typingFocus(await hands.focusProbe().catch(() => null));
  if (focus !== 'text') showCopyChip(words);
  if (focus === 'none') return; // nothing to paste into: leave their clipboard alone
  const before = await clipboard.readText();
  await clipboard.writeText(words);
  try {
    await hands.key(parseCombo(process.platform === 'darwin' ? 'cmd+v' : 'ctrl+v'));
  } catch {
    // No Accessibility permission: the words stay on the clipboard, ready to paste.
    sendTo('presence', 'presence:flash', 'Copied what you said. Press ⌘V to paste it (Classmate needs Accessibility to type for you).');
    return;
  }
  setTimeout(() => void (async () => (await clipboard.readText()) === words && (await clipboard.writeText(before)))(), 600);
}

let copyChipText = '';
function showCopyChip(words: string) {
  copyChipText = words;
  copyChipWindow();
}

// ---------- shortcuts, tray ----------
const SHORTCUT_DEFAULTS: Record<ShortcutName, string> = {
  summonShortcut: 'Alt+Shift+Space',
  voiceShortcut: process.platform === 'linux' || isMas() ? 'Alt+Shift+D' : 'DoubleTap:Shift', // App Store copy: no double-tap watcher (osascript)
  stopShortcut: process.platform === 'darwin' ? 'Alt+Shift+Escape' : 'Control+Alt+Escape',
  tasksShortcut: 'Alt+Shift+T',
};
const SHORTCUT_ACTIONS: Record<ShortcutName, () => void> = {
  summonShortcut: () => {
    const w = presence();
    if (w.isVisible() && w.isFocused()) w.webContents.send('presence:toggle');
    else summon('shortcut');
  },
  voiceShortcut: () => void dictate(),
  // The stop key ends any on-screen run instantly, even if Classmate's windows are hidden.
  stopShortcut: () => {
    for (const a of agents.values()) a.stop();
    sendTo('presence', 'stop');
    cue('barge-in');
  },
  tasksShortcut: () => tasksWindow().show(),
};
/** Shortcuts another app holds right now (register said no), so Settings can say so. */
const shortcutTaken = new Set<ShortcutName>();
let shortcutsPaused = false;
function registerShortcuts() {
  globalShortcut.unregisterAll();
  shortcutTaken.clear();
  escHeld = false;
  if (shortcutsPaused) return void watchTaps(null); // Settings is recording a new shortcut: the old ones mustn't fire meanwhile
  const s = getState().settings;
  const taps = new Map<string, () => void>();
  for (const { name } of SHORTCUTS) {
    if (name === 'voiceShortcut' && CLASSMATE_VOICE_PAUSED) continue; // Classmate Voice is paused (shared/features.ts)
    const accel = validAccelerator(s[name]) ? s[name] : SHORTCUT_DEFAULTS[name];
    const tap = doubleTapMod(accel);
    if (tap) {
      if (!tapsSupported()) shortcutTaken.add(name);
      else taps.set(tap, SHORTCUT_ACTIONS[name]);
      continue;
    }
    try {
      if (!globalShortcut.register(accel, SHORTCUT_ACTIONS[name])) shortcutTaken.add(name);
    } catch {
      shortcutTaken.add(name);
    }
  }
  // Double taps (⇧ ⇧) go through the key watcher; Classmate's own key presses (pasting dictation) never count.
  watchTaps(taps.size ? (mod) => void (!pressedByClassmate() && taps.get(mod)?.()) : null);
  armEscape(escWanted);
}
/** Settings → Shortcuts: save one, only if it's valid, not used by another Classmate action, and free system-wide. */
function setShortcut(name: ShortcutName, accel: string): { ok: true } | { ok: false; reason: string } {
  if (!SHORTCUTS.some((x) => x.name === name)) return { ok: false, reason: 'Unknown shortcut.' };
  if (!validAccelerator(accel)) return { ok: false, reason: 'That isn’t a shortcut Classmate can use.' };
  const s = getState().settings;
  const clash = clashes(name, accel, { summonShortcut: s.summonShortcut, voiceShortcut: s.voiceShortcut, stopShortcut: s.stopShortcut, tasksShortcut: s.tasksShortcut });
  if (clash) return { ok: false, reason: `That’s already “${SHORTCUTS.find((x) => x.name === clash)!.label}”. Pick another, or change that one first.` };
  if (isDoubleTap(accel)) {
    if (!tapsSupported()) return { ok: false, reason: 'Double taps don’t work on this computer. Pick a key combo instead.' };
    update((st) => void (st.settings[name] = accel));
    shortcutsPaused = false;
    registerShortcuts();
    return { ok: true };
  }
  globalShortcut.unregisterAll();
  let free = false;
  try {
    free = globalShortcut.register(accel, () => {});
  } catch {
    free = false;
  }
  globalShortcut.unregisterAll();
  if (!free) {
    registerShortcuts();
    return { ok: false, reason: 'Another app already uses that shortcut. Pick another.' };
  }
  update((st) => void (st.settings[name] = accel));
  shortcutsPaused = false;
  registerShortcuts();
  return { ok: true };
}

// Esc from ANY app, on macOS and Windows. The pill's own keydown only fired while the pill had focus, so pressing
// Esc in Chrome or Docs did nothing to Classmate. Esc is grabbed system-wide only while Classmate is doing something
// (listening, answering, talking, a card or the camera open, Auto running) and given back the moment it's idle, so
// it's never stolen from other apps while Classmate sits quietly in the corner. One press stops what's happening;
// two quick presses fold Classmate away (and stop an Auto run). Esc presses Classmate's own hands just made (Auto
// pressing Esc on a web page) are ignored.
let escWanted = false;
let escHeld = false;
function armEscape(want: boolean) {
  escWanted = want;
  if (want === escHeld) return;
  if (want) {
    try {
      escHeld = globalShortcut.register('Escape', () => {
        if (pressedByClassmate()) return;
        sendTo('presence', 'presence:esc');
      });
    } catch {
      escHeld = false; // another app owns Esc: the pill's own keydown still works while it has focus
    }
  } else {
    globalShortcut.unregister('Escape');
    escHeld = false;
  }
}

let tray: Tray | null = null;
function createTray() {
  // macOS menu bar wants a black "template" glyph it can recolour; Windows/Linux trays get the colour icon.
  const icon =
    process.platform === 'darwin'
      ? nativeImage.createFromPath(join(import.meta.dirname, '../../resources/trayTemplate.png'))
      : nativeImage.createFromPath(join(import.meta.dirname, '../../resources/icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip('Classmate');
  refreshTray();
}

function refreshTray() {
  if (!tray) return;
  const u = updateState();
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...(u.status === 'ready' ? [{ label: `Restart to update (${u.available})`, click: () => void installNow(flush) }, { type: 'separator' as const }] : []),
      { label: 'Hey Classmate', ...(isDoubleTap(getState().settings.summonShortcut) ? {} : { accelerator: getState().settings.summonShortcut }), click: () => summon('shortcut') },
      { label: 'Tasks', click: () => tasksWindow().show() },
      ...(getState().quizzes.some((q) => q.status === 'ready') ? [{ label: 'Open last quiz', click: () => void quizWindow(getState().quizzes.find((q) => q.status === 'ready')!.id) }] : []),
      { label: 'Open Classmate', click: () => appWindow().show() },
      { label: 'Show corner icon', type: 'checkbox', checked: getState().settings.showOrb, click: (i) => void (update((s) => void (s.settings.showOrb = i.checked)), i.checked ? showOrb() : presence().hide()) },
      { label: 'Quick sketch', click: () => sketchWindow() },
      { type: 'separator' },
      { label: 'Stop Auto mode', click: () => agents.forEach((a) => a.stop()) },
      { type: 'separator' },
      u.status === 'downloading'
        ? { label: `Downloading ${u.available}… ${Math.round((u.progress ?? 0) * 100)}%`, enabled: false }
        : u.status === 'unsupported'
          ? { label: `Classmate ${u.current}`, enabled: false }
          : { label: u.status === 'checking' ? 'Checking for updates…' : `Check for updates (you have ${u.current})`, enabled: u.status !== 'checking', click: () => void checkForUpdates(true) },
      { label: 'Quit Classmate', role: 'quit' },
    ]),
  );
}

// ---------- lifecycle ----------
app.on('second-instance', () => appWindow().show());
app.on('activate', () => appWindow().show()); // Dock icon click
// A file dropped on a window, or a link clicked inside an answer, must never replace Classmate's own page: Electron
// navigates the window to it by default, which turned the pill into a blank picture ("I dropped a photo and it
// stopped responding"). Pages handle drops themselves; web links open in the student's browser.
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (ev, url) => {
    ev.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
});

app.whenReady().then(async () => {
  loadStore();
  if (process.env.CLASSMATE_HANDS_SELFTEST && process.platform === 'darwin') {
    // The real-Mac end-to-end test of the hands (.github/workflows/desktop-hands-e2e.yml): no windows, run, quit.
    const browsers = (process.env.CLASSMATE_HANDS_SELFTEST_BROWSERS || 'Safari').split(',').map((s) => s.trim()).filter(Boolean);
    await handsSelftest(process.env.CLASSMATE_HANDS_SELFTEST, process.env.CLASSMATE_HANDS_SELFTEST_URL || 'http://127.0.0.1:8765', browsers).catch((e) => console.error('[hands-selftest]', e));
    app.exit(0);
    return;
  }
  initBrowsersAsked(getState().settings.browsersAsked, (v) => update((s) => void (s.settings.browsersAsked = v)));
  await initSecrets();
  serveModel();
  // Camera/mic for our own pages only.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(['media', 'notifications', 'clipboard-sanitized-write'].includes(permission) && wc.getURL().startsWith(process.env.ELECTRON_RENDERER_URL ?? 'file://')));
  registerIpc();
  // Right after the yes to use the mouse and keyboard: if macOS still has switches to flip, show the one page listing them.
  whenControlAllowed(() => void missingPermissions().then((m) => m.some((k) => k === 'accessibility' || k === 'screen') && openAppTab('settings:permissions')).catch(() => undefined));
  onChange((s) => broadcast('state', publicState(s)));
  const p = presence(); // loads hidden, so it appears instantly when summoned
  p.webContents.once('did-finish-load', showOrb);
  earsWindow(); // the wake-word listener (only listens when "Hey Classmate" is on)
  // Classmate Voice said yes (here, or on another computer through account sync) but the model isn't here yet:
  // pick up the download quietly a little after launch.
  {
    const cv = getState().settings;
    if (!CLASSMATE_VOICE_PAUSED && cv.classmateVoice === 'on' && !isGuest() && nativeAsrAvailable() && !parakeetReady(cv.classmateVoiceModel) && !process.env.CLASSMATE_VOICE_SELFTEST) setTimeout(() => fetchClassmateVoice(getState().settings.classmateVoiceModel), 20_000);
  }
  // "Hey Classmate" is on (set here, or on another computer through account sync) but its small model isn't on this
  // computer: nothing would listen and nothing would say why. Fetch it quietly (~40 MB), then tell the ears.
  if (getState().settings.wakeWord && !modelReady() && !process.env.CLASSMATE_VOICE_SELFTEST) {
    setTimeout(() => void downloadModel(() => {}).then(() => sendTo('ears', 'ears:command', { type: 'recheck' })).catch(() => {}), 10_000);
  }
  // Accurate hearing is on but there's nothing accurate to hear with (Classmate Voice used to do it, and it's paused):
  // get Whisper, so what they say after "Hey Classmate" is understood instead of guessed by the small model.
  if (getState().settings.accurateVoice && !whisperReady() && !classmateVoiceModel() && !process.env.CLASSMATE_VOICE_SELFTEST) {
    setTimeout(() => void downloadWhisper(() => {}).then(() => sendTo('ears', 'ears:command', { type: 'recheck' })).catch(() => {}), 30_000);
  }
  // Accurate hearing was on with the older, smaller Whisper: fetch the better one quietly (it keeps using the old one
  // until every file is here and checked), then tell the ears to switch.
  if (getState().settings.accurateVoice && whisperUpgradeAvailable() && !process.env.CLASSMATE_VOICE_SELFTEST) {
    setTimeout(() => void downloadWhisper(() => {}).then(() => sendTo('ears', 'ears:command', { type: 'recheck' })).catch(() => {}), 45_000);
  }
  if (process.env.CLASSMATE_VOICE_SELFTEST) {
    // Press the mic once the ears page has had time to load Whisper (the fake mic plays a recording into it).
    setTimeout(() => sendTo('ears', 'ears:command', { type: 'capture' }), Number(process.env.CLASSMATE_VOICE_SELFTEST) || 12_000);
    setTimeout(() => (console.log('[voice-selftest] timed out'), app.exit(4)), 120_000);
  }
  // Opened at login, after setup: just the corner icon. Otherwise the app window, so it never looks like nothing happened.
  if (!(openedAtLogin() && getState().settings.onboarded)) appWindow();
  registerShortcuts();
  createTray();
  setPlacement(getState().settings.orbPlacement ?? 'top-center');
  if (process.platform === 'darwin') {
    // A real app: a Dock icon at the bottom as well as the menu-bar icon at the top. Clicking it opens Classmate.
    void app.dock?.show();
    // The rounded-square version: macOS shows a Dock icon exactly as given, so a full-bleed square looks like a tile.
    app.dock?.setIcon(nativeImage.createFromPath(join(import.meta.dirname, '../../resources/icon-mac.png')));
  }
  // The Classmate pill is always there (when "Always show Classmate" is on): bring it back if anything hid it, put it
  // back on top after full-screen apps / Space switches, and follow a display being plugged in or removed.
  setInterval(() => {
    if (agents.size === 0) showOrb();
    reassertFloating();
  }, 4000);
  // Tasks ⇄ Google Calendar: pull what changed there every 2 minutes, on wake, and when you come back to Classmate.
  const pull = () => void pullTasks();
  // Tasks edited or deleted on the iPhone or the web move or leave the event on this computer's calendar too.
  setRemoteTaskHook(tasksChangedElsewhere);
  setTimeout(pull, 8_000);
  setInterval(pull, 120_000);
  powerMonitor.on('resume', pull);
  // Classes, teachers, units and assignments from Google Classroom: every 30 minutes and on wake.
  powerMonitor.on('resume', startClassroomSync());
  powerMonitor.on('resume', startGmailSync({
    addTask: (task) => {
      update((s) => s.tasks.unshift(task));
      reschedule();
      void pushTask(task.id);
    },
  }));
  let lastFocusPull = 0;
  app.on('browser-window-focus', () => Date.now() - lastFocusPull > 20_000 && ((lastFocusPull = Date.now()), pull()));
  // A running timer counts down in the menu bar (macOS) / tray tooltip, so it's visible even when nothing else is.
  let trayClock = '';
  setInterval(() => {
    const p = getState().pomodoro;
    const ph = p ? phaseAt(p, Date.now()) : null;
    const next = ph && ph.phase !== 'done' ? `${ph.phase === 'rest' ? 'Break ' : ''}${mmss(ph.remainingMs)}` : '';
    if (next === trayClock || !tray) return;
    trayClock = next;
    if (process.platform === 'darwin') tray.setTitle(next ? ` ${next}` : '', { fontType: 'monospacedDigit' });
    tray.setToolTip(next ? `Classmate · ${p?.label ?? 'Focus'} ${next}` : 'Classmate');
  }, 1000);
  screen.on('display-removed', () => (placePresence(), showOrb()));
  screen.on('display-metrics-changed', () => presence().isVisible() && placePresence());
  onChange(() => {
    const p = getState().pomodoro;
    if (!p) closeTimerWindow();
  });
  syncTimer();
  applyLoginItem();
  let toldAbout = '';
  let trayKey = '';
  onUpdateState((u) => {
    broadcast('update:state', u);
    const key = `${u.status}:${u.available}:${Math.floor((u.progress ?? 0) * 10)}`; // rebuild the menu on real changes only
    if (key !== trayKey) (trayKey = key), refreshTray();
    if (u.status === 'ready' && u.available && toldAbout !== u.available) {
      toldAbout = u.available;
      osNotify(`Classmate ${u.available} is ready`, 'It installs when you quit Classmate. Click to restart now.', () => void installNow(flush));
    }
  });
  startUpdater();
  powerMonitor.on('resume', nudgeUpdater);
  app.on('browser-window-focus', nudgeUpdater);
  void upcomingEvents();
  startScheduler({
    repeatFired: (t) => queueNextRepeat(t),
    reminder: (t) => {
      cue('wake');
      summon('reminder', { type: 'reminder', taskId: t.id, title: t.title });
      say(`Reminder: ${t.title}. Do it now, and tell me when you've checked it off.`);
    },
    pomodoro: (title, body) => {
      cue(title.startsWith('Break') ? 'answer-handoff' : title.startsWith('Session') ? 'seal' : 'wake');
      summon('pomodoro', { type: 'pomodoro', title, body });
      say(`${title}. ${body}`);
    },
    notify: osNotify,
    focusDone: recordFocus,
  });
  startAccountSync();
});

// Quitting fades every window on screen together (fade.ts). The hidden ears window is never visible, so it's skipped.
fadeOnQuit(() => surfaces());

app.on('window-all-closed', () => {
  /* stays in the menu bar / tray */
});
app.on('will-quit', () => {
  installOnQuit(); // a downloaded update goes in on the way out; no-op otherwise
  globalShortcut.unregisterAll();
  watchTaps(null);
  for (const a of agents.values()) a.stop();
  getHands().dispose();
  stopNative();
  flush();
});
