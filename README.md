# Classmate

Your study companion, ready. An iPhone app for students: quick answers it can read aloud (iPhone voice, or a natural Fish Audio voice with a free key), snap-a-worksheet help (Learn mode), a memory that you can see and edit, quick links, a Plan tab (reminders, due dates, Pomodoro), diagrams and quizzes it draws when they help, and Auto mode (plan and prep).

**Guided steps, never shortcuts.**

## Repo layout

| Path | What it is |
| --- | --- |
| `apps/mobile` | iOS app: Expo SDK 58, Expo Router, TypeScript |
| `apps/web` | Landing page, privacy and terms pages, and the backend (`/api/chat`): Next.js 16 |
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

## Environment variables

| Where | Name | Required | What |
| --- | --- | --- | --- |
| `apps/web` (Vercel) | `GEMINI_API_KEY` | Yes | Server-side model key. Use a project with billing on (paid tier) so Google doesn't train on prompts, as the privacy policy promises. |
| `apps/web` (Vercel) | `SUPPORT_EMAIL` | Yes (production deploy fails without it) | Contact on `/privacy`, `/terms`, `/support`. |
| `apps/web` (Vercel) | `SITE_URL` | Yes | Public site URL for metadata, e.g. `https://classmate.app`. |
| `apps/web` (Vercel) | `REPORT_WEBHOOK_URL` | Strongly recommended | Slack/Discord webhook that receives every in-app Report. |
| `apps/web` (Vercel) | `MODEL_FAST`, `MODEL_SMART`, `MODEL_DEEP` | No | Model overrides. |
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
