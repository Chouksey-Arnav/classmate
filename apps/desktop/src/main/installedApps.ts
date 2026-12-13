// What's installed on this computer, so "open X" works for any app, not just the ones Classmate knows by name.
// macOS: .app bundles in the usual folders (one level of subfolders, e.g. "Adobe Photoshop 2026/"). Windows: Start
// Menu shortcuts. Read from disk only (nothing is sent anywhere), cached for 5 minutes. Matching: shared/apps.ts.
import { readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { InstalledApp } from '../shared/apps.ts';

let cache: { at: number; apps: InstalledApp[] } | null = null;

function scan(dir: string, ext: string, depth: number, out: InstalledApp[]) {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const n of names) {
    if (n.startsWith('.')) continue;
    const p = join(dir, n);
    if (n.toLowerCase().endsWith(ext)) out.push({ name: n.slice(0, -ext.length), path: p });
    else if (depth > 0) {
      try {
        if (statSync(p).isDirectory()) scan(p, ext, depth - 1, out);
      } catch {
        /* unreadable: skip */
      }
    }
  }
}

export function installedApps(): InstalledApp[] {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.apps;
  const apps: InstalledApp[] = [];
  if (process.platform === 'darwin') {
    for (const d of ['/Applications', join(homedir(), 'Applications'), '/System/Applications', '/System/Applications/Utilities', '/System/Library/CoreServices/Applications']) scan(d, '.app', d === '/Applications' ? 1 : 0, apps);
    scan('/System/Library/CoreServices', '.app', 0, apps); // Finder
  } else if (process.platform === 'win32') {
    const roots = [join(process.env.ProgramData ?? 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'), join(process.env.APPDATA ?? '', 'Microsoft\\Windows\\Start Menu\\Programs')];
    // Uninstallers and help links aren't apps anyone means to open.
    for (const r of roots) scan(r, '.lnk', 3, apps);
    for (let i = apps.length - 1; i >= 0; i--) if (/\b(?:uninstall|readme|help|documentation|website|release notes)\b/i.test(apps[i].name)) apps.splice(i, 1);
  }
  cache = { at: Date.now(), apps };
  return apps;
}
