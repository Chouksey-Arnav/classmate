// Mac App Store hands: none. Decided Dec 19, 2026 (docs/MAC_APP_STORE.md): the App Store copy never moves the mouse,
// presses keys, types or pastes into other apps, and never runs osascript. Every input action is refused with the
// plain reason from shared/distribution.ts (pointerKeyboard); nothing falls back to another way of doing it.
// What's left is what any sandboxed app may do through Electron: see which apps are in /Applications and open one
// (shell.openPath). Auto mode, chores and the reply's <keys>/<type>/<do> live in the direct download only.
import { shell } from 'electron';
import { existsSync } from 'node:fs';
import { capability } from '../../shared/distribution.ts';
import { matchInstalledApp } from '../../shared/apps.ts';
import { installedApps } from '../installedApps.ts';
import type { Hands } from './types.ts';

export const NO_HANDS_REASON = (() => {
  const c = capability('mas', 'pointerKeyboard');
  return c.state === 'unavailable' ? c.reason : 'This version of Classmate can’t use your mouse or keyboard.';
})();

// HOME in the sandbox is the app's own container, so ~/Applications isn't the student's: system folders only.
const APP_DIRS = ['/Applications', '/System/Applications', '/System/Applications/Utilities'];
const bundleFor = (name: string) => APP_DIRS.map((d) => `${d}/${name}.app`).find((p) => existsSync(p)) ?? null;

export function storeHands(): Hands {
  const no = () => Promise.reject(new Error(NO_HANDS_REASON));
  return {
    move: no, click: no, mouseDown: no, mouseUp: no, drag: no, scroll: no, type: no, key: no, holdKey: no, cursor: no,
    frontApp: async () => null,
    browserTab: async () => null,
    focusProbe: async () => null,
    installed: async ({ mac }) => (mac ?? []).find((n) => bundleFor(n)) ?? null,
    openApp: async (nameOrPath) => {
      const path = nameOrPath.endsWith('.app') && existsSync(nameOrPath) ? nameOrPath : (bundleFor(nameOrPath) ?? matchInstalledApp(nameOrPath, installedApps())?.path ?? null);
      if (!path) throw new Error(`Couldn’t find ${nameOrPath} in your Applications folder.`);
      const err = await shell.openPath(path); // '' on success, else macOS's reason
      if (err) throw new Error(err);
    },
    dispose: () => {},
  };
}
