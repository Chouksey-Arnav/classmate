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
import { pickControl, pickField, type PageAsk } from '../shared/pageAsk.ts';
import { copiedLine, passageFor, riskyClick, type PageControl, type PageSnapshot } from '../shared/pageRead.ts';
import { pageLastProblem, readBrowserPage, runningPageBrowsers } from './hands/page.ts';
import { pressOrClick } from './pageClick.ts';
import { capabilityOf } from './distribution.ts';
import { getHands } from './hands/index.ts';
import { run, sleep } from './hands/run.ts';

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
  let browser = frontApp && isBrowser(frontApp) ? frontApp : undefined;
  if (!browser) {
    // Classmate is in front (the student typed in its window), so "the page" is in a browser behind it. With one
    // browser open that's clear; with two, ask which, rather than clicking or copying in the wrong one.
    const open = await runningPageBrowsers();
    if (open.length > 1) {
      app.focus({ steal: true });
      const { response } = await dialog.showMessageBox({
        type: 'question',
        buttons: [...open.slice(0, 4), 'Cancel'],
        cancelId: Math.min(open.length, 4),
        noLink: true,
        title: 'Classmate',
        message: 'Which browser is the page in?',
        detail: `${open.slice(0, 4).join(', ')} are open. Next time, ask with the browser in front and I’ll use that one.`,
      });
      if (response >= Math.min(open.length, 4)) return { done: 'Left it, since I wasn’t sure which browser you meant' };
      browser = open[response];
    } else if (open.length === 1) browser = open[0];
  }
  let r = await readBrowserPage(browser);
  if (!('page' in r) && r.error === 'no-page') {
    // A tab that just opened: Chrome builds its page tree only once asked, which can take a couple of seconds (seen
    // on a real Mac: the first read finds no page, a read a moment later does). One more look before giving up.
    await sleep(1500);
    r = await readBrowserPage(browser);
  }
  if ('page' in r) return r;
  if (r.error === 'no-accessibility') {
    // Classmate itself is trusted but the helper that walks the page isn't: the switch is on for an older build.
    return systemPreferences.isTrustedAccessibilityClient(false) ? { problem: ACCESSIBILITY_STALE, fix: 'accessibility-stale' } : { problem: ACCESSIBILITY_OFF, fix: 'accessibility' };
  }
  return { fallback: `page read: ${r.error}${pageLastProblem ? ` (${pageLastProblem})` : ''}` };
}

export async function pageLane(ask: PageAsk, frontApp: string | null): Promise<LaneResult> {
  if (process.platform !== 'darwin') return { fallback: 'not a Mac' };
  // Mac App Store copy: no page tree (sandbox). The request goes to act mode, which asks for the student's yes and
  // the PostEvent privilege on its own, and the reason is logged; Settings → Permissions lists the limit.
  const store = capabilityOf('pageAccessibility');
  if (store.state === 'unavailable') return { fallback: `App Store copy: ${store.source}` };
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

  if (ask.kind === 'type') {
    // Their own words into the box they named: focus it (or click into it), bring the browser forward so the keys land
    // there and not in Classmate, type exactly what they said. Never Enter: that would send or submit.
    const f = pickField(page, ask);
    if (!('control' in f)) return { fallback: 'none' in f ? f.none : f.unsure };
    const box = f.control;
    if (page.app) await run('open', ['-a', page.app], 5000).catch(() => undefined);
    await sleep(150);
    const r = await pressOrClick(box.n, box.label, page.app);
    if (!r.ok) {
      if (r.error === 'no-accessibility' || r.error === 'pointer-dropped') return systemPreferences.isTrustedAccessibilityClient(false) ? { problem: ACCESSIBILITY_STALE, fix: 'accessibility-stale' } : { problem: ACCESSIBILITY_OFF, fix: 'accessibility' };
      return { fallback: `focus the box: ${r.error}` };
    }
    await getHands().type(ask.text);
    console.log(`[page-lane] typed ${ask.text.length} characters into [${box.n}] by ${r.by ?? 'accessibility'}`);
    return { done: `Typed “${ask.text}” into ${nameOf(box)}. I didn’t press Enter, so nothing was sent` };
  }

  let pick = pickControl(page, ask);
  if (!('control' in pick)) return { fallback: 'none' in pick ? pick.none : pick.unsure };
  let c = pick.control;
  const asked = !(c.label || '').trim() || riskyClick(c.label);
  if (!(await okToPress(c, page))) return { done: `Left “${nameOf(c)}” for you to click` };
  if (asked) {
    // The page may have changed while the question was up. The press checks a control by its words, and an icon has
    // none, so look again: press only if the same control (same kind, words and address) is still at that number.
    const again = await readFront(page.app);
    if (!('page' in again)) return again;
    const now = again.page.controls.find((x) => x.n === c.n);
    if (!now || now.role !== c.role || now.label !== c.label || (now.url ?? '') !== (c.url ?? '')) return { done: `The page changed while I was asking, so I didn’t click “${nameOf(c)}”. Ask again if you still want it` };
    page = again.page;
  }
  const t0 = Date.now();
  let r = await pressOrClick(c.n, c.label, page.app);
  if (!r.ok && r.error === 'moved') {
    // The page changed between the read and the press (it was still loading): read once more and find it again.
    const again = await readFront(page.app);
    if (!('page' in again)) return again;
    page = again.page;
    pick = pickControl(page, ask);
    if (!('control' in pick)) return { fallback: 'the page changed and the link is gone' };
    const before = c;
    c = pick.control;
    // A different control now, and one that needs a yes: don't ask twice in a row on a page that keeps moving.
    if ((c.label !== before.label || c.url !== before.url) && (!(c.label || '').trim() || riskyClick(c.label))) return { done: `The page changed, so I didn’t click “${nameOf(c)}”. Ask again if you still want it` };
    r = await pressOrClick(c.n, c.label, page.app);
  }
  if (!r.ok) {
    if (r.error === 'no-accessibility' || r.error === 'pointer-dropped') return systemPreferences.isTrustedAccessibilityClient(false) ? { problem: ACCESSIBILITY_STALE, fix: 'accessibility-stale' } : { problem: ACCESSIBILITY_OFF, fix: 'accessibility' };
    return { fallback: `press: ${r.error}${pageLastProblem ? ` (${pageLastProblem})` : ''}` };
  }
  console.log(`[page-lane] pressed [${c.n}] “${nameOf(c)}” by ${r.by ?? 'accessibility'} in ${Date.now() - t0} ms`);
  return { done: `Clicked “${nameOf(c).slice(0, 80)}”${host(page.url) ? ` on ${host(page.url)}` : ''}` };
}
