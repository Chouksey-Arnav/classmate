// Self-updater for the ad-hoc-signed Mac build. Electron's autoUpdater (Squirrel.Mac) only accepts Developer ID-signed
// apps, so this does the same job by hand:
//   1. every few hours, fetch classmate-update.json from the latest GitHub release
//   2. if it names a newer version, download that arch's DMG and check its size + SHA-256
//   3. on "Restart to update" (or the next normal quit), hand off to a tiny shell script that waits for us to exit,
//      copies the new Classmate.app out of the DMG, verifies its signature, swaps it in, and reopens it.
// The old app is only removed after the new one is in place; any failure leaves the old one running.
// Windows (unsigned NSIS build): same feed and checks, then the downloaded installer runs silently (/S) over the
// installed copy as Classmate quits; NSIS keeps the folder the student picked and the data in %APPDATA%.
// Mac App Store copy: never runs. Guideline 2.4.5(vii) says updates come from the App Store only, and a sandboxed app
// can't replace its own root-owned bundle anyway. whyUnsupported() says so first, and handOff() checks again.
import { app, net } from 'electron';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { assetFor, assetUrl, cannotUpdateFrom, isNewer, parseManifest, type UpdateArch } from '../shared/update.ts';
import { capabilityOf, isMas } from './distribution.ts';

const REPO = 'Chouksey-Arnav/classmate';
const FEED = `https://github.com/${REPO}/releases/latest/download/classmate-update.json`;
// There is no push channel from GitHub to the app, so "real time" means: check right after launch, every 30 minutes,
// whenever the Mac wakes up, and whenever the student comes back to the Classmate window (at most every 5 minutes).
// The feed is a static release file on GitHub's CDN (no API rate limit), so frequent checks cost nothing.
const FIRST_CHECK_MS = 5_000;
const EVERY_MS = 30 * 60 * 1000;
const NUDGE_GAP_MS = 5 * 60 * 1000;

export type UpdateStatus = 'unsupported' | 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'error';
export interface UpdateState {
  status: UpdateStatus;
  current: string;
  available?: string;
  notes?: string;
  progress?: number; // 0..1 while downloading
  message?: string; // why unsupported / what failed
  checkedAt?: number;
}

let state: UpdateState = { status: 'idle', current: app.getVersion() };
let readyDmg: string | null = null;
let busy = false;
let installing = false;
let timer: NodeJS.Timeout | null = null;
const listeners = new Set<(s: UpdateState) => void>();

const set = (patch: Partial<UpdateState>) => {
  state = { ...state, ...patch };
  for (const fn of listeners) fn(state);
};
export const updateState = () => state;
export const onUpdateState = (fn: (s: UpdateState) => void) => (listeners.add(fn), () => listeners.delete(fn));

/** /Applications/Classmate.app, derived from the running binary. */
const bundlePath = () => resolve(process.execPath, '../../..');
const dir = () => join(app.getPath('userData'), 'updates');

function whyUnsupported(): string | null {
  const store = capabilityOf('selfUpdate');
  if (store.state === 'unavailable') return store.reason; // Mac App Store copy: the App Store updates it
  if (process.platform !== 'darwin' && process.platform !== 'win32') return 'Automatic updates are for Mac and Windows.';
  if (!app.isPackaged) return 'Updates are off in development builds.';
  if (process.platform === 'win32') return null; // the installer finds the install folder itself
  const where = bundlePath();
  const blocked = cannotUpdateFrom(where);
  if (blocked) return blocked;
  try {
    accessSync(dirname(where), constants.W_OK);
    accessSync(where, constants.W_OK);
  } catch {
    return `Classmate can’t write to ${dirname(where)}. Move it to your Applications folder to get updates.`;
  }
  return null;
}

async function sha256(file: string) {
  const h = createHash('sha256');
  await pipeline(createReadStream(file), h);
  return h.digest('hex');
}

export async function checkForUpdates(manual = false): Promise<UpdateState> {
  const reason = whyUnsupported();
  if (reason) return (set({ status: 'unsupported', message: reason }), state);
  if (busy || installing) return state;
  busy = true;
  // An update that's already downloaded stays offered while we look for an even newer one.
  const ready = state.status === 'ready' && readyDmg && existsSync(readyDmg);
  if (!ready) set({ status: 'checking', message: undefined });
  try {
    const res = await net.fetch(`${FEED}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.status === 404) return (set({ status: 'current', checkedAt: Date.now() }), state); // no release with a feed yet
    if (!res.ok) throw new Error(`update feed returned ${res.status}`);
    const manifest = parseManifest(await res.json());
    if (!manifest) throw new Error('update feed was malformed');
    if (!isNewer(manifest.version, state.current)) return (set({ status: 'current', checkedAt: Date.now() }), state);
    if (ready && manifest.version === state.available) return (set({ checkedAt: Date.now() }), state);
    const arch: UpdateArch = process.arch === 'arm64' ? 'arm64' : 'x64';
    const asset = assetFor(manifest, process.platform, arch);
    if (!asset) throw new Error(`no ${process.platform === 'win32' ? 'Windows' : 'Mac'} ${arch} build in ${manifest.version}`);

    mkdirSync(dir(), { recursive: true });
    for (const f of readdirSync(dir())) if (!f.includes(manifest.version)) rmSync(join(dir(), f), { force: true, recursive: true });
    const target = join(dir(), `Classmate-${manifest.version}-${arch}.${process.platform === 'win32' ? 'exe' : 'dmg'}`);
    const have = existsSync(target) && statSync(target).size === asset.size && (await sha256(target)) === asset.sha256;
    if (!have) {
      set({ status: 'downloading', available: manifest.version, notes: manifest.notes, progress: 0 });
      const dl = await net.fetch(assetUrl(REPO, manifest, asset));
      if (!dl.ok || !dl.body) throw new Error(`download returned ${dl.status}`);
      const partial = `${target}.part`;
      const hash = createHash('sha256');
      let got = 0;
      let lastTick = 0;
      const body = Readable.fromWeb(dl.body as import('node:stream/web').ReadableStream);
      body.on('data', (chunk: Buffer) => {
        got += chunk.length;
        hash.update(chunk);
        if (got > asset.size) body.destroy(new Error('download is larger than advertised'));
        const now = Date.now();
        if (now - lastTick > 250) (lastTick = now), set({ progress: Math.min(1, got / asset.size) });
      });
      await pipeline(body, createWriteStream(partial));
      if (got !== asset.size) throw new Error('download was cut short');
      if (hash.digest('hex') !== asset.sha256) throw new Error('download failed its checksum');
      rmSync(target, { force: true });
      renameSync(partial, target);
    }
    readyDmg = target;
    set({ status: 'ready', available: manifest.version, notes: manifest.notes, progress: 1, checkedAt: Date.now() });
  } catch (e) {
    // Quiet for background checks (offline is normal); visible when the student pressed "Check now".
    const message = e instanceof Error ? e.message : String(e);
    if (ready) set({ checkedAt: Date.now() }); // keep offering what we already have
    else set({ status: manual ? 'error' : 'idle', message, checkedAt: Date.now() });
  } finally {
    busy = false;
  }
  return state;
}

const SCRIPT = `#!/bin/bash
# Classmate updater: waits for the app to quit, swaps in the new bundle, optionally reopens it.
set -u
PID="$1"; DMG="$2"; APP="$3"; RELAUNCH="$4"; LOG="$5"
exec >>"$LOG" 2>&1
echo "--- $(date) installing $DMG over $APP"
reopen() { if [ "$RELAUNCH" = 1 ]; then open "$APP"; fi; }
for _ in $(seq 1 240); do kill -0 "$PID" 2>/dev/null || break; sleep 0.25; done
# A half-finished earlier swap (power loss): put the old app back.
[ ! -d "$APP" ] && [ -d "$APP.old" ] && mv "$APP.old" "$APP"
MNT=$(mktemp -d /tmp/classmate-update.XXXXXX)
if ! hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$MNT" "$DMG"; then echo "attach failed"; reopen; exit 1; fi
NEW="$APP.updating"
rm -rf "$NEW" "$APP.old"
if ditto "$MNT/Classmate.app" "$NEW" && codesign --verify --deep --strict "$NEW"; then
  if mv "$APP" "$APP.old"; then
    if mv "$NEW" "$APP"; then rm -rf "$APP.old"; echo "updated"; else mv "$APP.old" "$APP"; echo "swap failed"; fi
  fi
  xattr -dr com.apple.quarantine "$APP" 2>/dev/null
else
  echo "copy or signature check failed"
fi
rm -rf "$NEW"
hdiutil detach "$MNT" -quiet || hdiutil detach "$MNT" -force -quiet
rmdir "$MNT" 2>/dev/null
rm -f "$DMG"
reopen
exit 0
`;

/** Hand off to the swap script. Call right before quitting. Returns false if there's nothing to install. */
function handOff(relaunch: boolean): boolean {
  // isMas() again on purpose: whatever else changes, a Mac App Store copy never swaps its own bundle.
  if (isMas() || installing || !readyDmg || !existsSync(readyDmg) || whyUnsupported()) return false;
  installing = true;
  if (process.platform === 'win32') {
    // electron-builder's NSIS installer: /S = silent, --updated = it's an update, --force-run = open Classmate after.
    // It waits for (and if needed closes) this copy before replacing files.
    const child = spawn(readyDmg, ['/S', '--updated', ...(relaunch ? ['--force-run'] : [])], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => (installing = false));
    child.unref();
    return true;
  }
  const script = join(dir(), 'install.sh');
  writeFileSync(script, SCRIPT, { mode: 0o755 });
  const log = join(dir(), 'install.log');
  const child = spawn('/bin/bash', [script, String(process.pid), readyDmg, bundlePath(), relaunch ? '1' : '0', log], {
    detached: true,
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  child.unref();
  return true;
}

/** Look again soon (window focus, wake from sleep), but not more than every few minutes. */
export function nudgeUpdater() {
  if (Date.now() - (state.checkedAt ?? 0) > NUDGE_GAP_MS) void checkForUpdates();
}

/** The one "Update" button: install if it's downloaded, otherwise check + download now and install as soon as it's in. */
export async function updateNow(beforeQuit: () => void): Promise<UpdateState> {
  if (state.status !== 'ready') await checkForUpdates(true);
  if (state.status === 'ready') installNow(beforeQuit);
  return state;
}

/** "Restart to update". */
export function installNow(beforeQuit: () => void): boolean {
  if (!handOff(true)) return false;
  beforeQuit();
  app.quit();
  return true;
}

/** On a normal quit with an update waiting, install it on the way out (like Squirrel does). */
export function installOnQuit() {
  handOff(false);
}

export function startUpdater() {
  const reason = whyUnsupported();
  if (reason) return void set({ status: 'unsupported', message: reason });
  setTimeout(() => void checkForUpdates(), FIRST_CHECK_MS);
  timer = setInterval(() => void checkForUpdates(), EVERY_MS);
  timer.unref();
}
