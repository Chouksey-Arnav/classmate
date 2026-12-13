// Turn Claude's key names ("ctrl+s", "Return", "alt+Tab", "cmd+shift+4") into one shape every OS helper understands.
// PURE MODULE (unit-tested).

export type Mod = 'ctrl' | 'alt' | 'shift' | 'super';
export type Combo = { mods: Mod[]; key: string };

const MOD_ALIASES: Record<string, Mod> = {
  ctrl: 'ctrl', control: 'ctrl', ctl: 'ctrl',
  alt: 'alt', option: 'alt', opt: 'alt',
  shift: 'shift',
  super: 'super', cmd: 'super', command: 'super', meta: 'super', win: 'super', windows: 'super',
};

const KEY_ALIASES: Record<string, string> = {
  return: 'return', enter: 'return', kp_enter: 'return',
  tab: 'tab', escape: 'escape', esc: 'escape', space: 'space', ' ': 'space',
  backspace: 'backspace', back_space: 'backspace', delete: 'delete', del: 'delete',
  up: 'up', down: 'down', left: 'left', right: 'right',
  page_up: 'pageup', pageup: 'pageup', prior: 'pageup', page_down: 'pagedown', pagedown: 'pagedown', next: 'pagedown',
  home: 'home', end: 'end',
};

export function parseCombo(text: string): Combo {
  const parts = text.split('+').map((p) => p.trim()).filter(Boolean);
  const mods: Mod[] = [];
  let key = '';
  for (const raw of parts) {
    const p = raw.toLowerCase();
    if (MOD_ALIASES[p] && (parts.length > 1 || key)) {
      if (!mods.includes(MOD_ALIASES[p])) mods.push(MOD_ALIASES[p]);
    } else key = KEY_ALIASES[p] ?? (/^f([1-9]|1[0-9]|2[0-4])$/.test(p) ? p : p.length === 1 ? p : p);
  }
  if (!key && mods.length) key = mods.pop()!; // "shift" alone
  return { mods, key };
}

/** On macOS the student's "ctrl+c" usually means cmd+c. Claude is told the OS, but this keeps muscle-memory combos working. */
export function forMac(c: Combo): Combo {
  // "alt+tab" / "alt+shift+tab" (switch apps on Windows) is cmd+tab on a Mac.
  if (c.key === 'tab' && c.mods.includes('alt') && !c.mods.includes('ctrl') && !c.mods.includes('super')) return { mods: c.mods.map((m) => (m === 'alt' ? 'super' : m)), key: 'tab' };
  const COPYISH = new Set(['a', 'c', 'v', 'x', 'z', 'y', 's', 'f', 'l', 't', 'w', 'n', 'r', 'p']);
  if (c.mods.length === 1 && c.mods[0] === 'ctrl' && COPYISH.has(c.key)) return { mods: ['super'], key: c.key };
  return c;
}

/** xdotool keysym names (Linux helper). */
export function toXdotool(c: Combo): string {
  const NAMES: Record<string, string> = { return: 'Return', tab: 'Tab', escape: 'Escape', space: 'space', backspace: 'BackSpace', delete: 'Delete', up: 'Up', down: 'Down', left: 'Left', right: 'Right', pageup: 'Prior', pagedown: 'Next', home: 'Home', end: 'End' };
  const k = NAMES[c.key] ?? (/^f\d+$/.test(c.key) ? c.key.toUpperCase() : c.key);
  return [...c.mods, k].join('+');
}
