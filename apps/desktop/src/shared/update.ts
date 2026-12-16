// Pure helpers for the self-updater: version comparison and manifest validation. No Electron imports (unit-tested).

export type UpdateArch = 'arm64' | 'x64';
export interface UpdateAsset { file: string; sha256: string; size: number }
/** mac: DMGs (Classmate-mac-<arch>.dmg). win: NSIS installers (Classmate-win-<arch>.exe), added Dec 15; older Mac
 *  apps ignore the win block, so one feed serves both. */
export interface UpdateManifest { version: string; notes: string; mac: Partial<Record<UpdateArch, UpdateAsset>>; win: Partial<Record<UpdateArch, UpdateAsset>> }

const SEMVER = /^(\d{1,6})\.(\d{1,6})\.(\d{1,9})$/;

/** Parse "1.2.3" (a leading "v" is allowed). Pre-release tags are not supported: they return null. */
export function parseVersion(v: string): [number, number, number] | null {
  const m = SEMVER.exec(String(v).trim().replace(/^v/, ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** True only when `candidate` is strictly newer than `current`. Anything unparseable is never newer. */
export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

const FILES = { mac: /^Classmate-mac-(arm64|x64)\.dmg$/, win: /^Classmate-win-(arm64|x64)\.exe$/ } as const;
const SHA = /^[0-9a-f]{64}$/;
const MAX = 600 * 1024 * 1024;

/** Validate untrusted JSON from the release feed. Returns null if anything is off. */
export function parseManifest(raw: unknown): UpdateManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.version !== 'string' || !parseVersion(r.version)) return null;
  const out: UpdateManifest = { version: r.version.replace(/^v/, ''), notes: typeof r.notes === 'string' ? r.notes.slice(0, 2000) : '', mac: {}, win: {} };
  for (const os of ['mac', 'win'] as const) {
    const block = (r[os] ?? {}) as Record<string, unknown>;
    if (typeof block !== 'object' || block === null) return null;
    for (const arch of ['arm64', 'x64'] as const) {
      const a = block[arch] as Record<string, unknown> | undefined;
      if (!a) continue;
      const file = String(a.file ?? '');
      const sha256 = String(a.sha256 ?? '').toLowerCase();
      const size = Number(a.size);
      const m = FILES[os].exec(file);
      if (!m || m[1] !== arch || !SHA.test(sha256) || !Number.isInteger(size) || size <= 0 || size > MAX) return null;
      out[os][arch] = { file, sha256, size };
    }
  }
  return Object.keys(out.mac).length || Object.keys(out.win).length ? out : null;
}

/** The download for this computer, or null when the release has none for it. */
export function assetFor(m: UpdateManifest, platform: string, arch: string): UpdateAsset | null {
  const a: UpdateArch = arch === 'arm64' ? 'arm64' : 'x64';
  const block = platform === 'darwin' ? m.mac : platform === 'win32' ? m.win : null;
  return block?.[a] ?? null;
}

/** Where the DMG for a manifest lives: pinned to the version's own release, never "latest" (no race with a newer publish). */
export function assetUrl(repo: string, m: UpdateManifest, a: UpdateAsset): string {
  return `https://github.com/${repo}/releases/download/desktop-v${m.version}/${a.file}`;
}

/** An app bundle we can't replace in place: running from the DMG, App Translocation, or not inside an .app. */
export function cannotUpdateFrom(bundlePath: string): string | null {
  if (!bundlePath.endsWith('.app')) return 'Classmate isn’t running from an app bundle.';
  if (bundlePath.startsWith('/Volumes/')) return 'Classmate is running from the installer disk. Drag it to Applications to get updates.';
  if (bundlePath.includes('/AppTranslocation/')) return 'macOS is running Classmate from a temporary copy. Move it to Applications, then open it from there.';
  return null;
}
