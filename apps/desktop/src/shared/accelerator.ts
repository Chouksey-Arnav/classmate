// Settings → Shortcuts: press the keys you want and that's the shortcut. Two kinds:
//  - a key combo ("Alt+Shift+Space"), registered with Electron's globalShortcut;
//  - a double tap of one modifier ("DoubleTap:Shift" = press Shift twice quickly, nothing else), which no OS shortcut
//    API can see: main/modTaps.ts watches the modifier keys and `TapDetector` below decides what was a double tap.
// This turns browser key events into those strings and back into labels ("⌥⇧Space", "⇧ ⇧"). PURE MODULE (unit-tested).
// Registering it system-wide (and refusing one another app already owns) happens in main (`shortcut:set`).

export type KeyLike = { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean };
export type ShortcutName = 'summonShortcut' | 'voiceShortcut' | 'stopShortcut' | 'tasksShortcut';
export const SHORTCUTS: { name: ShortcutName; label: string; hint: string }[] = [
  { name: 'summonShortcut', label: 'Open Classmate', hint: 'Brings up the pill to type or talk' },
  { name: 'voiceShortcut', label: 'Classmate Voice', hint: 'Press, talk, press again: your words are typed where your cursor is. Default: tap Shift twice' },
  { name: 'stopShortcut', label: 'Stop Auto mode', hint: 'Takes Classmate’s hands off your computer instantly' },
  { name: 'tasksShortcut', label: 'Tasks sidebar', hint: 'Slides your task list in from the left' },
];

const MODIFIER_KEYS = new Set(['Meta', 'Control', 'Alt', 'Shift', 'AltGraph', 'CapsLock', 'Fn', 'OS', 'Hyper', 'Super']);

/** The main key from the physical key (code), so Alt/Option on a Mac ("⌥D" types "∂") still records "D". */
function mainKey(e: KeyLike): string | null {
  const c = e.code;
  let m: RegExpExecArray | null;
  if ((m = /^Key([A-Z])$/.exec(c))) return m[1];
  if ((m = /^Digit(\d)$/.exec(c))) return m[1];
  if ((m = /^Numpad(\d)$/.exec(c))) return `num${m[1]}`;
  if ((m = /^F(\d{1,2})$/.exec(c)) && Number(m[1]) >= 1 && Number(m[1]) <= 24) return `F${m[1]}`;
  const named: Record<string, string> = {
    Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Escape: 'Escape',
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
    Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`',
  };
  return named[c] ?? null;
}

export type Recorded = { ok: true; accelerator: string } | { ok: false; waiting: boolean; reason?: string };

/** One keydown → a finished shortcut, or "keep holding" (only modifiers so far), or why it can't be one. */
export function recordShortcut(e: KeyLike, mac: boolean): Recorded {
  const mods: string[] = [];
  if (e.metaKey) mods.push(mac ? 'Command' : 'Super');
  if (e.ctrlKey) mods.push('Control');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (MODIFIER_KEYS.has(e.key)) return { ok: false, waiting: true };
  const key = mainKey(e);
  if (!key) return { ok: false, waiting: false, reason: 'That key can’t be part of a shortcut. Try a letter, number or Space.' };
  const fn = /^F\d+$/.test(key);
  if (!mods.length && !fn) return { ok: false, waiting: false, reason: 'Hold a modifier too, like ⌥ Option, ⌃ Control or ⇧ Shift, then press the key.' };
  if (mods.length === 1 && mods[0] === 'Shift' && !fn) return { ok: false, waiting: false, reason: 'Shift and one key would type a capital letter. Add ⌥ Option, ⌃ Control or ⌘.' };
  if (mods.length > 3) return { ok: false, waiting: false, reason: 'Use 2 or 3 keys.' };
  const accel = [...mods, key].join('+');
  const reserved = reservedReason(accel, mac);
  if (reserved) return { ok: false, waiting: false, reason: reserved };
  return { ok: true, accelerator: accel };
}

/** Shortcuts the system or every app already relies on: taking them would break copy/paste, quitting, switching… */
function reservedReason(accel: string, mac: boolean): string | null {
  const a = accel.toLowerCase();
  const everyApp = mac
    ? ['command+c', 'command+v', 'command+x', 'command+z', 'command+a', 'command+q', 'command+w', 'command+tab', 'command+space', 'command+s', 'command+t', 'command+n', 'command+f', 'command+p', 'command+h', 'command+m', 'command+shift+z']
    : ['control+c', 'control+v', 'control+x', 'control+z', 'control+a', 'control+w', 'control+s', 'control+t', 'control+n', 'control+f', 'control+p', 'alt+tab', 'alt+f4', 'control+alt+delete', 'control+shift+escape', 'super+l'];
  return everyApp.includes(a) ? 'Every app uses that one (copy, paste, save…). Pick another.' : null;
}

// ---------- double taps of one modifier ----------
export type Mod = 'Shift' | 'Control' | 'Alt' | 'Command';
export const MODS: Mod[] = ['Shift', 'Control', 'Alt', 'Command'];
export const DOUBLE_TAP = 'DoubleTap:';
export const isDoubleTap = (accel: string): boolean => /^DoubleTap:(Shift|Control|Alt|Command)$/.test(accel);
export const doubleTapMod = (accel: string): Mod | null => (isDoubleTap(accel) ? (accel.slice(DOUBLE_TAP.length) as Mod) : null);

/** A browser key name → our modifier, or null. ("Meta" is ⌘ on a Mac and the Windows key elsewhere.) */
export function modOfKey(key: string): Mod | null {
  if (key === 'Shift') return 'Shift';
  if (key === 'Control') return 'Control';
  if (key === 'Alt' || key === 'AltGraph') return 'Alt';
  if (key === 'Meta' || key === 'OS') return 'Command';
  return null;
}

export type TapEvent = { kind: 'down' | 'up'; mod: Mod; t: number } | { kind: 'key'; t: number };
/** Longest press that still counts as a tap, and the longest gap between the two taps (ms). */
export const TAP_HOLD_MS = 350;
export const TAP_GAP_MS = 450;

/** Feed it modifier downs/ups and "some other key went down"; it says when one modifier was tapped twice, cleanly
 *  (nothing else pressed, each press short, the second soon after the first). Typing a capital letter, ⌘C, or
 *  holding Shift to select text never counts. */
export class TapDetector {
  private down: { mod: Mod; t: number; dirty: boolean } | null = null;
  private lastTap: { mod: Mod; t: number } | null = null;
  feed(e: TapEvent): Mod | null {
    if (e.kind === 'key') {
      if (this.down) this.down.dirty = true;
      this.lastTap = null;
      return null;
    }
    if (e.kind === 'down') {
      // A second modifier while one is held: a combo (⌘⇧…), not a tap.
      if (this.down && this.down.mod !== e.mod) this.down.dirty = true;
      else if (!this.down) this.down = { mod: e.mod, t: e.t, dirty: false };
      if (this.lastTap && (this.lastTap.mod !== e.mod || e.t - this.lastTap.t > TAP_GAP_MS)) this.lastTap = null;
      return null;
    }
    const d = this.down;
    if (!d || d.mod !== e.mod) {
      if (d && d.mod !== e.mod) d.dirty = true;
      return null;
    }
    this.down = null;
    const clean = !d.dirty && e.t - d.t <= TAP_HOLD_MS;
    if (!clean) {
      this.lastTap = null;
      return null;
    }
    if (this.lastTap && this.lastTap.mod === e.mod && d.t - this.lastTap.t <= TAP_GAP_MS) {
      this.lastTap = null;
      return e.mod;
    }
    this.lastTap = { mod: e.mod, t: e.t };
    return null;
  }
  reset() {
    this.down = null;
    this.lastTap = null;
  }
}

/** Is this a shortcut string we'd register (also what main validates before touching globalShortcut)? */
export function validAccelerator(s: unknown): s is string {
  if (typeof s !== 'string' || s.length > 60) return false;
  if (s.startsWith(DOUBLE_TAP)) return isDoubleTap(s);
  const parts = s.split('+');
  if (parts.length < 1 || parts.length > 4) return false;
  const key = parts[parts.length - 1];
  const mods = parts.slice(0, -1);
  if (!mods.every((m) => ['Command', 'Control', 'Alt', 'Shift', 'Super', 'CommandOrControl'].includes(m))) return false;
  if (new Set(mods).size !== mods.length) return false;
  return /^([A-Z0-9]|F([1-9]|1\d|2[0-4])|num\d|Space|Enter|Tab|Backspace|Delete|Escape|Up|Down|Left|Right|Home|End|PageUp|PageDown|[-=[\]\\;',./`])$/.test(key) && (mods.length > 0 || /^F\d+$/.test(key));
}

/** "Alt+Shift+Space" → "⌥⇧Space" on a Mac, "Alt+Shift+Space" elsewhere. */
export function shortcutLabel(accel: string, mac: boolean): string {
  const tap = doubleTapMod(accel);
  if (tap) {
    const sym = mac ? { Shift: '⇧', Control: '⌃', Alt: '⌥', Command: '⌘' }[tap] : { Shift: 'Shift', Control: 'Ctrl', Alt: 'Alt', Command: 'Win' }[tap];
    return `${sym} ${sym}`;
  }
  if (!mac) return accel.replace(/Command|Super/g, 'Win').replace(/Control/g, 'Ctrl');
  const sym: Record<string, string> = { Command: '⌘', Super: '⌘', Control: '⌃', Alt: '⌥', Shift: '⇧', Escape: 'Esc', Up: '↑', Down: '↓', Left: '←', Right: '→', Enter: '↩', Backspace: '⌫' };
  const parts = accel.split('+');
  const key = parts.pop()!;
  const order = ['Control', 'Alt', 'Shift', 'Command', 'Super'];
  return parts.sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((m) => sym[m] ?? m).join('') + (sym[key] ?? key);
}

/** The shortcut as an instruction: "Tap ⇧ Shift twice" / "Press ⌥⇧D". */
export function shortcutHowTo(accel: string, mac: boolean): string {
  const tap = doubleTapMod(accel);
  if (tap) {
    const word = { Shift: 'Shift', Control: mac ? 'Control' : 'Ctrl', Alt: mac ? 'Option' : 'Alt', Command: mac ? 'Command' : 'Windows' }[tap];
    return mac ? `Tap ${shortcutLabel(accel, mac).split(' ')[0]} ${word} twice` : `Tap ${word} twice`;
  }
  return `Press ${shortcutLabel(accel, mac)}`;
}

/** Two actions on one shortcut: the second would never fire. Returns the clashing name, or null. */
export function clashes(name: ShortcutName, accel: string, current: Record<ShortcutName, string>): ShortcutName | null {
  const norm = (s: string) => (isDoubleTap(s) ? s.toLowerCase() : s.toLowerCase().split('+').sort().join('+'));
  for (const s of SHORTCUTS) if (s.name !== name && current[s.name] && norm(current[s.name]) === norm(accel)) return s.name;
  return null;
}
