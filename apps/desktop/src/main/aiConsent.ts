// The Mac App Store copy asks before the first request to each AI service (rules and copy: shared/aiConsent.ts).
// One question at a time; the answer is kept in settings.aiConsent on this computer (never synced).
import { app, dialog } from 'electron';
import { consentKey, consentText, needsConsent, type Backend } from '../shared/aiConsent.ts';
import type { Provider } from '../shared/types.ts';
import { channel } from './distribution.ts';
import { getState, update } from './store.ts';

/** The build's own Classmate server (electron.vite.config.ts define; '' when the build has none). */
declare const __CLASSMATE_BACKEND__: string;

/** The server the "Classmate account" option sends to, or null when it isn't a usable https address (then
 *  streamBackend refuses before sending anything, so there's nothing to ask about). */
export function currentBackend(): Backend | null {
  const url = getState().settings.backendUrl.trim().replace(/\/+$/, '');
  if (!/^https:\/\//.test(url)) return null;
  try {
    return { host: new URL(url).host, official: !!__CLASSMATE_BACKEND__ && url === __CLASSMATE_BACKEND__.replace(/\/+$/, '') };
  } catch {
    return null;
  }
}

export const hasAiConsent = (to: Provider) => !needsConsent(channel(), getState().settings.aiConsent, to, to === 'classmate' ? (currentBackend() ?? undefined) : undefined);

const asking = new Map<string, Promise<boolean>>();
/** True when sending to `to` is allowed (asks first if needed). False: the student said no, send nothing. */
export async function askAiConsent(to: Provider): Promise<boolean> {
  if (hasAiConsent(to)) return true;
  const backend = to === 'classmate' ? currentBackend() : undefined;
  if (backend === null) return true; // no usable server address: streamBackend refuses before anything is sent
  const key = consentKey(to, backend);
  let q = asking.get(key);
  if (!q) {
    q = (async () => {
      if (process.platform === 'darwin') app.focus({ steal: true });
      const { message, detail } = consentText(to, backend);
      const { response } = await dialog.showMessageBox({ type: 'question', buttons: ['Allow', 'Don’t allow'], defaultId: 0, cancelId: 1, noLink: true, title: 'Classmate', message, detail });
      if (response !== 0) return false;
      update((s) => void (s.settings.aiConsent = { ...(s.settings.aiConsent ?? {}), [key]: Date.now() }));
      return true;
    })().finally(() => asking.delete(key));
    asking.set(key, q);
  }
  return q;
}
