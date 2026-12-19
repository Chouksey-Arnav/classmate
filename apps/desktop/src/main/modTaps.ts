// Double-tap shortcuts ("tap Shift twice" for Classmate Voice). Electron's globalShortcut only takes combos with a
// real key, so a modifier on its own is invisible to it. This runs one tiny watcher process that looks at the
// modifier keys every ~12 ms and prints what changed ("down Shift", "up Shift", "key" = some other key went down):
//  - macOS: JXA polling CGEventSourceFlagsState + seconds since the last key-down. Reading key *state* needs no
//    Input Monitoring prompt; nothing typed is read, only "a key went down".
//  - Windows: PowerShell hosting a small C# loop over GetAsyncKeyState. Same output.
//  - Linux and the Mac App Store copy (no osascript there, shared/distribution.ts modifierTaps): not supported;
//    Settings says so and offers a key combo instead.
// Main feeds the lines to TapDetector (shared/accelerator.ts), which decides what was a clean double tap.
import { spawn, type ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MODS, TapDetector, type Mod } from '../shared/accelerator.ts';
import { can } from './distribution.ts';

const MAC = String.raw`
ObjC.import('CoreGraphics'); ObjC.import('Foundation');
var out = $.NSFileHandle.fileHandleWithStandardOutput;
function emit(s) { out.writeData($.NSString.alloc.initWithUTF8String(s + '\n').dataUsingEncoding($.NSUTF8StringEncoding)); }
var S = 0; // kCGEventSourceStateCombinedSessionState
var BITS = [['Shift', 0x20000], ['Control', 0x40000], ['Alt', 0x80000], ['Command', 0x100000]];
var prev = 0, lastKey = $.CGEventSourceSecondsSinceLastEventType(S, 10);
emit('ready');
while (true) {
  var f = $.CGEventSourceFlagsState(S), k = $.CGEventSourceSecondsSinceLastEventType(S, 10), i, on, was;
  // Downs first, then "a key went down", then ups: Shift+A inside one look still reads as a combo, not a tap.
  for (i = 0; i < 4; i++) { on = (f & BITS[i][1]) !== 0; was = (prev & BITS[i][1]) !== 0; if (on && !was) emit('down ' + BITS[i][0]); }
  if (k < lastKey - 0.0005) emit('key');
  for (i = 0; i < 4; i++) { on = (f & BITS[i][1]) !== 0; was = (prev & BITS[i][1]) !== 0; if (!on && was) emit('up ' + BITS[i][0]); }
  prev = f; lastKey = k;
  delay(0.012);
}`;

const WIN_CS = String.raw`
using System; using System.Runtime.InteropServices; using System.Threading;
public static class Taps {
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }
  public static void Run() {
    string[] names = { "Shift", "Control", "Alt", "Command" };
    int[][] vks = { new[] { 0x10 }, new[] { 0x11 }, new[] { 0x12 }, new[] { 0x5B, 0x5C } };
    bool[] was = new bool[4]; bool[] other = new bool[256];
    Console.Out.WriteLine("ready"); Console.Out.Flush();
    while (true) {
      bool[] now = new bool[4];
      for (int i = 0; i < 4; i++) foreach (var v in vks[i]) now[i] |= Down(v);
      bool key = false;
      for (int vk = 0x08; vk < 0xFF; vk++) {
        if ((vk >= 0x10 && vk <= 0x12) || (vk >= 0xA0 && vk <= 0xA5) || vk == 0x5B || vk == 0x5C) continue;
        bool d = Down(vk); if (d && !other[vk]) key = true; other[vk] = d;
      }
      for (int i = 0; i < 4; i++) if (now[i] && !was[i]) Console.Out.WriteLine("down " + names[i]);
      if (key) Console.Out.WriteLine("key");
      for (int i = 0; i < 4; i++) if (!now[i] && was[i]) Console.Out.WriteLine("up " + names[i]);
      was = now; Console.Out.Flush();
      Thread.Sleep(12);
    }
  }
}`;
const WIN = `$ErrorActionPreference = 'Stop'\nAdd-Type -TypeDefinition @'\n${WIN_CS}\n'@\n[Taps]::Run()`;

export type TapStatus = 'off' | 'starting' | 'on' | 'failed' | 'unsupported';
let proc: ChildProcess | null = null;
let status: TapStatus = 'off';
let lastError = '';
let failures = 0;
let wanted: ((mod: Mod) => void) | null = null;
const detector = new TapDetector();

export const tapsSupported = () => (process.platform === 'darwin' || process.platform === 'win32') && can('modifierTaps');
export const tapStatus = () => ({ status, error: lastError });

/** Watch for double taps and call `onDouble` with the modifier. Call with null to stop watching. */
export function watchTaps(onDouble: ((mod: Mod) => void) | null) {
  wanted = onDouble;
  if (!onDouble) return stop();
  if (!tapsSupported()) return void (status = 'unsupported');
  if (proc) return;
  start();
}

function start() {
  status = 'starting';
  detector.reset();
  let child: ChildProcess;
  try {
    if (process.platform === 'darwin') child = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC], { stdio: ['ignore', 'pipe', 'pipe'] });
    else {
      const file = join(tmpdir(), 'classmate-taps.ps1');
      writeFileSync(file, WIN);
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    }
  } catch (e) {
    status = 'failed';
    lastError = (e as Error).message;
    return;
  }
  proc = child;
  let buf = '';
  child.stdout!.on('data', (d: Buffer) => {
    buf += d.toString();
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      onLine(line);
    }
  });
  child.stderr!.on('data', (d: Buffer) => void (lastError = d.toString().trim().slice(0, 300)));
  child.on('exit', () => {
    if (proc !== child) return;
    proc = null;
    if (!wanted) return void (status = 'off');
    // It died on its own (sleep/wake, killed): start it again, a few times, then give up and say so in Settings.
    if (++failures > 4) return void (status = 'failed');
    setTimeout(() => wanted && !proc && start(), 1000 * failures);
  });
}

function onLine(line: string) {
  if (line === 'ready') {
    status = 'on';
    failures = 0;
    return;
  }
  const t = Date.now();
  const [kind, name] = line.split(' ');
  const hit = kind === 'key' ? detector.feed({ kind: 'key', t }) : (kind === 'down' || kind === 'up') && MODS.includes(name as Mod) ? detector.feed({ kind, mod: name as Mod, t }) : null;
  if (hit && wanted) wanted(hit);
}

function stop() {
  const p = proc;
  proc = null;
  status = tapsSupported() ? 'off' : 'unsupported';
  p?.kill();
}
