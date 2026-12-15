// Is the student typing somewhere right now? Decides whether Classmate Voice's words land in a text field or need the
// Copy chip at the bottom of the screen. PURE MODULE (unit-tested). The probe itself is per OS (main/hands/*.ts).

/** What the OS said about the focused control. null fields = the OS didn't say. */
export type FocusProbe = { role: string | null; subrole?: string | null; hasSelection?: boolean; valueSettable?: boolean } | null;
export type TypingFocus = 'text' | 'none' | 'unknown';

const TEXT_ROLES = new Set(['AXTextField', 'AXTextArea', 'AXComboBox', 'AXSearchField', 'AXSecureTextField']);
// Things with a settable value that are not for words: a slider moved by Cmd+V would be nonsense.
const NOT_TEXT = new Set(['AXSlider', 'AXIncrementor', 'AXCheckBox', 'AXRadioButton', 'AXPopUpButton', 'AXDisclosureTriangle', 'AXColorWell']);

/** The probe's answer → typing somewhere, not typing, or can't tell (then the chip shows, so no words are lost). */
export function typingFocus(p: FocusProbe): TypingFocus {
  if (p === null) return 'unknown';
  if (!p.role) return 'none'; // nothing has keyboard focus: the desktop, a Finder window with nothing selected
  if (TEXT_ROLES.has(p.role)) return 'text';
  if (NOT_TEXT.has(p.role)) return 'none';
  // Web pages and editors (Google Docs, Notion, Slack): an editable area reports a text selection range.
  if (p.hasSelection) return 'text';
  if (p.valueSettable && /^AX(?:Group|WebArea|Unknown)$/.test(p.role)) return 'text';
  return 'none';
}
