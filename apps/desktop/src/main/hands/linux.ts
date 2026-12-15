// Linux (X11) hands through xdotool. Used for development and CI; macOS and Windows are the shipping targets.
import { readFileSync } from 'node:fs';
import { toXdotool } from '../../shared/keys.ts';
import { run, sleep } from './run.ts';
import type { Hands } from './types.ts';

const BTN = { left: '1', middle: '2', right: '3' } as const;
const WHEEL = { up: '4', down: '5', left: '6', right: '7' } as const;

export function linuxHands(): Hands {
  const xd = (...a: string[]) => run('xdotool', a);
  const withMods = async (mods: string[], fn: () => Promise<void>) => {
    for (const m of mods) await xd('keydown', m === 'super' ? 'super' : m);
    try {
      await fn();
    } finally {
      for (const m of mods.slice().reverse()) await xd('keyup', m === 'super' ? 'super' : m);
    }
  };
  return {
    move: async (p) => void (await xd('mousemove', String(Math.round(p.x)), String(Math.round(p.y)))),
    click: async (b, n, p, mods = []) => {
      if (p) await xd('mousemove', String(Math.round(p.x)), String(Math.round(p.y)));
      await withMods(mods, async () => void (await xd('click', '--repeat', String(n), '--delay', '60', BTN[b])));
    },
    mouseDown: async () => void (await xd('mousedown', '1')),
    mouseUp: async () => void (await xd('mouseup', '1')),
    drag: async (a, b) => {
      await xd('mousemove', String(a.x), String(a.y));
      await xd('mousedown', '1');
      await sleep(60);
      await xd('mousemove', String(b.x), String(b.y));
      await sleep(60);
      await xd('mouseup', '1');
    },
    scroll: async (dir, amount, p) => {
      if (p) await xd('mousemove', String(p.x), String(p.y));
      await xd('click', '--repeat', String(Math.max(1, Math.min(30, amount))), WHEEL[dir]);
    },
    type: async (text) => void (await xd('type', '--delay', '8', '--', text)),
    key: async (c, repeat = 1) => void (await xd('key', '--repeat', String(repeat), toXdotool(c))),
    holdKey: async (c, s) => {
      const k = toXdotool(c);
      await xd('keydown', k);
      await sleep(Math.min(300, s) * 1000);
      await xd('keyup', k);
    },
    cursor: async () => {
      const out = await xd('getmouselocation', '--shell');
      const x = Number(/X=(\d+)/.exec(out)?.[1] ?? 0);
      const y = Number(/Y=(\d+)/.exec(out)?.[1] ?? 0);
      return { x, y };
    },
    frontApp: async () => {
      try {
        const pid = await xd('getactivewindow', 'getwindowpid');
        return readFileSync(`/proc/${pid.trim()}/comm`, 'utf8').trim();
      } catch {
        return null;
      }
    },
    browserTab: async () => null, // No reliable way on X11; vault fills ask the student instead.
    installed: async () => null,
    openApp: async (name) => void (await run('xdg-open', [name]).catch(() => undefined)),
    focusProbe: async () => null, // not read here yet: the Copy chip shows after every dictation
    dispose: () => {},
  };
}
