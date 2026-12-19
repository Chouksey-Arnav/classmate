// The Mac App Store copy asks before the first request to each AI service (rules and copy: shared/aiConsent.ts).
// One question at a time; the answer is kept in settings.aiConsent on this computer (never synced).
import { app, dialog } from 'electron';
import { consentText, needsConsent } from '../shared/aiConsent.ts';
import type { Provider } from '../shared/types.ts';
import { channel } from './distribution.ts';
import { getState, update } from './store.ts';

export const hasAiConsent = (to: Provider) => !needsConsent(channel(), getState().settings.aiConsent, to);

const asking = new Map<Provider, Promise<boolean>>();
/** True when sending to `to` is allowed (asks first if needed). False: the student said no, send nothing. */
export async function askAiConsent(to: Provider): Promise<boolean> {
  if (hasAiConsent(to)) return true;
  let q = asking.get(to);
  if (!q) {
    q = (async () => {
      if (process.platform === 'darwin') app.focus({ steal: true });
      const { message, detail } = consentText(to);
      const { response } = await dialog.showMessageBox({ type: 'question', buttons: ['Allow', 'Don’t allow'], defaultId: 0, cancelId: 1, noLink: true, title: 'Classmate', message, detail });
      if (response !== 0) return false;
      update((s) => void (s.settings.aiConsent = { ...(s.settings.aiConsent ?? {}), [to]: Date.now() }));
      return true;
    })().finally(() => asking.delete(to));
    asking.set(to, q);
  }
  return q;
}
