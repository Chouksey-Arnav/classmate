// Shapes shared by the main process and every window. Types only.

import type { CredentialMeta } from './vault.ts';

export type Provider = 'claude' | 'gemini' | 'classmate';

export type Settings = {
  name: string;
  provider: Provider;
  /** Model for Auto, hands and Learn. */
  model: string;
  /** Model for quick questions. */
  quickModel: string;
  wakeWord: boolean;
  speakReplies: boolean;
  sounds: boolean;
  soundVolume: number;
  /** Category → chosen preset id from the Classmate sound library. */
  soundPicks: Partial<Record<string, string>>;
  writingStyle: string;
  pomodoro: { work: number; rest: number; rounds: number };
  /** After Auto finishes: always ask, always write one, or never. */
  briefingDefault: 'ask' | 'always' | 'never';
  onboarded: boolean;
  gemini18: boolean;
  /** Classmate backend (apps/web) for students without their own key. */
  backendUrl: string;
  summonShortcut: string;
  /** Which setup step to come back to. Survives macOS's "Quit & Reopen" after granting a permission. */
  onboardingStep: number;
  /** The first-run intro film has played once on this computer. */
  introSeen: boolean;
  /** Start Classmate (quietly, as the corner icon) when you log in. */
  openAtLogin: boolean;
  /** Keep the small Classmate icon in the bottom-right corner when it isn't talking. */
  showOrb: boolean;
  /** Fish Audio (recommended, needs a free key) or the computer's own voice. */
  voice: 'fish' | 'system';
  /** fish.audio voice ID (empty = Classmate's default voice). */
  fishVoice: string;
  /** Name of the computer voice to use (empty = Classmate picks the best one installed). */
  systemVoice: string;
  /** 0.8–1.3, 1 = natural. */
  speechRate: number;
  /** Open the camera or look at the screen on its own when the question needs it. */
  autoLook: boolean;
  /** Offer Auto mode on its own when a request is a multi-step job (it always asks first). */
  suggestAuto: boolean;
  /** Google OAuth client for Calendar (Desktop app type). Empty = the build's own, if it has one. */
  googleClientId: string;
  /** The Google account Calendar is connected to, for display. Tokens are in secrets. */
  calendarAccount: string;
};

export type Note = { id: string; title: string; body: string; createdAt: number; updatedAt: number; importance?: number; source: 'you' | 'briefing' | 'sketch' | 'camera'; image?: string };
export type Task = { id: string; title: string; at: number | null; done: boolean; createdAt: number; remindedAt?: number; source: 'you' | 'classmate' | 'auto' };
export type QuickLink = { id: string; name: string; url: string; createdAt: number };
export type Memory = { id: string; text: string; createdAt: number };
export type InboxItem = {
  id: string;
  kind: 'reminder' | 'auto-done' | 'briefing' | 'pomodoro' | 'info' | 'needs-you';
  title: string;
  body: string;
  at: number;
  read: boolean;
  /** For reminders: the task; for auto: the run. */
  ref?: string;
};
export type RunStep = { at: number; kind: 'say' | 'action' | 'blocked' | 'ask' | 'done' | 'error'; text: string };
export type Run = {
  id: string;
  mode: 'auto' | 'act';
  task: string;
  status: 'running' | 'paused' | 'waiting' | 'done' | 'stopped' | 'error';
  startedAt: number;
  endedAt?: number;
  steps: RunStep[];
  summary?: string;
  importance?: number;
  briefingNoteId?: string;
  question?: string;
};
export type PomodoroState = { work: number; rest: number; rounds: number; startedAt: number; pausedAt?: number; label?: string };

export type State = {
  settings: Settings;
  notes: Note[];
  tasks: Task[];
  links: QuickLink[];
  memories: Memory[];
  credentials: CredentialMeta[];
  inbox: InboxItem[];
  runs: Run[];
  pomodoro: PomodoroState | null;
};

/** Sounds the main process asks the windows to play (ids from the Classmate sound library). */
export type Cue =
  | 'wake'
  | 'listen-commit'
  | 'listen-heard'
  | 'think-start'
  | 'think-stop'
  | 'answer-start'
  | 'answer-handoff'
  | 'vision-lock'
  | 'vision-drop'
  | 'vision-pinpoint'
  | 'guardrail'
  | 'unlock'
  | 'seal'
  | 'barge-in'
  | 'retry'
  | 'dismiss';
