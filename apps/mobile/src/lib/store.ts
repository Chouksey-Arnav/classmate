// Tiny persisted store (no extra deps). Memory lives ON DEVICE in v1: fastest to ship,
// nothing for us to leak, and students can see/delete every item in the Memory tab.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { looksSensitive } from './guardrails.ts';
import type { Pomodoro } from './plan/pomodoro.ts';
import { DEFAULT_FISH_MODEL, DEFAULT_FISH_VOICE, type FishModel } from './voice/fish.ts';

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
  source: 'you' | 'auto';
  notifId?: string | null;
  createdAt: number;
};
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
  state = { ...state, hydrated: true };
  listeners.forEach((l) => l());
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => select(state),
  );
}
export const getState = () => state;

export const id = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const actions = {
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
  patchTask: (taskId: string, p: Partial<Task>) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, ...p } : t)) })),
  removeTask: (taskId: string) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== taskId) })),
  /** Finished items older than a day go away by themselves, so the list never becomes a graveyard. */
  pruneTasks: (now: number) => set((s) => ({ tasks: s.tasks.filter((t) => !(t.done && (t.at ?? t.createdAt) < now - 86_400_000)) })),

  setPomodoro: (p: State['pomodoro']) => set({ pomodoro: p }),
  setTimer: (t: Timer | null) => set({ timer: t }),
  setVoice: (p: Partial<VoiceSettings>) => set((s) => ({ voice: { ...s.voice, ...p } })),

  resetEverything: () => set({ onboarded: false, aiConsent: 0, facts: [], links: [], tasks: [], pomodoro: null, timer: null, name: '', transport: 'proxy', voice: DEFAULT_VOICE }),
};
