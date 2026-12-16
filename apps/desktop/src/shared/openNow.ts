// One web page, asked for with a tab or a browser in the sentence: "open YouTube in a new tab", "open google.com in
// Chrome", "open a tab with Khan Academy", "open a new tab and go to Quizlet". PURE MODULE (unit-tested).
//
// The app opens the page itself with the system's opener (macOS: `open <url>`, or `open -a "Google Chrome" <url>` when
// a browser is named; either lands in a new tab). No model, no screenshot, no Accessibility, so it's done in well under
// a second. These requests used to miss every fast lane (openLane gives up on "in Chrome", quickChore only knows bare
// shortcuts) and go to the model; sent to Auto they became a screenshot-and-click loop that could take minutes.
//
// Anything it can't name for sure ("open a tab with my essay") returns null and goes to the model as before.

import { findDesktopApp } from './apps.ts';
import { BROWSER_WORDS, browserApp, plainRequest } from './chores.ts';
import { holdUrls, resolveTarget, type LinkLike } from './openLane.ts';

export type PageOpen = {
  url: string;
  /** What to call it in "Opened …". */
  label: string;
  /** A browser the student named, by its app name ("Google Chrome"). Unset: the default browser. */
  browser?: string;
};

const GO = '(?:open(?: up)?|go to|go on|pull up|bring up|take me to|load|visit|navigate to|head to|show me|get me on|put)';
const TABBY = '(?:a |an |one |another |the )?(?:new |blank |fresh |separate |different |another |empty )?(?:browser |google |web )?(?:tab|window)';
const BROWSER = `(${BROWSER_WORDS})`;

// Read in order; each gives the words that name the page.
const SHAPES: RegExp[] = [
  // "open a new tab with youtube", "open a tab for khan academy", "pull up a new window on quizlet"
  new RegExp(`^${GO} ${TABBY} (?:with|for|to|on|of|showing|that has|that shows) (.+)$`),
  // "open a new tab and go to classroom", "open a tab then load desmos"
  new RegExp(`^${GO} ${TABBY},? (?:and then|and|then) ${GO} (.+)$`),
  // "new tab with youtube", "new tab to google docs"
  new RegExp(`^(?:a |another )?new (?:browser )?(?:tab|window) (?:with|for|to|on|of) (.+)$`),
  // "open youtube in a new tab", "go to desmos in another window"
  new RegExp(`^${GO} (.+?) (?:in|on) ${TABBY}$`),
];

/** The page, or null when the sentence isn't one page in a tab or browser, or the page isn't one Classmate knows. */
export function pageToOpen(text: string, links: LinkLike[] = []): PageOpen | null {
  const { held, urls } = holdUrls(text);
  let t = plainRequest(held);
  if (!t || t.length > 160) return null;
  let browser: string | undefined;
  // "… in Chrome", "… using my safari browser" at the end.
  const tail = t.match(new RegExp(` (?:in|on|using|with) (?:my |the )?(?:a |an )?(?:new )?${BROWSER}(?: browser)?(?: (?:tab|window))?$`));
  if (tail) {
    browser = browserApp(tail[1]);
    t = t.slice(0, tail.index).trim();
  }
  // "open a new chrome tab with youtube": the browser named inside the tab words.
  const inner = t.match(new RegExp(` ${BROWSER} ((?:browser )?(?:tab|window))\\b`));
  if (inner && !browser) {
    browser = browserApp(inner[1]);
    t = `${t.slice(0, inner.index)} ${inner[2]}${t.slice(inner.index! + inner[0].length)}`.trim();
  }
  let words: string | null = null;
  for (const re of SHAPES) {
    const m = t.match(re);
    if (m) {
      words = m[1];
      break;
    }
  }
  // "open youtube in chrome": no tab words, but a browser named, so it's still one page in a browser.
  if (!words && browser) words = t.match(new RegExp(`^${GO} (.+)$`))?.[1] ?? null;
  if (!words) return null;
  words = words.replace(/^(?:the |my )?(?:website |site |page )?/, '').trim();
  // Two things ("youtube and quizlet in new tabs") or a job inside the page ("…and play lofi") are not one page.
  if (!words || /\b(?:and|then)\b/.test(words)) return null;
  const step = resolveTarget(words, links, () => false, urls);
  if (!step) return null;
  if (step.kind === 'url' || step.kind === 'link') return { url: step.target, label: step.label, ...(browser ? { browser } : {}) };
  if (step.kind === 'site') {
    const site = findDesktopApp(step.target);
    // A browser itself isn't a page ("open chrome in a new tab" is just a new tab: quickChore's job).
    if (!site || browserApp(site.name) || /^(?:chrome|safari)$/i.test(site.name)) return null;
    return { url: site.web, label: site.name, ...(browser ? { browser } : {}) };
  }
  return null;
}

/** The system opener's arguments for this page on macOS: `open <url>` or `open -a <browser> <url>`. */
export const macOpenArgs = (p: PageOpen): string[] => (p.browser ? ['-a', p.browser, p.url] : [p.url]);

/** "Opened YouTube in Safari." */
export const pageOpenedLine = (p: PageOpen): string => `Opened ${p.label}${p.browser ? ` in ${p.browser}` : ''}`;
