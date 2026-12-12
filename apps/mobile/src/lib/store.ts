// Tiny persisted store (no extra deps). Memory lives ON DEVICE in v1: fastest to ship,
// nothing for us to leak, and students can see/delete every item in the Memory tab.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { looksSensitive } from './guardrails.ts';

export type Fact = { id: string; text: string; createdAt: number; source: 'you' | 'classmate' };
export type QuickLink = { id: string; name: string; url: string; createdAt: number; opens: number };

type State = {
  hydrated: boolean;
  onboarded: boolean;
  seenLaunchIntro: boolean;
  transport: 'proxy' | 'direct';
  facts: Fact[];
  links: QuickLink[];
};

const KEY = 'classmate.state.v1';
let state: State = {
  hydrated: false,
  onboarded: false,
  seenLaunchIntro: false,
  transport: 'proxy',
  facts: [],
  links: [],
};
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
    if (raw) state = { ...state, ...JSON.parse(raw) };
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

const id = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const actions = {
  finishOnboarding: (transport: State['transport']) => set({ onboarded: true, transport }),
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

  resetEverything: () => set({ onboarded: false, facts: [], links: [], transport: 'proxy' }),
};
