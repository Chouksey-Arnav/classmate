// Tiny persisted store (no extra deps). Memory lives ON DEVICE in v1: fastest to ship,
// nothing for us to leak, and students can see/delete every item in the Memory tab.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { looksSensitive } from './guardrails.ts';
import type { Pomodoro } from './plan/pomodoro.ts';
import { DEFAULT_FISH_MODEL, DEFAULT_FISH_VOICE, type FishModel } from './voice/fish.ts';
import type { SyncMeta } from './sync/engine.ts';
import { forgetLocally } from './sync/mapping.ts';

export type Fact = { id: string; text: string; createdAt: number; source: 'you' | 'classmate' };
export type QuickLink = { id: string; name: string; url: string; createdAt: number; opens: number };
/** A schedule item: a reminder, a due date, or a plan block from Auto mode. */
export type Task = {
  id: string;
  title: string;
  at: number | null;
  minutes?: number;
  dayOnly?: boolean;
  done: boolean;
  /** When it was ticked (synced, so the Mac can sort finished work). */
  doneAt?: number | null;
  /** 'classmate' and 'classroom' tasks arrive from the Mac over sync. */
  source: 'you' | 'auto' | 'classmate' | 'classroom';
  /** Google Classroom course/work ids, from the Mac; kept so two devices never import the same assignment twice. */
  ref?: string | null;
  notifId?: string | null;
  createdAt: number;
};
/** The Classmate account this phone is signed in to. The session token is in the Keychain (secrets.ts), not here. */
export type Account = { email: string; id: string; ageBand: string };
export type SyncState = { state: 'idle' | 'syncing' | 'offline' | 'error'; lastSyncedAt: number | null };
/** Voice: auto = read every reply aloud. engine: fish needs a key in the Keychain (secrets.getFishKey). */
export type VoiceSettings = { auto: boolean; engine: 'device' | 'fish'; fishVoice: string; fishModel: FishModel };
export type Timer = { endsAt: number; minutes: number; notifId?: string | null };

/**
 * App Store guideline 5.1.2(i): explicit permission before personal data goes to a third-party AI. Bump this when
 * what we send, or who we send it to, changes; everyone is asked again on next launch.
 */
export const AI_CONSENT_VERSION = 1;

type State = {
  hydrated: boolean;
  onboarded: boolean;
  /** The AI_CONSENT_VERSION the student agreed to (0 = never). Nothing is sent to an AI provider without it. */
  aiConsent: number;
  seenLaunchIntro: boolean;
  transport: 'proxy' | 'direct';
  name: string;
  facts: Fact[];
  links: QuickLink[];
  tasks: Task[];
  pomodoro: (Pomodoro & { notifIds: string[] }) | null;
  timer: Timer | null;
  voice: VoiceSettings;
  account: Account | null;
  /** What this phone last agreed with the server (sync/engine.ts). null when signed out. */
  syncMeta: SyncMeta | null;
  sync: SyncState;
};

const KEY = 'classmate.state.v1';
let state: State = {
  hydrated: false,
  onboarded: false,
  aiConsent: 0,
  seenLaunchIntro: false,
  transport: 'proxy',
  name: '',
  facts: [],
  links: [],
  tasks: [],
  pomodoro: null,
  timer: null,
  voice: { auto: false, engine: 'device', fishVoice: DEFAULT_FISH_VOICE, fishModel: DEFAULT_FISH_MODEL },
  account: null,
  syncMeta: null,
  sync: { state: 'idle', lastSyncedAt: null },
};
const DEFAULT_VOICE = state.voice;
const listeners = new Set<() => void>();

function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  listeners.forEach((l) => l());
  const { hydrated, ...persisted } = state;
  AsyncStorage.setItem(KEY, JSON.stringify(persisted)).catch(() => {});
}

export async function hydrate() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      // Paid Fish models were removed (a teen shouldn't be one tap from spending credit); old saves fall back to free.
      state = { ...state, ...saved, voice: { ...DEFAULT_VOICE, ...saved?.voice, fishModel: DEFAULT_FISH_MODEL } };
    }
  } catch {}
  state = { ...state, hydrated: true, sync: { state: 'idle', lastSyncedAt: state.sync?.lastSyncedAt ?? null } };
  listeners.forEach((l) => l());
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => select(state),
  );
}
export const getState = () => state;
/** Every change to the store, for the sync loop (it diffs, so it doesn't care which change). */
export const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export const id = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const actions = {
  /** The App Store build (Tasks + Focus): no AI, so no AI consent is recorded. */
  finishPlannerOnboarding: () => set({ onboarded: true }),
  finishOnboarding: (transport: State['transport']) => set({ onboarded: true, transport, aiConsent: AI_CONSENT_VERSION }),
  giveAiConsent: () => set({ aiConsent: AI_CONSENT_VERSION }),
  declineAiConsent: () => set({ aiConsent: 0 }),
  markLaunchIntroSeen: () => set({ seenLaunchIntro: true }),
  setTransport: (transport: State['transport']) => set({ transport }),

  /** Returns false (and stores nothing) if the fact looks like a secret. */
  addFact(text: string, source: Fact['source']): boolean {
    const t = text.trim();
    if (!t || looksSensitive(t)) return false;
    if (state.facts.some((f) => f.text.toLowerCase() === t.toLowerCase())) return true;
    set((s) => ({ facts: [{ id: id(), text: t, createdAt: Date.now(), source }, ...s.facts] }));
    return true;
  },
  removeFact: (factId: string) => set((s) => ({ facts: s.facts.filter((f) => f.id !== factId) })),
  forgetMatching(query: string): number {
    const q = query.toLowerCase();
    const keep = state.facts.filter((f) => !f.text.toLowerCase().includes(q));
    const removed = state.facts.length - keep.length;
    set({ facts: keep });
    return removed;
  },

  saveLink(name: string, url: string) {
    set((s) => {
      const existing = s.links.find((l) => l.name.toLowerCase() === name.toLowerCase());
      if (existing) return { links: s.links.map((l) => (l === existing ? { ...l, url } : l)) };
      return { links: [{ id: id(), name, url, createdAt: Date.now(), opens: 0 }, ...s.links] };
    });
  },
  removeLink: (linkId: string) => set((s) => ({ links: s.links.filter((l) => l.id !== linkId) })),
  bumpLink: (linkId: string) => set((s) => ({ links: s.links.map((l) => (l.id === linkId ? { ...l, opens: l.opens + 1 } : l)) })),

  setName: (name: string) => set({ name: name.trim().slice(0, 40) }),

  addTask: (t: Omit<Task, 'id' | 'createdAt' | 'done'>): Task => {
    const task: Task = { ...t, id: id(), createdAt: Date.now(), done: false };
    set((s) => ({ tasks: [...s.tasks, task] }));
    return task;
  },
  patchTask: (taskId: string, p: Partial<Task>) =>
    set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, ...p, ...('done' in p ? { doneAt: p.done ? (t.done ? t.doneAt : Date.now()) : null } : {}) } : t)) })),
  removeTask: (taskId: string) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== taskId) })),
  /** Finished items older than a day go away by themselves, so the list never becomes a graveyard. A local tidy: the
   *  same tasks stay on the Mac and the web (forgetLocally keeps sync from sending it as a delete). */
  pruneTasks: (now: number) =>
    set((s) => {
      const gone = s.tasks.filter((t) => t.done && (t.at ?? t.createdAt) < now - 86_400_000).map((t) => t.id);
      if (!gone.length) return {};
      return { tasks: s.tasks.filter((t) => !gone.includes(t.id)), syncMeta: s.syncMeta && { ...s.syncMeta, known: forgetLocally(s.syncMeta.known, gone) } };
    }),

  /** Used by the sync loop only: replace tasks / timers / meta in one step. */
  applySync: (patch: Partial<Pick<State, 'tasks' | 'pomodoro' | 'timer' | 'syncMeta'>>) => set(patch),
  setSyncState: (sync: SyncState) => set({ sync }),
  setAccount: (account: Account | null) => set(account ? { account } : { account: null, syncMeta: null, sync: { state: 'idle', lastSyncedAt: null } }),

  setPomodoro: (p: State['pomodoro']) => set({ pomodoro: p }),
  setTimer: (t: Timer | null) => set({ timer: t }),
  setVoice: (p: Partial<VoiceSettings>) => set((s) => ({ voice: { ...s.voice, ...p } })),

  resetEverything: () => set({ account: null, syncMeta: null, sync: { state: 'idle', lastSyncedAt: null }, onboarded: false, aiConsent: 0, facts: [], links: [], tasks: [], pomodoro: null, timer: null, name: '', transport: 'proxy', voice: DEFAULT_VOICE }),
};
