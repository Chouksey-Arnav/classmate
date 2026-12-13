// Classmate's windows. One renderer bundle; the hash picks the surface.
//  presence: the "Hey Classmate" hub. A small icon in the bottom-right corner that grows into a one-line pill while
//            it listens, thinks and talks, then folds back. The window is always exactly the size of what it shows,
//            anchored to the corner, so it never blocks clicks on anything around it.
//  app:      the home base: notes, tasks, links, logins, Auto runs, inbox, settings.
//  tasks:    the minimalist task list, top-right of the screen you're on.
//  sketch:   a transparent pen layer over the whole screen.
//  pin:      a diagram pinned beside your work.
//  ears:     never shown. Runs the on-device "Hey Classmate" recognizer. It's a separate page because the speech
//            engine (WebAssembly) needs eval, and the pages that show AI answers keep a strict no-eval policy.

import { BrowserWindow, screen } from 'electron';
import { join } from 'node:path';

export type Surface = 'presence' | 'app' | 'tasks' | 'sketch' | 'pin' | 'ears';
const wins = new Map<string, BrowserWindow>();
const preload = join(import.meta.dirname, '../preload/index.cjs');

function load(win: BrowserWindow, hash: string, page = 'index.html') {
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/${page}#${hash}`);
  else void win.loadFile(join(import.meta.dirname, '../renderer', page), { hash });
}

const base = { show: false, webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } };

export function presence(): BrowserWindow {
  const existing = wins.get('presence');
  if (existing && !existing.isDestroyed()) return existing;
  const win = new BrowserWindow({
    ...base,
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
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setContentProtection(true); // never in screenshots Classmate (or anyone) takes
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

const MARGIN = 14;
/** Which screen the hub lives on: the one you're working on when it's summoned. */
let presenceDisplay: Electron.Display | null = null;

/** Bottom-right of the screen you're on, on every OS (above the Dock / taskbar: workArea excludes them). */
export function placePresence() {
  const win = presence();
  presenceDisplay = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const [w, h] = win.getSize();
  const a = presenceDisplay.workArea;
  win.setPosition(Math.round(a.x + a.width - w - MARGIN), Math.round(a.y + a.height - h - MARGIN));
}

/** Resize to the content, keeping the bottom-right corner pinned. */
export function sizePresence(width: number, height: number) {
  const win = presence();
  const a = (presenceDisplay ?? screen.getDisplayMatching(win.getBounds())).workArea;
  const w = Math.max(48, Math.min(a.width - 2 * MARGIN, Math.round(width)));
  const h = Math.max(48, Math.min(a.height - 2 * MARGIN, Math.round(height)));
  const next = { x: Math.round(a.x + a.width - w - MARGIN), y: Math.round(a.y + a.height - h - MARGIN), width: w, height: h };
  const b = win.getBounds();
  if (b.x === next.x && b.y === next.y && b.width === w && b.height === h) return;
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
  wins.set('app', win);
  return win;
}

export function tasksWindow(): BrowserWindow {
  const existing = wins.get('tasks');
  if (existing && !existing.isDestroyed()) return existing;
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const width = 340;
  const height = 520;
  const win = new BrowserWindow({ ...base, width, height, x: d.workArea.x + d.workArea.width - width - 14, y: d.workArea.y + 14, frame: false, transparent: true, resizable: false, alwaysOnTop: true, skipTaskbar: true, fullscreenable: false });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setContentProtection(true);
  load(win, 'tasks');
  win.once('ready-to-show', () => win.show());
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
