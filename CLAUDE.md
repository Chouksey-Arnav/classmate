# Classmate: master notes for Claude

Read this first, then the CLAUDE.md of the app you're touching. It exists to save tokens: it tells you where
things are so you don't have to grep the whole repo.

## Repo map
| Path | What | Read next |
| --- | --- | --- |
| `apps/desktop` | Electron app for macOS + Windows (the main product right now) | `apps/desktop/CLAUDE.md` |
| `apps/mobile` | Expo iPhone app. **App Store build = Tasks + Focus timer only** (Dec 19); AI/camera/voice screens are parked in `src/later/` (not routes, not bundled) | `apps/mobile/AGENTS.md`, `docs/APP_STORE.md` |
| `apps/web` | Next.js landing page, privacy/terms, iPhone backend `/api/chat` | `apps/web/AGENTS.md` |
| `brand/animations` | Original intro videos | — |
| `supabase` | Accounts: Postgres migrations + the `api` Edge Function (email-code sign-in via Nodemailer/SMTP, profile, sync) | `supabase/README.md` |
| `docs/PRODUCT.md` | Every product decision and *why*. Check it before changing behaviour | — |
| `docs/VOICE.md` | How the speech model was chosen and how to re-measure it (WER + speed) | — |
| `docs/WINDOWS.md` | Plan and checklist for the Windows build | — |
| `docs/MAC_APP_STORE.md` | Mac App Store build of the desktop app: the no-hands App Store copy (decided Dec 19), built-in speech models, AI consent, compatibility matrix, signing, commands, test + review checklists | — |
| `docs/APP_STORE.md` | How the iPhone app gets onto the App Store with someone else's developer account, step by step | — |
| `.github/workflows/desktop-mac.yml` | Builds ad-hoc signed DMGs (arm64 + x64) and unsigned Windows installers (x64 + arm64, installed/updated/uninstalled on a Windows runner) on every push/PR touching `apps/desktop`; publishes one release with both on `main`. Don't rename it: the version comes from its run number | — |

Animations/sounds come from the separate repo `chouksey-arnav/classmate-animations`. They're copied verbatim into
`apps/desktop/src/renderer/brand/` (each file says which commit). Edit there first, then re-copy.

## Shared code across apps
`supabase/functions/api/rules.ts` is the allow-list of what an account may store; the desktop app imports it (pure).

Desktop imports pure modules from mobile by relative path (no package): `apps/mobile/src/lib/plan/when.ts`
(natural-language dates: "essay MON", "fri 3pm", "in 20 min"), `apps/mobile/src/lib/voice/fish.ts`,
`apps/mobile/src/lib/ai/rich.ts`. Keep those files free of React Native imports. (They stay in `src/lib` even while the
iPhone build doesn't use them: Metro only bundles what `src/app` imports.)

## Not ours
`chouksey-arnav/Jarvis` may be attached to a session for ideas. It is AGPL-3.0: read it, never copy its code into
Classmate, and never change it unless the user asks.

## Rules
- Branch work goes on the branch you were given; never push to `main` without being asked.
- Commit attribution and PR body footers come from the session's instructions; never put a model name in commits,
  PRs or code.
- Before saying "done": `cd apps/desktop && npm run typecheck && npm test && npm run build`.
- The student is the user. Copy is short, plain, second person, no jargon. Don't advertise a feature that isn't built.
- Privacy promises in UI copy must be literally true (see the Permissions copy in `AppShell.tsx`).
