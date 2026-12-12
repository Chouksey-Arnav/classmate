// macOS hands. Pointer events go through CoreGraphics (JXA), typing and app queries through System Events.
// Needs Accessibility (System Settings → Privacy & Security → Accessibility) for Classmate, and Automation for
// reading the browser tab's URL. Coordinates are in points (Electron's DIP on macOS).
import { existsSync } from 'node:fs';
import { forMac } from '../../shared/keys.ts';
import type { Combo } from '../../shared/keys.ts';
import { run, sleep } from './run.ts';
import type { Hands } from './types.ts';

// One JXA program; the command comes in as JSON in argv[0].
const POINTER = `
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
    var e = $.CGEventCreateScrollWheelEvent($(), $.kCGScrollEventUnitLine, 2, c.dy || 0, c.dx || 0); post(e); return 'ok';
  }
  return 'unknown';
}`;

const KEYCODES: Record<string, number> = {
  return: 36, tab: 48, space: 49, backspace: 51, escape: 53, delete: 117, home: 115, end: 119, pageup: 116, pagedown: 121,
  left: 123, right: 124, down: 125, up: 126,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
};
const MODS: Record<string, string> = { ctrl: 'control down', alt: 'option down', shift: 'shift down', super: 'command down' };
const FLAGS: Record<string, number> = { shift: 0x20000, ctrl: 0x40000, alt: 0x80000, super: 0x100000 };
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function macHands(): Hands {
  const pointer = (cmd: object) => run('osascript', ['-l', 'JavaScript', '-e', POINTER, JSON.stringify(cmd)]);
  const sysEvents = (body: string) => run('osascript', ['-e', `tell application "System Events" to ${body}`]);
  const keystroke = (c: Combo) => {
    const m = forMac(c);
    const using = m.mods.length ? ` using {${m.mods.map((x) => MODS[x]).join(', ')}}` : '';
    const code = KEYCODES[m.key];
    return sysEvents(code !== undefined ? `key code ${code}${using}` : `keystroke "${esc(m.key)}"${using}`);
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
      await pointer({ op: 'scroll', ...d, x: p?.x, y: p?.y });
    },
    type: async (text) => {
      // System Events types in chunks; newlines become Return so multi-line text lands correctly.
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        for (let j = 0; j < lines[i].length; j += 200) await sysEvents(`keystroke "${esc(lines[i].slice(j, j + 200))}"`);
        if (i < lines.length - 1) await sysEvents('key code 36');
      }
    },
    key: async (c, repeat = 1) => {
      for (let i = 0; i < Math.min(100, repeat); i++) await keystroke(c);
    },
    holdKey: async (c, s) => {
      await keystroke(c); // System Events can't hold a key; tap it and wait, the closest safe behaviour.
      await sleep(Math.min(300, s) * 1000);
    },
    cursor: async () => JSON.parse(await pointer({ op: 'cursor' })) as { x: number; y: number },
    frontApp: async () => sysEvents('get name of first application process whose frontmost is true').catch(() => null),
    browserTab: async () => {
      const app = await sysEvents('get name of first application process whose frontmost is true').catch(() => '');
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
        for (const dir of ['/Applications', '/System/Applications', `${process.env.HOME}/Applications`, '/System/Applications/Utilities']) {
          if (existsSync(`${dir}/${name}.app`)) return name;
        }
      }
      return null;
    },
    openApp: async (name) => void (await run('open', ['-a', name])),
    dispose: () => {},
  };
}
