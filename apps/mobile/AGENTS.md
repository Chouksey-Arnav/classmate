# Classmate iPhone: what ships

**The App Store build is Tasks + Focus timer only** (decided Dec 19, 2026). Read `../../docs/APP_STORE.md` before
changing what ships.

| Need to change… | File |
| --- | --- |
| Tabs + the timer pinned above the tab bar on every screen but Focus | `src/app/(tabs)/_layout.tsx`, `src/components/MiniTimer.tsx` (`useNow`) |
| Tasks (type anything, ▶ = Pomodoro on that task, long-press = reminder time / delete) | `src/app/(tabs)/index.tsx`; side effects `src/lib/plan/actions.ts` (`remindTask`, `focusOn`) |
| Focus (Pomodoro presets, plain timer, "next on your list") | `src/app/(tabs)/focus.tsx`; timing `src/lib/plan/pomodoro.ts` (pure) |
| Notifications (asked on first reminder/timer, never at launch; tap opens Tasks or Focus) | `src/lib/notify.ts`; routing `src/lib/plan/route.ts` (pure); tap handler in `src/app/_layout.tsx` |
| App Review guards (routes, no parked features, no camera/mic strings, https site URL, privacy manifest) | `src/lib/__tests__/review.test.ts` — run `npm test` |
| Parked features (Ask, Learn/camera, Auto, Memory, voice, own key) | `src/later/` (see its README). Not routes, not bundled, excluded from tsc |

This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
