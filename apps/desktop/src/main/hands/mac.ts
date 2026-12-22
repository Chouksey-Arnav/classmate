// macOS hands. Pointer and keyboard events go through CoreGraphics (JXA: CGEvent, Unicode typing in chunks), the
// front app through NSWorkspace. Needs Accessibility (System Settings → Privacy & Security → Accessibility) for
// Classmate, and Automation only for reading the browser tab's URL. Coordinates are in points (Electron's DIP on macOS).
//
// Never used by the Mac App Store copy: hands/index.ts gives it hands/store.ts (no hands, no osascript). The gates
// below (browserTab, focusProbe, ~/Applications) stay as a second lock.
import { existsSync } from 'node:fs';
import { forMac } from '../../shared/keys.ts';
import type { Combo } from '../../shared/keys.ts';
import { run, sleep } from './run.ts';
import type { Hands } from './types.ts';
import { can, isMas } from '../distribution.ts';

// One JXA program; the command comes in as JSON in argv[0].
export const POINTER = `
ObjC.import('CoreGraphics');
function run(argv) {
  var c = JSON.parse(argv[0]);
  function ev(type, x, y, btn) { return $.CGEventCreateMouseEvent($(), type, $.CGPointMake(x, y), btn); }
  function post(e) { $.CGEventPost($.kCGHIDEventTap, e); }
  var here = $.CGEventGetLocation($.CGEventCreate($()));
  var x = c.x === undefined ? here.x : c.x, y = c.y === undefined ? here.y : c.y;
  var B = { left: [$.kCGEventLeftMouseDown, $.kCGEventLeftMouseUp, $.kCGMouseButtonLeft],
            right: [$.kCGEventRightMouseDown, $.kCGEventRightMouseUp, $.kCGMouseButtonRight],
            middle: [$.kCGEventOtherMouseDown, $.kCGEventOtherMouseUp, $.kCGMouseButtonCenter] };
  if (c.op === 'cursor') return JSON.stringify({ x: here.x, y: here.y });
  if (c.op === 'move') { post(ev($.kCGEventMouseMoved, x, y, $.kCGMouseButtonLeft)); return 'ok'; }
  if (c.op === 'click') {
    var b = B[c.button || 'left'];
    post(ev($.kCGEventMouseMoved, x, y, b[2]));
    for (var i = 1; i <= (c.count || 1); i++) {
      var d = ev(b[0], x, y, b[2]); $.CGEventSetIntegerValueField(d, $.kCGMouseEventClickState, i); if (c.flags) $.CGEventSetFlags(d, c.flags); post(d);
      var u = ev(b[1], x, y, b[2]); $.CGEventSetIntegerValueField(u, $.kCGMouseEventClickState, i); if (c.flags) $.CGEventSetFlags(u, c.flags); post(u);
      delay(0.04);
    }
    return 'ok';
  }
  if (c.op === 'down') { post(ev($.kCGEventLeftMouseDown, x, y, $.kCGMouseButtonLeft)); return 'ok'; }
  if (c.op === 'up') { post(ev($.kCGEventLeftMouseUp, x, y, $.kCGMouseButtonLeft)); return 'ok'; }
  if (c.op === 'drag') {
    post(ev($.kCGEventMouseMoved, c.x1, c.y1, $.kCGMouseButtonLeft));
    post(ev($.kCGEventLeftMouseDown, c.x1, c.y1, $.kCGMouseButtonLeft)); delay(0.05);
    for (var s = 1; s <= 12; s++) { post(ev($.kCGEventLeftMouseDragged, c.x1 + (c.x2 - c.x1) * s / 12, c.y1 + (c.y2 - c.y1) * s / 12, $.kCGMouseButtonLeft)); delay(0.01); }
    post(ev($.kCGEventLeftMouseUp, c.x2, c.y2, $.kCGMouseButtonLeft)); return 'ok';
  }
  if (c.op === 'scroll') {
    if (c.x !== undefined) post(ev($.kCGEventMouseMoved, x, y, $.kCGMouseButtonLeft));
    // CGEventCreateScrollWheelEvent is variadic (the wheel deltas come after "..."), and the JXA bridge doesn't pass
    // variadic arguments reliably: the deltas can arrive as 0 and nothing scrolls. So the deltas are written into the
    // event's fields directly (11/12 = DeltaAxis1/2, 96/97 = PointDeltaAxis1/2, 93/94 = FixedPtDeltaAxis1/2 in 16.16)
    // and read back, so scripts/hands-smoke.mts can check what was really posted.
    var dy = Math.round(c.dy || 0), dx = Math.round(c.dx || 0);
    var e = $.CGEventCreateScrollWheelEvent($(), $.kCGScrollEventUnitLine, 2, dy, dx);
    if (c.x !== undefined) $.CGEventSetLocation(e, $.CGPointMake(x, y));
    $.CGEventSetIntegerValueField(e, 11, dy); $.CGEventSetIntegerValueField(e, 12, dx);
    $.CGEventSetIntegerValueField(e, 93, dy * 65536); $.CGEventSetIntegerValueField(e, 94, dx * 65536);
    $.CGEventSetIntegerValueField(e, 96, dy * 10); $.CGEventSetIntegerValueField(e, 97, dx * 10);
    post(e);
    return JSON.stringify({ dy: Number($.CGEventGetIntegerValueField(e, 11)), dx: Number($.CGEventGetIntegerValueField(e, 12)) });
  }
  return 'unknown';
}`;

// Keyboard through CoreGraphics too: Unicode text events (any character, emoji, accents) and virtual key codes for
// shortcuts. This needs only Accessibility, not the separate "control System Events" Automation prompt, and types
// a whole paragraph in one osascript launch instead of one per 200 characters.
export const KEYBOARD = `
ObjC.import('CoreGraphics'); ObjC.import('AppKit');
function run(argv) {
  var c = JSON.parse(argv[0]);
  // A private event source: Classmate's key presses never change the keyboard state macOS keeps for the student's
  // own keys. With the shared (HID system) source, a shortcut's Command flag stayed latched after it was pressed:
  // the next typed letters arrived as Command shortcuts in Chrome, a click became Command-click (a link opening in a
  // background tab instead of the page), and Classmate Voice's Shift double tap stopped being seen. Found on a real
  // Mac by .github/workflows/desktop-hands-e2e.yml and the taps smoke test.
  var src = $.CGEventSourceCreate($.kCGEventSourceStatePrivate === undefined ? -1 : $.kCGEventSourceStatePrivate);
  // A shortcut is pressed like a person does it: modifier keys down, the key, modifier keys up.
  var MODS = [[0x100000, 55], [0x20000, 56], [0x80000, 58], [0x40000, 59]]; // Command, Shift, Option, Control
  function post(code, down, flags) { var e = $.CGEventCreateKeyboardEvent(src, code, down); $.CGEventSetFlags(e, flags); $.CGEventPost($.kCGHIDEventTap, e); }
  function tap(code, flags) {
    flags = flags || 0;
    var held = 0, m;
    for (m = 0; m < MODS.length; m++) if (flags & MODS[m][0]) { held |= MODS[m][0]; post(MODS[m][1], true, held); }
    post(code, true, flags); post(code, false, flags);
    for (m = MODS.length - 1; m >= 0; m--) if (flags & MODS[m][0]) { held &= ~MODS[m][0]; post(MODS[m][1], false, held); }
  }
  if (c.op === 'front') { var a = $.NSWorkspace.sharedWorkspace.frontmostApplication; return a ? ObjC.unwrap(a.localizedName) : ''; }
  if (c.op === 'key') { for (var r = 0; r < (c.repeat || 1); r++) { tap(c.code, c.flags); delay(0.012); } return 'ok'; }
  if (c.op === 'type') {
    // Text goes in by pasting it, the way a person would with Command-V, then the student's clipboard is put back
    // exactly as it was (every item, every type). Key events can't carry text from here: JXA can't hand
    // CGEventKeyboardSetUnicodeString a character buffer, so on a real Mac every chunk typed key code 0, an "a"
    // (and NSEvent-made key events arrived empty). Checked by .github/workflows/desktop-hands-e2e.yml. A paste also
    // types any language, accent or emoji in one go on any keyboard layout. The text is marked transient and concealed
    // (org.nspasteboard.*), so clipboard managers skip it: a password filled by Auto mode isn't kept in their history.
    // Line breaks and tabs are real Return and Tab key presses between the pasted parts.
    var pb = $.NSPasteboard.generalPasteboard;
    var saved = [];
    var items = pb.pasteboardItems;
    var n = 0; try { n = items ? items.count : 0; } catch (e) {}
    for (var i = 0; i < n; i++) {
      var it = items.objectAtIndex(i), types = it.types, kept = [];
      for (var k = 0; k < types.count; k++) { var ty = types.objectAtIndex(k), d = it.dataForType(ty); if (d && !d.isNil()) kept.push([ty, d]); }
      saved.push(kept);
    }
    var STR = 'public.utf8-plain-text';
    function put(s) {
      pb.clearContents;
      pb.declareTypesOwner($([STR, 'org.nspasteboard.TransientType', 'org.nspasteboard.ConcealedType']), $());
      pb.setStringForType($(s), STR);
      pb.setStringForType($(''), 'org.nspasteboard.TransientType');
      pb.setStringForType($(''), 'org.nspasteboard.ConcealedType');
    }
    var parts = String(c.text).split(/(\\n|\\t)/);
    for (var p = 0; p < parts.length; p++) {
      var part = parts[p];
      if (part === '\\n') { tap(36, 0); delay(0.03); continue; }
      if (part === '\\t') { tap(48, 0); delay(0.03); continue; }
      if (!part) continue;
      put(part);
      delay(0.03);
      tap(9, 0x100000); // Command-V
      delay(0.12 + Math.min(0.6, part.length / 4000));
    }
    delay(0.3); // let the app read the clipboard before it's put back
    pb.clearContents;
    if (saved.length) {
      var objs = $.NSMutableArray.array;
      for (var s2 = 0; s2 < saved.length; s2++) {
        var ni = $.NSPasteboardItem.alloc.init;
        for (var q = 0; q < saved[s2].length; q++) ni.setDataForType(saved[s2][q][1], saved[s2][q][0]);
        objs.addObject(ni);
      }
      pb.writeObjects(objs);
    }
    return 'ok';
  }
  return 'unknown';
}`;

// The focused control's accessibility role, read only (Classmate Voice: does the student have a text field focused?).
// Errors that mean "nothing is focused" → role null; anything else → null (can't tell).
/** Exported for scripts/hands-smoke.mts, which runs it on a real Mac. */
export const FOCUS = `
ObjC.import('ApplicationServices');
function run() {
  var sys = $.AXUIElementCreateSystemWide();
  var ref = Ref();
  var e = $.AXUIElementCopyAttributeValue(sys, $('AXFocusedUIElement'), ref);
  if (e === -25212 || e === -25205) return JSON.stringify({ role: null });
  if (e !== 0) return 'null';
  var el = ref[0];
  function str(name) {
    var r = Ref();
    if ($.AXUIElementCopyAttributeValue(el, $(name), r) !== 0 || !r[0]) return null;
    try { return ObjC.unwrap(ObjC.castRefToObject(r[0])); } catch (x) { return null; }
  }
  var sel = Ref();
  var hasSel = $.AXUIElementCopyAttributeValue(el, $('AXSelectedTextRange'), sel) === 0 && !!sel[0];
  var st = Ref();
  var settable = $.AXUIElementIsAttributeSettable(el, $('AXValue'), st) === 0 && !!st[0];
  return JSON.stringify({ role: str('AXRole'), subrole: str('AXSubrole'), hasSelection: hasSel, valueSettable: settable });
}`;

/** macOS virtual key codes (ANSI layout) for keys a shortcut can name. */
export const MAC_KEYCODES: Record<string, number> = {
  return: 36, enter: 36, tab: 48, space: 49, backspace: 51, escape: 53, delete: 117, home: 115, end: 119, pageup: 116, pagedown: 121,
  left: 123, right: 124, down: 125, up: 126,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15, y: 16, t: 17,
  '1': 18, '2': 19, '3': 20, '4': 21, '6': 22, '5': 23, '=': 24, '9': 25, '7': 26, '-': 27, '8': 28, '0': 29,
  ']': 30, o: 31, u: 32, '[': 33, i: 34, p: 35, l: 37, j: 38, "'": 39, k: 40, ';': 41, '\\': 42, ',': 43, '/': 44,
  n: 45, m: 46, '.': 47, '`': 50,
  // A modifier pressed on its own ("shift", "cmd"), and the rest of a full keyboard.
  super: 55, cmd: 55, command: 55, meta: 55, shift: 56, capslock: 57, alt: 58, option: 58, ctrl: 59, control: 59, fn: 63, forwarddelete: 117, help: 114,
  f13: 105, f14: 107, f15: 113, f16: 106, f17: 64, f18: 79, f19: 80, f20: 90,
};
const FLAGS: Record<string, number> = { shift: 0x20000, ctrl: 0x40000, alt: 0x80000, super: 0x100000 };

export function macHands(): Hands {
  const pointer = (cmd: object) => run('osascript', ['-l', 'JavaScript', '-e', POINTER, JSON.stringify(cmd)]);
  const keyboard = (cmd: object, timeoutMs = 8000) => run('osascript', ['-l', 'JavaScript', '-e', KEYBOARD, JSON.stringify(cmd)], timeoutMs);
  const keystroke = async (c: Combo, repeat = 1) => {
    const m = forMac(c);
    const key = m.key.toLowerCase();
    const flags = m.mods.reduce((f, x) => f | FLAGS[x], 0);
    const code = MAC_KEYCODES[key];
    if (code !== undefined) return void (await keyboard({ op: 'key', code, flags, repeat }));
    // A character with no key code (é, ü…) and no modifiers: type it.
    if (!flags) for (let i = 0; i < repeat; i++) await keyboard({ op: 'type', text: m.key });
  };
  return {
    move: async (p) => void (await pointer({ op: 'move', x: p.x, y: p.y })),
    click: async (button, count, p, mods = []) =>
      void (await pointer({ op: 'click', button, count, x: p?.x, y: p?.y, flags: mods.reduce((f, m) => f | FLAGS[m], 0) || undefined })),
    mouseDown: async () => void (await pointer({ op: 'down' })),
    mouseUp: async () => void (await pointer({ op: 'up' })),
    drag: async (a, b) => void (await pointer({ op: 'drag', x1: a.x, y1: a.y, x2: b.x, y2: b.y })),
    scroll: async (dir, amount, p) => {
      const n = Math.max(1, Math.min(30, amount)) * 3;
      const d = { up: { dy: n }, down: { dy: -n }, left: { dx: n }, right: { dx: -n } }[dir];
      const out = await pointer({ op: 'scroll', ...d, x: p?.x, y: p?.y });
      const got = JSON.parse(out) as { dy: number; dx: number };
      if (Number(got.dy) !== (d.dy ?? 0) || Number(got.dx) !== (d.dx ?? 0)) throw new Error(`Scrolling didn’t go through (asked ${JSON.stringify(d)}, posted ${out}).`);
    },
    type: async (text) => {
      // Long text goes in slices so one stuck slice can't hang a whole essay; ~2 s per 1000 characters.
      for (let i = 0; i < text.length; i += 1500) {
        const part = text.slice(i, i + 1500);
        await keyboard({ op: 'type', text: part }, 10_000 + part.length * 12);
      }
    },
    key: async (c, repeat = 1) => keystroke(c, Math.min(100, repeat)),
    holdKey: async (c, s) => {
      await keystroke(c); // System Events can't hold a key; tap it and wait, the closest safe behaviour.
      await sleep(Math.min(300, s) * 1000);
    },
    cursor: async () => JSON.parse(await pointer({ op: 'cursor' })) as { x: number; y: number },
    frontApp: async () => (await keyboard({ op: 'front' }).catch(() => '')) || null,
    browserTab: async () => {
      // App Store copy: Apple Events to the browser are blocked by the sandbox. Never try (fails closed: no address,
      // so Auto mode's sign-in refuses to type a saved password).
      if (!can('browserAddress')) return null;
      const app = await keyboard({ op: 'front' }).catch(() => '');
      const chromium = ['Google Chrome', 'Brave Browser', 'Microsoft Edge', 'Arc', 'Chromium', 'Vivaldi', 'Opera'];
      let script = '';
      if (chromium.includes(app)) script = `tell application "${app}" to return (URL of active tab of front window) & "\n" & (title of active tab of front window)`;
      else if (app === 'Safari') script = 'tell application "Safari" to return (URL of current tab of front window) & "\n" & (name of current tab of front window)';
      if (!script) return null;
      try {
        const [url, ...title] = (await run('osascript', ['-e', script])).split('\n');
        return url ? { url, title: title.join(' ') } : null;
      } catch {
        return null;
      }
    },
    installed: async ({ mac }) => {
      for (const name of mac ?? []) {
        // In the sandbox HOME is the app's own container, so ~/Applications isn't the student's: skip it there.
        const dirs = ['/Applications', '/System/Applications', ...(isMas() ? [] : [`${process.env.HOME}/Applications`]), '/System/Applications/Utilities'];
        for (const dir of dirs) {
          if (existsSync(`${dir}/${name}.app`)) return name;
        }
      }
      return null;
    },
    openApp: async (name) => void (await run('open', ['-a', name])),
    focusProbe: async () => {
      if (!can('focusProbe')) return null; // App Store copy: "can't tell", so dictation pastes and shows the Copy chip
      try {
        const out = await run('osascript', ['-l', 'JavaScript', '-e', FOCUS], 1500);
        const j = JSON.parse(out);
        return j && typeof j === 'object' ? j : null;
      } catch {
        return null;
      }
    },
    dispose: () => {},
  };
}
