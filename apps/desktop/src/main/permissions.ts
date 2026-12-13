// Camera, microphone, screen and accessibility. macOS asks per permission; Windows asks for camera/mic in Settings
// → Privacy; Linux doesn't ask. Each one is explained in Settings → Permissions before the OS prompt appears.
import { app, BrowserWindow, desktopCapturer, shell, systemPreferences } from 'electron';
import { execFile } from 'node:child_process';

export type PermissionKind = 'microphone' | 'camera' | 'screen' | 'accessibility';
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
  if (process.platform === 'darwin') s.screen = await screenNow();
  return s;
}

export function permissionStatus(): Record<PermissionKind, PermissionStatus> {
  if (process.platform === 'darwin') {
    return {
      microphone: systemPreferences.getMediaAccessStatus('microphone') as PermissionStatus,
      camera: systemPreferences.getMediaAccessStatus('camera') as PermissionStatus,
      screen: screenSeen ? 'granted' : (systemPreferences.getMediaAccessStatus('screen') as PermissionStatus),
      // Asked live every time (AXIsProcessTrusted is not cached), so flipping it on shows up straight away.
      accessibility: systemPreferences.isTrustedAccessibilityClient(false) ? 'granted' : 'denied',
    };
  }
  if (process.platform === 'win32') {
    return {
      microphone: systemPreferences.getMediaAccessStatus('microphone') as PermissionStatus,
      camera: systemPreferences.getMediaAccessStatus('camera') as PermissionStatus,
      screen: 'granted',
      accessibility: 'granted',
    };
  }
  return { microphone: 'granted', camera: 'granted', screen: 'granted', accessibility: 'granted' };
}

export async function requestPermission(kind: PermissionKind): Promise<PermissionStatus> {
  if (process.platform === 'darwin') {
    if (kind === 'microphone' || kind === 'camera') return (await systemPreferences.askForMediaAccess(kind)) ? 'granted' : 'denied';
    if (kind === 'accessibility') {
      systemPreferences.isTrustedAccessibilityClient(true); // shows the system prompt with a button to Settings
      return permissionStatus().accessibility;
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
  return (['microphone', 'camera', 'accessibility', 'screen'] as PermissionKind[]).filter((k) => s[k] !== 'granted');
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
  if (process.platform !== 'darwin' || !service || !app.isPackaged) return false;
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
  if (process.platform !== 'darwin') return null;
  const s = await permissionStatusLive();
  const off = [s.accessibility !== 'granted' && 'Accessibility (so it can click and type)', s.screen !== 'granted' && 'Screen & System Audio Recording (so it can see your screen)'].filter(Boolean);
  if (!off.length) return null;
  return `Auto mode needs ${off.join(' and ')}. I opened Settings → Permissions: click Turn on and switch Classmate on in System Settings. Already on there? Restart Classmate once (Home has a button), and it'll pick it up.`;
}
