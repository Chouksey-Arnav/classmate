// Runs Classmate's real macOS hands (src/main/hands/mac.ts) outside Electron and checks the pointer actually moves.
// Used by .github/workflows/desktop-hands.yml on a macOS runner. Exit 1 on any failure, with the script's own error.
import { execFile, spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { FOCUS, macHands } from '../src/main/hands/mac.ts';
import { PAGE, PAGE_BROWSERS } from '../src/main/hands/page.ts';
import { cleanSnapshot, findControl } from '../src/shared/pageRead.ts';

const h = macHands();
const fail = (m: string) => { console.error(`FAIL ${m}`); process.exitCode = 1; };
const step = async (name: string, fn: () => Promise<unknown>) => {
  try { const r = await fn(); console.log(`ok   ${name}${r === undefined ? '' : ` → ${JSON.stringify(r)}`}`); return r; }
  catch (e) { fail(`${name}: ${(e as Error).message}`); return null; }
};
const before = (await step('cursor', () => h.cursor())) as { x: number; y: number } | null;
await step('move', () => h.move({ x: 321, y: 234 }));
const after = (await step('cursor after move', () => h.cursor())) as { x: number; y: number } | null;
if (after && (Math.abs(after.x - 321) > 2 || Math.abs(after.y - 234) > 2)) fail(`pointer did not move: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
await step('click', () => h.click('left', 1, { x: 400, y: 300 }));
const afterClick = (await step('cursor after click', () => h.cursor())) as { x: number; y: number } | null;
if (afterClick && (Math.abs(afterClick.x - 400) > 2 || Math.abs(afterClick.y - 300) > 2)) fail(`click did not move the pointer: ${JSON.stringify(afterClick)}`);
// scroll() itself throws if the deltas written into the event aren't the ones asked for (the variadic-call bug).
await step('scroll down', () => h.scroll('down', 2, { x: 400, y: 300 }));
await step('scroll up', () => h.scroll('up', 5));
await step('scroll right', () => h.scroll('right', 1, { x: 400, y: 300 }));
await step('drag', () => h.drag({ x: 300, y: 300 }, { x: 360, y: 320 }));
await step('front app', () => h.frontApp());
await step('key', () => h.key({ mods: [], key: 'escape' } as never));
await step('type', () => h.type('hi'));
// The Copy chip's focus check (shared/typingFocus.ts). focusProbe() hides errors (null = "don't know"), so run the
// script itself too: a compile error must fail here. Without Accessibility (CI) macOS refuses at run time, which is fine.
await step('focus probe', () => h.focusProbe());
await step('focus script compiles', () => new Promise<string>((resolve, reject) => {
  execFile('osascript', ['-l', 'JavaScript', '-e', FOCUS], { timeout: 5000 }, (err, out, errOut) => {
    const said = `${errOut}`;
    if (/syntax error|-2741|-2740|SyntaxError|ReferenceError|TypeError/i.test(said)) reject(new Error(said.trim()));
    else resolve(err ? `refused at run time (expected without Accessibility): ${said.trim().slice(0, 80)}` : out.trim().slice(0, 80));
  });
}));

// ---- Auto's page hands (src/main/hands/page.ts): read a real page in a real browser and press a link, no pointer. ----
// A script error (a missing bridge, a typo) fails here. If macOS refuses Accessibility on this runner, the page steps
// are reported as skipped, not failed, because the app has the permission on a student's Mac.
const page = (cmd: object) => new Promise<Record<string, unknown>>((resolve, reject) => {
  console.log(`  … page ${JSON.stringify(cmd)}`);
  execFile('osascript', ['-l', 'JavaScript', '-e', PAGE, JSON.stringify({ browsers: PAGE_BROWSERS, ...cmd })], { timeout: 20_000, killSignal: 'SIGKILL' }, (err, out, errOut) => {
    const said = `${errOut}`;
    if (/syntax error|-2741|-2740|SyntaxError|ReferenceError|TypeError|Error:/i.test(said)) return reject(new Error(said.trim()));
    if (err) return reject(new Error(said.trim() || err.message));
    try { resolve(JSON.parse(String(out))); } catch { reject(new Error(`not JSON: ${String(out).slice(0, 200)}`)); }
  });
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const probe = (await step('page script runs (probe)', () => page({ op: 'probe' }))) as { trusted?: boolean } | null;
const html = (title: string, body: string) => `<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`;
writeFileSync('/tmp/cm-second.html', html('Second page', '<h1>Second page</h1><p>Mitosis is how one cell divides into two identical cells.</p>'));
writeFileSync('/tmp/cm-first.html', html('First page', '<h1>Unit 3</h1><p>Cells are the basic unit of life.</p><p><a href="cm-second.html">Go to the second page</a></p><button>Submit assignment</button>'));
for (const [browser, bundle] of [['Safari', '/Applications/Safari.app'], ['Google Chrome', '/Applications/Google Chrome.app']] as const) {
  if (!existsSync(bundle)) { console.log(`skip ${browser}: not installed`); continue; }
  if (!probe?.trusted) { console.log(`skip ${browser} page read: no Accessibility for this runner (expected on CI)`); continue; }
  console.log(`  … opening ${browser}`);
  if (browser === 'Google Chrome') {
    // A fresh profile and no first-run screens: `open -a` on a new CI runner left Chrome running with no window.
    spawn(`${bundle}/Contents/MacOS/Google Chrome`, ['--no-first-run', '--no-default-browser-check', '--user-data-dir=/tmp/cm-chrome', 'file:///tmp/cm-first.html'], { detached: true, stdio: 'ignore' }).unref();
  } else await new Promise((r) => execFile('open', ['-a', browser, 'file:///tmp/cm-first.html'], { timeout: 15_000 }, () => r(null)));
  await sleep(browser === 'Google Chrome' ? 8000 : 4000);
  const t0 = Date.now();
  const first = (await step(`${browser}: read the page`, async () => {
    let r = await page({ op: 'read', browser });
    // A browser that has just opened can take a moment to build its tree.
    // Safari can answer ok with an empty page while it's still loading the file: wait for a title too.
    for (let i = 0; i < 5 && (r.ok !== true || !r.title); i++) (await sleep(1500), (r = await page({ op: 'read', browser })));
    if (r.ok !== true) throw new Error(`read said ${JSON.stringify(r).slice(0, 200)}`);
    return { ms: r.ms, title: r.title, controls: (r.controls as unknown[]).length, text: (r.text as unknown[]).length };
  })) as { title?: string } | null;
  const again = await page({ op: 'read', browser }).catch((e) => ({ ok: false, error: String(e) }));
  if (again.ok !== true) console.log(`  read answer: ${JSON.stringify(again).slice(0, 300)}`);
  const snap = cleanSnapshot(again);
  if (first && !/First page/.test(String(first.title))) fail(`${browser}: wrong title ${first.title}`);
  if (!snap) {
    // Does the browser have a window on screen at all? (On CI Chrome sometimes starts with none.) Ask the window server.
    const wins = await new Promise<string>((r) => execFile('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('CoreGraphics'); ObjC.import('Foundation');
      function run() { var l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, 0))) || [];
      return JSON.stringify(l.filter(function (w) { return w.kCGWindowLayer === 0; }).map(function (w) { return [w.kCGWindowOwnerName, w.kCGWindowOwnerPID, w.kCGWindowName || '', w.kCGWindowLayer, Math.round((w.kCGWindowBounds || {}).Width || 0)]; })); }`], { timeout: 10_000 }, (e, o, eo) => r(String(o || eo || e).trim().slice(0, 300))));
    console.log(`  ${browser} windows on screen: ${wins}`);
  }
  if (snap && !snap.text.some((t) => /basic unit of life/.test(t))) fail(`${browser}: the page text wasn't read: ${String(JSON.stringify(snap.text)).slice(0, 200)}`);
  const link = snap ? findControl(snap, 'second page') : null;
  if (!link || !('control' in link)) { fail(`${browser}: the link wasn't found: ${String(JSON.stringify(snap?.controls)).slice(0, 300)}`); continue; }
  await step(`${browser}: press the link (no pointer)`, async () => {
    const r = await page({ op: 'press', browser, n: link.control.n, expect: link.control.label });
    if (r.ok !== true) throw new Error(JSON.stringify(r));
    return r.ms;
  });
  await sleep(1500);
  await step(`${browser}: the next page opened`, async () => {
    const r = cleanSnapshot(await page({ op: 'read', browser }));
    if (!r || !/Second page/.test(r.title)) throw new Error(`still on ${r?.title}`);
    return { title: r.title, ms: r.ms };
  });
  console.log(`time  ${browser}: read + press + read the next page in ${Date.now() - t0 - 1500} ms (not counting the 1.5 s wait)`);
}

console.log(process.exitCode ? 'hands smoke: FAILED' : 'hands smoke: all ok');
