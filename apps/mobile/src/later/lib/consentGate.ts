// Ask for AI consent at the moment it's needed: the student asks something, the consent sheet opens, and if they
// agree their question goes through without retyping. Declining (or swiping the sheet away) leaves nothing sent.
import { router } from 'expo-router';
import { actions, AI_CONSENT_VERSION, getState } from './store.ts';

let pending: ((ok: boolean) => void) | null = null;

export const hasAiConsent = () => getState().aiConsent >= AI_CONSENT_VERSION;

export function requestAiConsent(): Promise<boolean> {
  if (hasAiConsent()) return Promise.resolve(true);
  return new Promise((resolve) => {
    pending?.(false);
    pending = resolve;
    router.push('/consent');
  });
}

/** Called by the consent sheet: agree, decline, or dismissed. Safe to call more than once. */
export function resolveAiConsent(ok: boolean) {
  if (ok) actions.giveAiConsent();
  const p = pending;
  pending = null;
  p?.(ok);
}
