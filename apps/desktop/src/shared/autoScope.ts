// What Auto mode does with homework: set it up so the student writes it (the default), or finish it (their choice in
// Settings → General). PURE MODULE (tested in __tests__/autoScope.test.ts). The setting never syncs: an account saved
// before Jan 2027, or an older copy of the app, would switch it back to "finish" (supabase/functions/api/rules.ts).

export type AutoScope = 'finish' | 'prep';
export const DEFAULT_AUTO_SCOPE: AutoScope = 'prep';
/** The saved-file version (settings.layoutVersion) that made "Set it up, I write it" the default. */
export const AUTO_SCOPE_VERSION = 8;

/** Moves a file saved before the change to the new default, once. Anything picked after that sticks. */
export function moveToSetUp(s: { autoScope: AutoScope; layoutVersion: number }): void {
  if ((s.layoutVersion ?? 1) >= AUTO_SCOPE_VERSION) return;
  s.autoScope = DEFAULT_AUTO_SCOPE;
  s.layoutVersion = AUTO_SCOPE_VERSION;
}
