import { linuxHands } from './linux.ts';
import { macHands } from './mac.ts';
import { winHands } from './win.ts';
import type { Hands } from './types.ts';

let hands: Hands | null = null;
/** When Classmate's own hands last pressed a key. The global Esc shortcut ignores presses right after one, so Auto
 * mode pressing Esc in a web page never stops itself or folds Classmate away. */
let syntheticKeyAt = 0;
export const pressedByClassmate = (withinMs = 600) => Date.now() - syntheticKeyAt < withinMs;

export function getHands(): Hands {
  if (hands) return hands;
  const h = process.platform === 'darwin' ? macHands() : process.platform === 'win32' ? winHands() : linuxHands();
  const mark = <A extends unknown[]>(fn: (...a: A) => Promise<void>) => async (...a: A) => {
    syntheticKeyAt = Date.now();
    try {
      await fn(...a);
    } finally {
      syntheticKeyAt = Date.now();
    }
  };
  hands = { ...h, key: mark(h.key.bind(h)), holdKey: mark(h.holdKey.bind(h)), type: mark(h.type.bind(h)) };
  return hands;
}
export type { Hands, Point, Button } from './types.ts';
