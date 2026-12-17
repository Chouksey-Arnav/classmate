// The no-model lane for the page in front (macOS): "click the Unit 3 link", "open the second link", "press Next",
// "copy the paragraph about mitosis". Reads the tab straight from the browser (hands/page.ts), finds the one link or
// button the words mean (shared/pageAsk.ts) and presses it, or copies the passage. No screenshot and no Gemini call.
//
// It answers one of three ways:
//  - done:     it did it (the caller records the run and tells the student).
//  - fallback: the words didn't pick out one thing, or the page couldn't be read in a way the screen could still fix:
//              the request goes to act mode, which looks at the screen (and costs a model call). The reason is logged.
//  - problem:  something only the student can fix (Accessibility off, or switched on for an older copy of Classmate):
//              said plainly, never swallowed.

import { app, clipboard, dialog, systemPreferences } from 'electron';
import { isBrowser } from '../shared/chores.ts';
import { pickControl, type PageAsk } from '../shared/pageAsk.ts';
import { copiedLine, passageFor, riskyClick, type PageControl, type PageSnapshot } from '../shared/pageRead.ts';
import { pageLastProblem, pressOnPage, readBrowserPage } from './hands/page.ts';

export type LaneResult = { done: string } | { fallback: string } | { problem: string; fix: 'accessibility' | 'accessibility-stale' };

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};
const nameOf = (c: PageControl) => (c.label || '').trim() || (c.url ? host(c.url) || c.url : '') || `${c.role} ${c.n}`;

export const ACCESSIBILITY_OFF =
  'I need Accessibility to click on the page. I opened System Settings → Privacy & Security → Accessibility: switch Classmate on, and I’ll do it straight away.';
export const ACCESSIBILITY_STALE =
  'Accessibility looks on for Classmate, but macOS is still holding it for an older copy of the app, so my clicks are ignored. Open Settings → Permissions in Classmate and click Fix next to Accessibility (or switch Classmate off and on again in System Settings → Privacy & Security → Accessibility).';

/** Ask before a press that looks final, or one with no words at all (an icon-only button could be Submit or Delete). */
async function okToPress(c: PageControl, p: PageSnapshot): Promise<boolean> {
  const label = (c.label || '').trim();
  if (label && !riskyClick(label)) return true;
  const where = host(p.url) || 'this page';
  app.focus({ steal: true }); // the question shouldn't hide behind the browser
  const { response } = await dialog.showMessageBox({
    type: 'question',
    buttons: ['Click it', 'Don’t click'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    title: 'Classmate',
    message: label ? `Click “${label.slice(0, 120)}” on ${where}?` : `Click a ${c.role} with no name on ${where}?`,
    detail: label
      ? 'That looks final (submitting, sending, buying, deleting or signing out), so it’s your call.'
      : `It has no words on it (an icon), so I can’t tell what it does${c.url ? `. It goes to ${c.url.slice(0, 160)}` : ''}. It could submit or delete something, so it’s your call.`,
  });
  return response === 0;
}

/** Read the page in front, the browser it's in, or say why not. */
async function readFront(frontApp: string | null): Promise<{ page: PageSnapshot } | LaneResult> {
  // Another app in front (Word, Notes): "copy the intro" is about that app, not a browser tab. Classmate itself in front
  // (the student typed in its window) still means the browser behind it.
  if (frontApp && !isBrowser(frontApp) && !/^(?:classmate|electron)$/i.test(frontApp)) return { fallback: `${frontApp} is in front, not a browser` };
  const browser = frontApp && isBrowser(frontApp) ? frontApp : undefined;
  const r = await readBrowserPage(browser);
  if ('page' in r) return r;
  if (r.error === 'no-accessibility') {
    // Classmate itself is trusted but the helper that walks the page isn't: the switch is on for an older build.
    return systemPreferences.isTrustedAccessibilityClient(false) ? { problem: ACCESSIBILITY_STALE, fix: 'accessibility-stale' } : { problem: ACCESSIBILITY_OFF, fix: 'accessibility' };
  }
  return { fallback: `page read: ${r.error}${pageLastProblem ? ` (${pageLastProblem})` : ''}` };
}

export async function pageLane(ask: PageAsk, frontApp: string | null): Promise<LaneResult> {
  if (process.platform !== 'darwin') return { fallback: 'not a Mac' };
  if (!systemPreferences.isTrustedAccessibilityClient(false)) return { problem: ACCESSIBILITY_OFF, fix: 'accessibility' };
  const read = await readFront(frontApp);
  if (!('page' in read)) return read;
  let page = read.page;
  console.log(`[page-lane] read ${page.controls.length} controls in ${page.ms} ms from ${page.app}`);

  if (ask.kind === 'copy') {
    const passage = passageFor(page.text, ask.what);
    if (!passage) return { fallback: `nothing in the page text matched “${ask.what}”` };
    clipboard.writeText(passage);
    return { done: `${copiedLine(passage)} from ${page.title || host(page.url) || 'the page'}. It’s on your clipboard` };
  }

  let pick = pickControl(page, ask);
  if (!('control' in pick)) return { fallback: 'none' in pick ? pick.none : pick.unsure };
  let c = pick.control;
  if (!(await okToPress(c, page))) return { done: `Left “${nameOf(c)}” for you to click` };
  const t0 = Date.now();
  let r = await pressOnPage(c.n, c.label, page.app);
  if (!r.ok && r.error === 'moved') {
    // The page changed between the read and the press (it was still loading): read once more and find it again.
    const again = await readFront(frontApp);
    if (!('page' in again)) return again;
    page = again.page;
    pick = pickControl(page, ask);
    if (!('control' in pick)) return { fallback: 'the page changed and the link is gone' };
    const before = c;
    c = pick.control;
    // A different control now: ask again if it needs asking.
    if ((c.label !== before.label || c.url !== before.url) && !(await okToPress(c, page))) return { done: `Left “${nameOf(c)}” for you to click` };
    r = await pressOnPage(c.n, c.label, page.app);
  }
  if (!r.ok) {
    if (r.error === 'no-accessibility') return systemPreferences.isTrustedAccessibilityClient(false) ? { problem: ACCESSIBILITY_STALE, fix: 'accessibility-stale' } : { problem: ACCESSIBILITY_OFF, fix: 'accessibility' };
    return { fallback: `press: ${r.error}${pageLastProblem ? ` (${pageLastProblem})` : ''}` };
  }
  console.log(`[page-lane] pressed [${c.n}] “${nameOf(c)}” in ${Date.now() - t0} ms`);
  return { done: `Clicked “${nameOf(c).slice(0, 80)}”${host(page.url) ? ` on ${host(page.url)}` : ''}` };
}
