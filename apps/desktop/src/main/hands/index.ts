import { blockedHandsText } from '../../shared/landing.ts';
import { macHands } from './mac.ts';
import { winHands } from './win.ts';
import { storeHands } from './store.ts';
import { isMas } from '../distribution.ts';
import type { Hands } from './types.ts';

let hands: Hands | null = null;
/** When Classmate's own hands last pressed a key. The global Esc shortcut ignores presses right after one, so Auto
 * mode pressing Esc in a web page never stops itself or folds Classmate away. */
let syntheticKeyAt = 0;
export const pressedByClassmate = (withinMs = 600) => Date.now() - syntheticKeyAt < withinMs;
/** When Classmate's own hands last moved or clicked the pointer. The hub's Stop strip won't take clicks right after
 *  one, so Auto clicking near the top of the screen can't press Stop by accident. */
let syntheticPointerAt = 0;
export const pointerByClassmate = (withinMs = 900) => Date.now() - syntheticPointerAt < withinMs;

export function getHands(): Hands {
  if (hands) return hands;
  // Mac App Store copy: no hands at all (hands/store.ts), checked before the OS so nothing can pick macHands there.
  const h = isMas() ? storeHands() : process.platform === 'darwin' ? macHands() : process.platform === 'win32' ? winHands() : noHands();
  const mark = <A extends unknown[]>(fn: (...a: A) => Promise<void>) => async (...a: A) => {
    syntheticKeyAt = Date.now();
    try {
      await fn(...a);
    } finally {
      syntheticKeyAt = Date.now();
    }
  };
  const point = <A extends unknown[]>(fn: (...a: A) => Promise<void>) => async (...a: A) => {
    syntheticPointerAt = Date.now();
    try {
      await fn(...a);
    } finally {
      syntheticPointerAt = Date.now();
    }
  };
  hands = {
    ...h,
    key: mark(h.key.bind(h)),
    holdKey: mark(h.holdKey.bind(h)),
    type: mark(h.type.bind(h)),
    move: point(h.move.bind(h)),
    click: point(h.click.bind(h)),
    drag: point(h.drag.bind(h)),
    scroll: point(h.scroll.bind(h)),
    mouseDown: point(h.mouseDown.bind(h)),
    mouseUp: point(h.mouseUp.bind(h)),
  };
  return hands;
}
/** Classmate drives the mouse and keyboard on macOS and Windows only (decided Dec 19: no Linux hands). Any other OS
 *  (a Linux dev box, CI under xvfb) gets these: every action is refused with the reason, nothing crashes. */
function noHands(): Hands {
  const no = () => Promise.reject(new Error(blockedHandsText(process.platform)));
  return {
    move: no, click: no, mouseDown: no, mouseUp: no, drag: no, scroll: no, type: no, key: no, holdKey: no, cursor: no, openApp: no,
    frontApp: async () => null,
    browserTab: async () => null,
    installed: async () => null,
    focusProbe: async () => null,
    dispose: () => {},
  };
}
export type { Hands, Point, Button } from './types.ts';
