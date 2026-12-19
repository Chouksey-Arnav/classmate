# Classmate for Mac on the Mac App Store

Status (Dec 19, 2026): **the MAS build target exists and packages; it has never been signed, run in the App Sandbox,
or reviewed by Apple.** Nothing here says Apple will approve it. The DMG and Windows builds behave as before, with one
fix that applies to them too: Classmate Voice's model downloads were 404ing and are re-pinned (same files).

Read the verdict first. The rest is the reference.

## The verdict

**Decided Dec 19, 2026: the App Store copy has no hands.** It never moves the mouse, presses keys, types or pastes
into other apps, and never runs `osascript`. Auto mode stays in the direct download (DMG, Windows installer).

Why: posting mouse and keyboard events is *technically* allowed in the sandbox, but App Review has rejected an app
twice for it under 2.4.5 ("Accessibility features should not be used for non-accessibility purposes", the developer's
account in [forum 820594](https://developer.apple.com/forums/thread/820594)). Reading other apps (the page tree, the
focused field) and sending Apple Events to browsers aren't allowed at all without temporary exceptions
([780626](https://developer.apple.com/forums/thread/780626), [28605](https://developer.apple.com/forums/thread/28605)).
Self-update is forbidden ([2.4.5(vii)](https://developer.apple.com/app-store/review/guidelines/#2.4.5)). Removing the
hands takes the biggest review risk off the table instead of arguing it.

What the App Store copy is: Learn and quick answers (typed, spoken, camera, "look at my screen"), notes, quizzes,
tasks and reminders, Pomodoro, memory, Google Calendar/Classroom/Gmail, links and routines (they only open pages and
apps), and Classmate Voice, which **copies** what you say for you to paste.

What it leaves out, never tries, and says in one place (Settings → Permissions → "Not in the App Store version"):

| Line the student sees | Rule (`src/shared/distribution.ts`) |
| --- | --- |
| Updates come from the Mac App Store. Open the App Store to get the newest Classmate. | `selfUpdate` |
| In the App Store version, Classmate Voice copies what you say instead of typing it. Press ⌘V to paste. | `focusProbe` (+ no paste) |
| This version of Classmate doesn't move your mouse or type in other apps, so Auto mode isn't included. | `pointerKeyboard` |
| Double-tap shortcuts aren't in the App Store version. Use a key combo instead. | `modifierTaps` |
| Classmate Voice understands English only in the App Store version. | `modelDownload` |

No line points to the direct download: "the full version is elsewhere" can read as a lite or demo version (2.2).
The Auto and Logins tabs, Auto settings, the "Use your mouse and keyboard" and Accessibility rows, and every
"…and Auto mode" phrase are hidden in this copy (`useNoHands` in `src/renderer/lib/api.ts`). The model is told it has
no hands (`NO_HANDS` in `prompts.ts`), so it never offers `<auto>`, `<do>`, `<keys>` or `<type>`, and the pill drops
those tags if one slips through. A chore or Auto job sent anyway ("open a new tab") is refused with the line above,
before any account, setup or AI check.

**Still not proven anywhere:** that this copy runs in a signed sandbox, or that Apple approves it. See the blockers.

## Compatibility matrix

Legend: **1** compatible · **2** compatible with an entitlement/permission · **3** needed code changes (done) ·
**4** not in this copy · **5** needs a signed device test.

| Feature | Where | Class | What the App Store copy does |
| --- | --- | --- | --- |
| App runs sandboxed | Electron MAS runtime | 2, 5 | `com.apple.security.app-sandbox`; helpers use `inherit`; app group added at signing by @electron/osx-sign |
| Mouse/keyboard (Auto, act, chores, page lane, `<keys>`/`<type>`/`<do>`, dictation paste, copy_selection) | `hands/store.ts` | 4 | `getHands()` returns store hands: every input action rejects with the `pointerKeyboard` line; `frontApp`/`browserTab`/`focusProbe` answer null. `startRun` and `handsMissing` refuse first. No `osascript` |
| Accessibility / "Use your mouse and keyboard" | `permissions.ts` | 3 | Both `restricted`: never asked, rows hidden, not in "Turn on all" or the missing list; `askForControl` never shows its dialog |
| Read/press web page, browser address | `hands/page.ts`, `pageLane.ts`, `permissions.ts` | 4 | Off, as before (`store` error, `browsers` restricted) |
| Classmate Voice | `typeDictation` in `index.ts` | 3 | Copies the words, shows the Copy chip and "Press ⌘V to paste it"; never pastes |
| "Tap Shift twice" | `modTaps.ts` | 4 | `tapsSupported()` false; the voice shortcut defaults to ⌥⇧D |
| Open an app | `hands/store.ts` `openApp` | 5 | `shell.openPath` on the `.app` in `/Applications`, `/System/Applications(/Utilities)`; no `open -a` |
| Open a page in a named browser | `launcher.ts` `openPage` | 3 | Opens in the usual browser (`shell.openExternal`) and says it couldn't pick the named one |
| Installed-app scan | `installedApps.ts` | 5 | `/Applications` should be readable; `~/Applications` is the container's (empty) |
| Screenshots ("look at my screen", Snap) | `desktopCapturer` | 2, 5 | Needs Screen & System Audio Recording. Electron warns "video capture may not work for some machines" in MAS |
| Microphone, camera | ears window, pill | 2 | `device.audio-input`, `device.camera` + usage strings |
| Global shortcuts | `globalShortcut` | 1 | Unchanged |
| Speech models | `modelsRoot.ts`, `voiceModel.ts`, `wakeModel.ts` | 3, 5 | **Built in**, read-only, from `Contents/Resources/models` (Vosk, Whisper small.en, Parakeet V2; 954 MB). Never downloaded: every download function refuses in this copy (2.4.5(iv)) |
| Native ONNX speech | `asr/` utility process | 2, 5 | `.node` + `.dylib` signed with the inherit entitlements; universal build keeps the arm64 files as-is (`x64ArchFiles`). Intel → WebAssembly |
| Sending anything to an AI service | `aiConsent.ts`, `ai.ts` | 3 | Asks once per service before the first request (5.1.2(i)): names who gets it and what goes. No → nothing sent. The Claude warm-up waits for the yes too |
| Settings / notes / secrets | `store.ts`, `secrets.ts` | 1, 5 | In the container; Keychain for secrets. Not migrated from a direct install |
| Supabase account, sync; Anthropic / Gemini | `account.ts`, `sync.ts`, `ai.ts` | 2 | network.client |
| Google OAuth | `calendar.ts` loopback on 127.0.0.1 | 2, 5 | `network.server` |
| Account export | Save panel | 2 | `files.user-selected.read-write` |
| Self-updater, tccutil reset | `updater.ts`, `permissions.ts` | 3 | Off (as before) |
| Open at login | `applyLoginItem` | 3 | Default off (2.4.5(iii)) |
| Windows / Linux / DMG | — | — | Unchanged: `channel()` is `direct` there |

## Validated so far, and how

Done here, on Linux (no Apple credentials):

- `npm run typecheck`, `npm test` (283 tests: `distribution`, `masConfig`, `noHandsPrompt`, `storeModels`, `aiConsent`,
  `account`), `npm run build`.
- The app run under xvfb with `CLASSMATE_DISTRIBUTION=mas` (the App Store limits on a direct build): nav without Auto
  and Logins; "open a new tab" and an Auto job both refused with the `pointerKeyboard` line; tap watcher off, voice
  shortcut ⌥⇧D; only Parakeet V2 offered; the five lines above in Settings. The direct run still has Auto, Logins,
  V2 + V3 and no lines.
- `node scripts/fetch-store-models.mts` downloaded all 12 model files and every SHA-256 matched (954 MB). This found
  that the old Parakeet revisions had vanished upstream, so **Classmate Voice downloads were 404ing in the direct
  download too**; both models are re-pinned to revisions serving byte-identical files (see `shared/parakeet.ts`).
- Earlier: an unsigned `electron-builder --mac mas --arm64` package from the MAS runtime, with the right Info.plist
  and stamp.

**Not validated, nowhere:** a signed build, a sandboxed launch, any feature under the sandbox, the models inside a
packaged bundle, a universal merge, a `.pkg`, App Store Connect validation, App Review.

## Commands

| Command | Does | Needs |
| --- | --- | --- |
| `npm run pack:mas` | Unsigned MAS `.app` for inspection (default target: universal, which needs macOS; on Linux add `-- --arm64`) | Nothing |
| `node scripts/fetch-store-models.mts` | Downloads the built-in speech models into `build/models` (git-ignored), checks every SHA-256, writes `manifest.json`. Kept files are re-hashed, not re-downloaded | ~1 GB of disk and download |
| `npm run dist:mas:dev` | Fetches the models, then `mas-dev`: Apple Development signature + dev profile, this Mac's chip, `dist/mas-dev-<arch>/Classmate.app` | Mac, dev cert, dev profile |
| `npm run dist:mas` | Fetches the models, then `mas`: Apple Distribution signature + distribution profile, universal, then `dist/mas-universal/Classmate-mas-universal.pkg` | Mac, distribution + installer certs, distribution profile |

Signing settings come from environment variables or `apps/desktop/build/mas.local.json` (git-ignored; copy
`mas.local.example.json`). Every key is documented at the top of `build/mas.cjs`. A signed build without its profile, or
with a model missing or truncated against `build/models/manifest.json`, stops before building. `pack:mas` includes the
models only if they're there.

## Signing and provisioning (one time, on the Apple account holder's side)

The Apple Developer account is whoever's team will be the seller (for the iPhone app that's the account in
`docs/APP_STORE.md`). Unlike the iPhone flow, **there's no cloud build here: signing happens on a Mac** that has the
certificates in its login Keychain.

1. **Apple Developer Program** membership ($99/yr) for the team.
2. **App ID**: Certificates, Identifiers & Profiles → Identifiers → + → App IDs → macOS, explicit bundle ID
   `app.classmate.desktop`. No extra capabilities are needed (the app group Electron uses is `TEAMID.app.classmate.desktop`,
   which is in the team's own prefix and needs no registration).
3. **Certificates** (Certificates → +), each made from a CSR on the signing Mac:
   - *Apple Development*: for `dist:mas:dev`.
   - *Apple Distribution*: signs the app for the store.
   - *Mac Installer Distribution*: signs the `.pkg` (electron-builder looks for "3rd Party Mac Developer Installer",
     the same certificate under its Keychain name).
4. **Devices**: register each test Mac (its Provisioning UDID: System Information → Hardware).
5. **Profiles**:
   - *macOS App Development* for `app.classmate.desktop`, with the dev cert and test Macs → `CLASSMATE_MAS_DEV_PROVISIONING_PROFILE`.
   - *Mac App Store Connect* (distribution) for `app.classmate.desktop` → `CLASSMATE_MAS_PROVISIONING_PROFILE`.
6. **App Store Connect record**: Apps → + → macOS, bundle ID `app.classmate.desktop`, SKU, primary language.

Keep `.p12`, `.cer` and `.provisionprofile` files out of the repo (the root `.gitignore` blocks them). Nothing in this
repo contains a Team ID or certificate name.

**Bundle ID (decided Dec 19, 2026): shared.** The App Store copy uses the same `app.classmate.desktop` as the DMG: one
identity for the student and the App Store record. The cost: on a Mac with both copies installed, macOS privacy
switches (Microphone, Camera, Screen Recording, Accessibility) and LaunchServices treat them as one app signed two ways,
so a switch flipped for one may not apply to the other, and "open Classmate" may start either. So: test the MAS build on
a Mac without the DMG copy (or remove it and run `tccutil reset All app.classmate.desktop` first), and tell students to
use one copy per Mac. The App Store Connect record's bundle ID can't change once it exists.

## Generating the MAS development build (exact steps)

On an Apple Silicon or Intel Mac with Xcode command-line tools:

```bash
cd apps/desktop && npm ci
```

```bash
cp build/mas.local.example.json build/mas.local.json
```

Edit `build/mas.local.json`: set your identity name and the two profile paths, and delete keys you don't use.

```bash
npm run dist:mas:dev
```

```bash
codesign -d --entitlements :- "dist/mas-dev-arm64/Classmate.app"
```

The entitlements must show `app-sandbox`, the app group `TEAMID.app.classmate.desktop`, and the keys in
`build/entitlements.mas.plist`. On an Intel Mac the folder is `mas-dev-x64`.

```bash
codesign --verify --deep --strict --verbose=2 "dist/mas-dev-arm64/Classmate.app"
```

Then move the app to `/Applications` and open it. A dev-signed MAS app runs only on Macs in the profile.

## Generating the App Store submission package (exact steps)

Only after the dev build passes the test checklist.

1. Bump `version` in `apps/desktop/package.json` (App Store Connect refuses a version or build number it already has).
2. Run:

```bash
cd apps/desktop && npm run dist:mas
```

3. Check the installer signature:

```bash
pkgutil --check-signature dist/mas-universal/Classmate-mas-universal.pkg
```

4. Upload with Apple's **Transporter** app (drag in the `.pkg`), or from the command line:

```bash
xcrun altool --validate-app -f dist/mas-universal/Classmate-mas-universal.pkg -t macos --apiKey KEY_ID --apiIssuer ISSUER_ID
```

```bash
xcrun altool --upload-app -f dist/mas-universal/Classmate-mas-universal.pkg -t macos --apiKey KEY_ID --apiIssuer ISSUER_ID
```

The App Store Connect API key (`AuthKey_KEY_ID.p8`) goes in `~/.appstoreconnect/private_keys/`, never in the repo.

5. TestFlight for Mac first, then the review submission with the notes below.

A successful `.pkg` and upload only means it was signed and packaged. Neither says the app works in the sandbox or will
pass review.

## Storage

- Everything the app writes (`classmate.json`, `secrets.*`; no `models/` or `updates/` in this copy) lives in
  `app.getPath('userData')`, which in the sandbox is
  `~/Library/Containers/app.classmate.desktop/Data/Library/Application Support/Classmate`.
- The speech models are read from the bundle (`Contents/Resources/models`), read-only. No code path writes there:
  downloads refuse, and "remove model" refuses, in this copy.
- **No migration from the DMG copy.** macOS can move files into a new container (`container-migration.plist`), but
  it *moves* them, which would break a DMG copy that's still installed. Students who sign in get their synced tasks,
  timer and switches back; notes, memories and keys stay with the copy that made them. Revisit if it matters.
- No security-scoped bookmarks: the only file access outside the container is the one-shot Save panel.

## Test checklist (signed `dist:mas:dev` build, real Mac)

Run on a Mac **without** the DMG Classmate (or with it removed and `tccutil reset All app.classmate.desktop` run first).
Keep Console.app open, filtered on `Sandbox` and `Classmate`, and note every `deny` line.

```bash
log stream --style compact --predicate 'eventMessage CONTAINS "Sandbox" AND eventMessage CONTAINS "Classmate"'
```

| # | Test | Pass when |
| --- | --- | --- |
| 1 | Launch | Opens; `codesign -d --entitlements` shows sandbox; Activity Monitor → Sandbox column says Yes for Classmate and helpers |
| 2 | No osascript | `log stream` and Activity Monitor show no `osascript`, `open`, `ps` or `tccutil` child at any point below |
| 3 | Updates | Settings → Updates says "Updates come from the Mac App Store…"; nothing in `userData/updates` |
| 4 | Permissions page | The "Not in the App Store version" box shows the five lines; no mouse/keyboard, Accessibility or page-address rows; "Turn on all" never opens the Accessibility pane |
| 5 | No Auto anywhere | No Auto or Logins tab; Settings has no Auto rows; asking "can you open my class page and fill in the worksheet" gets advice, not an offer to do it |
| 6 | Chore refused | Type "open a new tab" in the pill: the `pointerKeyboard` line shows; nothing moves |
| 7 | AI consent | First question → "Send your questions to Google Gemini?" (or the AI picked). Don't allow → "Nothing was sent", and Console shows no request to that host. Allow → answers; no second ask. Switch AI → asked again for the new one |
| 8 | Microphone | Prompt shows our text; "Hey Classmate" wakes with **no download** (models built in); deny/revoke handled |
| 9 | Speech models | No `models/` folder appears in the container; Whisper runs natively (log `native ok`) on Apple Silicon, WASM on Intel |
| 10 | Classmate Voice | Turn it on: ready at once (no download). ⌥⇧D, talk, ⌥⇧D → Copy chip + "Press ⌘V to paste it"; nothing is pasted for you; ⌘V pastes it |
| 11 | Camera | Prompt shows our text; camera opens; deny/revoke handled |
| 12 | Screen | "Look at my screen" asks for Screen Recording; after Quit & Reopen, it sees the screen |
| 13 | Open apps and links | "open Notes" opens Notes; "open google.com in Chrome" opens it in the usual browser and says so; a saved link opens |
| 14 | Network | Sign in to the Classmate account; tasks sync to iPhone/web |
| 15 | Google OAuth | Connect Calendar → browser → back; events show. Then Classroom and Gmail |
| 16 | Keychain | Add an API key; relaunch twice; no repeated Keychain prompt |
| 17 | Login item | Off after onboarding unless toggled; toggle on → starts at next login; off → doesn't |
| 18 | Export | Settings → Account → Export saves where you pick |
| 19 | Quit | No Classmate process left running (2.4.5(iii)) |
| 20 | Universal | `dist:mas` build installs and runs on one Apple Silicon and one Intel Mac (TestFlight); voice works on both |

## App Store submission checklist

- **Name / subtitle**: "Classmate" may be taken; have a fallback. Don't promise features that are off in this copy.
- **Description**: no Auto mode, no "types for you", no page clicks, saved-password sign-in or self-update. Classmate
  Voice "copies what you say, ready to paste".
- **Icon**: `resources/icon-mac.png` → 1024×1024 in App Store Connect; the bundle icon is generated from it.
- **Screenshots**: 16:10, from the MAS build (Home, a Learn answer with a diagram, Tasks, Notes, a quiz, Classmate Voice).
- **Category**: Education (already `public.app-category.education`).
- **Age rating**: answer the questionnaire honestly; it's for students, it connects to AI chat and the open web.
- **Privacy nutrition label**: from what the app really sends: account email (used to sign in), tasks/timer/switches
  (sync), questions, photos and screenshots to the AI provider the student picked (Anthropic or Google), Google data
  read on-device. Must match the privacy policy on the web app.
- **Third-party AI**: the consent question (`src/shared/aiConsent.ts`) asks before the first request to each service.
  Re-read Guideline 5.1.2(i)'s current wording against it before submitting; keep the copy in step with `buildContext`.
- **Usage strings**: microphone and camera as shipped. `NSAppleEventsUsageDescription` is still in Info.plist (kept
  from the DMG config), but this copy sends **no** Apple Events at all. A string for a permission the app never asks for
  invites a question; remove it from the MAS Info.plist before submitting (a one-line `extendInfo` override in
  `build/mas.cjs`) unless there's a reason to keep it.
- **Account**: if sign-in is optional, say so. Account deletion is in-app (Settings → Account → Delete), which 5.1.1(v)
  requires.
- **Reviewer sign-in**: sign-in is an emailed code. Make a dedicated mailbox (for example a new Gmail account used only
  for review), make the Classmate account with it, and put **that mailbox's login** in the review notes so the reviewer
  reads the code there. No fixed-code shortcut on the server: a code that always works is a back door, for anyone who
  finds it, for as long as it exists.
- **Reviewer AI**: every answer needs the student's own Gemini or Anthropic key (the server option has no auth yet:
  see `apps/web/src/app/api/chat/route.ts`). Give the reviewer a key in the notes: a **new** Gemini key on its own
  Google Cloud project with a small daily quota and a budget alert, deleted after review. See blocker 3 for why this
  is only a stopgap.
- **Export compliance**: `ITSAppUsesNonExemptEncryption` is not set. Answer the question in App Store Connect
  (HTTPS plus local AES-GCM for secrets); set the key once you know the answer.

### App Review notes (draft)

> Classmate is a study assistant for students: ask questions by typing, speaking or showing a photo, and get answers
> with diagrams, notes, quizzes and a task list with reminders. It does not control other apps: it never moves the
> mouse or types into other apps. Before the first question goes to an AI service, Classmate asks permission and says
> what is sent. To sign in, use [mailbox] / [password] to read the 6-digit code Classmate emails. To get answers, paste
> this Gemini key in Settings → AI: [key]. Microphone is for the "Hey Classmate" wake word and Classmate Voice
> (speech is recognised on the Mac with built-in models; nothing is downloaded after install), camera for photographing
> paper homework when asked, Screen Recording only when the student says "look at my screen".

## App Review concerns (most to least likely)

1. **Bring-your-own-key AI (2.1, 3.1.1 adjacent)**: the app's core does nothing until the user pastes an API key from
   Google or Anthropic, and Google's terms make Gemini keys 18+ while the app is for 14-18 year olds. A reviewer may
   call that incomplete, and it's a real problem for students regardless of review. Fix: a Classmate-run AI path with
   accounts and per-user limits (blocker 3).
2. **AI-generated homework**: answers and notes can do homework; age rating and academic-integrity questions are
   possible. Learn mode's explain-first rules help; say so if asked.
3. **App size (954 MB of models)**: allowed, but large. If it matters, Whisper small.en could be dropped for base.en
   (77 MB, more mistakes) at the cost of accuracy.
4. **Gmail restricted scope**: Google requires verification + CASA for production `gmail.readonly`, separate from Apple.
5. **Screen Recording**: asked only on "look at my screen"; reviewers sometimes question it. The usage is on request only.
6. **Hands**: gone from this copy, so 2.4.5 accessibility misuse shouldn't come up. If a reviewer sees Auto mode on the
   website, the answer is that it's only in the direct download.

## Remaining blockers

1. Apple Developer credentials and a Mac to sign on. Without them, nothing past "it packages" can be proven.
2. Run the test checklist on a signed `dist:mas:dev` build, especially 2 (no osascript), 7 (AI consent), 9-10 (built-in
   models) and 20 (universal).
3. **AI for students without a key.** Today every answer needs the user's own key, and the server path has no auth.
   The real fix is a Classmate AI route behind the existing Classmate account (session token check, per-user daily
   limits in Postgres, the model key only on the server). That's a backend project with its own privacy-policy change;
   not started. Until then, review runs on a throwaway key.
4. Decisions for you: the reviewer mailbox, the export-compliance answer, removing `NSAppleEventsUsageDescription` from
   the MAS build. (Bundle ID is decided: shared `app.classmate.desktop`.)
5. CI doesn't build MAS (it would need certificates). `npm run pack:mas -- --arm64` works on Linux as a packaging smoke
   test if you want one added.
