// The sign-in code mailer: Nodemailer over SMTP. Runtime-free (no Deno, no npm import here), so tests give it a fake
// transport. index.ts wires the real one.
//
// Why port 465: Supabase Edge Functions block outbound 25 and 587, so STARTTLS submission can't work there. 465 is
// SMTP over TLS from the first byte, which Gmail, Outlook, Zoho, Fastmail and most hosts offer.
import type { Mailer } from './app.ts';

export type SmtpConfig = { host: string; port: number; user: string; pass: string; fromName: string };
type Transport = { sendMail(m: Record<string, unknown>): Promise<{ accepted?: unknown[]; rejected?: unknown[] }> };
type MakeTransport = (opts: Record<string, unknown>) => Transport;

/** Reads the SMTP_* secrets. Missing user or password → null (the API then answers 503 email_not_configured). */
export function smtpConfig(env: (k: string) => string | undefined): SmtpConfig | null {
  const user = (env('SMTP_USER') ?? '').trim();
  const pass = (env('SMTP_PASS') ?? '').replace(/\s+/g, ''); // Gmail shows app passwords in groups of four
  if (!user || !pass) return null;
  const port = Number(env('SMTP_PORT') || 465);
  return {
    host: (env('SMTP_HOST') || 'smtp.gmail.com').trim(),
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 465,
    user,
    pass,
    fromName: (env('SMTP_FROM_NAME') || 'Classmate').replace(/["\r\n<>]/g, '').slice(0, 60) || 'Classmate',
  };
}

const redact = (s: string) => s.replace(/[^\s@<>"']+@[^\s@<>"']+/g, '<email>');

export function smtpMailer(cfg: SmtpConfig | null, make: MakeTransport, log: (m: string) => void = () => {}): Mailer {
  let transport: Transport | null = null;
  return {
    configured: !!cfg,
    async send(to, m) {
      if (!cfg) return false;
      try {
        transport ??= make({
          host: cfg.host,
          port: cfg.port,
          secure: cfg.port === 465, // implicit TLS
          auth: { user: cfg.user, pass: cfg.pass },
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 15_000,
        });
        const r = await transport.sendMail({
          from: { name: cfg.fromName, address: cfg.user },
          to,
          subject: m.subject,
          text: m.text,
          html: m.html,
          headers: { 'X-Auto-Response-Suppress': 'All', 'Auto-Submitted': 'auto-generated' },
        });
        const ok = Array.isArray(r.accepted) ? r.accepted.length > 0 : true;
        if (!ok) log(`smtp rejected: ${redact(JSON.stringify(r.rejected ?? []).slice(0, 200))}`);
        return ok;
      } catch (e) {
        transport = null; // a dropped connection or bad login: build a fresh transport next time
        log(`smtp failed: ${redact(String((e as Error)?.message ?? e)).slice(0, 200)}`);
        return false;
      }
    },
  };
}
