// The rules for judging one lock screen answer. PURE MODULE (tested in answers.test.ts).

export type Answer = {
  /** Notification id + button: the same answer can arrive twice and must be kept once. */
  key: string;
  label: string;
  action: 'add' | 'none' | 'tap';
  text: string;
  savedAt: number;
  /** The run of the app that asked, and the one that saved. Different = the app was fully closed in between. */
  askedBy: string;
  savedBy: string;
};
export type Saved = { answers: Answer[]; opens: number[] };
export type Verdict = { ok: boolean | null; line: string };

export const EMPTY: Saved = { answers: [], opens: [] };
/** Saved at least this long before the app came on screen = saved by itself, not because it was opened. */
export const GAP_MS = 3000;

export const addAnswer = (s: Saved, a: Answer): Saved => (s.answers.some((x) => x.key === a.key) ? s : { ...s, answers: [...s.answers, a] });
export const addOpen = (s: Saved, at: number): Saved => ({ ...s, opens: [...s.opens, at].slice(-200) });

export function verdict(a: Answer, opens: number[]): Verdict {
  if (a.action === 'tap') return { ok: null, line: 'You tapped the notification, so this opened the app. Not part of the test.' };
  const before = opens.filter((t) => t <= a.savedAt).at(-1);
  const after = opens.find((t) => t > a.savedAt);
  const closed = a.askedBy !== a.savedBy;
  // A frozen app finishes saving within moments of being opened, so "just after opening" is a fail too. (The opening
  // that asked the question can't be mistaken for it: questions come 30 seconds later.)
  if (before !== undefined && a.savedAt - before < GAP_MS) return { ok: false, line: 'Saved only once you opened the app.' };
  if (after === undefined) return { ok: null, line: 'Close the app, open it again, and check this line.' };
  if (after - a.savedAt < GAP_MS) return { ok: false, line: 'Saved only once you opened the app.' };
  const sec = Math.round((after - a.savedAt) / 1000);
  return { ok: true, line: `${closed ? 'App fully closed' : 'App in the background'}: saved by itself, ${sec}s before you opened it.` };
}
