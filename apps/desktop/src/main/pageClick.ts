// A press on the page that works on every site: AXPress through the page tree first (no pointer), and when the page
// won't take that (some sites only listen for real mouse clicks), a real pointer click on the same control's box,
// checked for landing. Lives apart from hands/page.ts because that file is run outside Electron by
// scripts/hands-smoke.mts, and this one needs the app's hands and screens.
import { frameCenter } from '../shared/pageRead.ts';
import { getHands } from './hands/index.ts';
import { pressOnPage, type Frame, type PressResult } from './hands/page.ts';
import { run, sleep } from './hands/run.ts';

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
