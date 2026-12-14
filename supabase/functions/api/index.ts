// Supabase Edge Function "api": wires app.ts to the database (service role) and to an SMTP server (Nodemailer) for
// the sign-in code emails. Deployed with verify_jwt = false: it does its own auth (Classmate session tokens, not
// Supabase JWTs).
//
// Secrets (Supabase → Edge Functions → Secrets):
//   SMTP_USER            the mailbox that sends the codes, e.g. a Gmail address made for Classmate
//   SMTP_PASS            its app password (Gmail: Google Account → Security → 2-Step Verification → App passwords)
//   SMTP_HOST            optional, default smtp.gmail.com
//   SMTP_PORT            optional, default 465. Supabase blocks outbound 25 and 587, so it must be an implicit-TLS port.
//   SMTP_FROM_NAME       optional, default "Classmate"
//   PROXY_KEY            optional: shared with the web app's server so rate limits see the student's IP
// SUPABASE_URL and the service-role key are provided by Supabase itself.
import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';
import { handle } from './app.ts';
import { smtpConfig, smtpMailer } from './mail.ts';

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

// The publishable (anon) key is public by design: it's what every Supabase web page ships. Devices use it only to
// listen for the empty "changed" pings on their account's secret channel (migration classmate_sync).
let anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
if (!anon) {
  try {
    anon = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default ?? '';
  } catch {
    anon = '';
  }
}
const realtime = url && anon ? { url: url.replace(/^http/, 'ws') + '/realtime/v1/websocket', key: anon } : null;

const smtp = smtpConfig((k) => Deno.env.get(k));
const mail = smtpMailer(smtp, (opts) => nodemailer.createTransport(opts), (m) => console.error(m));

Deno.serve((req) =>
  handle(req, { rpc: async (fn, args) => (await db.rpc(fn, args)) as Awaited<ReturnType<Parameters<typeof handle>[1]['rpc']>>, // a real Promise, not supabase-js's thenable
    mail, log: (m) => console.error(m), realtime }, { proxyKey: Deno.env.get('PROXY_KEY') || undefined }),
);
