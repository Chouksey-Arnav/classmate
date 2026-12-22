// Camera, microphone, screen, accessibility, (macOS) browser automation, and the student's own yes to Classmate using
// the mouse and keyboard ("control", every OS). macOS asks per permission; Windows asks for camera/mic in Settings
// → Privacy; Linux doesn't ask. Each one is explained in Settings → Permissions before the OS prompt appears.
//
// Mac App Store copy (shared/distribution.ts, decided Dec 19, 2026): no hands. "accessibility", "control" and "browsers"
// are 'restricted' (never asked, rows hidden), handsMissing refuses with the plain reason before any prompt, and the
// tccutil reset is off. Nothing here runs osascript in that copy.
import { app, BrowserWindow, desktopCapturer, dialog, shell, systemPreferences } from 'electron';
import { execFile } from 'node:child_process';
import { getState, update } from './store.ts';
import { can, isMas } from './distribution.ts';
import { NO_HANDS_REASON } from './hands/store.ts';
import { checkHands } from './handsCheck.ts';

/** Can Classmate's clicks and key presses reach other apps? Accessibility (AXIsProcessTrusted). The App Store copy
 *  has no hands, so it's always no there and macOS is never asked. ask = show macOS's own prompt when it's off. */
export async function handsTrusted(ask = false): Promise<boolean> {
  if (isMas()) return false;
  if (process.platform !== 'darwin') return true;
  return systemPreferences.isTrustedAccessibilityClient(ask);
}

export type PermissionKind = 'microphone' | 'camera' | 'screen' | 'accessibility' | 'browsers' | 'control';

// "browsers" (macOS only): Automation permission to ask Chrome/Safari/Edge/Brave/Arc for the address of the open page.
// Auto mode's sign-in only types a saved password after checking that address (shared/vault.ts), so without this
// every automatic login is refused. macOS asks once per browser ("Classmate wants to control Google Chrome"), and
// there's no way to check without asking. So: nothing is probed until the student clicks Turn on (or Turn on all);
// after that, an answer is on record and checking never shows a prompt again.
const BROWSERS = ['Google Chrome', 'Safari', 'Microsoft Edge', 'Brave Browser', 'Arc', 'Chromium', 'Vivaldi', 'Opera'];
let browsersAsked = false;
let browsersCache: { at: number; status: PermissionStatus } = { at: 0, status: 'not-determined' };
const urlScript = (b: string) => (b === 'Safari' ? 'tell application "Safari" to return URL of current tab of front window' : `tell application "${b}" to return URL of active tab of front window`);
const osa = (script: string, timeoutMs = 4000) =>
  new Promise<{ ok: boolean; err: string }>((resolve) => execFile('/usr/bin/osascript', ['-e', script], { timeout: timeoutMs }, (e, _out, stderr) => resolve({ ok: !e, err: String(stderr || e?.message || '') })));
/** Running browsers only: `tell application` would launch one that's closed. */
const runningBrowsers = () =>
  new Promise<string[]>((resolve) => execFile('/bin/ps', ['-axco', 'command'], { timeout: 3000 }, (e, out) => resolve(e ? [] : BROWSERS.filter((b) => out.split('\n').some((l) => l.trim() === b)))));
async function browsersNow(prompt: boolean): Promise<PermissionStatus> {
  if (process.platform !== 'darwin') return 'granted';
  if (!can('browserAddress')) return 'restricted'; // App Store copy: never sends the Apple Event, never asks
  if (!prompt && !browsersAsked) return 'not-determined';
  if (!prompt && Date.now() - browsersCache.at < 5000) return browsersCache.status;
  const open = await runningBrowsers();
  let status: PermissionStatus = open.length ? 'granted' : browsersCache.status === 'granted' ? 'granted' : 'unknown';
  for (const b of open) {
    const r = await osa(urlScript(b), prompt ? 60_000 : 4000); // the prompt waits for the student
    if (!r.ok && /-1743|not authori[sz]ed/i.test(r.err)) status = 'denied'; // -1743: "Not authorized to send Apple events"
  }
  browsersCache = { at: Date.now(), status };
  return status;
}
export type PermissionStatus = 'granted' | 'denied' | 'not-determined' | 'restricted' | 'unknown';

// "I switched Screen & System Audio Recording on and Classmate still says it needs it." macOS answers the usual
// question (CGPreflightScreenCaptureAccess, behind getMediaAccessStatus('screen')) once per launch and keeps that
// answer until the app restarts. So when it says no, Classmate also checks for itself: can it see another app's
// window? Window names of other apps are only visible with the permission. Checked at most every 4 s (the
// Permissions page polls), and the result is remembered once it's yes.
let screenSeen = false;
let screenCheckedAt = 0;
let screenProbe: Promise<void> | null = null;
function probeScreen(): void {
  if (screenSeen || screenProbe || Date.now() - screenCheckedAt < 4000) return;
  screenCheckedAt = Date.now();
  const ours = new Set(BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId().split(':').slice(0, 2).join(':')));
  screenProbe = desktopCapturer
    .getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false })
    .then((list) => {
      if (list.some((src) => src.name.trim() && !ours.has(src.id.split(':').slice(0, 2).join(':')))) screenSeen = true;
    })
    .catch(() => undefined)
    .finally(() => (screenProbe = null));
}
/** Screen recording as macOS sees it right now, not as it was when Classmate started. */
async function screenNow(): Promise<PermissionStatus> {
  const said = systemPreferences.getMediaAccessStatus('screen') as PermissionStatus;
  if (said === 'granted' || screenSeen) return 'granted';
  probeScreen();
  await screenProbe;
  return screenSeen ? 'granted' : said;
}
/** macOS still reports Screen Recording off for this launch, though it is on: a restart makes captures reliable. */
export const screenNeedsRestart = () => process.platform === 'darwin' && screenSeen && systemPreferences.getMediaAccessStatus('screen') !== 'granted';

export async function permissionStatusLive(): Promise<Record<PermissionKind, PermissionStatus>> {
  const s = permissionStatus();
  if (process.platform === 'darwin') {
    s.screen = await screenNow();
    s.browsers = await browsersNow(false);
  }
  return s;
}

export function permissionStatus(): Record<PermissionKind, PermissionStatus> {
  if (process.platform === 'darwin') {
    return {
      microphone: systemPreferences.getMediaAccessStatus('microphone') as PermissionStatus,
      camera: systemPreferences.getMediaAccessStatus('camera') as PermissionStatus,
      screen: screenSeen ? 'granted' : (systemPreferences.getMediaAccessStatus('screen') as PermissionStatus),
      // Asked live every time (AXIsProcessTrusted is not cached), so flipping it on shows up straight away.
      // App Store copy: no hands, so neither switch exists there (rows hidden, never asked).
      accessibility: isMas() ? 'restricted' : systemPreferences.isTrustedAccessibilityClient(false) ? 'granted' : 'denied',
      browsers: !can('browserAddress') ? 'restricted' : browsersAsked ? browsersCache.status : 'not-determined',
      control: isMas() ? 'restricted' : controlStatus(),
    };
  }
  if (process.platform === 'win32') {
    return {
      microphone: systemPreferences.getMediaAccessStatus('microphone') as PermissionStatus,
      camera: systemPreferences.getMediaAccessStatus('camera') as PermissionStatus,
      screen: 'granted',
      accessibility: 'granted',
      browsers: 'granted',
      control: controlStatus(),
    };
  }
  return { microphone: 'granted', camera: 'granted', screen: 'granted', accessibility: 'granted', browsers: 'granted', control: controlStatus() };
}

export async function requestPermission(kind: PermissionKind): Promise<PermissionStatus> {
  // The student clicked Turn on / Allow next to "Use your mouse and keyboard": that click is the yes. On a Mac it's
  // worthless without Accessibility (macOS drops every click and key), so ask for that straight after.
  if (isMas() && (kind === 'control' || kind === 'accessibility')) return 'restricted'; // App Store copy: no hands
  if (kind === 'control') {
    setControl('allowed');
    if (process.platform === 'darwin') void handsTrusted(true);
    return 'granted';
  }
  if (process.platform === 'darwin') {
    if (kind === 'microphone' || kind === 'camera') return (await systemPreferences.askForMediaAccess(kind)) ? 'granted' : 'denied';
    if (kind === 'accessibility') {
      // Shows the system prompt with a button to Settings.
      return (await handsTrusted(true)) ? 'granted' : 'denied';
    }
    if (kind === 'browsers') {
      if (!can('browserAddress')) return 'restricted';
      browsersAsked = true;
      setBrowsersAsked?.(true);
      const st = await browsersNow(true);
      // Said no before: macOS won't ask again, the switch is under Privacy & Security → Automation.
      if (st === 'denied') await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Automation');
      return st;
    }
    if (kind === 'screen') {
      // Asking for a capture source makes macOS add Classmate to the Screen Recording list (and show its prompt on
      // first ask), so the student only has to flip the switch, not hunt for the app with "+".
      await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => []);
      if ((await screenNow()) === 'granted') return 'granted';
      await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
      return screenNow();
    }
  }
  if (process.platform === 'win32' && (kind === 'microphone' || kind === 'camera')) {
    await shell.openExternal(kind === 'camera' ? 'ms-settings:privacy-webcam' : 'ms-settings:privacy-microphone');
  }
  return permissionStatus()[kind];
}

/** Everything Classmate needs that isn't granted yet, in the order macOS asks best: the quick pop-ups first
 *  (microphone, camera), then the two that live in System Settings (Accessibility, Screen Recording). */
export async function missingPermissions(): Promise<PermissionKind[]> {
  const s = await permissionStatusLive();
  // Browsers counts as missing only before it's been asked, or when a browser said no: with no browser open there's
  // nothing to check, and that mustn't nag.
  return (['control', 'microphone', 'camera', 'accessibility', 'screen', 'browsers'] as PermissionKind[]).filter((k) => s[k] !== 'restricted' && (k === 'browsers' ? s.browsers === 'not-determined' || s.browsers === 'denied' : s[k] !== 'granted'));
}

/** One button, all of them. Returns what is still missing afterwards (System Settings switches need the student). */
export async function requestAll(): Promise<PermissionKind[]> {
  for (const k of await missingPermissions()) {
    await requestPermission(k).catch(() => undefined);
    // The two System Settings ones open a window each; give macOS a beat so they don't stack on top of each other.
    if (k === 'accessibility' || k === 'screen') await new Promise((r) => setTimeout(r, 900));
  }
  return missingPermissions();
}

/** Remember across launches that the student was asked (store.ts keeps it), so checks never prompt. */
let setBrowsersAsked: ((v: boolean) => void) | null = null;
export function initBrowsersAsked(asked: boolean, save: (v: boolean) => void) {
  browsersAsked = asked;
  setBrowsersAsked = save;
}

/** The bundle id macOS keys permissions to (package.json build.appId). In dev the app runs as Electron, so skip. */
const BUNDLE_ID = 'app.classmate.desktop';
const TCC_SERVICE: Partial<Record<PermissionKind, string>> = { screen: 'ScreenCapture', accessibility: 'Accessibility' };

/**
 * "It's switched on in System Settings but Classmate says off." macOS ties Screen Recording and Accessibility to the
 * app's code signature at the moment the switch was flipped. A build signed differently (older ad-hoc builds were
 * keyed to their exact hash) leaves a switch that looks on but no longer applies, and macOS never asks again.
 * Clearing Classmate's own entry with tccutil (no admin needed for one app's entry) and asking again fixes it.
 * Returns false when the reset couldn't run, so the page can show the manual steps instead.
 */
export async function resetPermission(kind: PermissionKind): Promise<boolean> {
  const service = TCC_SERVICE[kind];
  // App Store copy: a sandboxed app can't run tccutil; false makes the page show the manual steps instead.
  if (process.platform !== 'darwin' || !service || !app.isPackaged || !can('permissionReset')) return false;
  const ok = await new Promise<boolean>((resolve) => execFile('/usr/bin/tccutil', ['reset', service, BUNDLE_ID], (err) => resolve(!err)));
  if (ok) await requestPermission(kind).catch(() => undefined);
  return ok;
}

/**
 * Before Auto mode (or "do it for me") takes the mouse and keyboard. Without Accessibility macOS silently drops every
 * click and keystroke Classmate sends, so a run would "work" while nothing happens on screen; without Screen
 * Recording it can't see what it's doing. Returns what's missing, in words for the student, or null when ready.
 */
export async function handsMissing(): Promise<string | null> {
  if (isMas()) return NO_HANDS_REASON; // App Store copy: refused before any question or prompt
  if (process.platform !== 'darwin' && process.platform !== 'win32') return 'Auto mode and on-screen help work on macOS and Windows only.';
  if (!(await askForControl())) return CONTROL_DECLINED;
  if (process.platform !== 'darwin') return null;
  const s = await permissionStatusLive();
  const off = [s.accessibility !== 'granted' && 'Accessibility (so it can click and type)', s.screen !== 'granted' && 'Screen & System Audio Recording (so it can see your screen)'].filter(Boolean);
  if (!off.length) {
    // On in the list isn't proof: an older copy's switch looks on while macOS drops every click. Check for real.
    const c = await checkHands();
    return c.state === 'stale' ? HANDS_STALE : null;
  }
  return `Auto mode needs ${off.join(' and ')}. I opened Settings → Permissions: click Turn on and switch Classmate on in System Settings. Already on there? Restart Classmate once (Home has a button), and it'll pick it up.`;
}

// ---------- "Use your mouse and keyboard": the student's own yes, every OS ----------
// macOS has Accessibility, but Windows and Linux let any app move the cursor and press keys without asking. So
// Classmate asks for itself, once, before the first time it would touch the mouse or keyboard. A no keeps Auto mode,
// chores and the reply's <keys>/<type> off, and every later try asks again: there is no way into Auto mode without it.
// Turning it off again is one click (Settings → Permissions).
const controlStatus = (): PermissionStatus => {
  const v = getState().settings.handsControl;
  return v === 'allowed' ? 'granted' : v === 'declined' ? 'denied' : 'not-determined';
};
const setControl = (v: 'allowed' | 'declined' | 'unasked') => update((s) => void (s.settings.handsControl = v));
export const revokeControl = () => setControl('declined');

export const CONTROL_DECLINED =
  'Auto mode is off: Classmate needs your OK to use your mouse and keyboard. Click Allow when it asks, or turn on “Use your mouse and keyboard” in Settings → Permissions.';

let asking: Promise<boolean> | null = null;
let onAllowed: (() => void) | null = null;
/** What to show right after the student says yes (index.ts: Settings → Permissions, the mouse-and-keyboard list). */
export const whenControlAllowed = (fn: () => void) => void (onAllowed = fn);
/** True once the student said yes. Otherwise shows Classmate's own question (one at a time) and remembers the answer. */
export function askForControl(): Promise<boolean> {
  if (isMas()) return Promise.resolve(false); // App Store copy: no hands, so never ask
  if (getState().settings.handsControl === 'allowed') return Promise.resolve(true);
  asking ??= (async () => {
    // Bring Classmate forward so the question isn't buried under the browser.
    if (process.platform === 'darwin') app.focus({ steal: true });
    const opts: Electron.MessageBoxOptions = {
      type: 'question',
      buttons: ['Allow', 'Don’t allow'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
      title: 'Classmate',
      message: 'Let Classmate use your mouse and keyboard?',
      detail:
        'Auto mode moves the cursor, clicks, switches tabs and types for you, only when you ask it to do something on your screen. ' +
        'It pauses the moment you touch the mouse, you can stop it any time, and it never submits, sends, buys or deletes on its own.\n\n' +
        'Without this, Auto mode stays off. You can turn it off any time in Settings → Permissions.',
    };
    // No parent window: a sheet on the small pill would be cut off. A free-standing box sits on top of everything.
    const { response } = await dialog.showMessageBox(opts);
    const yes = response === 0;
    setControl(yes ? 'allowed' : 'declined');
    // A Mac also needs Accessibility (and Auto mode, Screen Recording); ask now, while the student is here, instead of
    // failing on the first click, and show the one page that lists what's still missing.
    if (yes && process.platform === 'darwin') {
      void handsTrusted(true);
      onAllowed?.();
    }
    return yes;
  })().finally(() => (asking = null));
  return asking;
}

/**
 * Accessibility is off (or stale): show macOS's own prompt, open the exact System Settings pane, and watch for the
 * switch. `onOn` runs once it's on (checked every 1.5 s for up to 3 minutes), so the student flips it and the click
 * they asked for happens without asking again. A second call while one is watching replaces the callback.
 */
let axWatch: { timer: ReturnType<typeof setInterval>; until: number; onOn: () => void } | null = null;
export async function helpWithAccessibility(onOn?: () => void): Promise<void> {
  if (process.platform !== 'darwin' || isMas()) return;
  await handsTrusted(true);
  await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility').catch(() => undefined);
  if (!onOn) return;
  if (axWatch) {
    axWatch.onOn = onOn;
    axWatch.until = Date.now() + 180_000;
    return;
  }
  let checking = false;
  const w = { until: Date.now() + 180_000, onOn, timer: setInterval(async () => {
    if (checking) return; // never stack checks
    checking = true;
    const on = await handsTrusted(false).finally(() => (checking = false));
    if (!axWatch) return; // already done or given up while we were checking
    if (on) {
      clearInterval(w.timer);
      axWatch = null;
      try {
        w.onOn();
      } catch (e) {
        console.warn('[permissions] after Accessibility came on:', (e as Error).message);
      }
    } else if (Date.now() > w.until) {
      clearInterval(w.timer);
      axWatch = null;
    }
  }, 1500) };
  axWatch = w;
}

/** The yes to use the mouse and keyboard, and Accessibility: all a page click needs (no Screen Recording, no model).
 *  'stale': listed on, but macOS drops Classmate's input (checked by really moving the pointer a few points). */
export async function pageHandsMissing(): Promise<'control' | 'accessibility' | 'stale' | null> {
  if (!(await askForControl())) return 'control';
  if (process.platform !== 'darwin') return null;
  if (!(await handsTrusted(false))) return 'accessibility';
  return (await checkHands()).state === 'stale' ? 'stale' : null;
}

/** Accessibility is listed on, but macOS throws Classmate's clicks and keys away (checkHands). */
export const HANDS_STALE =
  'Accessibility is switched on for Classmate in System Settings, but macOS is still ignoring its clicks and keys (it’s holding the switch for an older copy of Classmate). I opened Settings → Permissions: click Fix it next to Accessibility, then switch Classmate on again in the window that opens.';
