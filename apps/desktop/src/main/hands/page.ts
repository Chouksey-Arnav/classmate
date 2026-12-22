// Auto mode's fast hands on a web page (macOS): read the open tab and press a link or button by its number, straight
// through the browser's accessibility tree, the structure a screen reader uses. No screenshot, no model look, and the
// pointer never moves, so the student can keep using the mouse while it works. Same idea as the Jarvis app's
// read-the-window / click-by-words helper; this is Classmate's own code (JXA, like hands/mac.ts), none of Jarvis's.
//
// Needs only Accessibility, which Auto mode already requires. Chrome, Edge, Brave, Arc and the other Chromium browsers
// build their tree only when asked, so the script sets AXManualAccessibility on them first (once per launch). Safari's
// is always there. Windows and Linux: not built yet (every call answers "unsupported" and Auto uses the screen).
//
// Mac App Store copy: Apple's App Sandbox doesn't allow the Accessibility API on other apps, so every call answers
// 'store' without running the script (shared/distribution.ts `pageAccessibility`), and callers say so in words.
//
// Rules that live in shared/pageRead.ts (pure, tested): checking the answer, numbering, matching words, which clicks
// need the student's yes, and what to copy. This file only talks to the browser.

import { cleanFrame, cleanSnapshot, frameCenter, type PageSnapshot } from '../../shared/pageRead.ts';
import { run, sleep } from './run.ts';
import { can } from '../distribution.ts';
import { getHands } from './index.ts';

/** Browsers whose page this can read, by the app name macOS reports. */
export const PAGE_BROWSERS = ['Google Chrome', 'Safari', 'Arc', 'Microsoft Edge', 'Brave Browser', 'Chromium', 'Vivaldi', 'Opera', 'Google Chrome Canary', 'Safari Technology Preview', 'Dia', 'Orion'];

/**
 * One JXA program; the command comes in as JSON in argv[0]:
 *  {op:'read'}                         → {ok, app, title, url, controls:[{n, role, label, url?, value?}], text:[…], truncated, ms}
 *  {op:'press', n, expect}             → {ok, pressed:{n, role, label, url}} or {ok:false, error:'moved'|'press-failed'|…}
 *  {op:'probe'}                        → {ok, trusted, app} (the smoke test: bridges load, no page needed)
 * Errors are answers, not throws: {ok:false, error:'no-accessibility'|'no-browser'|'no-page', app?}.
 * Exported for scripts/hands-smoke.mts, which runs it on a real Mac.
 */
export const PAGE = `
ObjC.import('AppKit');
ObjC.import('ApplicationServices');
// The AX functions declared with ObjC types: without this, JXA hands back untyped references it can't read or pass
// on ("Ref has no type" / "incompatible type", checked on a real Mac by scripts/hands-smoke.mts).
ObjC.bindFunction('AXUIElementCreateApplication', ['id', ['int']]);
ObjC.bindFunction('AXUIElementCopyAttributeValue', ['int', ['id', 'id', 'id*']]);
ObjC.bindFunction('AXUIElementSetAttributeValue', ['int', ['id', 'id', 'id']]);
ObjC.bindFunction('AXUIElementPerformAction', ['int', ['id', 'id']]);
try { ObjC.bindFunction('AXUIElementSetMessagingTimeout', ['int', ['id', 'float']]); } catch (e) {}
try { ObjC.bindFunction('CFCopyDescription', ['id', ['id']]); } catch (e) {}
function run(argv) {
  var c = JSON.parse(argv[0] || '{}');
  var t0 = Date.now();
  var budget = c.budgetMs || 5000;
  var maxNodes = c.maxNodes || 7000;
  var BROWSERS = c.browsers || [];
  function out(o) { o.ms = Date.now() - t0; return JSON.stringify(o); }
  function nameOf(a) { try { return a ? String(ObjC.unwrap(a.localizedName) || '') : ''; } catch (e) { return ''; } }
  var trusted = !!$.AXIsProcessTrusted();
  function raw(el, name) {
    var r = Ref();
    try { if ($.AXUIElementCopyAttributeValue(el, name, r) !== 0) return null; } catch (e) { return null; }
    return r[0] || null;
  }
  function count(v) { try { return v ? v.count : 0; } catch (e) { return 0; } }
  function on(el, name) { try { $.AXUIElementSetAttributeValue(el, name, $.NSNumber.numberWithBool(true)); } catch (e) {} }
  // The browser: the front app if it's one, else a running one (the one asked for, if any). An app can run more than
  // one process under the same name (an app shim, a second profile): take the first that has a window.
  var ws = $.NSWorkspace.sharedWorkspace;
  var front = ws.frontmostApplication;
  var cands = [];
  var fits = function (a) { var n = nameOf(a); return BROWSERS.indexOf(n) >= 0 && (!c.browser || n === c.browser); };
  if (front && fits(front)) cands.push(front);
  var list = ws.runningApplications;
  for (var i = 0; i < list.count; i++) { var a = list.objectAtIndex(i); if (fits(a) && (!front || a.processIdentifier !== front.processIdentifier)) cands.push(a); }
  var pick = null, ax = null, seen = [];
  if (trusted) {
    for (var ci = 0; ci < cands.length && ci < 6; ci++) {
      var cax = $.AXUIElementCreateApplication(cands[ci].processIdentifier);
      // Chromium builds its accessibility tree (windows included) only once someone asks for it.
      on(cax, 'AXManualAccessibility');
      var nw = count(raw(cax, 'AXWindows'));
      if (!nw) { delay(0.3); nw = count(raw(cax, 'AXWindows')); }
      seen.push(nameOf(cands[ci]) + ':' + cands[ci].processIdentifier + ':' + nw);
      if (nw) { pick = cands[ci]; ax = cax; break; }
    }
  }
  if (!pick && cands.length) { pick = cands[0]; ax = trusted ? $.AXUIElementCreateApplication(pick.processIdentifier) : null; }
  if (!trusted && c.op !== 'probe') return out({ ok: false, error: 'no-accessibility' });
  if (!pick && c.op !== 'probe') return out({ ok: false, error: 'no-browser' });
  var appName = pick ? nameOf(pick) : '';
  // A browser that's busy (or showing a dialog) answers slowly: give up on any one question after a second and a half
  // instead of the system's six, so a read never hangs the job.
  if (ax) { try { $.AXUIElementSetMessagingTimeout(ax, 1.5); } catch (e) {} }

  function str(el, name) {
    var v = raw(el, name);
    if (!v) return '';
    try {
      var u = ObjC.unwrap(v);
      if (typeof u === 'string') return u;
      if (typeof u === 'number') return String(u);
    } catch (e) {}
    try { return String(ObjC.unwrap(v.absoluteString) || ''); } catch (e) {} // a link's address is an NSURL
    return '';
  }
  function kids(el) {
    var v = raw(el, 'AXChildren');
    if (!v) return [];
    var res = [];
    try { var n = v.count; for (var i = 0; i < n; i++) res.push(v.objectAtIndex(i)); } catch (e) {}
    return res;
  }
  function press(el) { try { return $.AXUIElementPerformAction(el, 'AXPress') === 0; } catch (e) { return false; } }
  // Where a control is on screen, in the same top-left-origin points the pointer uses: [x, y, width, height]. AXPosition
  // and AXSize are AXValues (a CGPoint / CGSize inside), which JXA can't open, so their description is read instead:
  // "{value = x:120.000000 y:340.000000 type = kAXValueCGPointType}".
  function desc(v) {
    try { var d = ObjC.unwrap(v.description); if (d) return String(d); } catch (e) {}
    try { return String(ObjC.unwrap($.CFCopyDescription(v)) || ''); } catch (e) { return ''; }
  }
  function frameOf(el) {
    var p = desc(raw(el, 'AXPosition')).match(/x:(-?[0-9.]+) y:(-?[0-9.]+)/);
    var s = desc(raw(el, 'AXSize')).match(/w:([0-9.]+) h:([0-9.]+)/);
    if (!p || !s) return null;
    var f = [Math.round(+p[1]), Math.round(+p[2]), Math.round(+s[1]), Math.round(+s[2])];
    return f[2] > 0 && f[3] > 0 ? f : null;
  }

  if (c.op === 'probe') {
    // The smoke test: the bridges load, and walking an app's window works (the frontmost app's, any app will do).
    var roles = [];
    if (trusted && front) {
      var fax = $.AXUIElementCreateApplication(front.processIdentifier);
      var fw = raw(fax, 'AXFocusedWindow') || raw(fax, 'AXMainWindow');
      var q = fw ? [fw] : [];
      while (q.length && roles.length < 25) { var e = q.shift(); roles.push(str(e, 'AXRole')); var ks = kids(e); for (var x = 0; x < ks.length; x++) q.push(ks[x]); }
    }
    return out({ ok: true, trusted: trusted, app: appName || null, front: nameOf(front), walked: roles.length, roles: roles.slice(0, 8) });
  }
  // The page: a window's web area (the toolbar, tabs and bookmarks bar are left out). The focused window first, then
  // the browser's other windows. Chromium builds its tree only once someone asks for it, so ask first (Safari says
  // the attribute doesn't apply, which is fine) and give it a moment the first time.
  on(ax, 'AXManualAccessibility');
  var looked = [];
  function areaIn(win) {
    var stack = [win], seen = 0;
    while (stack.length && seen < 600 && Date.now() - t0 < budget) {
      var el = stack.shift(); seen++;
      var r0 = str(el, 'AXRole');
      if (seen <= 6) looked.push(r0);
      if (r0 === 'AXWebArea') return el;
      var k = kids(el);
      for (var i = 0; i < k.length; i++) stack.push(k[i]);
    }
    return null;
  }
  function webArea() {
    var f = raw(ax, 'AXFocusedWindow') || raw(ax, 'AXMainWindow');
    if (f) { var a0 = areaIn(f); if (a0) return a0; }
    var wins = raw(ax, 'AXWindows');
    var n = 0;
    try { n = wins ? wins.count : 0; } catch (e) {}
    for (var i = 0; i < n && i < 6; i++) { var w = wins.objectAtIndex(i); var a1 = areaIn(w); if (a1) return a1; }
    return null;
  }
  var area = webArea();
  for (var tries = 0; !area && tries < 4 && Date.now() - t0 < budget; tries++) {
    if (tries === 2) on(ax, 'AXEnhancedUserInterface');
    delay(0.4);
    area = webArea();
  }
  if (!area) return out({ ok: false, error: 'no-page', app: appName, looked: looked.slice(0, 12), seen: seen });

  var CONTROL = { AXLink: 'link', AXButton: 'button', AXPopUpButton: 'menu', AXMenuButton: 'menu', AXCheckBox: 'checkbox', AXRadioButton: 'checkbox', AXTab: 'tab',
    AXTextField: 'field', AXTextArea: 'field', AXSearchField: 'field', AXComboBox: 'field', AXSecureTextField: 'field' };
  var BLOCK = { AXHeading: 1, AXGroup: 1, AXList: 1, AXListItem: 1, AXParagraph: 1, AXCell: 1, AXRow: 1, AXTable: 1, AXBlockquote: 1, AXArticle: 1, AXSection: 1, AXLandmarkMain: 1 };
  var controls = [], text = [], cur = [], heading = false, visited = 0, total = 0, truncated = false;
  var want = c.op === 'press' ? Number(c.n) : 0;
  function flush() {
    var s = cur.join(' ').replace(/\\s+/g, ' ').trim();
    cur = [];
    if (s.length >= 2 && total < 60000) { text.push((heading ? '# ' : '') + s); total += s.length; }
    heading = false;
  }
  // Depth first, in page order. Each stack entry: element, and the control it sits inside (whose label its words fill).
  var stack = [{ el: area, ctl: null, depth: 0 }];
  while (stack.length) {
    if (visited >= maxNodes || Date.now() - t0 > budget) { truncated = true; break; }
    var item = stack.pop();
    if (item === 'flush') { flush(); continue; }
    var el = item.el; visited++;
    var role = str(el, 'AXRole');
    var ctl = item.ctl;
    if (BLOCK[role]) { flush(); if (role === 'AXHeading') heading = true; }
    var kind = CONTROL[role];
    if (kind && !ctl) {
      var label = str(el, 'AXTitle') || str(el, 'AXDescription') || (kind === 'field' ? str(el, 'AXPlaceholderValue') : '');
      var entry = { n: controls.length + 1, role: kind, label: label, named: !!label };
      if (kind === 'link') { var u = str(el, 'AXURL'); if (u) entry.url = u; }
      if (kind === 'field' && role !== 'AXSecureTextField') { var v = str(el, 'AXValue'); if (v) entry.value = v.slice(0, 140); }
      if (kind === 'field' && role === 'AXSecureTextField') { entry.label = (label || 'password') + ' (password field)'; entry.secret = true; }
      if (c.frames) { var fr = frameOf(el); if (fr) entry.frame = fr; }
      controls.push(entry);
      if (want && entry.n === want) {
        // The number names this one: check it's still the same thing (the page may have changed), then press it.
        var exp = String(c.expect || '').toLowerCase().replace(/\\s+/g, ' ').trim().slice(0, 40);
        var have = entry.label.toLowerCase().replace(/\\s+/g, ' ').trim();
        if (exp && have && have.indexOf(exp) < 0 && exp.indexOf(have.slice(0, 40)) < 0) return out({ ok: false, error: 'moved', found: entry.label });
        // Bring it into view first, so a pointer click (the fallback) lands on it and the student sees what was pressed.
        try { $.AXUIElementPerformAction(el, 'AXScrollToVisible'); } catch (e) {}
        if (kind === 'field') {
          on(el, 'AXFocused');
          delay(0.05);
          var fo = raw(el, 'AXFocused'), focused = false;
          try { focused = !!ObjC.unwrap(fo); } catch (e) {}
          entry.frame = frameOf(el);
          return out({ ok: true, pressed: entry, focused: focused });
        }
        var pressed = c.pointerOnly ? false : press(el);
        if (!pressed && !c.pointerOnly) {
          // Some pages put the click on the text inside the link: press its first child that takes AXPress.
          var ks = kids(el);
          for (var j = 0; j < ks.length && !pressed; j++) pressed = press(ks[j]);
        }
        entry.frame = frameOf(el);
        return out(pressed ? { ok: true, pressed: entry } : { ok: false, error: 'press-failed', found: entry.label, url: entry.url || '', frame: entry.frame });
      }
      ctl = entry;
      // A link's words are part of the sentence around it, so it doesn't end the paragraph.
    }
    if (role === 'AXStaticText') {
      var t = str(el, 'AXValue') || str(el, 'AXTitle');
      if (t) {
        cur.push(t);
        if (ctl && !ctl.named && ctl.label.length < 120 && ctl.role !== 'field') ctl.label = (ctl.label ? ctl.label + ' ' : '') + t;
      }
    } else if (role === 'AXImage' && ctl && !ctl.label) {
      ctl.label = str(el, 'AXDescription') || str(el, 'AXTitle');
    }
    if (role === 'AXSecureTextField') continue; // never look inside a password field
    var k = kids(el);
    if (BLOCK[role]) stack.push('flush');
    for (var i = k.length - 1; i >= 0; i--) stack.push({ el: k[i], ctl: ctl, depth: item.depth + 1 });
  }
  flush();
  if (want) return out({ ok: false, error: 'moved', found: '' });
  return out({ ok: true, app: appName, title: str(area, 'AXTitle') || str(area, 'AXDescription'), url: str(area, 'AXURL'), controls: controls, text: text, truncated: truncated, visited: visited });
}`;

export type PageError = 'unsupported' | 'store' | 'no-accessibility' | 'no-browser' | 'no-page' | 'failed';
type Frame = [number, number, number, number];
export type PressResult =
  | { ok: true; label: string; role: string; url?: string; frame?: Frame; focused?: boolean; by?: 'accessibility' | 'pointer' }
  | { ok: false; error: 'moved' | 'press-failed' | 'not-on-screen' | 'pointer-dropped' | PageError; found?: string; url?: string; frame?: Frame };

/** Why the last read or press didn't work, in the script's own words, for the logs and Settings → Permissions → Test.
 *  A failure used to vanish into "Use the screen", so on a real Mac nobody could tell what went wrong. */
export let pageLastProblem = '';
const call = async (cmd: object, timeoutMs: number): Promise<Record<string, unknown>> => {
  const op = (cmd as { op?: string }).op ?? '?';
  let outText = '';
  try {
    outText = await run('osascript', ['-l', 'JavaScript', '-e', PAGE, JSON.stringify({ browsers: PAGE_BROWSERS, ...cmd })], timeoutMs);
  } catch (e) {
    const msg = String((e as Error).message || e).slice(0, 400);
    pageLastProblem = /timed? ?out|ETIMEDOUT|killed|SIGTERM/i.test(msg) ? `the browser didn't answer within ${Math.round(timeoutMs / 1000)} s` : `osascript failed: ${msg}`;
    console.warn(`[page] ${op} failed: ${msg}`);
    throw e;
  }
  let r: Record<string, unknown>;
  try {
    r = JSON.parse(outText) as Record<string, unknown>;
  } catch {
    pageLastProblem = `the script answered something that isn't JSON: ${outText.slice(0, 160)}`;
    console.warn(`[page] ${op}: not JSON: ${outText.slice(0, 300)}`);
    throw new Error('not json');
  }
  if (r.ok !== true) {
    const extra = [r.app && `app ${String(r.app)}`, Array.isArray(r.seen) && r.seen.length && `windows ${(r.seen as unknown[]).join(', ')}`, Array.isArray(r.looked) && r.looked.length && `roles ${(r.looked as unknown[]).slice(0, 6).join(' ')}`, r.found && `found “${String(r.found)}”`].filter(Boolean).join('; ');
    pageLastProblem = `${String(r.error ?? 'failed')}${extra ? ` (${extra})` : ''}`;
    console.warn(`[page] ${op}: ${pageLastProblem} in ${String(r.ms ?? '?')} ms`);
  } else pageLastProblem = '';
  return r;
};

/** The supported browsers running right now, by the names macOS shows (no browser is started to find out). */
export async function runningPageBrowsers(): Promise<string[]> {
  if (process.platform !== 'darwin') return [];
  try {
    const out = await run('/bin/ps', ['-axco', 'command'], 3000);
    const names = new Set(out.split('\n').map((l) => l.trim()));
    return PAGE_BROWSERS.filter((b) => names.has(b));
  } catch {
    return [];
  }
}

/** The open tab, read from the browser itself, or why it couldn't be. `frames`: also where each control is on screen. */
export async function readBrowserPage(browser?: string, frames = false): Promise<{ page: PageSnapshot } | { error: PageError }> {
  if (process.platform !== 'darwin') return { error: 'unsupported' };
  if (!can('pageAccessibility')) return { error: 'store' };
  try {
    const r = await call({ op: 'read', ...(browser ? { browser } : {}), ...(frames ? { frames: true } : {}) }, 12_000);
    const page = cleanSnapshot(r);
    if (page) return { page };
    const e = String(r.error ?? '');
    return { error: (['no-accessibility', 'no-browser', 'no-page'].includes(e) ? e : 'failed') as PageError };
  } catch {
    return { error: 'failed' };
  }
}

/** Press control n on the open tab (no pointer). `expect` is its label from the read, so a changed page isn't pressed
 *  blind. A field is focused instead of pressed (`focused` says whether the browser took it). `pointerOnly` skips
 *  AXPress and only scrolls the control into view and answers where it is (for the end-to-end test). */
export async function pressOnPage(n: number, expect: string, browser?: string, pointerOnly = false): Promise<PressResult> {
  if (process.platform !== 'darwin') return { ok: false, error: 'unsupported' };
  if (!can('pageAccessibility')) return { ok: false, error: 'store' };
  try {
    const r = await call({ op: 'press', n, expect, ...(browser ? { browser } : {}), ...(pointerOnly ? { pointerOnly: true } : {}) }, 12_000);
    if (r.ok === true && r.pressed && typeof r.pressed === 'object') {
      const p = r.pressed as Record<string, unknown>;
      const frame = cleanFrame(p.frame);
      return { ok: true, by: 'accessibility', label: String(p.label ?? ''), role: String(p.role ?? ''), ...(typeof p.url === 'string' && p.url ? { url: p.url } : {}), ...(frame ? { frame } : {}), ...(typeof r.focused === 'boolean' ? { focused: r.focused } : {}) };
    }
    const e = String(r.error ?? 'failed');
    const known = ['moved', 'press-failed', 'no-accessibility', 'no-browser', 'no-page'] as const;
    const error = (known as readonly string[]).includes(e) ? (e as (typeof known)[number]) : 'failed';
    const frame = cleanFrame(r.frame);
    return { ok: false, error, ...(typeof r.found === 'string' ? { found: r.found } : {}), ...(typeof r.url === 'string' && r.url ? { url: r.url } : {}), ...(frame ? { frame } : {}) };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

/** Is a point on one of the screens? (A control scrolled out of view, or on a window that's off screen, isn't.) */
async function onScreen(p: { x: number; y: number }): Promise<boolean> {
  const { screen } = await import('electron');
  return screen.getAllDisplays().some((d) => p.x >= d.bounds.x && p.x < d.bounds.x + d.bounds.width && p.y >= d.bounds.y && p.y < d.bounds.y + d.bounds.height);
}

/**
 * A real pointer click on a box from the page tree, the way a person would: bring the browser to the front, move to
 * the middle of the control, click, and check the pointer got there (macOS drops input silently when Accessibility is
 * off or stale). Never clicks twice: a second click could submit twice.
 */
export async function clickFrame(app: string, frame: Frame): Promise<{ ok: true } | { ok: false; error: 'not-on-screen' | 'pointer-dropped' | 'failed'; detail?: string }> {
  const at = frameCenter(frame);
  if (!(await onScreen(at))) return { ok: false, error: 'not-on-screen' };
  const hands = getHands();
  try {
    if (app) await run('open', ['-a', app], 5000).catch(() => undefined); // to the front, no new window
    await sleep(120);
    await hands.click('left', 1, at);
    let got = await hands.cursor().catch(() => null);
    if (!got || Math.abs(got.x - at.x) > 3 || Math.abs(got.y - at.y) > 3) {
      await sleep(150);
      got = await hands.cursor().catch(() => null);
    }
    if (!got || Math.abs(got.x - at.x) > 3 || Math.abs(got.y - at.y) > 3) return { ok: false, error: 'pointer-dropped', detail: `asked ${at.x},${at.y}, pointer at ${got ? `${Math.round(got.x)},${Math.round(got.y)}` : '?'}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: 'failed', detail: (e as Error).message };
  }
}

/**
 * Press control n the fastest way that works: AXPress through the page tree (no pointer), and if the page doesn't
 * take that (some sites only listen for real mouse clicks), a real pointer click on the same control. Fields are
 * focused, and clicked into when the browser won't focus them that way.
 */
export async function pressOrClick(n: number, expect: string, browser?: string): Promise<PressResult> {
  const r = await pressOnPage(n, expect, browser);
  const needsPointer = (!r.ok && r.error === 'press-failed') || (r.ok && r.role === 'field' && r.focused === false);
  if (!needsPointer || !r.frame) return r;
  const app = browser ?? (await getHands().frontApp().catch(() => null)) ?? '';
  const c = await clickFrame(app, r.frame);
  if (c.ok) return r.ok ? { ...r, by: 'pointer', focused: true } : { ok: true, by: 'pointer', label: r.found ?? expect, role: 'link', frame: r.frame, ...(r.url ? { url: r.url } : {}) };
  console.warn(`[page] pointer fallback for ${n} failed: ${c.error}${c.detail ? ` (${c.detail})` : ''}`);
  return { ok: false, error: c.error === 'failed' ? 'press-failed' : c.error, ...(r.ok ? { found: r.label } : { found: r.found }), frame: r.frame };
}

/** What to tell the model when the page couldn't be read, so it falls back to the screen instead of retrying. */
export const pageErrorText: Record<PageError, string> = {
  unsupported: 'Reading the page straight from the browser works on a Mac for now. Use the screen.',
  store: 'This is the Mac App Store version of Classmate: macOS doesn’t let it read the browser’s page. Use the screen.',
  'no-accessibility': 'Classmate needs Accessibility permission to read the page. Use the screen.',
  'no-browser': 'No browser is open. Open the page first (open, with its address).',
  'no-page': 'The browser has no web page open in front (or it isn’t one Classmate can read, like Firefox). Use the screen.',
  failed: 'Couldn’t read the page from the browser this time. Use the screen.',
};
