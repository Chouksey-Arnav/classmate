import type { Combo } from '../../shared/keys.ts';
import type { FocusProbe } from '../../shared/typingFocus.ts';

export type Button = 'left' | 'right' | 'middle';
export type Point = { x: number; y: number };

/** Coordinates are in the OS's own pointer space (points on macOS, physical pixels on Windows/Linux). */
export interface Hands {
  move(p: Point): Promise<void>;
  click(button: Button, count: number, p?: Point, mods?: Combo['mods']): Promise<void>;
  mouseDown(): Promise<void>;
  mouseUp(): Promise<void>;
  drag(from: Point, to: Point): Promise<void>;
  scroll(dir: 'up' | 'down' | 'left' | 'right', amount: number, p?: Point): Promise<void>;
  type(text: string): Promise<void>;
  key(combo: Combo, repeat?: number): Promise<void>;
  holdKey(combo: Combo, seconds: number): Promise<void>;
  cursor(): Promise<Point>;
  /** Name of the frontmost app ("Google Chrome", "Code"), for the hands-off list. */
  frontApp(): Promise<string | null>;
  /** URL and title of the active browser tab, when the frontmost app is a browser we can read. */
  browserTab(): Promise<{ url: string; title: string } | null>;
  /** Is a desktop app installed (by its macOS bundle names / Windows Start Menu names)? */
  installed(names: { mac?: string[]; win?: string[] }): Promise<string | null>;
  openApp(nameOrPath: string): Promise<void>;
  /** What has keyboard focus (read only, never changes anything). null = this OS can't say. */
  focusProbe(): Promise<FocusProbe>;
  dispose(): void;
}
