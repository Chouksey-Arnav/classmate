import { linuxHands } from './linux.ts';
import { macHands } from './mac.ts';
import { winHands } from './win.ts';
import type { Hands } from './types.ts';

let hands: Hands | null = null;
export function getHands(): Hands {
  if (!hands) hands = process.platform === 'darwin' ? macHands() : process.platform === 'win32' ? winHands() : linuxHands();
  return hands;
}
export type { Hands, Point, Button } from './types.ts';
