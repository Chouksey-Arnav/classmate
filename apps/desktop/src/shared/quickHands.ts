// Instant hands for the chat model: the reply itself presses a shortcut (<keys>cmd+t</keys>) or types text it wrote
// where the student's cursor is (<type>…</type>). No screenshot, no agent loop, done in well under a second.
// PURE MODULE (unit-tested). The main process still runs every action through shared/safety.ts checkAction().
//
// Why this exists: a request the intent regexes missed ("open another chrome tab") went to the chat model, which had
// no way to act, so it answered "I can't open a new tab". Now every reply can act.

import { forMac, parseCombo, type Combo } from './keys.ts';

const MAX_KEYS = 5;
export const MAX_TYPED = 20_000;

/** Shortcuts the model never presses: they quit, lock, log out, force-quit or delete without a way back. */
const DENY: Record<'mac' | 'other', string[]> = {
  mac: ['super+q', 'super+shift+q', 'super+alt+shift+q', 'ctrl+super+q', 'super+alt+escape', 'super+backspace', 'super+delete', 'super+shift+backspace', 'super+shift+delete', 'super+alt+backspace'],
  other: ['alt+f4', 'ctrl+alt+delete', 'ctrl+alt+backspace', 'shift+delete', 'ctrl+shift+escape', 'ctrl+alt+escape'],
};
const id = (c: Combo) => [...[...c.mods].sort(), c.key].join('+');
const DENIED = {
  mac: new Set(DENY.mac.map((s) => id(parseCombo(s)))),
  other: new Set(DENY.other.map((s) => id(parseCombo(s)))),
};

/** Keys a combo may name: letters, digits, punctuation, F-keys and the named keys parseCombo knows. */
const KEY_OK = /^(?:[a-z0-9`\-=[\]\\;',./]|f(?:[1-9]|1[0-9]|20)|return|tab|escape|space|backspace|delete|up|down|left|right|pageup|pagedown|home|end)$/;

export type KeyCheck = { ok: true; combo: Combo } | { ok: false; reason: string };

/** One "<keys>" entry → a combo the hands can press on this OS, or why not. */
export function checkKeys(raw: string, platform: string): KeyCheck {
  const text = String(raw ?? '').trim().toLowerCase().replace(/\s*\+\s*/g, '+').replace(/[⌘]/g, 'cmd+').replace(/[⌥]/g, 'alt+').replace(/[⇧]/g, 'shift+').replace(/[⌃]/g, 'ctrl+').replace(/\++/g, '+').replace(/^\+|\+$/g, '');
  if (!text || text.length > 40) return { ok: false, reason: 'No shortcut given.' };
  const parsed = parseCombo(text);
  const mac = platform === 'darwin';
  // The model writes Mac shortcuts as cmd; on Windows/Linux cmd+t is ctrl+t.
  const combo: Combo = mac ? forMac(parsed) : { mods: [...new Set(parsed.mods.map((m) => (m === 'super' ? 'ctrl' : m)))] as Combo['mods'], key: parsed.key };
  if (!KEY_OK.test(combo.key)) return { ok: false, reason: `“${raw}” isn’t a key I can press.` };
  if ((mac ? DENIED.mac : DENIED.other).has(id(combo))) return { ok: false, reason: `I don’t press ${raw}: it can quit, lock or delete things with no undo. Press it yourself if you mean it.` };
  return { ok: true, combo };
}

/** The <keys> tags of a reply, in order, capped. Each tag may hold one combo or several separated by spaces/commas. */
export function splitKeys(tags: string[]): string[] {
  return tags
    .flatMap((t) => t.replace(/\s*\+\s*/g, '+').split(/[,\s]+/))
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, MAX_KEYS);
}

/** Text the model asked to type: trimmed of the blank lines models wrap it in, capped. Empty → null. */
export function typedText(raw: string | null | undefined): string | null {
  const t = String(raw ?? '').replace(/^\s*\n|\n\s*$/g, '').replace(/^\s+$/, '');
  return t ? t.slice(0, MAX_TYPED) : null;
}
