// Pure helpers for the self-updater: version comparison and manifest validation. No Electron imports (unit-tested).

export type UpdateArch = 'arm64' | 'x64';
export interface UpdateAsset { file: string; sha256: string; size: number }
export interface UpdateManifest { version: string; notes: string; mac: Partial<Record<UpdateArch, UpdateAsset>> }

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

const FILE = /^Classmate-mac-(arm64|x64)\.dmg$/;
const SHA = /^[0-9a-f]{64}$/;
const MAX = 600 * 1024 * 1024;

/** Validate untrusted JSON from the release feed. Returns null if anything is off. */
export function parseManifest(raw: unknown): UpdateManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.version !== 'string' || !parseVersion(r.version)) return null;
  const mac = (r.mac ?? {}) as Record<string, unknown>;
  const out: UpdateManifest = { version: r.version.replace(/^v/, ''), notes: typeof r.notes === 'string' ? r.notes.slice(0, 2000) : '', mac: {} };
  for (const arch of ['arm64', 'x64'] as const) {
    const a = mac[arch] as Record<string, unknown> | undefined;
    if (!a) continue;
    const file = String(a.file ?? '');
    const sha256 = String(a.sha256 ?? '').toLowerCase();
    const size = Number(a.size);
    const m = FILE.exec(file);
    if (!m || m[1] !== arch || !SHA.test(sha256) || !Number.isInteger(size) || size <= 0 || size > MAX) return null;
    out.mac[arch] = { file, sha256, size };
  }
  return Object.keys(out.mac).length ? out : null;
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
