// Which way of typing text with posted key events actually reaches a web page? Runs from the runner's terminal
// (which macOS trusts on GitHub's Macs) against the test page, tries each way on the same text, and prints what the
// page's text box received for each. Used to pick the typing method in src/main/hands/mac.ts.
//   node --experimental-strip-types scripts/hands-e2e/type-variants.mts <events.jsonl>
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { macHands } from '../../src/main/hands/mac.ts';

const events = process.argv[2] ?? '/tmp/events.jsonl';
const TEXT = 'Hi héllo 123 ✓ — Classmate';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jxa = (src: string, arg: string) => new Promise<string>((resolve) => execFile('osascript', ['-l', 'JavaScript', '-e', src, arg], { timeout: 15_000 }, (e, o, eo) => resolve(`${o}${eo}${e ? ` (${e.message.split('\n')[0]})` : ''}`.trim())));

const HEAD = `ObjC.import('AppKit'); ObjC.import('CoreGraphics');`;
const CHUNKS = `function chunks(t) { var r = []; for (var i = 0; i < t.length; i += 16) r.push(t.slice(i, i + 16)); return r; }`;
const VARIANTS: Record<string, string> = {
  // What the app shipped with: a JS string where CoreGraphics wants a UniChar buffer.
  current: `${HEAD} ${CHUNKS} function run(a) { var src = $.CGEventSourceCreate($.kCGEventSourceStateHIDSystemState);
    chunks(a[0]).forEach(function (c) { var d = $.CGEventCreateKeyboardEvent(src, 0, true), u = $.CGEventCreateKeyboardEvent(src, 0, false);
      $.CGEventKeyboardSetUnicodeString(d, c.length, c); $.CGEventKeyboardSetUnicodeString(u, c.length, c);
      $.CGEventPost($.kCGHIDEventTap, d); $.CGEventPost($.kCGHIDEventTap, u); delay(0.01); }); return 'done'; }`,
  // An NSEvent made with the characters (plain ObjC strings, which JXA passes fine), posted as its CGEvent.
  nsevent: `${HEAD} ${CHUNKS} function run(a) {
    chunks(a[0]).forEach(function (c) {
      var d = $.NSEvent.keyEventWithTypeLocationModifierFlagsTimestampWindowNumberContextCharactersCharactersIgnoringModifiersIsARepeatKeyCode($.NSEventTypeKeyDown, $.NSMakePoint(0, 0), 0, 0, 0, $(), $(c), $(c), false, 0);
      var u = $.NSEvent.keyEventWithTypeLocationModifierFlagsTimestampWindowNumberContextCharactersCharactersIgnoringModifiersIsARepeatKeyCode($.NSEventTypeKeyUp, $.NSMakePoint(0, 0), 0, 0, 0, $(), $(c), $(c), false, 0);
      $.CGEventPost($.kCGHIDEventTap, d.CGEvent); $.CGEventPost($.kCGHIDEventTap, u.CGEvent); delay(0.01); }); return 'done'; }`,
  // The UTF-16 bytes of an NSString handed over as a pointer.
  utf16: `${HEAD} ${CHUNKS} ObjC.bindFunction('CGEventKeyboardSetUnicodeString', ['void', ['void *', 'unsigned long', 'void *']]);
    function run(a) { var src = $.CGEventSourceCreate($.kCGEventSourceStateHIDSystemState);
    chunks(a[0]).forEach(function (c) { var s = $(c); var p = s.cStringUsingEncoding($.NSUTF16LittleEndianStringEncoding);
      var d = $.CGEventCreateKeyboardEvent(src, 0, true), u = $.CGEventCreateKeyboardEvent(src, 0, false);
      $.CGEventSetFlags(d, 0); $.CGEventSetFlags(u, 0);
      $.CGEventKeyboardSetUnicodeString(d, s.length, p); $.CGEventKeyboardSetUnicodeString(u, s.length, p);
      $.CGEventPost($.kCGHIDEventTap, d); $.CGEventPost($.kCGHIDEventTap, u); delay(0.01); }); return 'done'; }`,
  // One character at a time through a typed one-element buffer.
  ref: `${HEAD} ObjC.bindFunction('CGEventKeyboardSetUnicodeString', ['void', ['void *', 'unsigned long', 'unsigned short *']]);
    function run(a) { var t = a[0]; var src = $.CGEventSourceCreate($.kCGEventSourceStateHIDSystemState);
    for (var i = 0; i < t.length; i++) { var b = Ref(); b[0] = t.charCodeAt(i);
      var d = $.CGEventCreateKeyboardEvent(src, 0, true), u = $.CGEventCreateKeyboardEvent(src, 0, false);
      $.CGEventSetFlags(d, 0); $.CGEventSetFlags(u, 0);
      $.CGEventKeyboardSetUnicodeString(d, 1, b); $.CGEventKeyboardSetUnicodeString(u, 1, b);
      $.CGEventPost($.kCGHIDEventTap, d); $.CGEventPost($.kCGHIDEventTap, u); delay(0.004); } return 'done'; }`,
};

const h = macHands();
const read = () => { try { return readFileSync(events, 'utf8'); } catch { return ''; } };
const layoutOf = (b: string) => read().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.type === 'layout' && e.b === b).at(-1);
const lastInput = (b: string, since: number) => read().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.b === b && e.type === 'input' && e.t >= since).at(-1)?.value ?? '';

for (const [browser, b] of [['Safari', 'vsafari'], ['Google Chrome', 'vchrome']] as const) {
  await new Promise((r) => execFile('open', ['-a', browser, `http://127.0.0.1:8765/?b=${b}`], () => r(null)));
  let l = null;
  for (let i = 0; i < 30 && !l; i++) (await sleep(500), (l = layoutOf(b)));
  if (!l) { console.log(`variant ${browser}: the page never loaded`); continue; }
  const field = { x: l.field.x + 40, y: l.field.y + Math.round(l.field.h / 2) };
  for (const [name, src] of Object.entries(VARIANTS)) {
    await h.click('left', 1, field);
    await sleep(200);
    await h.key({ mods: ['super'], key: 'a' } as never);
    await h.key({ mods: [], key: 'backspace' } as never);
    await sleep(300);
    const t0 = Date.now() / 1000;
    const said = await jxa(src, TEXT);
    await sleep(900);
    const got = lastInput(b, t0);
    console.log(`variant ${browser} ${name.padEnd(8)} ${got === TEXT ? 'WORKS' : 'wrong'}  typed "${got}"  (${said.slice(0, 120)})`);
  }
}
