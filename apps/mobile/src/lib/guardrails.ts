// Liability guardrails. PURE MODULE (unit-tested).
//
// Policy (v1): Classmate NEVER stores passwords, one-time codes, or similar secrets in memory,
// and never sends them to the model. Logging into school systems must go through official
// sign-in flows (OAuth / the school's own login page in a browser sheet) — never by us
// holding a student's password. See docs/PRODUCT.md → "Credentials".

const SECRET_PATTERNS: RegExp[] = [
  /\b(pass(word|wd|code|phrase)?|pwd|pin)\b\s*(is|=|:)?\s*\S+/i,
  /\b(2fa|otp|one[- ]time|verification|security)\s*(code|answer)\b/i,
  /\b(ssn|social security)\b/i,
  /\b(api[_ -]?key|secret|token)\b\s*(is|=|:)\s*\S+/i,
  /\bAIza[0-9A-Za-z_-]{20,}\b/, // Google API key shape
  /\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{1,4}\b/, // card-number-ish
];

export function looksSensitive(text: string): boolean {
  return SECRET_PATTERNS.some((re) => re.test(text));
}

/** Replace anything secret-shaped before it leaves the device. */
export function redact(text: string): string {
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'), '[redacted]');
  }
  return out;
}
