// Shapes shared by the main process and every window. Types only.

import type { Quiz } from './quiz.ts';
import type { CredentialMeta } from './vault.ts';

export type Provider = 'claude' | 'gemini' | 'classmate';

export type Settings = {
  name: string;
  provider: Provider;
  /** Model for Auto, hands and Learn. */
  model: string;
  /** Model for quick questions. */
  quickModel: string;
  /** Claude's fast mode for quick and Learn answers (about 2x the price per token, replies stream ~2x faster). */
  fastReplies: boolean;
  wakeWord: boolean;
  speakReplies: boolean;
  /** After answering a spoken question, keep the pill open and the mic on for the next one, until X or Esc Esc
   *  (shared/conversation.ts). Unset = on. */
  keepListening?: boolean;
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
  /** The Classmate Voice intro film has played (or been skipped) once: it plays the first time the tab is opened. */
  voiceIntroSeen: boolean;
  /** The Auto mode intro film has played (or been closed) once: it plays by itself the first time the Auto tab opens. */
  autoIntroSeen: boolean;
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
  /** Where the always-there Classmate pill sits. Bottom-center (just above the Dock, like Wispr Flow) by default. */
  /** Where the hub sits. top-center (default): in the menu bar at rest, dropping below the notch when it wakes. */
  orbPlacement: 'top-center' | 'bottom-center' | 'bottom-right';
  /** Pomodoro: a tiny clock hovering top-left, just notifications in the background, or ask each time. */
  pomodoroFloat: 'ask' | 'float' | 'background';
  /** After Auto mode finishes, write the notes on what it did by itself (no question first). */
  autoNotes: boolean;
  /** Auto mode: only set homework up (outline, research, headings; the default) or finish it (drafts, answers, the
   *  paper itself). Per computer, never synced (shared/autoScope.ts). */
  autoScope: 'finish' | 'prep';
  /** Tasks page: how many days of finished tasks to show (1 = today only, max 7). */
  doneDays: number;
  /** Transcribe what you say with the accurate on-device model (Whisper) instead of the small wake-word model. */
  accurateVoice: boolean;
  /** Play the Classmate launch animation every time the app window opens. */
  launchAnimation: boolean;
  /** Put tasks that have a day or time on Google Calendar and keep both sides in step (two-way). */
  calendarTasks: boolean;
  /** Google scopes granted at the last sign-in (space-separated). Classroom is on when its scopes are in here. */
  googleScopes: string;
  /** Pull classes, teachers, units and assignments from Google Classroom. */
  classroomSync: boolean;
  /** Read school email (read-only, on this computer) for assignments and teachers. main/gmail.ts. */
  gmailSync: boolean;
  /** Keep plain facts the student says about themselves in chat (shared/learn.ts). No model call. */
  learnFromChats: boolean;
  /** Gemini: which model does which job (one key covers every model). See shared/geminiModels.ts. */
  geminiModels: Record<import('./geminiModels.ts').GeminiJob, string>;
  /** Which AI runs Auto mode: Claude (computer use) or Gemini (the student's own key, 18+). */
  autoProvider: 'claude' | 'gemini';
  /** macOS: the student was asked to let Classmate read browser addresses (so checking never shows a prompt). */
  browsersAsked: boolean;
  /** The student's own yes/no to Classmate moving the mouse, clicking, switching tabs and typing (Auto mode, chores,
   *  the reply's <keys>/<type>). Every OS, on top of macOS Accessibility. Not synced: it's per computer. */
  handsControl: 'unasked' | 'allowed' | 'declined';
  /** Mac App Store copy: when the student allowed each AI service to get their questions (shared/aiConsent.ts). Not synced. */
  aiConsent?: Record<string, number>; // keys: 'gemini', 'claude', 'classmate:<server host>'
  /** Classmate Voice: on-device speech-to-text with Parakeet. 'off' until the student says yes. */
  classmateVoice: 'unasked' | 'off' | 'on';
  /** The Parakeet model Classmate Voice uses (picked for them on "Yes", changeable in Settings → Classmate Voice). */
  classmateVoiceModel: import('./parakeet.ts').ParakeetId;
  /** Keyboard shortcuts (Electron accelerators). Set by pressing the keys in Settings → Shortcuts. */
  voiceShortcut: string;
  stopShortcut: string;
  tasksShortcut: string;
  /** Bumped when a default changes for everyone (e.g. the pill moved to bottom-right). */
  layoutVersion: number;
};

export type Note = { id: string; title: string; body: string; createdAt: number; updatedAt: number; importance?: number; source: 'you' | 'briefing' | 'sketch' | 'camera' | 'classmate'; image?: string; pinned?: boolean };
export type Task = {
  id: string;
  title: string;
  /** Due / remind time (epoch ms), or null. */
  at: number | null;
  /** Only a day was given ("essay MON"): it's due that day; the reminder rings at 8am. */
  dayOnly?: boolean;
  done: boolean;
  /** When it was checked off, for the "Done today / last N days" list. */
  doneAt?: number;
  createdAt: number;
  remindedAt?: number;
  source: 'you' | 'classmate' | 'auto' | 'classroom';
  /** Google Classroom assignment this task mirrors: `${courseId}/${courseWorkId}` (shared/classroom.ts). */
  classroomKey?: string;
  /** The Gmail message this task came from (main/gmail.ts), so a re-read never adds it twice. */
  gmailId?: string;
  /** Comes back after it's done (shared/assist.ts nextRepeat). On this computer only: not synced. */
  repeat?: import('./assist.ts').Repeat;
  classroomLink?: string;
  classroomState?: string;
  /** What Classroom last said, so a teacher's change is followed but the student's own edit isn't undone. */
  classroomTitle?: string;
  classroomDue?: number | null;
  /** Checked off because it was turned in on Classroom (so unsubmitting there reopens it). */
  doneBy?: 'classroom';
  /** The Google Calendar event this task is mirrored to (two-way sync, shared/taskSync.ts). */
  calendarEventId?: string;
  /** The event's `updated` time when Classmate last pushed or pulled it: newer means it changed in Calendar. */
  calendarSynced?: number;
};
/** `school`: one of the student's school sites (Canvas, Classroom, the textbook). Auto mode gets these full links. */
export type QuickLink = { id: string; name: string; url: string; createdAt: number; school?: boolean };
/** One fact about the student. `source` = where it came from, shown in the Memory tab (older ones have none). */
export type Memory = { id: string; text: string; createdAt: number; source?: 'you' | 'chat' | 'auto' | 'gmail' | 'classroom' | 'school' };
export type InboxItem = {
  id: string;
  kind: 'reminder' | 'auto-done' | 'briefing' | 'pomodoro' | 'info' | 'needs-you';
  title: string;
  body: string;
  at: number;
  read: boolean;
  /** For reminders: the task; for auto: the run. */
  ref?: string;
  /** Classmate is asking something here (on Home and in Notifications until answered): "add the takeaways to Notes?" */
  ask?: 'notes';
  answered?: 'yes' | 'no';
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
  /** What the run read (read_page) and the notes it saved, so the notes written afterwards are grounded in the real
   *  material, not invented. Kept short; stays on this computer. */
  material?: { title: string; text: string }[];
};
/** What Classmate knows about their school from Google Classroom (refreshed every sync). */
export type School = {
  courses: import('./classroom.ts').ClassCourse[];
  works: import('./classroom.ts').ClassWork[];
  syncedAt: number;
  error?: string;
};
export type PomodoroState = { work: number; rest: number; rounds: number; startedAt: number; pausedAt?: number; label?: string; /** Show the tiny clock top-left. */ float?: boolean };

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
  /** Newest first, last 20. */
  quizzes: Quiz[];
  school: School | null;
  /** Auto mode's one-time setup sheet (shared/autoSetup.ts). On this computer only, never synced. */
  autoProfile?: import('./autoSetup.ts').AutoProfile | null;
  /** Today's answers and tokens by tier and model (shared/effort.ts), for Settings → AI. */
  usage?: import('./effort.ts').UsageDay | null;
  /** The Classmate account this computer is signed in to (the token is in secrets, not here). */
  account?: import('./account.ts').AccountInfo | null;
  /** Finished Pomodoro blocks waiting to be sent (offline, or the server was down). */
  accountQueue?: import('./account.ts').FocusSession[];
  /** Classmate Voice: the last 7 things dictated, newest first. On this computer only, never synced. */
  dictations?: { id: string; text: string; at: number }[];
  /** Tasks + timer sync with the account (main/sync.ts): the server's cursor and what was last agreed. */
  syncMeta?: import('../../../mobile/src/lib/sync/engine.ts').SyncMeta;
  /** Gmail reading: message ids already read (last 500), last sync, tasks added. Never the mail itself. */
  /** Saved routines: a phrase → opens + a focus block, replayed with no model (shared/assist.ts). */
  routines?: import('./assist.ts').Routine[];
  gmail?: { seen: string[]; syncedAt: number; added: number; error?: string };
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
