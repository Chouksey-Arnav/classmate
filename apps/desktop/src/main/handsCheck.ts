// Do Classmate's clicks and key presses really reach other apps? (macOS)
//
// systemPreferences.isTrustedAccessibilityClient only reports what macOS's Accessibility list says. It can say yes
// while macOS still drops every event Classmate posts (the switch belongs to an older copy of the app), and it can't
// tell a click that "worked" from one that went nowhere. So this moves the pointer a few points, reads where it is,
// and puts it back: a pointer that didn't move means macOS is throwing Classmate's input away. It takes about 0.2 s
// and nothing is clicked or typed.
import { systemPreferences } from 'electron';
import { getHands } from './hands/index.ts';

/** ok: input reaches other apps. off: Accessibility isn't on for Classmate. stale: it's on in System Settings, but
 *  macOS still drops Classmate's input (an older copy's switch). unknown: couldn't check (no hands on this OS). */
export type HandsState = 'ok' | 'off' | 'stale' | 'unknown';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) <= 1.5 && Math.abs(a.y - b.y) <= 1.5;

export async function checkHands(): Promise<{ state: HandsState; trusted: boolean; detail: string }> {
  if (process.platform !== 'darwin') return { state: process.platform === 'win32' ? 'ok' : 'unknown', trusted: true, detail: '' };
  const trusted = systemPreferences.isTrustedAccessibilityClient(false);
  const hands = getHands();
  let start: { x: number; y: number };
  try {
    start = await hands.cursor();
  } catch (e) {
    return { state: 'unknown', trusted, detail: `couldn't read the pointer: ${(e as Error).message}` };
  }
  // Two tries, in case the student moved the mouse at the same moment.
  for (let i = 0; i < 2; i++) {
    const probe = { x: Math.round(start.x) + (start.x > 60 ? -7 : 7), y: Math.round(start.y) + (start.y > 60 ? -5 : 5) };
    try {
      await hands.move(probe);
    } catch (e) {
      return { state: 'unknown', trusted, detail: `couldn't post a pointer event: ${(e as Error).message}` };
    }
    await sleep(80);
    const got = await hands.cursor().catch(() => null);
    if (got && near(got, probe)) {
      await hands.move(start).catch(() => undefined);
      return { state: 'ok', trusted, detail: '' };
    }
    start = got ?? start;
  }
  return {
    state: trusted ? 'stale' : 'off',
    trusted,
    detail: trusted
      ? 'macOS lists Classmate under Accessibility but drops the pointer events it posts'
      : 'Accessibility is off for Classmate, so macOS drops the pointer events it posts',
  };
}
