// API keys and vault passwords, encrypted by the OS (Keychain on macOS, DPAPI on Windows, libsecret/KWallet on Linux)
// through Electron's safeStorage. On disk: ciphertext only (secrets.bin.json, mode 0600). In memory: decrypted once
// at startup so the agent can check "never type a saved password" synchronously. Never sent to any model or server
// except an API key to its own provider.

import { app, safeStorage } from 'electron';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Blob = Record<string, string>; // name → base64 ciphertext
let path = '';
let blob: Blob = {};
const plain = new Map<string, string>();
let encryptionAvailable = false;

/** Call once after app ready, before anything reads a secret. */
export async function initSecrets(): Promise<void> {
  path = join(app.getPath('userData'), 'secrets.bin.json');
  encryptionAvailable = await safeStorage.isAsyncEncryptionAvailable().catch(() => false);
  if (existsSync(path)) {
    try {
      blob = JSON.parse(readFileSync(path, 'utf8')) as Blob;
    } catch {
      blob = {};
    }
  }
  if (!encryptionAvailable) return;
  let reencrypt = false;
  for (const [name, b64] of Object.entries(blob)) {
    try {
      const r = await safeStorage.decryptStringAsync(Buffer.from(b64, 'base64'));
      plain.set(name, r.result);
      reencrypt ||= r.shouldReEncrypt;
    } catch {
      delete blob[name]; // encrypted on another machine/user: unreadable, so drop it
    }
  }
  if (reencrypt) for (const [name, v] of plain) blob[name] = (await safeStorage.encryptStringAsync(v)).toString('base64');
  save();
}

function save() {
  if (!path) return;
  writeFileSync(`${path}.tmp`, JSON.stringify(blob), { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
}

/** Can anything be encrypted at all (API keys)? */
export const encryptionWorks = () => encryptionAvailable;

/**
 * True only when secrets are protected by the OS. On Linux without a keyring Electron falls back to "basic_text",
 * which encrypts with a hard-coded key: obfuscation, not protection. Passwords are refused there; API keys are still
 * allowed (with a warning) or the app couldn't work at all.
 */
export function secureAvailable(): boolean {
  if (!encryptionAvailable) return false;
  if (process.platform !== 'linux') return true;
  const backend = safeStorage.getSelectedStorageBackend();
  return backend !== 'basic_text' && backend !== 'unknown';
}

export async function setSecret(name: string, value: string | null): Promise<void> {
  if (!value) {
    delete blob[name];
    plain.delete(name);
  } else {
    if (!encryptionAvailable) throw new Error('This computer has no secure storage available, so Classmate won’t save secrets.');
    blob[name] = (await safeStorage.encryptStringAsync(value)).toString('base64');
    plain.set(name, value);
  }
  save();
}

export const getSecret = (name: string): string | null => plain.get(name) ?? null;
export const hasSecret = (name: string) => plain.has(name);

/** Every vault password, for the "never type a secret" check in safety.ts. */
export function allVaultPasswords(ids: string[]): string[] {
  return ids.map((id) => plain.get(`vault:${id}:password`)).filter((s): s is string => !!s);
}
