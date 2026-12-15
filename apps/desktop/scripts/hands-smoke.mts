// Runs Classmate's real macOS hands (src/main/hands/mac.ts) outside Electron and checks the pointer actually moves.
// Used by .github/workflows/desktop-hands.yml on a macOS runner. Exit 1 on any failure, with the script's own error.
import { execFile } from 'node:child_process';
import { FOCUS, macHands } from '../src/main/hands/mac.ts';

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
await step('scroll', () => h.scroll('down', 2, { x: 400, y: 300 }));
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
console.log(process.exitCode ? 'hands smoke: FAILED' : 'hands smoke: all ok');
