// The way Classmate's windows leave: closing the app window, or quitting, fades it out while it sinks a few
// points, instead of vanishing in one frame. Native opacity (macOS + Windows), so it works on an opaque window
// without redrawing the page. Easing + timings: shared/windowFade.ts (pure, tested).
import { app, type BrowserWindow } from 'electron';
import { fadeFrame, FADE_FPS } from '../shared/windowFade.ts';

let quitting = false;
/** True once a quit has started: windows close straight away then (a held-back close would cancel the quit). */
export const isQuitting = () => quitting;

/** Fades `win` out over `ms` and sinks it `drop` points. Resolves when done (at once if it can't animate). */
export function fadeOut(win: BrowserWindow, ms: number, drop = 8): Promise<void> {
  if (win.isDestroyed() || !win.isVisible() || win.isMinimized() || win.isFullScreen() || process.platform === 'linux') return Promise.resolve();
  const [x, y] = win.getPosition();
  const start = Date.now();
  return new Promise((done) => {
    const step = () => {
      if (win.isDestroyed()) return done();
      const f = fadeFrame((Date.now() - start) / ms, drop);
      win.setOpacity(f.opacity);
      if (drop) win.setPosition(x, Math.round(y + f.dy));
      if (f.end) return done();
      setTimeout(step, 1000 / FADE_FPS);
    };
    step();
  });
}

/** A window that fades out when it's closed (the close button, Cmd+W / Alt+F4), then is destroyed. */
export function fadeOnClose(win: BrowserWindow, ms = 190) {
  let fading = false;
  win.on('close', (e) => {
    if (fading || quitting || win.isFullScreen()) return;
    e.preventDefault();
    fading = true;
    void fadeOut(win, ms).then(() => !win.isDestroyed() && win.destroy());
  });
}

/** Quitting (menu, tray, Cmd+Q): every window on screen fades together, then the quit goes on. */
export function fadeOnQuit(visible: () => BrowserWindow[], ms = 170) {
  app.on('before-quit', (e) => {
    if (quitting) return;
    quitting = true;
    const wins = visible().filter((w) => !w.isDestroyed() && w.isVisible());
    if (!wins.length || process.platform === 'linux') return;
    e.preventDefault();
    // Never let a stuck animation hold the quit: go on after ms + a margin whatever happens.
    const cap = new Promise((r) => setTimeout(r, ms + 150));
    void Promise.race([Promise.all(wins.map((w) => fadeOut(w, ms, 0))), cap]).then(() => app.quit());
  });
}
