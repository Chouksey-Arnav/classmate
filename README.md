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

## Checks

```bash
cd apps/mobile && npm run typecheck && npm test && npx expo-doctor
cd apps/web && npm run lint && npm run build
```
