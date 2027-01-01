// Everything Classmate keeps lives here, on this computer, in one JSON file under the app's data folder.
// Secrets (API keys, vault passwords) are NOT in this file: they're encrypted by the OS in secrets.ts.

import { app } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CredentialMeta } from '../shared/vault.ts';
import type { State } from '../shared/types.ts';
import { DEFAULT_AUTO_SCOPE, moveToSetUp } from '../shared/autoScope.ts';
import { isParakeetId } from '../shared/parakeet.ts';
import { can, isMas } from './distribution.ts';
import { cleanPicks, GEMINI_DEFAULTS, OLD_DEFAULTS, type GeminiJob } from '../shared/geminiModels.ts';

// The Classmate server (apps/web) for the "Classmate account" option. Set at build time with CLASSMATE_BACKEND_URL
// (electron.vite.config.ts). Empty means no server is deployed yet: that option then says so instead of sending a
// student's questions to a domain we don't control.
declare const __CLASSMATE_BACKEND__: string;
declare const __GOOGLE_CLIENT_ID__: string;

const DEFAULTS: State = {
  settings: {
    name: '',
    provider: 'gemini',
    model: 'claude-opus-5-5',
    quickModel: 'claude-opus-5-5',
    fastReplies: true,
    wakeWord: false,
    speakReplies: true,
    sounds: true,
    soundVolume: 0.6,
    soundPicks: {},
    writingStyle: '',
    pomodoro: { work: 25, rest: 5, rounds: 4 },
    briefingDefault: 'ask',
    onboarded: false,
    gemini18: false,
    backendUrl: __CLASSMATE_BACKEND__,
    summonShortcut: 'Alt+Shift+Space',
    onboardingStep: 0,
    introSeen: false,
    voiceIntroSeen: false,
    autoIntroSeen: false,
    // Mac App Store copy: off until the student turns it on (Guideline 2.4.5(iii), shared/distribution.ts).
    openAtLogin: can('openAtLoginByDefault'),
    showOrb: true,
    voice: 'system',
    fishVoice: '',
    systemVoice: '',
    speechRate: 1,
    autoLook: true,
    suggestAuto: true,
    googleClientId: __GOOGLE_CLIENT_ID__,
    calendarAccount: '',
    orbPlacement: 'top-center',
    pomodoroFloat: 'ask',
    autoNotes: false,
    autoScope: DEFAULT_AUTO_SCOPE,
    doneDays: 1,
    accurateVoice: true,
    launchAnimation: true,
    calendarTasks: true,
    layoutVersion: 8,
    browsersAsked: false,
    handsControl: 'unasked',
    googleScopes: '',
    classroomSync: true,
    gmailSync: false,
    learnFromChats: true,
    autoProvider: 'gemini',
    classmateVoice: 'unasked',
    classmateVoiceModel: 'parakeet-v2',
    // Tap Shift twice (main/modTaps.ts). Linux has no watcher, so it keeps a key combo.
    voiceShortcut: process.platform === 'linux' || isMas() ? 'Alt+Shift+D' : 'DoubleTap:Shift', // App Store copy: no double-tap watcher (osascript)
    stopShortcut: process.platform === 'darwin' ? 'Alt+Shift+Escape' : 'Control+Alt+Escape',
    tasksShortcut: 'Alt+Shift+T',
    geminiModels: { ...GEMINI_DEFAULTS },
  },
  notes: [],
  tasks: [],
  links: [],
  memories: [],
  credentials: [],
  inbox: [],
  runs: [],
  pomodoro: null,
  quizzes: [],
  school: null,
  autoProfile: null,
};

let state: State = structuredClone(DEFAULTS);
let file = '';
let saveTimer: NodeJS.Timeout | null = null;
const listeners = new Set<(s: State) => void>();

export function loadStore(dir = app.getPath('userData')): State {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  file = join(dir, 'classmate.json');
  if (existsSync(file)) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<State>;
      state = { ...structuredClone(DEFAULTS), ...raw, settings: { ...DEFAULTS.settings, ...(raw.settings ?? {}) } };
      // People who set up Classmate before the intro film existed shouldn't get it now.
      if (raw.settings?.onboarded && raw.settings.introSeen === undefined) state.settings.introSeen = true;
      // v2: the pill lives bottom-right for everyone (it was bottom-center). Moves it once; a later choice sticks.
      if ((raw.settings?.layoutVersion ?? 1) < 2) {
        state.settings.orbPlacement = 'bottom-right';
        state.settings.layoutVersion = 2;
      }
      // v3: after an assignment, Classmate asks "Want notes on the key points? How long?" instead of writing them
      // unasked (students said they don't read long notes they didn't ask for). Flips the old default once.
      if ((state.settings.layoutVersion ?? 2) < 3) {
        state.settings.autoNotes = false;
        state.settings.briefingDefault = 'ask';
        state.settings.layoutVersion = 3;
      }
      // A build made before the Google client ID was set saved it as empty, which then hid this build's ID forever
      // ("Finish setting up Google Calendar" with nothing to connect to). Empty means "use the build's".
      if (!state.settings.googleClientId?.trim()) state.settings.googleClientId = DEFAULTS.settings.googleClientId;
      // A job added after this file was saved gets its default model; a bad saved id is dropped.
      state.settings.geminiModels = cleanPicks(raw.settings?.geminiModels);
      // v4: Gemini 3.5 Flash-Lite is the normal model (fast, cheap); Flash is kept for hard questions, quizzes and
      // Auto. A job still on the old default moves once; a model the student picked themselves stays.
      if ((state.settings.layoutVersion ?? 3) < 4) {
        for (const [job, old] of Object.entries(OLD_DEFAULTS) as [GeminiJob, string][]) {
          if (state.settings.geminiModels[job] === old) state.settings.geminiModels[job] = GEMINI_DEFAULTS[job];
        }
        state.settings.layoutVersion = 4;
      }
      // v5: setup gained an "Account" step after "You". Someone mid-setup stays on the step they were on.
      if ((state.settings.layoutVersion ?? 4) < 5) {
        if (!state.settings.onboarded && state.settings.onboardingStep >= 1) state.settings.onboardingStep += 1;
        state.settings.layoutVersion = 5;
      }
      // v6: Classmate Voice is "tap Shift twice" by default. Only the old default moves; a shortcut they picked stays.
      if ((state.settings.layoutVersion ?? 5) < 6) {
        if (state.settings.voiceShortcut === 'Alt+Shift+D') state.settings.voiceShortcut = DEFAULTS.settings.voiceShortcut;
        state.settings.layoutVersion = 6;
      }
      // v7: the hub lives at the top of the screen by default (in the menu bar at rest, under the notch when it wakes),
      // asked for by the student. Moves it once; a later choice in Settings → General sticks.
      if ((state.settings.layoutVersion ?? 6) < 7) {
        state.settings.orbPlacement = 'top-center';
        state.settings.layoutVersion = 7;
      }
      // v8: Auto sets homework up and the student writes it, by default. Moves everyone once (the file can't say who
      // picked "Finish it for me" and who just had the old default); a later choice in Settings → General sticks.
      moveToSetUp(state.settings);
      if (!isParakeetId(state.settings.classmateVoiceModel)) state.settings.classmateVoiceModel = 'parakeet-v2';
      // A quiz still "generating" when the app quit will never finish.
      state.quizzes = (state.quizzes ?? []).filter((q) => q.status !== 'generating');
    } catch {
      // A corrupt file must never brick the app: keep a copy and start clean.
      renameSync(file, `${file}.corrupt-${Date.now()}`);
    }
  }
  return state;
}

export const getState = (): State => state;

export function update(mutator: (s: State) => void): State {
  mutator(state);
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 150);
  for (const l of listeners) l(state);
  return state;
}

export function flush() {
  if (!file) return;
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 1));
  renameSync(tmp, file); // atomic on the same volume: a crash mid-write never leaves half a file
}

export const onChange = (fn: (s: State) => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const credentialsMeta = (): CredentialMeta[] => state.credentials;
export const id = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
