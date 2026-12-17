// Classmate's windows. One renderer bundle; the hash picks the surface.
//  presence: the "Hey Classmate" hub. A small icon in the menu bar at the top middle (or bottom-middle / bottom-right; Settings), that
//            grows into a one-line pill while it listens, thinks and talks, then folds back. The window is always
//            exactly the size of what it shows, anchored there, so it never blocks clicks on anything around it.
//  app:      the home base: notes, tasks, links, logins, Auto runs, inbox, settings.
//  tasks:    the task list, a full-height sidebar on the left of the screen you're on.
//  sketch:   a transparent pen layer over the whole screen.
//  pin:      a diagram pinned beside your work.
//  timer:    the tiny floating Pomodoro clock, top-left, when the student chose "keep it on screen".
//  copy:     Classmate Voice's Copy chip, bottom-middle for 5 s, when the words had no text field to land in.
//  quiz:     the quiz panel, top-left: one scrollable quiz Classmate built, answered right there.
//  ears:     never shown. Runs the on-device "Hey Classmate" recognizer. It's a separate page because the speech
//            engine (WebAssembly) needs eval, and the pages that show AI answers keep a strict no-eval policy.

import { BrowserWindow, screen } from 'electron';
import { join } from 'node:path';
import { awakeTop } from '../shared/pillMotion.ts';
import { fadeOnClose } from './fade.ts';

export type Surface = 'presence' | 'app' | 'tasks' | 'sketch' | 'pin' | 'ears' | 'timer' | 'quiz' | 'copy';
const wins = new Map<string, BrowserWindow>();
const preload = join(import.meta.dirname, '../preload/index.cjs');

function load(win: BrowserWindow, hash: string, page = 'index.html') {
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/${page}#${hash}`);
  else void win.loadFile(join(import.meta.dirname, '../renderer', page), { hash });
}

// acceptFirstMouse: the floating windows are shown without focus (showInactive) so they never steal your typing.
// Without it macOS spends the first click on an inactive window just focusing it: the Snap button, the mic and every
// other button in the pill looked dead on the first press. That was the "Snap doesn't snap" bug.
const base = { show: false, acceptFirstMouse: true, webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } };

// Windows that must float over EVERY app, including Safari or anything else in full screen. On macOS that's an
// NSPanel (`type: 'panel'`): it joins every Space and full-screen app without Classmate becoming the active app.
// We set "all workspaces" once at creation, skipping Electron's process-type flip: that flip hides the window and the
// Dock icon for a moment each time, and calling it on a timer (as we used to) made the pill blink out of existence.
const floating = process.platform === 'darwin' ? ({ type: 'panel' } as const) : {};
function float(win: BrowserWindow, level: 'screen-saver' | 'floating') {
  win.setAlwaysOnTop(true, level);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
}

export function presence(): BrowserWindow {
  const existing = wins.get('presence');
  if (existing && !existing.isDestroyed()) return existing;
  const win = new BrowserWindow({
    ...base,
    ...floating,
    width: 64,
    height: 64,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    fullscreenable: false,
    // macOS keeps ordinary windows out of the menu bar; the resting hub (top-center) lives in it.
    enableLargerThanScreen: true,
  });
  float(win, 'screen-saver');
  win.setContentProtection(true); // never in screenshots Classmate (or anyone) takes
  // The pill needs to know how far below the window's top edge it sits (pillMotion.ts awakeTop) before it first opens.
  win.webContents.on('did-finish-load', () => sendInset(win));
  load(win, 'presence');
  wins.set('presence', win);
  return win;
}

export function earsWindow(): BrowserWindow {
  const existing = wins.get('ears');
  if (existing && !existing.isDestroyed()) return existing;
  const win = new BrowserWindow({ ...base, width: 1, height: 1, frame: false, skipTaskbar: true, focusable: false, transparent: true });
  load(win, 'ears', 'ears.html');
  wins.set('ears', win);
  return win;
}

const MARGIN = 10;
/** Gap to the screen edges in the bottom-right corner. */
const CORNER = 6;
/** Which screen the hub lives on: the one you're working on when it's summoned. */
let presenceDisplay: Electron.Display | null = null;
export type Placement = 'top-center' | 'bottom-center' | 'bottom-right';
let placement: Placement = 'top-center';
export const setPlacement = (p: Placement) => {
  placement = p;
  const win = wins.get('presence');
  if (win && !win.isDestroyed()) {
    const [w, h] = win.getSize();
    sizePresence(w, h, true);
    sendInset(win);
  }
};

/** Where a w×h hub sits: centred just above the Dock / taskbar (like Wispr Flow), or tucked into the bottom-right
 *  corner. On a Mac the Dock is centred, so the corner beside it is free: bottom-right drops into the Dock's strip
 *  instead of floating above it (students said it "hovered"). Not on Windows/Linux, whose taskbars span the width. */
/** A Mac screen with a camera notch: its menu bar is ~37 pt tall (24 pt without one). Built-in screens only. */
const hasNotch = (d: Electron.Display) => process.platform === 'darwin' && d.internal === true && d.workArea.y - d.bounds.y >= 32;
/** Half the notch's width plus a gap, so the resting icon sits just right of the camera housing, not behind it. */
const NOTCH_HALF = 118;

function anchor(d: Electron.Display, w: number, h: number) {
  const a = d.workArea;
  if (placement === 'top-center') {
    // At rest the hub is small enough to sit in the menu bar strip, centred (beside the notch when there is one): it
    // never covers a browser's tabs. Awake it drops just below the menu bar and grows downward.
    const menu = a.y - d.bounds.y;
    const mid = a.x + a.width / 2;
    if (process.platform === 'darwin' && menu > 0 && h <= menu + 2) {
      const x = hasNotch(d) ? mid + NOTCH_HALF : mid - w / 2;
      return { x: Math.round(x), y: Math.round(d.bounds.y + Math.max(0, (menu - h) / 2)) };
    }
    // Awake: the window's top edge is the screen's (Mac) or the work area's, and the pill sits `inset` below it,
    // so it can slide out of the edge without the window ever moving (pillMotion.ts).
    return { x: Math.round(mid - w / 2), y: Math.round(awakeTop({ platform: process.platform, boundsY: d.bounds.y, workY: a.y }).windowY) };
  }
  if (placement === 'bottom-center') return { x: Math.round(a.x + (a.width - w) / 2), y: Math.round(a.y + a.height - h - MARGIN) };
  const x = a.x + a.width - w - CORNER;
  const dockStrip = d.bounds.y + d.bounds.height - (a.y + a.height); // 0 when the Dock is hidden or on a side
  const bottom = process.platform === 'darwin' && dockStrip > 0 && dockStrip <= 110 ? d.bounds.y + d.bounds.height - CORNER : a.y + a.height - CORNER;
  return { x: Math.round(x), y: Math.round(bottom - h) };
}

/** On the screen you're on, every OS (above the Dock / taskbar: workArea excludes them). */
export function placePresence() {
  const win = presence();
  presenceDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const [w, h] = win.getSize();
  const p = anchor(presenceDisplay, w, h);
  win.setPosition(p.x, p.y);
  sendInset(win);
}

/** Tells the pill how far below the window's top edge it sits when awake (the menu bar's height + a gap on a Mac). */
function sendInset(win: BrowserWindow) {
  if (win.isDestroyed()) return;
  const d = presenceDisplay ?? screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const top = placement === 'top-center' ? awakeTop({ platform: process.platform, boundsY: d.bounds.y, workY: d.workArea.y }).inset : 0;
  win.webContents.send('presence:inset', top);
}

/** Clicks on the strip above the awake pill go to the menu bar under it (Mac). `forward` keeps mouse moves coming,
 *  so the pill can take clicks back the moment the pointer leaves the strip. */
/** Auto is working (handsBusy): every window lets clicks through to the work. */
let handsOn = false;
/** The Stop strip has the clicks right now (presenceGrab). */
let grabbed = false;
export function presencePassThrough(on: boolean) {
  const win = wins.get('presence');
  if (!win || win.isDestroyed()) return;
  if (handsOn) {
    // While Auto works, only presenceGrab decides: clicks go through to the work unless the Stop strip has them.
    if (!grabbed) win.setIgnoreMouseEvents(true, { forward: true });
    return;
  }
  if (on) win.setIgnoreMouseEvents(true, { forward: true });
  else win.setIgnoreMouseEvents(false);
}

/** While Auto works, the hub lets every click through to the work (handsBusy). Resting the pointer on its Stop/Pause
 *  strip takes clicks back for the hub (on), and leaving gives them back (off). */
export function presenceGrab(on: boolean): boolean {
  const win = wins.get('presence');
  if (!win || win.isDestroyed() || !handsOn) return false;
  grabbed = on;
  if (on) win.setIgnoreMouseEvents(false);
  else win.setIgnoreMouseEvents(true, { forward: true });
  return on;
}

/** Resize to the content, keeping it anchored at the bottom. */
export function sizePresence(width: number, height: number, force = false) {
  const win = presence();
  const d = presenceDisplay ?? screen.getDisplayMatching(win.getBounds());
  const a = d.workArea;
  const w = Math.max(48, Math.min(a.width - 2 * MARGIN, Math.round(width)));
  const h = Math.max(48, Math.min(a.height - 2 * MARGIN, Math.round(height)));
  const next = { ...anchor(d, w, h), width: w, height: h };
  const b = win.getBounds();
  if (!force && b.x === next.x && b.y === next.y && b.width === w && b.height === h) return;
  // Some platforms ignore size changes on non-resizable windows, so allow it just for this call.
  win.setResizable(true);
  win.setBounds(next);
  win.setResizable(false);
}

export function appWindow(): BrowserWindow {
  const existing = wins.get('app');
  if (existing && !existing.isDestroyed()) return existing;
  const win = new BrowserWindow({
    ...base,
    webPreferences: { ...base.webPreferences, autoplayPolicy: 'no-user-gesture-required' }, // the first-run intro film has sound
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 600,
    title: 'Classmate',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: '#FAFAF8',
  });
  load(win, 'app');
  win.once('ready-to-show', () => win.show());
  fadeOnClose(win); // fades and sinks a little instead of vanishing (fade.ts)
  wins.set('app', win);
  return win;
}

/** The task list as a sidebar down the left edge of the screen you're on, over every app, full height so every
 *  task is visible. `focus: false` (added by voice) shows it without taking the keyboard from what you're doing. */
export function tasksWindow(opts: { focus?: boolean } = {}): BrowserWindow {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const width = 360;
  const bounds = { x: d.workArea.x + 12, y: d.workArea.y + 12, width, height: d.workArea.height - 24 };
  const reveal = (w: BrowserWindow) => (opts.focus === false ? w.showInactive() : (w.show(), w.focus()));
  const existing = wins.get('tasks');
  if (existing && !existing.isDestroyed()) {
    existing.setBounds(bounds);
    reveal(existing);
    return existing;
  }
  const win = new BrowserWindow({ ...base, ...floating, ...bounds, frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, fullscreenable: false });
  float(win, 'floating');
  win.setContentProtection(true);
  load(win, 'tasks');
  win.once('ready-to-show', () => reveal(win));
  win.on('blur', () => !win.isDestroyed() && win.webContents.send('tasks:blur'));
  wins.set('tasks', win);
  return win;
}

export function sketchWindow(): BrowserWindow {
  const existing = wins.get('sketch');
  if (existing && !existing.isDestroyed()) {
    existing.show();
    return existing;
  }
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const win = new BrowserWindow({ ...base, ...d.bounds, frame: false, transparent: true, resizable: false, movable: false, alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, hasShadow: false, enableLargerThanScreen: true });
  win.setAlwaysOnTop(true, 'screen-saver');
  load(win, 'sketch');
  win.once('ready-to-show', () => win.show());
  wins.set('sketch', win);
  return win;
}

/** The tiny Pomodoro clock that hovers in the top-left corner of the screen you're on. Clicks pass through it except on its own buttons. */
/** Classmate Voice's Copy chip: bottom-middle of the screen you're on, never focused (your typing stays where it was).
 *  Reused while open; the page closes it after 5 s (longer while the pointer is on it). */
export function copyChipWindow(): BrowserWindow {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const w = 460, h = 64;
  const at = { x: Math.round(d.workArea.x + (d.workArea.width - w) / 2), y: Math.round(d.workArea.y + d.workArea.height - h - 72) };
  const existing = wins.get('copy');
  if (existing && !existing.isDestroyed()) {
    existing.setPosition(at.x, at.y);
    existing.webContents.send('copy:text');
    existing.showInactive();
    return existing;
  }
  const win = new BrowserWindow({ ...base, ...floating, width: w, height: h, ...at, frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, hasShadow: false, focusable: false });
  float(win, 'screen-saver');
  win.setContentProtection(true); // what you said never shows up in a screenshot
  load(win, 'copy');
  win.once('ready-to-show', () => win.showInactive());
  win.on('closed', () => wins.delete('copy'));
  wins.set('copy', win);
  return win;
}

export function timerWindow(): BrowserWindow {
  const existing = wins.get('timer');
  if (existing && !existing.isDestroyed()) {
    if (!existing.isVisible()) existing.showInactive();
    return existing;
  }
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const win = new BrowserWindow({ ...base, ...floating, width: 132, height: 40, x: d.workArea.x + 12, y: d.workArea.y + 10, frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, hasShadow: false, focusable: false });
  float(win, 'screen-saver');
  win.setContentProtection(true);
  load(win, 'timer');
  win.once('ready-to-show', () => win.showInactive());
  wins.set('timer', win);
  return win;
}
export function closeTimerWindow() {
  const w = wins.get('timer');
  if (w && !w.isDestroyed()) w.close();
  wins.delete('timer');
}

/** Floating windows can lose "always on top" after a full-screen app, a Space switch or sleep. Put them back.
 *  Only the level: never setVisibleOnAllWorkspaces on a timer (see `float`). */
export function reassertFloating() {
  for (const name of ['presence', 'timer', 'quiz'] as const) {
    const w = wins.get(name);
    if (!w || w.isDestroyed() || !w.isVisible()) continue;
    if (!w.isAlwaysOnTop()) w.setAlwaysOnTop(true, name === 'quiz' ? 'floating' : 'screen-saver');
  }
}

/** The quiz panel, top-left of the screen you're on (under the Pomodoro clock if that's showing). It can be dragged
 *  by its header and resized; it stays over your other windows but below the pill. One quiz at a time. */
export function quizWindow(quizId: string): BrowserWindow {
  const existing = wins.get('quiz');
  if (existing && !existing.isDestroyed()) {
    load(existing, `quiz=${quizId}`);
    existing.show();
    return existing;
  }
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const timer = wins.get('timer');
  const top = timer && !timer.isDestroyed() && timer.isVisible() ? 56 : 12;
  const height = Math.min(720, d.workArea.height - top - 24);
  const win = new BrowserWindow({ ...base, ...floating, width: 420, height, minWidth: 340, minHeight: 320, x: d.workArea.x + 12, y: d.workArea.y + top, frame: false, transparent: true, resizable: true, alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, hasShadow: false });
  float(win, 'floating');
  load(win, `quiz=${quizId}`);
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => wins.delete('quiz'));
  wins.set('quiz', win);
  return win;
}
export function closeQuizWindow() {
  const w = wins.get('quiz');
  if (w && !w.isDestroyed()) w.close();
  wins.delete('quiz');
}

let pins = 0;
export function pinWindow(visualJson: string): BrowserWindow {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const win = new BrowserWindow({ ...base, width: 420, height: 380, x: d.workArea.x + d.workArea.width - 440 - (pins % 4) * 24, y: d.workArea.y + d.workArea.height - 400 - (pins % 4) * 24, frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, resizable: true });
  pins++;
  pinned.add(win);
  win.on('closed', () => pinned.delete(win));
  win.setAlwaysOnTop(true, 'floating');
  load(win, `pin=${encodeURIComponent(visualJson)}`);
  win.once('ready-to-show', () => win.show());
  return win;
}

export const surfaces = () => [...wins.values()].filter((w) => !w.isDestroyed());
export const broadcast = (channel: string, payload?: unknown) => {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
};
export const sendTo = (surface: Surface, channel: string, payload?: unknown) => {
  const w = wins.get(surface);
  if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
};

/**
 * While Classmate's hands are on the screen, its own floating windows must not catch the clicks. They are hidden from
 * screenshots (content protection), so the model can't see them, and a click aimed at the page underneath would land
 * on them. The hub hides; the tasks panel, sketch layer and pins let clicks pass straight through.
 */
export function handsBusy(on: boolean) {
  handsOn = on;
  grabbed = false;
  for (const [name, w] of wins) {
    if (w.isDestroyed()) continue;
    if (name === 'app') {
      // Started from the app window? Get it out of the way so it doesn't cover the work.
      if (on && w.isVisible() && !w.isMinimized()) w.minimize();
      continue;
    }
    // Everything stays visible (the hub shows what Auto is doing) but clicks pass straight through to the work.
    w.setIgnoreMouseEvents(on, on ? { forward: true } : undefined);
    if (name === 'presence') w.webContents.send('presence:hands', on);
  }
  for (const w of pinned) if (!w.isDestroyed()) w.setIgnoreMouseEvents(on, on ? { forward: true } : undefined);
}
const pinned = new Set<BrowserWindow>();
