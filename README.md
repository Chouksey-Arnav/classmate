# Classmate

Your study companion, ready. An iPhone app (and a Mac/Windows desktop app, built but not yet released) for students: quick answers it can read aloud (iPhone voice, or a natural Fish Audio voice with a free key), snap-a-worksheet help (Learn mode), a memory that you can see and edit, quick links, a Plan tab (reminders, due dates, Pomodoro), diagrams and quizzes it draws when they help, and Auto mode (plan and prep).

**Guided steps, never shortcuts.**

## Repo layout

| Path | What it is |
| --- | --- |
| `apps/mobile` | iOS app: Expo SDK 58, Expo Router, TypeScript |
| `apps/desktop` | macOS/Windows app: Electron, React, TypeScript. Hey Classmate, Learn, Auto mode on your screen, Notes, tasks, quick links, Logins vault |
| `apps/web` | Landing page (Mac download), privacy and terms pages, and the iPhone backend (`/api/chat`): Next.js 16 |
| `brand/animations` | The original intro animations (.webm). The app ships H.264 `.mp4` copies because iOS can't reliably play VP9 WebM |
| `docs/PRODUCT.md` | Product decisions, guardrails, and the reasons behind them. **Read this first.** |
| `docs/ROADMAP.md` | The 20-day plan to App Store submission |

## Run it

Backend and landing page:

```bash
cd apps/web
cp .env.example .env.local   # add GEMINI_API_KEY (see the launch blocker in docs/PRODUCT.md)
npm install
npm run dev                  # http://localhost:3000
```

Mobile:

```bash
cd apps/mobile
npm install
EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:3000 npx expo start
```

Camera and video use native modules. Use a development build (`npx eas-cli@latest build --profile development`). Expo Go may not include everything.

Desktop (macOS/Windows):

```bash
cd apps/desktop
npm install
npm run dev                  # paste your own Claude API key in onboarding
npm test && npm run typecheck
npm run dist:mac             # notarized DMG: needs a Developer ID cert + APPLE_ID/APPLE_APP_SPECIFIC_PASSWORD/APPLE_TEAM_ID
npm run dist:mac:unsigned    # free test DMG, ad-hoc signed (what CI publishes)
npm run dist:win             # NSIS installer
```

The Mac build can't go on the Mac App Store, because cursor control needs Accessibility (see "Desktop app" in `docs/PRODUCT.md`). "Hey Classmate" downloads a ~40 MB on-device speech model the first time it's turned on in Settings → Voice, and "Accurate hearing" (Whisper, recommended) a ~77 MB one. Both run on the computer. Code map for contributors and agents: `apps/desktop/CLAUDE.md`. Windows plan: `docs/WINDOWS.md`.

## Deploy the website on a free subdomain (no domain needed)

The site is the Next.js app in `apps/web`. Deploying the repo root gives a **404**, because there's no app there.

**Vercel:** Add New → Project → import `chouksey-arnav/classmate` → **Root Directory: `apps/web`** (click Edit next to it) → add `SUPPORT_EMAIL` under Environment Variables → Deploy. You get `https://<project>.vercel.app`. A production deploy without `SUPPORT_EMAIL` fails on purpose (see `apps/web/next.config.ts`).

**Netlify:** Add new site → Import from Git → pick the repo. `netlify.toml` already points it at `apps/web`. Add `SUPPORT_EMAIL` in Site configuration → Environment variables.

The website only explains and downloads. All the functionality is in the app.

## Mac app download (.dmg)

`.github/workflows/desktop-mac.yml` builds the DMGs on GitHub's macOS runner (a DMG can't be built on Linux):
- Every push or PR touching `apps/desktop`: build, test, check that the app launches, DMGs attached to the run (Actions tab → the run → Artifacts).
- Every merge to `main` touching `apps/desktop`, or Actions → "Desktop (macOS DMG)" → Run workflow: also publishes GitHub Release `desktop-v<version>`. The website's Download buttons point at `releases/latest/download/Classmate-mac-arm64.dmg` / `-x64.dmg`, so they always serve the newest build. Bump `version` in `apps/desktop/package.json` for a new release; re-running the same version replaces the files.

These builds are **ad-hoc signed, not notarized** (no Apple Developer account needed). macOS blocks the first open: System Settings → Privacy & Security → Open Anyway. Each new build has a new signature, so macOS may ask for Accessibility/Screen Recording again after an update. To make "Classmate account" work in the Mac app, set the repo variable `CLASSMATE_BACKEND_URL` (Settings → Secrets and variables → Actions → Variables) to your deployed site, e.g. `https://classmate-xyz.vercel.app`; without it, that option says it's unavailable instead of calling a domain we don't own.

Local unsigned build on a Mac: `cd apps/desktop && npm run dist:mac:unsigned`.

## Environment variables

| Where | Name | Required | What |
| --- | --- | --- | --- |
| `apps/web` (Vercel) | `GEMINI_API_KEY` | Yes | Server-side model key. Use a project with billing on (paid tier) so Google doesn't train on prompts, as the privacy policy promises. |
| `apps/web` (Vercel) | `SUPPORT_EMAIL` | Yes (production deploy fails without it) | Contact on `/privacy`, `/terms`, `/support`. |
| `apps/web` (Vercel) | `SITE_URL` | Yes | Public site URL for metadata, e.g. `https://classmate.app`. |
| `apps/web` (Vercel) | `REPORT_WEBHOOK_URL` | Strongly recommended | Slack/Discord webhook that receives every in-app Report. |
| `apps/web` (Vercel) | `MODEL_FAST`, `MODEL_SMART`, `MODEL_DEEP` | No | Model overrides. |
| GitHub Actions (desktop) | `CLASSMATE_GOOGLE_CLIENT_ID` (variable), `CLASSMATE_GOOGLE_CLIENT_SECRET` (secret) | Recommended | A Google OAuth "Desktop app" client baked into DMG builds, so students just click Connect Google Calendar instead of making their own. |
| `apps/mobile` (EAS) | `EXPO_PUBLIC_API_URL` | Yes (preview/production builds fail without `https://`) | The deployed `apps/web`. |
| `apps/mobile` (EAS) | `EXPO_PUBLIC_SITE_URL` | No | Legal/support pages, if on another domain than the API. |

`EXPO_PUBLIC_*` values are compiled into the app: never put a secret in one. Templates: `apps/web/.env.example`, `apps/mobile/.env.example`.

## Ship to the App Store

```bash
cd apps/mobile
npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_API_URL --value https://your-domain
npx eas-cli@latest build --platform ios --profile production
npx eas-cli@latest submit --platform ios --profile production
```

Before submitting, read "App Store compliance pass" in `docs/PRODUCT.md`: it lists what's fixed and what only you can do.

## Checks

```bash
cd apps/mobile && npm run typecheck && npm test && npx expo-doctor
cd apps/web && npm run lint && npm run build
```
