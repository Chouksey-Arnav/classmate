// Small on-screen chores, so Auto mode doesn't treat "open a new tab" like an essay. PURE MODULE (unit-tested).
//
// Two lanes:
//  - quickChore(): a browser chore that is one keyboard shortcut ("open a new tab", "go back", "refresh"). The app
//    presses the keys itself: no model call, no screenshot, done in well under a second.
//  - isSmallChore(): a short, single-step request ("scroll down", "open Spotify and play my liked songs"). It still
//    needs the model, but with the light "act" policy (low effort, small screenshots, no plan, no study notes)
//    instead of Auto's homework pipeline. The safety gates are the same in both (agent.ts → shared/safety.ts).

import type { Combo } from './keys.ts';

export type ChoreId = 'new-tab' | 'close-tab' | 'reopen-tab' | 'new-window' | 'reload' | 'back' | 'forward' | 'next-tab' | 'prev-tab' | 'tab-n' | 'scroll-down' | 'scroll-up' | 'scroll-top' | 'scroll-bottom';
export type Chore = {
  id: ChoreId;
  combo: Combo;
  /** Can be done with no browser open yet (a new tab or window opens the default browser). */
  startsBrowser: boolean;
  /** A browser the student named ("in Safari"); bring it to the front first. */
  app?: string;
  /** What the run's history says it did. */
  done: string;
};

const BROWSER_NAMES = 'google chrome|chrome|safari|arc|firefox|microsoft edge|edge|brave|brave browser|opera|vivaldi|chromium|zen|orion|dia';
/** A front app that is a web browser (tabs, back/forward, reload all work the same way). */
export const isBrowser = (app: string | null | undefined) => !!app && new RegExp(`^(${BROWSER_NAMES})\\b`, 'i').test(app.trim());

/** The browser's app name for a name said aloud ("chrome" → "Google Chrome"), or undefined. */
export const browserApp = (said: string): string | undefined => PROPER[said.trim().toLowerCase()];
export const BROWSER_WORDS = BROWSER_NAMES;

const PROPER: Record<string, string> = {
  'google chrome': 'Google Chrome', chrome: 'Google Chrome', safari: 'Safari', arc: 'Arc', firefox: 'Firefox', 'microsoft edge': 'Microsoft Edge',
  edge: 'Microsoft Edge', brave: 'Brave Browser', 'brave browser': 'Brave Browser', opera: 'Opera', vivaldi: 'Vivaldi', chromium: 'Chromium', zen: 'Zen',
  orion: 'Orion', dia: 'Dia',
};

/** "hey classmate, can you please open a new tab for me in auto mode thanks" → "open a new tab". */
export function plainRequest(text: string): string {
  let t = String(text ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/[.!?,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const lead = /^(?:hey |ok |okay |yo )?(?:classmate )?(?:(?:can|could|would|will) you |please |pls |plz |i want you to |i need you to |go ahead and |just |quickly |real quick )+/;
  const tail = /(?: (?:please|pls|plz|for me|thanks|thank you|now|right now|real quick|quickly|in auto(?: mode)?|on auto(?: mode)?|with auto(?: mode)?|using auto(?: mode)?))+$/;
  for (let i = 0; i < 3; i++) t = t.replace(/^(?:hey |ok |okay )?classmate /, '').replace(lead, '').replace(tail, '').trim();
  return t;
}

type Rule = { id: ChoreId; re: RegExp; mac: string; other: string; startsBrowser: boolean; done: string };
const TAB = '(?:browser )?tab';
const OPEN_VERB = '(?:open|make|start|create|give me|get me|pull up|bring up)(?: up)?(?: me)?';
const RULES: Rule[] = [
  { id: 'reopen-tab', re: new RegExp(`^(?:re-?open|bring back|undo close|restore)(?: the| that| my)?(?: last)?(?: closed)? ${TAB}(?: i (?:just )?closed)?$`), mac: 'cmd+shift+t', other: 'ctrl+shift+t', startsBrowser: false, done: 'Reopened the last closed tab' },
  // "open a new tab", and just as often "open a tab" / "open tab" / "open a google tab" with no "new": those used to
  // miss this lane, become "open an app called a tab", and on Auto turn into a screenshot-and-model loop for minutes.
  { id: 'new-tab', re: new RegExp(`^(?:${OPEN_VERB} )?(?:a |an |one )?(?:new|blank|fresh|empty|another) (?:google |web )?${TAB}$|^${OPEN_VERB} (?:a |an |one )?(?:google |web )?${TAB}$`), mac: 'cmd+t', other: 'ctrl+t', startsBrowser: true, done: 'Opened a new tab' },
  { id: 'close-tab', re: new RegExp(`^(?:close|shut|get rid of|kill)(?: the| this| my)?(?: current)? ${TAB}$`), mac: 'cmd+w', other: 'ctrl+w', startsBrowser: false, done: 'Closed the tab' },
  { id: 'new-window', re: /^(?:(?:open|make|start|create|give me|pull up)(?: up)?(?: me)? )?(?:a |an )?(?:new|another|fresh) (?:browser )?window$/, mac: 'cmd+n', other: 'ctrl+n', startsBrowser: true, done: 'Opened a new window' },
  { id: 'reload', re: /^(?:refresh|reload)(?: the| this| my)?(?: web)?(?: page| tab| site)?$/, mac: 'cmd+r', other: 'ctrl+r', startsBrowser: false, done: 'Reloaded the page' },
  { id: 'back', re: /^(?:go |navigate )?back(?: a page| one page| to the (?:last|previous) page)?$/, mac: 'cmd+[', other: 'alt+left', startsBrowser: false, done: 'Went back a page' },
  { id: 'forward', re: /^(?:go |navigate )?forward(?: a page| one page)?$/, mac: 'cmd+]', other: 'alt+right', startsBrowser: false, done: 'Went forward a page' },
  { id: 'next-tab', re: new RegExp(`^(?:go to |switch to |move to )?(?:the )?next ${TAB}$`), mac: 'ctrl+tab', other: 'ctrl+tab', startsBrowser: false, done: 'Switched to the next tab' },
  { id: 'prev-tab', re: new RegExp(`^(?:go to |switch to |move to )?(?:the )?(?:previous|last|prior) ${TAB}$`), mac: 'ctrl+shift+tab', other: 'ctrl+shift+tab', startsBrowser: false, done: 'Switched to the previous tab' },
  // Scrolling the page in front: one key, no screenshot ("scroll down" used to start a whole model run to press it).
  { id: 'scroll-down', re: /^scroll(?: the page| this page| the site| it)? down(?: a bit| a little| some| more| the page| a page| one page)?$|^(?:go |move )?down a page$|^next page down$/, mac: 'pagedown', other: 'pagedown', startsBrowser: false, done: 'Scrolled down' },
  { id: 'scroll-up', re: /^scroll(?: the page| this page| the site| it)? up(?: a bit| a little| some| more| the page| a page| one page)?$|^(?:go |move )?up a page$/, mac: 'pageup', other: 'pageup', startsBrowser: false, done: 'Scrolled up' },
  { id: 'scroll-top', re: /^(?:scroll|go|jump|move)(?: back)?(?: up)? to the (?:very )?top(?: of (?:the|this) page)?$|^scroll all the way up$/, mac: 'cmd+up', other: 'ctrl+home', startsBrowser: false, done: 'Scrolled to the top' },
  { id: 'scroll-bottom', re: /^(?:scroll|go|jump|move)(?: down)? to the (?:very )?bottom(?: of (?:the|this) page)?$|^scroll all the way down$/, mac: 'cmd+down', other: 'ctrl+end', startsBrowser: false, done: 'Scrolled to the bottom' },
];

function combo(text: string): Combo {
  const parts = text.split('+');
  const key = parts.pop()!;
  const mods = parts.map((m) => (m === 'cmd' ? 'super' : m)) as Combo['mods'];
  return { mods, key };
}

// "go to tab 3", "switch to the second tab", "the rightmost tab": every browser jumps with ⌘1–⌘8 (Ctrl elsewhere), and
// ⌘9 is always the rightmost tab. A tab by its name ("the Canvas tab") isn't here: Auto reads the tab titles for that.
const ORDINAL: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, '6th': 6, '7th': 7, '8th': 8 };
function tabNumber(t: string): number | null {
  const lead = '^(?:(?:go|switch|move|jump|flip|click)(?: on| over)?(?: to| into)? )?(?:the )?';
  const num = t.match(new RegExp(`${lead}${TAB}(?: number)? #?(\\d{1,2})$`));
  if (num) {
    const n = Number(num[1]);
    return n >= 1 && n <= 9 ? n : null; // 9 is the rightmost tab in every browser, so "tab 9" means that too
  }
  const ord = t.match(new RegExp(`${lead}(\\w+) ${TAB}$`));
  if (!ord) return null;
  if (/^(?:rightmost|final|end|furthest right|very last)$/.test(ord[1])) return 9;
  return ORDINAL[ord[1]] ?? null;
}

/** A browser chore that's exactly one shortcut, or null (anything more goes to the model). */
export function quickChore(text: string, platform: string): Chore | null {
  let t = plainRequest(text);
  if (!t || t.length > 80) return null;
  let app: string | undefined;
  const named = t.match(new RegExp(` (?:in|on|using|with) (?:my |the )?(${BROWSER_NAMES})(?: browser)?$`));
  if (named) {
    app = PROPER[named[1]];
    t = t.slice(0, named.index).trim();
  } else {
    // "open a new chrome tab", "new safari window": the browser named inside the phrase.
    const inner = t.match(new RegExp(` (${BROWSER_NAMES}) ((?:browser )?(?:tab|window))$`));
    if (inner) {
      app = PROPER[inner[1]];
      t = `${t.slice(0, inner.index)} ${inner[2]}`.trim();
    }
  }
  const n = tabNumber(t);
  if (n) return { id: 'tab-n', combo: { mods: [platform === 'darwin' ? 'super' : 'ctrl'], key: String(n) }, startsBrowser: false, done: n === 9 ? 'Switched to the rightmost tab' : `Switched to tab ${n}`, ...(app ? { app } : {}) };
  for (const r of RULES) {
    if (!r.re.test(t)) continue;
    return { id: r.id, combo: combo(platform === 'darwin' ? r.mac : r.other), startsBrowser: r.startsBrowser, done: r.done, ...(app ? { app } : {}) };
  }
  return null;
}

// A job, not a chore: anything that writes, finishes, studies or repeats over many things stays on Auto.
const JOB = /\b(essay|assignment|homework|worksheet|write|rewrite|draft|finish|complete|research|study|notes?|summari[sz]e|outline|slides?|presentation|quiz|test|exam|lab|report|paper|project|answer|solve|fill (?:in|out)|every|all (?:of|the|my)|each|organi[sz]e|clean up|sort|collect|gather|find all|then .* then)\b/;
const CHORE_VERB = /^(?:open|close|click|tap|press|hit|scroll|go to|go back|switch to|play|pause|resume|stop|skip|mute|unmute|search(?: for)?|look up|google|find|show|hide|minimi[sz]e|maximi[sz]e|full ?screen|zoom (?:in|out)|select|copy|paste|type|refresh|reload|bookmark|turn (?:up|down|on|off)|launch|start|quit|exit|log ?in to|sign in to|go)\b/;

/** A short, single-step request: worth the light "act" policy, not Auto's long-job one. */
export function isSmallChore(text: string): boolean {
  const t = plainRequest(text);
  if (!t) return false;
  const words = t.split(' ').length;
  if (words > 14) return false;
  if (JOB.test(t)) return false;
  // "open X and play Y" is still small; three or more steps is a job.
  if ((t.match(/\b(?:and|then)\b/g) ?? []).length > 1) return false;
  return CHORE_VERB.test(t);
}
