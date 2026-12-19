// "Open X": saved quick links first, then apps Classmate knows (installed → app, else the website), then any other
// installed app by name (installedApps.ts), then a web address.
import { shell } from 'electron';
import { execFile } from 'node:child_process';
import { macOpenArgs, type PageOpen } from '../shared/openNow.ts';
import { findQuickLink } from '../../../mobile/src/lib/apps.ts';
import { asUrl, bareTarget, findDesktopApp, matchInstalledApp, planOpen } from '../shared/apps.ts';
import { installedApps } from './installedApps.ts';
import { getHands } from './hands/index.ts';
import { getState } from './store.ts';
import { isMas } from './distribution.ts';

export async function openTarget(target: string): Promise<string> {
  // A full web address goes straight to the browser: "https://docs.google.com/document/d/…" is that document, not
  // "the Google Docs app" (it used to match the app name first and open the wrong page).
  if (/^https?:\/\/\S+$/i.test(target.trim())) {
    await shell.openExternal(target.trim());
    return `Opened ${new URL(target.trim()).hostname}.`;
  }
  const link = findQuickLink(target, getState().links);
  if (link) {
    await shell.openExternal(link.url);
    return `Opening ${link.name}.`;
  }
  const hands = getHands();
  const found = new Map<string, string>();
  // Installed-ness is async per OS; check the one app this target names, then plan synchronously.
  const app = findDesktopApp(target);
  if (app) {
    const where = await hands.installed({ mac: app.mac, win: app.win }).catch(() => null);
    if (where) found.set(app.name, where);
  }
  // Not one Classmate knows by name, or a known one whose app isn't installed: look through everything installed.
  if (!found.size) {
    const any = matchInstalledApp(target, installedApps());
    if (any) {
      try {
        await hands.openApp(any.path);
        return `Opening ${any.name}.`;
      } catch {
        /* fall through to the website or "I don't know" */
      }
    }
  }
  const plan = planOpen(target, (a) => found.has(a.name));
  if (plan.how === 'app') {
    try {
      await hands.openApp(found.get(plan.app.name)!);
      return plan.say;
    } catch {
      await shell.openExternal(plan.app.web);
      return `${plan.app.name} wouldn't open, so I opened the website instead.`;
    }
  }
  if (plan.how === 'web') {
    // A known app the disk scan missed (installed somewhere odd): macOS finds it by its real name before we fall back
    // to the website. Only apps with a desktop version (`mac`), never a bare web address.
    if (process.platform === 'darwin' && app?.mac?.length) {
      for (const n of app.mac) {
        try {
          await hands.openApp(n);
          return `Opening ${app.name}.`;
        } catch {
          /* not under this name: try the next, then the website */
        }
      }
    }
    await shell.openExternal(plan.url);
    return plan.say;
  }
  // The disk scan can miss an app (installed somewhere odd, or named differently). macOS itself knows every app by
  // name: ask it before giving up. Only for real-looking names, never a whole sentence.
  const name = bareTarget(target);
  if (process.platform === 'darwin' && name.length >= 2 && name.split(/\s+/).length <= 4) {
    try {
      await hands.openApp(name);
      return `Opening ${name}.`;
    } catch {
      /* not an app: search for it */
    }
  }
  await shell.openExternal(plan.url);
  return plan.say;
}

export async function openUrl(url: string): Promise<void> {
  const u = asUrl(url);
  if (!u) throw new Error('Not a web address');
  await shell.openExternal(u);
}

/**
 * One page, straight away (shared/openNow.ts). macOS: the system opener, `open <url>` or `open -a "<Browser>" <url>`,
 * which puts it in a new tab of that browser and brings it forward. One process, no model, no keystrokes, so it needs
 * no Accessibility either. Elsewhere, and if the named browser isn't installed, the default browser opens it.
 */
export async function openPage(p: PageOpen): Promise<string> {
  // Mac App Store copy: no `open -a` (it runs a command); the page opens in the student's usual browser and says so.
  if (isMas() && p.browser) {
    await shell.openExternal(p.url);
    return `Opened it in your usual browser (this version of Classmate can’t pick ${p.browser}).`;
  }
  if (process.platform === 'darwin' && p.browser) {
    const ok = await new Promise<boolean>((res) => execFile('open', macOpenArgs(p), { timeout: 8000 }, (err) => res(!err)));
    if (ok) return '';
    await shell.openExternal(p.url);
    return `${p.browser} didn’t open, so I used your usual browser.`;
  }
  await shell.openExternal(p.url);
  return '';
}
