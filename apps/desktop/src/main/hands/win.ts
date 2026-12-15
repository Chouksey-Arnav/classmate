// Windows hands: one long-lived PowerShell process hosting a small C# helper (SendInput, UI Automation).
// Starting PowerShell costs ~300 ms, so it stays up and takes one JSON command per line on stdin.
// Coordinates are physical pixels (the helper is per-monitor DPI aware). Can't drive apps running as admin.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sleep } from './run.ts';
import type { Hands } from './types.ts';

const CS = String.raw`
using System; using System.Runtime.InteropServices; using System.Text; using System.Diagnostics; using System.Windows.Automation;
public static class CM {
  [StructLayout(LayoutKind.Sequential)] struct MI { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public MI mi; [FieldOffset(0)] public KI ki; }
  [StructLayout(LayoutKind.Sequential)] struct IN { public uint type; public U u; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [DllImport("user32.dll")] static extern uint SendInput(uint n, IN[] i, int size);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  static void Send(IN x) { SendInput(1, new[] { x }, Marshal.SizeOf(typeof(IN))); }
  public static void Mouse(uint flags, uint data) { var x = new IN { type = 0 }; x.u.mi.flags = flags; x.u.mi.data = data; Send(x); }
  public static void Key(ushort vk, bool up) { var x = new IN { type = 1 }; x.u.ki.vk = vk; x.u.ki.flags = up ? 2u : 0u; Send(x); }
  public static void Char(char c) { foreach (var up in new[] { false, true }) { var x = new IN { type = 1 }; x.u.ki.scan = c; x.u.ki.flags = 4u | (up ? 2u : 0u); Send(x); } }
  public static string Front() { uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); try { return Process.GetProcessById((int)pid).ProcessName; } catch { return ""; } }
  public static string Url() {
    try {
      var w = AutomationElement.FromHandle(GetForegroundWindow());
      var edit = w.FindFirst(TreeScope.Descendants, new AndCondition(
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
        new OrCondition(new PropertyCondition(AutomationElement.NameProperty, "Address and search bar"), new PropertyCondition(AutomationElement.NameProperty, "Search or enter web address"))));
      if (edit == null) return "";
      var v = (ValuePattern)edit.GetCurrentPattern(ValuePattern.Pattern);
      return v.Current.Value + "\n" + w.Current.Name;
    } catch { return ""; }
  }
}`;

const PS = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies UIAutomationClient,UIAutomationTypes -TypeDefinition @'
${CS}
'@
[void][CM]::SetProcessDpiAwarenessContext([IntPtr](-4))
$VK = @{ return=13; tab=9; space=32; backspace=8; escape=27; delete=46; home=36; end=35; pageup=33; pagedown=34; left=37; up=38; right=39; down=40; ctrl=17; alt=18; shift=16; super=91 }
function VkOf($k) { if ($VK.ContainsKey($k)) { return $VK[$k] } if ($k -match '^f(\d+)$') { return 111 + [int]$Matches[1] } return [int][char]$k.ToUpper() }
while ($true) {
  $line = [Console]::In.ReadLine(); if ($line -eq $null) { break }
  $c = $line | ConvertFrom-Json; $out = 'ok'
  try {
    switch ($c.op) {
      'move' { [void][CM]::SetCursorPos($c.x, $c.y) }
      'click' {
        if ($c.x -ne $null) { [void][CM]::SetCursorPos($c.x, $c.y) }
        foreach ($m in $c.mods) { [CM]::Key((VkOf $m), $false) }
        $f = @{ left=@(2,4); right=@(8,16); middle=@(32,64) }[$c.button]
        for ($i = 0; $i -lt $c.count; $i++) { [CM]::Mouse($f[0], 0); [CM]::Mouse($f[1], 0); Start-Sleep -Milliseconds 40 }
        foreach ($m in $c.mods) { [CM]::Key((VkOf $m), $true) }
      }
      'down' { [CM]::Mouse(2, 0) }
      'up' { [CM]::Mouse(4, 0) }
      'scroll' {
        if ($c.x -ne $null) { [void][CM]::SetCursorPos($c.x, $c.y) }
        if ($c.dy) { [CM]::Mouse(0x0800, [uint32]([int]$c.dy * 120 -band 0xFFFFFFFF)) }
        if ($c.dx) { [CM]::Mouse(0x1000, [uint32]([int]$c.dx * 120 -band 0xFFFFFFFF)) }
      }
      'type' { foreach ($ch in $c.text.ToCharArray()) { if ([int]$ch -eq 10) { [CM]::Key(13,$false); [CM]::Key(13,$true) } else { [CM]::Char($ch) } } }
      'key' {
        for ($r = 0; $r -lt $c.repeat; $r++) {
          foreach ($m in $c.mods) { [CM]::Key((VkOf $m), $false) }
          [CM]::Key((VkOf $c.key), $false); [CM]::Key((VkOf $c.key), $true)
          foreach ($m in $c.mods) { [CM]::Key((VkOf $m), $true) }
        }
      }
      'hold' { [CM]::Key((VkOf $c.key), $false); Start-Sleep -Milliseconds $c.ms; [CM]::Key((VkOf $c.key), $true) }
      'cursor' { $p = New-Object CM+P; [void][CM]::GetCursorPos([ref]$p); $out = (@{ x=$p.X; y=$p.Y } | ConvertTo-Json -Compress) }
      'front' { $out = [CM]::Front() }
      'url' { $out = [CM]::Url() }
    }
  } catch { $out = 'ERR ' + $_.Exception.Message }
  [Console]::Out.WriteLine(($out -replace "\r?\n", '\n'))
}`;

export function winHands(): Hands {
  let ps: ChildProcessWithoutNullStreams | null = null;
  let buf = '';
  const waiting: ((line: string) => void)[] = [];

  const ensure = () => {
    if (ps && !ps.killed) return ps;
    const file = join(tmpdir(), 'classmate-hands.ps1');
    writeFileSync(file, PS);
    ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true });
    ps.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(/\r$/, '');
        buf = buf.slice(i + 1);
        waiting.shift()?.(line.replace(/\\n/g, '\n'));
      }
    });
    ps.on('exit', () => {
      ps = null;
      while (waiting.length) waiting.shift()?.('ERR helper exited');
    });
    return ps;
  };

  const call = (cmd: object, timeoutMs = 10_000) =>
    new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Windows helper timed out')), timeoutMs);
      waiting.push((line) => {
        clearTimeout(t);
        if (line.startsWith('ERR ')) reject(new Error(line.slice(4)));
        else resolve(line);
      });
      ensure().stdin.write(`${JSON.stringify(cmd)}\n`);
    });

  return {
    move: async (p) => void (await call({ op: 'move', x: Math.round(p.x), y: Math.round(p.y) })),
    click: async (button, count, p, mods = []) => void (await call({ op: 'click', button, count, x: p ? Math.round(p.x) : null, y: p ? Math.round(p.y) : null, mods })),
    mouseDown: async () => void (await call({ op: 'down' })),
    mouseUp: async () => void (await call({ op: 'up' })),
    drag: async (a, b) => {
      await call({ op: 'move', x: a.x, y: a.y });
      await call({ op: 'down' });
      for (let s = 1; s <= 10; s++) await call({ op: 'move', x: Math.round(a.x + ((b.x - a.x) * s) / 10), y: Math.round(a.y + ((b.y - a.y) * s) / 10) });
      await call({ op: 'up' });
    },
    scroll: async (dir, amount, p) => {
      const n = Math.max(1, Math.min(30, amount));
      await call({ op: 'scroll', x: p?.x ?? null, y: p?.y ?? null, dy: dir === 'up' ? n : dir === 'down' ? -n : 0, dx: dir === 'right' ? n : dir === 'left' ? -n : 0 });
    },
    type: async (text) => void (await call({ op: 'type', text }, 60_000)),
    key: async (c, repeat = 1) => void (await call({ op: 'key', mods: c.mods, key: c.key, repeat: Math.min(100, repeat) })),
    holdKey: async (c, s) => {
      await call({ op: 'hold', key: c.key, ms: Math.min(300, s) * 1000 }, s * 1000 + 5000);
      await sleep(0);
    },
    cursor: async () => JSON.parse(await call({ op: 'cursor' })) as { x: number; y: number },
    frontApp: async () => (await call({ op: 'front' }).catch(() => '')) || null,
    browserTab: async () => {
      const out = await call({ op: 'url' }).catch(() => '');
      if (!out) return null;
      const [rawUrl, ...title] = out.split('\n');
      const url = /^[a-z]+:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      return { url, title: title.join(' ').replace(/ - (Google Chrome|Microsoft​? Edge|Brave)$/, '') };
    },
    installed: async ({ win }) => {
      const roots = [join(process.env.ProgramData ?? 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'), join(process.env.APPDATA ?? '', 'Microsoft\\Windows\\Start Menu\\Programs')];
      for (const name of win ?? []) for (const r of roots) if (existsSync(join(r, `${name}.lnk`))) return join(r, `${name}.lnk`);
      return null;
    },
    openApp: async (pathOrName) => {
      spawn('cmd.exe', ['/c', 'start', '""', pathOrName], { windowsHide: true, detached: true }).unref();
    },
    focusProbe: async () => null, // not read here yet: the Copy chip shows after every dictation
    dispose: () => ps?.kill(),
  };
}
