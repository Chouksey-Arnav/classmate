// "Click the Unit 3 link", "open the second link", "press Next", "copy the paragraph about mitosis": things to do on
// the web page in front that need no model at all. The app reads the page straight from the browser
// (main/hands/page.ts), finds the link or button by its words or its place, and presses it. No screenshot, no Gemini
// call. Only when the words don't pick out one thing on the page does the request go to the model (act mode).
// PURE MODULE (unit-tested in __tests__/pageAsk.test.ts).

import { matchScore, type ControlRole, type PageControl, type PageSnapshot } from './pageRead.ts';

export type PageAsk =
  /** `ordinal`: 1-based place among the links (or buttons), -1 for the last one. `role`: they said "link" or "button". */
  | { kind: 'click'; target: string; role?: 'link' | 'button'; ordinal?: number }
  | { kind: 'copy'; what: string }
  /** Type the student's own words into a named box on the page. Never presses Enter (that would send or submit). */
  | { kind: 'type'; text: string; field: string };

const ORD: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, '6th': 6, '7th': 7, '8th': 8, '9th': 9, '10th': 10,
  last: -1, final: -1, top: 1,
};
const KIND = '(link|button|btn)';
/** Words that mean "on the screen", not something on the page with that name: the model handles these. */
const VAGUE = /^(?:it|that|this|here|there|them|something|anything|the (?:screen|page|mouse|cursor|picture|photo)|on (?:it|that|this)|me|my screen|the thing|that thing|this thing|the tab|this tab|that tab|all|everything|the text|all the text)$/i;

function tidy(raw: string): string {
  let t = String(raw ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .trim()
    .replace(/[.!?]+$/, '')
    .trim();
  const lead = /^(?:(?:hey|hi|ok|okay|yo)[\s,]+)?(?:classmate[\s,:!.-]+)?(?:(?:can|could|would|will) you\s+|please\s+|pls\s+|go ahead and\s+|just\s+|now\s+|i want you to\s+|i need you to\s+)*/i;
  const tail = /(?:[\s,]+(?:please|pls|for me|thanks|thank you|now|right now|real quick|quickly|again))+$/i;
  for (let i = 0; i < 3; i++) t = t.replace(lead, '').replace(tail, '').trim();
  return t;
}

/** Drop "on this page" / "in this tab" / "on the site" from the end: the page in front is the only place it looks. */
const ON_PAGE = /\s+(?:on|in|from)\s+(?:this|the|that|my)\s+(?:web\s?)?(?:page|tab|site|website|article|window|screen)$/i;
const KEYISH = /^(?:the\s+)?(?:(?:cmd|command|ctrl|control|alt|option|opt|shift|fn|super|win)(?:\s*[+-]\s*|\s+)\S+.*|enter|return|escape|esc|space|spacebar|space bar|tab|backspace|delete|up|down|left|right|(?:up|down|left|right)(?: arrow)?|arrow (?:up|down|left|right)|page ?up|page ?down|home|end|f\d{1,2})(?:\s+key)?$/i;
const unquote = (s: string) => s.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();

/** The page request in what they said, or null when it isn't one this lane can do without the model. */
export function pageAsk(raw: string): PageAsk | null {
  const t = tidy(raw);
  if (!t || t.length > 140) return null;
  const onPage = ON_PAGE.test(t);
  const s = t.replace(ON_PAGE, '').trim();

  // Copying: "copy the paragraph about mitosis", "copy everything on this page", "copy the intro from this article".
  const copy = s.match(/^copy\s+(?:down\s+)?(.+)$/i);
  if (copy) {
    const what = unquote(copy[1].replace(/^(?:the\s+)?(?:text|words|part|section|paragraph)\s+(?:about|on|that says|called|titled|named)\s+/i, '').replace(/^(?:over\s+)?(?:the\s+)?(?:text\s+of\s+)?/i, '').trim());
    if (/^(?:all|everything|(?:the )?(?:whole|full|entire) (?:page|thing|text|article)|all (?:of )?(?:the )?text|page)$/i.test(what)) return { kind: 'copy', what: 'all' };
    if (!what || VAGUE.test(what) || /^(?:link|url|address)$/i.test(what)) return null;
    // "copy that"/"copy this" means the selection (⌘C), and a bare word with no page hint could be anything.
    return onPage || /\b(?:paragraph|section|part|intro|introduction|conclusion|summary|definition|heading)\b/i.test(copy[1]) ? { kind: 'copy', what } : null;
  }

  // Typing their own words into a box: "type photosynthesis into the search box", "enter 42 in the quantity field".
  // Only short text the student said themselves (the app types exactly that, it never writes anything): a long
  // passage or "my answer"/"the essay" is something to write, which this lane never does.
  const typing = t.match(/^(?:type|enter)\s+(?:in\s+)?(.+?)\s+(?:in|into|inside|in to)\s+(?:the\s+|this\s+|that\s+)?(.+?)\s+(box|field|bar|input|textbox|text box)$/i);
  if (typing) {
    const text = unquote(typing[1].trim());
    const field = unquote(typing[2].trim());
    if (!text || text.length > 80 || !field || VAGUE.test(text)) return null;
    if (/^(?:(?:my|the|an?|this)\s+)?(?:answers?|essay|response|homework|paragraph|summary|it|that|this)$/i.test(text)) return null;
    return { kind: 'type', text, field };
  }

  // Clicking. Verbs that always mean the page in front when a name follows ("click Next", "press Submit").
  const CLICK = /^(?:click|clik|tap|press|hit|follow)(?:\s+on|\s+onto|\s+into)?\s+(.+)$/i;
  // Verbs that only mean the page when they say "link"/"button" or "on this page" ("open the Unit 3 link"), since
  // "open youtube" and "go to google.com" are a website or an app, which other lanes open.
  const GO = /^(?:open|go\s+to|go\s+into|go\s+on|goto|visit|load|navigate\s+to|bring\s+up|pull\s+up|select|choose|pick)\s+(.+)$/i;
  const m = s.match(CLICK);
  const g = m ? null : s.match(GO);
  if (!m && !g) return null;
  let rest = unquote((m ?? g)![1].trim());
  if (!rest || VAGUE.test(rest)) return null;
  // Two steps ("click Next and then submit") is a job for the model; a key ("press enter", "hit cmd+t") is the chat's
  // own <keys>.
  if (/\s(?:and|then)\s/i.test(rest) || KEYISH.test(rest)) return null;
  // The browser's own back / forward / reload are chores (shared/chores.ts), not something on the page.
  if (/^(?:the\s+)?(?:back|forward|refresh|reload|new tab)(?:\s+(?:button|arrow))?$/i.test(rest)) return null;

  // "the second link", "the last button", "link 3", "the 2nd result"
  const ord = rest.match(new RegExp(`^(?:the\\s+)?(\\w+)\\s+(?:${KIND}|result|search result|option)$`, 'i'));
  if (ord && ORD[ord[1].toLowerCase()] !== undefined) {
    const role = /button|btn/i.test(ord[2] ?? '') ? 'button' : 'link';
    return { kind: 'click', target: rest, role, ordinal: ORD[ord[1].toLowerCase()] };
  }
  const num = rest.match(new RegExp(`^(?:the\\s+)?${KIND}\\s+(?:number\\s+)?#?(\\d{1,3})$`, 'i'));
  if (num) return { kind: 'click', target: rest, role: /button|btn/i.test(num[1]) ? 'button' : 'link', ordinal: Number(num[2]) };

  // "the link that says X", "the button called X", "the link to X"
  const says = rest.match(new RegExp(`^(?:the\\s+|a\\s+)?${KIND}\\s+(?:that\\s+says|saying|called|named|labeled|labelled|with|for|to|that goes to)\\s+(.+)$`, 'i'));
  if (says) {
    const target = unquote(says[2]);
    return target && !VAGUE.test(target) ? { kind: 'click', target, role: /button|btn/i.test(says[1]) ? 'button' : 'link' } : null;
  }
  // "the Unit 3 link", "the Next button", "Unit 3 notes link"
  const named = rest.match(new RegExp(`^(?:the\\s+|a\\s+|that\\s+|this\\s+)?(.+?)\\s+${KIND}$`, 'i'));
  // "open TED Talk link" is a saved link by that name (the launcher's); "open the TED Talk link" is one on the page.
  if (named && g && !onPage && !/^(?:the|that|this)\s/i.test(rest)) return null;
  if (named) {
    const target = unquote(named[1]);
    if (!target || VAGUE.test(target)) return null;
    return { kind: 'click', target, role: /button|btn/i.test(named[2]) ? 'button' : 'link' };
  }
  // A bare name: only with a click verb ("click Unit 3 notes") or when they said "on this page".
  if (g && !onPage) return null;
  rest = rest.replace(/^(?:the|a)\s+/i, '');
  if (!rest || VAGUE.test(rest) || rest.split(/\s+/).length > 10) return null;
  return { kind: 'click', target: rest };
}

export type Pick =
  | { control: PageControl; sure: true }
  /** More than one thing fits (or only loosely): let the model look. */
  | { unsure: string }
  | { none: string };

const PRESSABLE: ControlRole[] = ['link', 'button', 'tab', 'menu', 'checkbox'];

/** The one control the request means, if the page makes that clear. */
/** The box to type into: a field whose name matches (never a password field). "search" also finds the only search
 *  box on a page whose box has no name. */
export function pickField(p: PageSnapshot, ask: Extract<PageAsk, { kind: 'type' }>): Pick {
  const pool = p.controls.filter((c) => c.role === 'field' && !c.secret && !/\(password field\)$/.test(c.label));
  if (!pool.length) return { none: 'I don’t see a box to type in on this page.' };
  const ranked = pool
    .map((c) => ({ c, s: matchScore(c.label, ask.field) }))
    .filter((x) => x.s >= 0 && x.s < 3)
    .sort((a, b) => a.s - b.s || a.c.n - b.c.n);
  if (!ranked.length) {
    // Only a box with no name at all: a lone "Email" box is not the search box they asked for.
    if (pool.length === 1 && !pool[0].label.trim() && /^(?:search|text|the)$/i.test(ask.field)) return { control: pool[0], sure: true };
    return { none: `No box on this page is called “${ask.field.slice(0, 60)}”.` };
  }
  const tied = ranked.filter((x) => x.s === ranked[0].s);
  if (tied.length > 1) return { unsure: `“${ask.field.slice(0, 60)}” matches ${tied.length} boxes on this page.` };
  return { control: ranked[0].c, sure: true };
}

export function pickControl(p: PageSnapshot, ask: Extract<PageAsk, { kind: 'click' }>): Pick {
  const pool = p.controls.filter((c) => (ask.role === 'link' ? c.role === 'link' : ask.role === 'button' ? c.role === 'button' || c.role === 'menu' : PRESSABLE.includes(c.role)));
  if (ask.ordinal !== undefined) {
    if (!pool.length) return { none: `I don’t see any ${ask.role ?? 'link'}s on this page.` };
    const i = ask.ordinal === -1 ? pool.length - 1 : ask.ordinal - 1;
    const c = pool[i];
    return c ? { control: c, sure: true } : { none: `This page has only ${pool.length} ${ask.role ?? 'link'}${pool.length === 1 ? '' : 's'}.` };
  }
  const ranked = pool
    .map((c) => ({ c, s: matchScore(c.label, ask.target) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || a.c.label.length - b.c.label.length || a.c.n - b.c.n);
  if (!ranked.length) return { none: `Nothing on this page is called “${ask.target.slice(0, 80)}”.` };
  const best = ranked[0];
  // Loose matches ("most of the words") are the model's call: a wrong press is worse than one more look.
  if (best.s >= 3) return { unsure: `Nothing on the page is called exactly “${ask.target.slice(0, 80)}”.` };
  const tied = ranked.filter((x) => x.s === best.s);
  const same = (a: PageControl, b: PageControl) => a.n === b.n || (!!a.url && a.url === b.url);
  // Several different things with the same words ("Reply" under every post): which one is the model's call too. The
  // same link twice (a title and its "Read more") is still one place to go.
  if (tied.some((x) => !same(x.c, best.c))) return { unsure: `“${ask.target.slice(0, 80)}” matches ${tied.length} things on this page.` };
  return { control: best.c, sure: true };
}
