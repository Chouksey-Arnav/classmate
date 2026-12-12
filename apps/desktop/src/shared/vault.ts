// Password vault rules. PURE MODULE (unit-tested).
// The model never sees a password. It can only ask the app to fill a saved login by its label, and the app fills it
// only when the page in front of it is on the exact site the login was saved for (like a password manager does).
// That one check is what stops a malicious page from talking the agent into typing your school password into it.

export type CredentialMeta = { id: string; label: string; origin: string; username: string; allowInAuto: boolean };

/** Normalise what the student typed ("canvas.school.org", "https://accounts.google.com/x") to an https origin host. */
export function normaliseOrigin(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.') || u.username || u.password) return null;
    return u.hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }
}

/** True only for https pages on the saved host or one of its subdomains. Never the other way round. */
export function credentialMatchesUrl(savedHost: string, pageUrl: string | null | undefined): boolean {
  if (!pageUrl) return false;
  let u: URL;
  try {
    u = new URL(pageUrl);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const saved = savedHost.toLowerCase();
  return host === saved || host.endsWith(`.${saved}`);
}

/** Match "my school login", "canvas" etc. to a saved credential label (what the model passes to fill_login). */
export function findCredential<T extends Pick<CredentialMeta, 'label' | 'origin'>>(query: string, creds: T[]): T | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/\b(my|the|login|log in|account|password|creds?)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const q = norm(query);
  if (!q) return undefined;
  return (
    creds.find((c) => norm(c.label) === q) ??
    creds.find((c) => norm(c.label).includes(q) || q.includes(norm(c.label))) ??
    creds.find((c) => c.origin.includes(q.replace(/\s+/g, '')))
  );
}

/** What the model is allowed to know about the vault: labels and sites, never usernames or passwords. */
export const describeForModel = (creds: CredentialMeta[]) =>
  creds.map((c) => `- "${c.label}" (for ${c.origin}${c.allowInAuto ? '' : ', asks the student first'})`).join('\n');
