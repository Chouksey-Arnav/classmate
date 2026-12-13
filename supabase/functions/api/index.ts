// Supabase Edge Function "api": wires app.ts to the database (service role) and to Brevo for the code emails.
// Deployed with verify_jwt = false: it does its own auth (Classmate session tokens, not Supabase JWTs).
//
// Secrets (Supabase → Edge Functions → Secrets):
//   BREVO_API_KEY        Brevo → SMTP & API → API keys (v3 key)
//   BREVO_SENDER_EMAIL   a sender verified in Brevo (e.g. code@yourdomain.com)
//   BREVO_SENDER_NAME    optional, default "Classmate"
//   PROXY_KEY            optional: shared with the web app's server so rate limits see the student's IP
// SUPABASE_URL and the service-role key are provided by Supabase itself.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle, type Mailer } from './app.ts';

const url = Deno.env.get('SUPABASE_URL')!;
// Older projects expose SUPABASE_SERVICE_ROLE_KEY; newer ones SUPABASE_SECRET_KEYS ({"default": "sb_secret_…"}).
let key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
if (!key) {
  try {
    key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? '';
  } catch {
    key = '';
  }
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const brevoKey = Deno.env.get('BREVO_API_KEY') ?? '';
const sender = Deno.env.get('BREVO_SENDER_EMAIL') ?? '';
const mail: Mailer = {
  configured: !!(brevoKey && sender),
  async send(to, m) {
    try {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': brevoKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { email: sender, name: Deno.env.get('BREVO_SENDER_NAME') || 'Classmate' },
          to: [{ email: to }],
          subject: m.subject,
          textContent: m.text,
          htmlContent: m.html,
          tags: ['sign-in-code'],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) console.error(`brevo ${r.status}: ${(await r.text()).slice(0, 200).replace(/[^\s@]+@[^\s@]+/g, '<email>')}`);
      return r.ok;
    } catch (e) {
      console.error(`brevo unreachable: ${(e as Error).message}`);
      return false;
    }
  },
};

Deno.serve((req) =>
  handle(req, { rpc: (fn, args) => db.rpc(fn, args) as unknown as ReturnType<Parameters<typeof handle>[1]['rpc']>, mail, log: (m) => console.error(m) }, { proxyKey: Deno.env.get('PROXY_KEY') || undefined }),
);
