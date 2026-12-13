# Classmate accounts (Supabase)

The whole server side of sign-in, profile and sync. One Postgres database, one Edge Function. No Supabase Auth, no
Firebase: the account is keyed by a **fingerprint of the email, never the email itself** (see `migrations/` header).

| Path | What |
| --- | --- |
| `migrations/20261213000000_classmate_accounts.sql` | Tables, RLS lock-down, the Vault pepper, sign-in/sign-up/session SQL |
| `migrations/20261213000100_classmate_account_api.sql` | Profile, devices, focus, export, delete as `cm_*` functions |
| `functions/api/rules.ts` | **The allow-list** of what may be stored. Imported by the desktop app too. Pure. |
| `functions/api/app.ts` | The HTTP API (routes listed at the top). Runtime-free, so it's testable in Node |
| `functions/api/index.ts` | Deno entry: service-role client + Brevo mailer |
| `tests/run.sh` | Throwaway local Postgres → both migrations → full API test (sign-up, lockout, revoke, delete…) |

## Security model (why it's built this way)
- **Nothing is reachable from a browser or with the anon key.** Every table has RLS on with no policies, and
  `anon`/`authenticated` have no grants. Every `cm_*` function is `security definer`, `search_path = ''`, and
  executable by `service_role` only. The Edge Function is the only door.
- **Email:** HMAC-SHA256(lower(email), pepper). The pepper is generated *inside* the database into Supabase Vault by
  the first migration: no person, file or chat ever sees it. Rotating it signs everyone out and orphans every account.
- **Codes:** 6 digits, 10 minutes, stored as an HMAC, 5 wrong tries kill the code, a new code kills the old one,
  1 code per 45 s and 5 per hour per address, 20 per hour and 40 checks per hour per IP fingerprint.
- **Sessions:** 32 random bytes (`cm_…`), only the SHA-256 is stored, 90 days sliding, revocable per device.
- **No account enumeration before the code:** `/auth/start` answers the same for known and unknown addresses.
- **Under 13:** refused (COPPA). Age is a self-declared band (13–17 / 18+), stored for Gemini/Anthropic terms gating.
- **Web:** the browser never holds the token. `apps/web/src/app/api/account/[...path]` keeps it in an httpOnly,
  Secure, SameSite=Lax cookie scoped to `/api/account`, and writes need `x-classmate: 1` (CSRF guard).

## Live project
Supabase project `classmate` (ref `fswtipaajefyxgqdbfop`, us-west-2, org "Classmate AI Agent"). Both migrations
and the `api` function (v1, JWT verification off) are deployed. API: `https://fswtipaajefyxgqdbfop.supabase.co/functions/v1/api`. It is the
default in the desktop build and the web proxy; `CLASSMATE_API_URL` overrides it.
Still needed: the Brevo secrets (step 5). Until then `/auth/start` answers `503 email_not_configured`.

## Switching it on (one time)
1. **Create the project** (Supabase dashboard or the MCP connector), any region near your students.
2. **Apply the migrations** in order (dashboard SQL editor, `supabase db push`, or the MCP `apply_migration`).
3. **Deploy the function** `api` from `functions/api` with **JWT verification off** (it does its own auth):
   `supabase functions deploy api --no-verify-jwt`.
4. **Brevo:** Senders, Domains & Dedicated IPs → add and verify a sender (ideally your own domain with DKIM/DMARC,
   or codes land in spam). Settings → turn **off** open and click tracking for transactional email (the code email
   has no links anyway). SMTP & API → API keys → create a v3 key.
5. **Function secrets** (Edge Functions → Secrets): `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, optional
   `BREVO_SENDER_NAME` ("Classmate"), optional `PROXY_KEY` (any long random string; put the same value in Netlify).
   Without the Brevo pair, `/auth/start` answers `503 email_not_configured` instead of pretending.
6. **Point the apps at it.** The URL is `https://<project-ref>.supabase.co/functions/v1/api`.
   - Desktop: GitHub → Settings → Secrets and variables → Actions → **Variables** → `CLASSMATE_API_URL`.
     (Dev: `CLASSMATE_API_URL=… npm run dev`; `http://localhost` is allowed only in unpackaged builds.)
   - Web (Netlify → Site configuration → Environment variables): `CLASSMATE_API_URL`, and `PROXY_KEY` if set above.
7. Smoke test: `curl https://<ref>.supabase.co/functions/v1/api/config` → `{"termsVersion":…}`.

## Changing what's stored
Add the key to `SYNCED_SETTINGS` in `rules.ts` (switches and numbers only, never free text), update the privacy
policy (`apps/web/src/app/privacy/page.tsx`) and the "What your account keeps" text in `AppShell.tsx` in the same
change, and run `apps/desktop` tests (they fail if a personal setting would sync) and `tests/run.sh`.
