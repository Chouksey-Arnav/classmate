# Classmate desktop: token-saver map

Electron 45 + electron-vite + React 19 + Tailwind 4 + motion. macOS first, Windows next (`docs/WINDOWS.md`).
Every file starts with a comment saying what it owns: read the first 3 lines before opening the whole thing.

## Commands
```
npm run typecheck   # tsc, must be clean
npm test            # node --test over src/shared/__tests__ (pure modules only)
npm run build       # copies ORT wasm → resources/ort, electron-vite build, prunes the duplicate wasm
npm run dev         # hot reload
```
CI (`.github/workflows/desktop-mac.yml`) runs typecheck, test, then `npm run dist:mac:unsigned` → DMG artifacts.

## Where things live
| Need to change… | File |
| --- | --- |
| Settings fields + defaults | `src/shared/types.ts` (`Settings`) + `src/main/store.ts` (defaults) |
| A new IPC call | handler in `src/main/index.ts` (`handle('x:y', …)`) **and** allow-list it in `src/preload/index.ts` (`INVOKE` / `EVENTS`), or the renderer gets "Blocked channel" |
| Windows (size, placement, always-on-top) | `src/main/windows.ts` |
| Things said/typed that never hit the model ("open my notes", "note: …", "pomodoro 50/10") | `src/shared/intents.ts` |
| Tags the model writes that become actions (`<note>`, `<event>`, `<open>`, `<auto>`…) | `src/shared/actions.ts`, documented to the model in `src/shared/prompts.ts` |
| What the model is told (voice, learn, auto, notes rules) | `src/shared/prompts.ts`; context per request in `src/main/context.ts` |
| Auto mode loop (Claude computer use) | `src/main/agent.ts`; per-action safety gate `src/shared/safety.ts` |
| Cursor / keyboard per OS | `src/main/hands/{mac,win,linux}.ts` |
| Permissions (one-click "Turn on all", missing list for Home) | `src/main/permissions.ts` |
| Reminders, Pomodoro, timers | `src/main/scheduler.ts`; floating clock `src/renderer/surfaces/TimerChip.tsx`; menu-bar countdown + sidebar `TimerLine` |
| Quiz mode (validation, fair A/B/C/D key) | `src/shared/quiz.ts` (pure); `createQuiz` in `src/main/index.ts`; panel `src/renderer/surfaces/QuizPanel.tsx` |
| Tasks ⇄ Google Calendar (two-way) | rules `src/shared/taskSync.ts` (pure); network `src/main/taskCalendar.ts` + `calendar.ts` |
| The pill / hub (camera, snap, answers, cards) | `src/renderer/surfaces/Presence.tsx` (big; grep for the component) |
| The app window (Home, Notes, Tasks, Auto, Settings, Onboarding) | `src/renderer/surfaces/AppShell.tsx` (one file, one function per page) |
| Shared UI controls | `src/renderer/components/ui.tsx` |
| Brand animations + sounds (verbatim from classmate-animations) | `src/renderer/brand/` — don't edit here |
| Natural-language dates ("essay MON") | `../mobile/src/lib/plan/when.ts` (shared, pure) |

## Voice pipeline (how hearing works)
1. Hidden `ears` window (`src/renderer/ears.ts`, CSP allows `wasm-unsafe-eval`) owns the mic.
2. `src/renderer/lib/wake.ts`: optional Vosk wake word ("Hey Classmate") → capture with 1.2 s pre-roll.
   Turn end by energy VAD (`src/shared/vad.ts`: 1.4 s silence, 30 s cap, ignores clicks).
3. Whisper base.en int8 (`src/renderer/lib/transcribe.ts`, transformers.js on WASM) transcribes; falls back to Vosk text.
4. Models are downloaded once into userData with pinned SHA-256 (`src/main/voiceModel.ts`, `src/main/wakeModel.ts`)
   and served over `classmate-model://` (vosk | whisper | ort). The ORT runtime ships in `resources/ort`, which is
   `asarUnpack`ed: in a packaged app the handler reads `app.asar.unpacked/…` explicitly.
5. End-to-end test without a human (works on Linux under xvfb, also against a packaged build):
   `CLASSMATE_VOICE_SELFTEST=3000 xvfb-run -a npx electron . --no-sandbox --use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=speech.wav`
   → logs `[voice-selftest]` events, exit 0 when a non-empty command was heard. Needs the Whisper model in
   `~/.config/Classmate/models/whisper-base.en` and `accurateVoice: true`, `onboarded: true` in `classmate.json`.

## Gotchas (each one cost real time)
- **Snap/clicks on the pill did nothing**: macOS swallows the first click on an inactive window. Every window has
  `acceptFirstMouse: true` (`windows.ts` `base`). Don't remove it.
- **"On in System Settings, off in Classmate"**: macOS ties Screen Recording/Accessibility to the code signature at
  grant time. Builds before Dec 13 01:33 UTC were keyed to their exact hash, so those switches look on but don't apply
  to newer builds. `permissions.ts` `resetPermission` (tccutil reset for `app.classmate.desktop`) + the "Fix it" row
  on the Permissions page clear it. Screen Recording also needs an app restart after a fresh grant.
- **The pill vanished over Safari / full-screen apps**: `setVisibleOnAllWorkspaces` flips the process type and hides the
  window and Dock icon for a moment every call; it used to run every 4 s. Floating windows are now `type: 'panel'` on
  macOS and call it once (`windows.ts` `float`). Never put it back on a timer.
- A reused window loaded with a new `#hash` (quiz panel) is a same-page hash change, not a reload: listen to `hashchange`.
- The pill window auto-sizes to its content (`presence:size`); make the content small, never the window.
- No React StrictMode: effects with cleanup side effects (e.g. deleting a blank new note) rely on single mount.
- `window:open` targets a window that may be loading: wait for `did-finish-load` before `send` (see index.ts).
- `@huggingface/transformers` is a devDependency on purpose: it's bundled into the renderer, so electron-builder
  must not package its node-side deps (onnxruntime-node, sharp).
- The app window is destroyed on close, so its launch animation (`LaunchSequenceOverlay`) plays on each open;
  the pill plays a short `WakeLogoRibbon` boot on each app start.
- Screenshot the real UI: Playwright `_electron.launch({ executablePath: 'node_modules/electron/dist/electron', args: ['.', '--no-sandbox'] })`
  under `xvfb-run`, then pick the window whose URL ends in `#app`.

## Product lines that are decided (see docs/PRODUCT.md before changing)
- Auto mode may write homework (Settings: "Finish it" default, or "Set it up, I write it"), but **never on its own** submits,
  sends, buys, deletes, or takes a live quiz/test. The student reviews and hands it in.
- The model never sees a vault password (`src/shared/vault.ts`).
- Privacy copy must stay literally true.
