// API keys, sign-in tokens and vault passwords, encrypted on this computer. Never sent to any model or server except
// an API key to its own provider.
//
// Two stores:
//  - "os": Electron's safeStorage (Keychain on macOS, DPAPI on Windows, libsecret/KWallet on Linux). secrets.bin.json.
//  - "local": AES-256-GCM with a random key kept next to it (secrets.key, mode 0600). secrets.local.json.
//
// Why two: on macOS, safeStorage reads the "Classmate Safe Storage" Keychain item, and the Keychain only lets the
// exact app that made it read it silently. A build without a paid Apple Developer ID (our ad-hoc CI builds, and
// `npm run dev`) is a "different app" after every update, so macOS asked "Classmate wants to access key Classmate Safe
// Storage" on every launch. So on those builds:
//  - API keys and Google sign-in tokens go in the local store (no prompt, ever);
//  - school passwords (vault:*) stay in the Keychain, and it's only opened when Auto mode actually needs a login.
// A Developer ID build (`npm run dist:mac`), Windows and Linux use the OS store for everything, as before.
// Old Keychain entries that aren't passwords are moved to the local store once (one last prompt), then never again.

import { app, safeStorage } from 'electron';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Blob = Record<string, string>; // name → base64 ciphertext
const plain = new Map<string, string>();
let dir = '';
let osBlob: Blob = {};
let localBlob: Blob = {};
let localKey: Buffer | null = null;
/** macOS build without a Developer ID: open the Keychain only for passwords, and only when they're needed. */
let lazyKeychain = false;
let osReady: Promise<boolean> | null = null;
let vaultUnlocked = false;
let osAvailableNow = false;

const isVault = (name: string) => name.startsWith('vault:');
const osPath = () => join(dir, 'secrets.bin.json');
const localPath = () => join(dir, 'secrets.local.json');

function readJson(p: string): Blob {
  if (!existsSync(p)) return {};
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as Blob;
  } catch {
    return {};
  }
}
function writeJson(p: string, b: Blob) {
  writeFileSync(`${p}.tmp`, JSON.stringify(b), { mode: 0o600 });
  renameSync(`${p}.tmp`, p);
}

/** Built by build/unsigned.cjs (ad-hoc signed, no Team ID)? It stamps `classmateSigning: "adhoc"` into package.json. */
function adhocBuild(): boolean {
  try {
    const pkg = JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8')) as { classmateSigning?: string };
    return pkg.classmateSigning === 'adhoc';
  } catch {
    return false;
  }
}

// ---- local store ----
function loadLocalKey(): Buffer {
  const p = join(dir, 'secrets.key');
  if (existsSync(p)) {
    const k = Buffer.from(readFileSync(p, 'utf8').trim(), 'base64');
    if (k.length === 32) return k;
  }
  const k = randomBytes(32);
  writeFileSync(p, k.toString('base64'), { mode: 0o600 });
  return k;
}
function sealLocal(value: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', localKey!, iv);
  const ct = Buffer.concat([c.update(value, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
function openLocal(b64: string): string {
  const buf = Buffer.from(b64, 'base64');
  const d = createDecipheriv('aes-256-gcm', localKey!, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
}

// ---- OS store ----
/** Is OS encryption there? On a lazy build this is the call that may show the Keychain prompt, so it runs once. */
function ensureOs(): Promise<boolean> {
  osReady ??= safeStorage.isAsyncEncryptionAvailable().catch(() => false);
  return osReady;
}
/** Decrypt the OS entries whose name passes `which` into memory. Unreadable ones (another machine/user) are dropped. */
async function decryptOs(which: (name: string) => boolean): Promise<void> {
  if (!(await ensureOs())) return;
  let reencrypt = false;
  for (const [name, b64] of Object.entries(osBlob)) {
    if (!which(name) || plain.has(name)) continue;
    try {
      const r = await safeStorage.decryptStringAsync(Buffer.from(b64, 'base64'));
      plain.set(name, r.result);
      reencrypt ||= r.shouldReEncrypt;
    } catch {
      // Unreadable: made on another machine, or (lazy builds) the student pressed Deny on the Keychain prompt.
      // Only the first is worth deleting for; a Deny must never cost them a saved password.
      if (!lazyKeychain) delete osBlob[name];
    }
  }
  if (reencrypt) for (const name of Object.keys(osBlob)) if (plain.has(name)) osBlob[name] = (await safeStorage.encryptStringAsync(plain.get(name)!)).toString('base64');
  writeJson(osPath(), osBlob);
}

/** Call once after app ready, before anything reads a secret. */
export async function initSecrets(): Promise<void> {
  dir = app.getPath('userData');
  osBlob = readJson(osPath());
  lazyKeychain = process.platform === 'darwin' && (!app.isPackaged || adhocBuild());
  if (!lazyKeychain) {
    osAvailableNow = await ensureOs();
    return decryptOs(() => true);
  }

  localKey = loadLocalKey();
  localBlob = readJson(localPath());
  for (const [name, b64] of Object.entries(localBlob)) {
    try {
      plain.set(name, openLocal(b64));
    } catch {
      delete localBlob[name]; // the key file was replaced: unreadable, so drop it
    }
  }
  // One-time move of API keys and tokens out of the Keychain (the last prompt they'll ever cause).
  const legacy = Object.keys(osBlob).filter((n) => !isVault(n) && !(n in localBlob));
  if (legacy.length) {
    await decryptOs((n) => legacy.includes(n));
    for (const name of legacy) {
      const v = plain.get(name);
      if (v === undefined) continue; // Deny or a locked Keychain: leave it there, try again next launch
      localBlob[name] = sealLocal(v);
      delete osBlob[name];
    }
    writeJson(localPath(), localBlob);
    writeJson(osPath(), osBlob);
  }
}

/** Load saved school passwords into memory. On a no-Developer-ID Mac this is the only time the Keychain is asked,
 *  so call it right before a login is filled or checked, never at startup. */
export async function unlockVault(): Promise<void> {
  if (vaultUnlocked) return;
  if (!Object.keys(osBlob).some(isVault)) return void (vaultUnlocked = true);
  await decryptOs(isVault);
  vaultUnlocked = true;
}

/** Can anything be encrypted at all (API keys)? */
export const encryptionWorks = () => lazyKeychain || osAvailableNow;

/**
 * True only when passwords are protected by the OS. On Linux without a keyring Electron falls back to "basic_text",
 * which encrypts with a hard-coded key: obfuscation, not protection. Passwords are refused there; API keys are still
 * allowed (with a warning) or the app couldn't work at all. On macOS the Keychain is always there.
 */
export function secureAvailable(): boolean {
  if (process.platform === 'darwin') return true;
  if (!osAvailableNow) return false;
  if (process.platform !== 'linux') return true;
  const backend = safeStorage.getSelectedStorageBackend();
  return backend !== 'basic_text' && backend !== 'unknown';
}

export async function setSecret(name: string, value: string | null): Promise<void> {
  const local = lazyKeychain && !isVault(name);
  if (!value) {
    delete localBlob[name];
    delete osBlob[name];
    plain.delete(name);
  } else if (local) {
    localBlob[name] = sealLocal(value);
    plain.set(name, value);
  } else {
    if (!(await ensureOs())) throw new Error('This computer has no secure storage available, so Classmate won’t save secrets.');
    osBlob[name] = (await safeStorage.encryptStringAsync(value)).toString('base64');
    plain.set(name, value);
  }
  if (lazyKeychain) writeJson(localPath(), localBlob);
  writeJson(osPath(), osBlob);
}

export const getSecret = (name: string): string | null => plain.get(name) ?? null;
/** Saved, even if still locked in the Keychain. */
export const hasSecret = (name: string) => plain.has(name) || name in osBlob;

/** Every vault password, for the "never type a secret" check in safety.ts. Call unlockVault() first. */
export function allVaultPasswords(ids: string[]): string[] {
  return ids.map((id) => plain.get(`vault:${id}:password`)).filter((s): s is string => !!s);
}
