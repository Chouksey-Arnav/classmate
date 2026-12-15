// What Classmate knows about the student (Memory tab). One line per fact, on this computer only, never synced.
// Every source saves through addMemory: the student, a chat reply's <remember>, Auto mode, Gmail, their school.
// A fact with a subject ("AP Bio teacher: Ms. Rao") replaces an older one with the same subject, so a changed
// teacher or test date doesn't leave two answers behind (shared/learn.ts factKey).
import { looksSensitive } from '../../../mobile/src/lib/guardrails.ts';
import { factKey } from '../shared/learn.ts';
import type { Memory } from '../shared/types.ts';
import { getState, id, update } from './store.ts';

export type MemoryResult = 'Remembered.' | 'Updated.' | 'Already remembered.' | 'Not kept: it was empty.' | 'Not kept: that looks like a password or code. Save logins in the Logins tab instead.';

export function addMemory(raw: string, source: NonNullable<Memory['source']> = 'chat'): MemoryResult {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
  if (!text) return 'Not kept: it was empty.';
  if (looksSensitive(text)) return 'Not kept: that looks like a password or code. Save logins in the Logins tab instead.';
  const mems = getState().memories;
  if (mems.some((m) => m.text.toLowerCase() === text.toLowerCase())) return 'Already remembered.';
  const key = factKey(text);
  const old = key ? mems.find((m) => factKey(m.text) === key) : undefined;
  update((s) => {
    if (old) s.memories = s.memories.filter((m) => m.id !== old.id);
    s.memories.unshift({ id: id(), text, createdAt: Date.now(), source });
    s.memories = s.memories.slice(0, 300);
  });
  return old ? 'Updated.' : 'Remembered.';
}
