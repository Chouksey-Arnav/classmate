// End-to-end check of Classmate's hands on a real Mac, run inside the installed app (CLASSMATE_HANDS_SELFTEST=<file>).
// .github/workflows/desktop-hands-e2e.yml installs the built Classmate.app, starts a small local web server with a
// test page (scripts/hands-e2e/server.py), launches the app with `open` the way a student does, and checks what the
// page itself saw. So this goes through exactly what a student's copy does: the app's own process and signature,
// macOS's Accessibility check for that app, the osascript helpers it starts, and a real browser page.
//
// It does each thing two ways where the app has two: through the page tree (AXPress, focus) and with real pointer and
// key events at the control's place on screen. Nothing here is reachable from the UI; with the variable unset it never
// runs. The results go to the file, one entry per step, with the error if a step threw.
import { app, clipboard, systemPreferences } from 'electron';
import { writeFileSync } from 'node:fs';
import { getHands } from './hands/index.ts';
import { pressOnPage, readBrowserPage } from './hands/page.ts';
import { clickFrame } from './pageClick.ts';
import { checkHands } from './handsCheck.ts';
import { openPage } from './launcher.ts';
import { frameCenter } from '../shared/pageRead.ts';
import { parseCombo } from '../shared/keys.ts';

type Box = { x: number; y: number; w: number; h: number };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function handsSelftest(outFile: string, base: string, browsers: string[]): Promise<void> {
  const out: Record<string, unknown> = { version: app.getVersion(), startedAt: new Date().toISOString() };
  const steps: Record<string, unknown>[] = [];
  const save = () => writeFileSync(outFile, JSON.stringify({ ...out, steps }, null, 2));
  const step = async (name: string, fn: () => Promise<unknown>) => {
    const t0 = Date.now();
    try {
      const r = await fn();
      steps.push({ name, ok: true, ms: Date.now() - t0, result: r ?? null });
    } catch (e) {
      steps.push({ name, ok: false, ms: Date.now() - t0, error: String((e as Error).message || e).slice(0, 400) });
    }
    save();
  };
  const hands = getHands();
  out.trusted = systemPreferences.isTrustedAccessibilityClient(false);
  out.check = await checkHands();
  save();

  for (const browser of browsers) {
    const b = browser === 'Safari' ? 'safari' : 'chrome';
    const url = `${base}/?b=${b}`;
    await step(`${b}: open the page`, async () => ({ said: (await openPage({ url, browser, label: 'the test page' })) || 'opened' }));
    // The page posts where its parts are on screen (from inside the page, so this works with no permission at all).
    let layout: Record<string, Box> | null = null;
    for (let i = 0; i < 40 && !layout; i++) {
      await sleep(500);
      layout = await fetch(`${base}/layout?b=${b}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
    if (!layout) {
      steps.push({ name: `${b}: page layout`, ok: false, error: 'the page never reported where its parts are' });
      save();
      continue;
    }
    await sleep(600);
    // The page tree: read with on-screen boxes (the app's own path for clicks).
    let tree: Awaited<ReturnType<typeof readBrowserPage>> | null = null;
    await step(`${b}: read the page tree`, async () => {
      tree = await readBrowserPage(browser, true);
      if ('error' in tree) throw new Error(tree.error);
      return { controls: tree.page.controls.map((c) => ({ n: c.n, role: c.role, label: c.label.slice(0, 40), frame: c.frame ?? null })), ms: tree.page.ms };
    });
    const controls = tree && 'page' in tree ? (tree as { page: { controls: { n: number; label: string; role: string; frame?: [number, number, number, number] }[] } }).page.controls : [];
    const fromTree = (label: string) => controls.find((c) => c.label.toLowerCase().includes(label));
    const at = (id: string, label: string) => {
      const c = fromTree(label);
      if (c?.frame) return { ...frameCenter(c.frame), from: 'page tree' };
      const r = layout![id];
      return { x: Math.round(r.x + r.w / 2), y: Math.round(r.y + Math.min(r.h, 40) / 2), from: 'page layout' };
    };

    // 1. A real pointer click on a button.
    await step(`${b}: pointer click`, async () => {
      const p = at('button', 'count my clicks');
      await run(`open`, ['-a', browser]);
      await sleep(300);
      const before = await hands.cursor();
      await hands.click('left', 1, p);
      await sleep(250);
      return { at: p, before, after: await hands.cursor() };
    });
    // 2. Click into a text field, then type (real key events).
    await step(`${b}: click a field and type`, async () => {
      const p = at('field', 'your answer');
      await hands.click('left', 1, p);
      await sleep(250);
      // Typing pastes: the student's own clipboard must come back exactly as it was.
      await clipboard.writeText('the student’s clipboard 42');
      await hands.type('Hello from Classmate 123');
      await sleep(250);
      const after = await clipboard.readText();
      if (after !== 'the student’s clipboard 42') throw new Error(`the clipboard wasn't put back: "${after.slice(0, 60)}"`);
      return { at: p, clipboardRestored: true };
    });
    // 3. A shortcut: select all in the field, then type over it.
    await step(`${b}: keyboard shortcut`, async () => {
      await hands.key(parseCombo('cmd+a'));
      await sleep(100);
      await hands.type('replaced');
      await sleep(250);
      return null;
    });
    // 4. Drag a box 180 points right.
    await step(`${b}: drag`, async () => {
      const r = layout!.drag;
      const from = { x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2) };
      await hands.drag(from, { x: from.x + 180, y: from.y + 20 });
      await sleep(300);
      return { from };
    });
    // 5. Scroll the page down with the wheel.
    await step(`${b}: scroll`, async () => {
      const r = layout!.field;
      await hands.scroll('down', 5, { x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h + 60) });
      await sleep(500);
      return null;
    });
    // 5b. A plain key after the shortcuts above: it must arrive with no Command held (a latched modifier turns typing into
    // shortcuts and clicks into Command-clicks).
    await step(`${b}: plain key after shortcuts`, async () => {
      await hands.key(parseCombo('Tab'));
      await sleep(250);
      return null;
    });
    // 6. Press a link through the page tree (no pointer). Last: it leaves the page.
    await step(`${b}: press a link (page tree)`, async () => {
      const fresh = await readBrowserPage(browser, true);
      if ('error' in fresh) throw new Error(fresh.error);
      const link = fresh.page.controls.find((c) => c.role === 'link' && /next page/i.test(c.label));
      if (!link) throw new Error(`no "Next page" link in ${fresh.page.controls.length} controls`);
      const r = await pressOnPage(link.n, link.label, browser);
      if (!r.ok) throw new Error(r.error);
      return { n: link.n };
    });
    await sleep(800);
    // 7. Back, then the same link with a real pointer click at its box from the page tree.
    await step(`${b}: click a link (pointer at its box)`, async () => {
      await hands.key(parseCombo('cmd+['));
      await sleep(1500);
      const fresh = await readBrowserPage(browser, true);
      if ('error' in fresh) throw new Error(fresh.error);
      const link = fresh.page.controls.find((c) => c.role === 'link' && /next page/i.test(c.label));
      if (!link?.frame) throw new Error('no box for the link');
      const r = await clickFrame(browser, link.frame);
      if (!r.ok) throw new Error(`${r.error}${'detail' in r && r.detail ? `: ${r.detail}` : ''}`);
      return { frame: link.frame };
    });
    await sleep(800);
  }
  out.finishedAt = new Date().toISOString();
  save();
}

function run(cmd: string, args: string[]): Promise<void> {
  return import('./hands/run.ts').then((m) => m.run(cmd, args, 8000)).then(() => undefined);
}
