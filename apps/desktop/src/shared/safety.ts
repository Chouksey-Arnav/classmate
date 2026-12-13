// What Classmate's hands may touch. PURE MODULE (unit-tested). Every on-screen action passes through checkAction()
// in the main process before it runs; a new rule needs a new test case.

/** Apps Classmate never clicks or types into: password managers, terminals, system settings, banking. */
export const HANDS_OFF: { name: string; match: RegExp }[] = [
  { name: 'password managers', match: /\b(1password|bitwarden|lastpass|dashlane|keepass\w*|keychain access|passwords)\b/i },
  { name: 'terminals', match: /\b(terminal|iterm2?|warp|alacritty|kitty|wezterm|powershell|pwsh|cmd|windowsterminal|conhost|gnome-terminal|konsole|xterm)\b/i },
  { name: 'system settings', match: /\b(system (settings|preferences)|systempreferences|regedit|registry editor|control panel|mmc|gpedit|security)\b/i },
  { name: 'banking and payments', match: /\b(bank|paypal|venmo|cash app|coinbase|robinhood)\b/i },
  { name: 'Classmate itself', match: /^classmate$/i },
];

export function handsOffReason(appName: string | null | undefined): string | null {
  if (!appName) return null;
  const hit = HANDS_OFF.find((h) => h.match.test(appName));
  return hit ? `Classmate doesn't touch ${hit.name} (${appName}).` : null;
}

/** Typed text that should never go out through the keyboard: secrets the model somehow got hold of. */
const SECRETISH = [/\b(?:sk-ant-|sk-|AIza)[0-9A-Za-z_-]{16,}/, /\b\d{3}-\d{2}-\d{4}\b/];
export const typedTextIsSecret = (text: string, knownSecrets: string[] = []) =>
  SECRETISH.some((re) => re.test(text)) || knownSecrets.some((s) => s.length >= 4 && text.includes(s));

/** Steps the agent must stop and hand to the student. Matched against the agent's own description of the next step. */
const NEEDS_STUDENT = /\b(submit|turn in|hand in|send|post|publish|purchase|buy|pay|checkout|delete|unsubscribe|sign up for|accept (?:the )?terms|share with|(?:start|begin|take|attempt|open) (?:the |this |a |my )?(?:quiz|test|exam|assessment|attempt))\b/i;
export const needsStudent = (stepDescription: string) => NEEDS_STUDENT.test(stepDescription);
/** The agent's on-screen actions that can commit something (a click, or a key like Return). Moving/typing/looking can't. */
export const COMMITTING = new Set(['left_click', 'right_click', 'middle_click', 'double_click', 'triple_click', 'key', 'left_mouse_up']);

export type ActionCheck = { ok: true } | { ok: false; reason: string };

export function checkAction(a: { kind: string; text?: string; frontApp?: string | null; knownSecrets?: string[] }): ActionCheck {
  const off = handsOffReason(a.frontApp);
  if (off && a.kind !== 'screenshot' && a.kind !== 'zoom' && a.kind !== 'cursor_position' && a.kind !== 'wait') return { ok: false, reason: off };
  if ((a.kind === 'type' || a.kind === 'key') && a.text && typedTextIsSecret(a.text, a.knownSecrets)) {
    return { ok: false, reason: 'That looks like a password or key. Classmate only fills logins through the vault.' };
  }
  return { ok: true };
}
