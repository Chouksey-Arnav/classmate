# Classmate for Mac on the Mac App Store

Status (Dec 19, 2026): **the MAS build target exists and packages; it has never been signed, run in the App Sandbox,
or reviewed by Apple.** Nothing here says Apple will approve it. The DMG and Windows builds are unchanged.

Read the verdict first. The rest is the reference.

## The verdict

Auto mode is the product's centre, and it's the part Apple is least likely to accept in the Mac App Store.

| What Auto mode needs | In the App Sandbox | Source |
| --- | --- | --- |
| Post mouse and keyboard events (`CGEventPost`) | **Technically allowed**, with the *PostEvent* privilege (shown under Privacy & Security → Accessibility) | Apple DTS, [forum 820594](https://developer.apple.com/forums/thread/820594): "The APIs gated by the other two privileges _are_ compatible with the App Sandbox" |
| …and get it past App Review | **High risk.** An app was rejected twice under 2.4.5 for posting ⌘V, the reviewer saying "Accessibility features should not be used for non-accessibility purposes" (the developer's account; DTS didn't speak for App Review) | same thread |
| Read or press controls in other apps (Accessibility API: the browser's page tree, the focused text field) | **Not allowed** without temporary-exception entitlements | Apple DTS, [forum 780626](https://developer.apple.com/forums/thread/780626): "It's not possible for a sandboxed app to use the Accessibility privilege" |
| Ask the browser for its address (Apple Events, `tell application "Google Chrome"`) | **Not allowed** to arbitrary apps without a temporary exception; "the App Sandbox does not let you execute arbitrary AppleScripts" | Apple DTS, [forum 28605](https://developer.apple.com/forums/thread/28605) |
| Self-update from GitHub | **Forbidden** | [Guideline 2.4.5(vii)](https://developer.apple.com/app-store/review/guidelines/#2.4.5): "They must use the Mac App Store to distribute updates" |

So the App Store copy keeps the safe parts and says plainly what's missing:

- It **keeps** Auto mode's screen-and-pointer path (screenshot → model → click/type), behind the same "Let Classmate use
  your mouse and keyboard?" question and the same per-action safety gate. Underneath it asks macOS for **PostEvent**
  (the privilege a sandboxed app can hold) instead of full Accessibility.
- It **turns off**, never tries, and lists under Settings → Permissions → "Not in the App Store version":
  page clicks without the pointer, reading the browser's address (so saved-password sign-in refuses, which is the
  existing fail-closed path), the focused-field check in Classmate Voice (it pastes and also shows Copy), the DMG
  updater, and the tccutil "Fix it".
- A request that would have used the page tree ("click the Unit 3 link") goes to act mode, the screen path. The
  reason is logged (`[page-lane] App Store copy…`) and the limit is listed in Settings. It never switches to a method
  the student hasn't already allowed.

**My recommendation:** ship the full Classmate as the notarized direct download (Developer ID, which `npm run dist:mac`
already supports). Submit the App Store copy only after a signed MAS dev build passes the checklist below, and expect
a review conversation about Auto mode. If App Review refuses PostEvent, the only App Store-safe version is one
without Auto mode's hands (Learn, notes, tasks, voice, calendar). That's a product decision, not an engineering one.

## Compatibility matrix

Legend: **1** compatible · **2** compatible with an entitlement/permission · **3** needed code changes (done) ·
**4** potentially incompatible · **5** needs a signed device test or Apple's answer.

| Feature | Where | Class | What the MAS build does |
| --- | --- | --- | --- |
| App runs sandboxed | Electron MAS runtime | 2, 5 | `com.apple.security.app-sandbox`; helpers use `inherit`; app group added at signing by @electron/osx-sign |
| Mouse/keyboard events (Auto, chores, `<keys>`, dictation paste, copy_selection) | `hands/mac.ts` via `osascript` JXA | 4, 5 | Kept. Permission = PostEvent (`postEventAccess`). Runs in an `osascript` child, which inherits the sandbox and is attributed to Classmate. **Unproven under the sandbox; App Review risk** |
| Accessibility trust check / prompt | `permissions.ts` | 3 | `handsTrusted()`: Accessibility on direct, PostEvent on MAS |
| Read/press web page (read_page on the open tab, click_on_page, copy_from_page, page lane) | `hands/page.ts`, `pageLane.ts` | 4 | Off: `store` error with a plain reason; lane goes to act mode (logged); Test button hidden |
| Focused text field probe (Classmate Voice) | `hands/mac.ts` `focusProbe` | 4 | Off: answers "can't tell" → paste + Copy chip |
| Browser address (Apple Events) | `hands/mac.ts` `browserTab`, permission "browsers" | 4 | Off: `null`, permission `restricted`, row hidden, listed in Settings. Saved-password sign-in refuses (fails closed) |
| `read_page` with a URL (public fetch) | `agent.ts` | 2 | Works (network.client) |
| Open an app / a URL in a named browser | `launcher.ts`, `open -a` | 5 | Kept; `/usr/bin/open` in the sandbox must be tested. `~/Applications` isn't scanned (HOME is the container) |
| Installed-app scan | `installedApps.ts` | 5 | `/Applications` should be readable; `homedir()` is the container in the sandbox, so `~/Applications` comes back empty |
| Screenshots (Auto, Snap) | `screen.ts`, `desktopCapturer` | 2, 5 | Needs Screen & System Audio Recording. Electron warns "video capture may not work for some machines" in MAS |
| Microphone (wake word, questions, dictation) | ears window | 2 | `device.audio-input` + `NSMicrophoneUsageDescription` |
| Camera (paper) | pill | 2 | `device.camera` + `NSCameraUsageDescription` |
| "Tap Shift twice" | `modTaps.ts` (JXA polling key state) | 5 | Kept; reading modifier state should need no permission; test under the sandbox |
| Global shortcuts | `globalShortcut` | 1 | Unchanged (Carbon hot keys work sandboxed) |
| Whisper / Parakeet native ONNX | `asr/` utility process, `onnxruntime-node` arm64 | 2, 5 | `.node` + `.dylib` signed with the inherit entitlements; universal build copies the arm64 files as-is (`x64ArchFiles`). Intel → WebAssembly, as on the DMG |
| WebAssembly ASR, Vosk wake word | renderer | 1 | Unchanged (no hardened runtime, so no `cs.allow-jit` needed) |
| Model downloads (Whisper, Parakeet, Vosk) | `voiceModel.ts`, `wakeModel.ts` | 2, 5 | Written to `userData/models`, which is inside the container (`~/Library/Containers/app.classmate.desktop/Data/Library/Application Support/Classmate/models`), never the bundle. **Review risk, see 2.4.5(iv)** |
| Settings / state / notes | `store.ts` (`userData`) | 1 | In the container. Not migrated from a direct install (see Storage) |
| API keys, tokens, vault passwords | `secrets.ts` (safeStorage → Keychain) | 1, 5 | Apple-signed, so the Keychain path is used for everything (no ad-hoc stamp); test the first-launch prompt |
| Supabase account, sync, Realtime | `account.ts`, `sync.ts` | 2 | network.client |
| Anthropic / Gemini / Fish | `ai.ts` | 2 | network.client |
| Google OAuth (Calendar, Classroom, Gmail) | `calendar.ts` loopback server on 127.0.0.1 | 2, 5 | `network.server` for the one-shot listener |
| Account export (Save panel) | `index.ts` `account:export` | 2 | `files.user-selected.read-write` |
| Self-updater (DMG, SHA-256, hdiutil, bundle swap) | `updater.ts` | 3 | Off: status `unsupported` with "Updates come from the Mac App Store…"; `handOff` refuses on `isMas()` too |
| Permission reset (tccutil) | `permissions.ts` | 3 | Off: returns false, page shows the manual steps |
| Open at login | `index.ts` `applyLoginItem` | 3 | Default **off** in MAS (2.4.5(iii)); the onboarding and Settings toggles turn it on. Login Helper signed sandboxed |
| Notifications, tray, panels, fades | various | 1 | Unchanged |
| Windows / Linux behaviour | — | — | Unchanged: `channel()` is always `direct` there |

## Validated so far, and how

Done here, on Linux (no Apple credentials):

- `npm run typecheck`, `npm test` (276 tests, including `distribution.test.ts` and `masConfig.test.ts`), `npm run build`.
- `CLASSMATE_MAS_UNSIGNED=1 electron-builder --mac mas --arm64 --config build/mas.cjs` packaged `dist/mas-arm64/Classmate.app`
  from Electron's **MAS** runtime (no Squirrel/Mantle/ReactiveObjC frameworks). Its Info.plist has the bundle id,
  Education category, the three usage strings and `LSMinimumSystemVersion` 13.0. The packaged `package.json` carries
  `classmateDistribution: "mas"`, only darwin onnxruntime ships, and there's a `Classmate Login Helper.app`.
- `package.json` `build`, `unsigned.cjs`, `entitlements.mac.plist`, `afterPack.cjs` and the CI workflow are
  byte-identical to before (asserted in `masConfig.test.ts`).

**Not validated, nowhere:** a signed build, a sandboxed launch, any feature under the sandbox, a universal merge (needs
macOS `lipo`), a `.pkg`, App Store Connect validation, App Review. **No feature has been validated in an actual MAS
sandbox build.**

## Commands

| Command | Does | Needs |
| --- | --- | --- |
| `npm run pack:mas` | Unsigned MAS `.app` for inspection (default target: universal, which needs macOS; on Linux add `-- --arm64`) | Nothing |
| `npm run dist:mas:dev` | `mas-dev`: Apple Development signature + dev profile, this Mac's chip, `dist/mas-dev-<arch>/Classmate.app` | Mac, dev cert, dev profile |
| `npm run dist:mas` | `mas`: Apple Distribution signature + distribution profile, universal, then `dist/mas-universal/Classmate-mas-universal.pkg` | Mac, distribution + installer certs, distribution profile |

Signing settings come from environment variables or `apps/desktop/build/mas.local.json` (git-ignored; copy
`mas.local.example.json`). Every key is documented at the top of `build/mas.cjs`. A signed build without its profile stops
before building.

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

- Everything (`classmate.json`, `secrets.*`, `models/`; `updates/` is never created in this copy) lives in `app.getPath('userData')`, which
  in the sandbox is `~/Library/Containers/app.classmate.desktop/Data/Library/Application Support/Classmate`. No code
  path writes to the bundle.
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
| 2 | Updates | Settings → Updates says "Updates come from the Mac App Store…"; tray shows the version only; nothing in `userData/updates` |
| 3 | Permissions page | "Not in the App Store version" box lists four lines; no "Read the page address" row; no page Test box |
| 4 | Microphone | Prompt shows our text; "Hey Classmate" wakes; deny → mic feature says it's off; revoke in Settings → recovers after re-allow |
| 5 | Camera | Prompt shows our text; camera opens; deny/revoke handled |
| 6 | Screen | Turn on → System Settings; after Quit & Reopen, Auto mode's screenshot works; revoke → Auto refuses with the reason |
| 7 | Mouse/keyboard | "Use your mouse and keyboard?" → Allow → macOS PostEvent prompt; after switching on, a chore ("open a new tab") works. **Record the result: this is the big unknown** |
| 8 | Deny control | Don't allow → Auto, chores, `<keys>` all refuse with `CONTROL_DECLINED`; nothing moves |
| 9 | Auto confirm | A job reaching a final-looking button asks first; "Don't" → not clicked; Stop / Esc Esc stops |
| 10 | Page lane | "click the Unit 3 link" → act mode handles it; log shows `[page-lane] App Store copy`; no Accessibility API errors |
| 11 | Saved sign-in | Auto refuses to type a vault password (no address); says so |
| 12 | Dictation | Words paste into a text field and the Copy chip shows |
| 13 | Open apps | "open Notes", "open google.com in Chrome" work (or record the sandbox deny) |
| 14 | Network | Ask a question (Gemini/Claude), sign in to the Classmate account, tasks sync to iPhone/web |
| 15 | Google OAuth | Connect Calendar → browser → back; events show. Then Classroom and Gmail |
| 16 | Models | Download Whisper + Parakeet; files land in the container's `models/`; transcription runs natively (log `native ok`) on Apple Silicon, WASM on Intel |
| 17 | Keychain | Add an API key; relaunch twice; no repeated Keychain prompt |
| 18 | Login item | Off after onboarding unless toggled; toggle on → starts at next login; off → doesn't |
| 19 | Tap Shift twice | Classmate Voice opens |
| 20 | Export | Settings → Account → Export saves where you pick |
| 21 | Quit | No Classmate process left running (2.4.5(iii)) |
| 22 | Universal | `dist:mas` build installs and runs on one Apple Silicon and one Intel Mac (TestFlight) |

## App Store submission checklist

- **Name / subtitle**: "Classmate" may be taken; have a fallback. Don't promise features that are off in this copy.
- **Description**: describe Auto mode as what it is in this copy (it looks at the screen and clicks/types only on a job
  you start, and asks before anything final). Don't mention page clicks, saved-password sign-in or self-update.
- **Icon**: `resources/icon-mac.png` → 1024×1024 in App Store Connect; the bundle icon is generated from it.
- **Screenshots**: 16:10, from the MAS build (Home, Learn answer, Tasks, Auto mode with its confirmation card,
  Permissions page).
- **Category**: Education (already `public.app-category.education`).
- **Age rating**: answer the questionnaire honestly; it's for students, it connects to AI chat and the open web.
- **Privacy nutrition label**: from what the app really sends: account email (used to sign in), tasks/timer/switches
  (sync), questions, photos and screenshots to the AI provider the student picked (Anthropic or Google), Google data
  read on-device. Must match the privacy policy on the web app.
- **Third-party AI**: Guideline 5.1.2 requires saying where personal data goes and getting permission; check its
  current wording against the first-run flow before submitting.
- **Usage strings**: microphone and camera as shipped. `NSAppleEventsUsageDescription` is kept (you asked to preserve
  it), but this copy sends no Apple Events to browsers; if the reviewer asks, say it's for opening apps on request, or
  remove it.
- **Account**: if sign-in is optional, say so. Account deletion is in-app (Settings → Account → Delete), which 5.1.1(v)
  requires.
- **Demo account**: email-code sign-in can't be used by a reviewer without the inbox. Give them a reviewer account that
  accepts a fixed code (built for review only, server-side), or state that every reviewed feature works without signing in.
- **API keys**: if questions need the student's own key, the reviewer needs one, or a built-in key path. Decide which.
- **Export compliance**: `ITSAppUsesNonExemptEncryption` is not set. Answer the question in App Store Connect
  (HTTPS plus local AES-GCM for secrets); set the key once you know the answer.

### App Review notes (draft)

> Classmate is a study assistant for students. "Auto mode" can do on-screen steps the student asks for (for example,
> open their class page and fill in a worksheet they started). It only acts on a job the student starts, after they
> allow "Use your mouse and keyboard" in Classmate and the macOS Accessibility (event posting) switch. It asks the
> student before any final step (submit, send, buy, delete, start a test) and never does those on its own. A visible
> Stop control, Esc twice, and "Hey Classmate, stop" end it at once. It uses CGEventPost only; it does not use the
> Accessibility API to read other apps and sends no Apple Events. To try it: Settings → Permissions → allow both, then
> in the Classmate pill type "open a new tab". Microphone is for the "Hey Classmate" wake word (processed on the Mac),
> camera for photographing paper homework when asked. Speech models are downloaded once as data files checked
> against pinned SHA-256 hashes; no code is downloaded.

## App Review concerns (most to least likely)

1. **2.4.5 / Accessibility for non-accessibility use**: Auto mode posts events to control other apps. Documented
   rejections exist (forum 820594). Biggest risk; no engineering fix.
2. **2.4.5(iv) / 2.5.2, downloaded resources that add functionality**: speech models are downloaded after install.
   They're data (ONNX weights, pinned hashes), not code, but a reviewer may read them as adding voice features. Fallback:
   ship the default models in the bundle (large .pkg).
3. **"Controls other apps" isn't a sandbox use case at all**: Apple's archived App Sandbox Design Guide (quoted from
   memory, not re-fetched) lists apps that control other apps among those unsuitable for sandboxing, and reviewers
   still send developers to that guide (forum 763838).
4. **AI-generated homework**: "Finish it" mode writing homework may raise academic-integrity questions in review or
   age rating. The product rules (never submits on its own) help; say so in the notes.
5. **Gmail restricted scope**: Google requires verification + CASA for production `gmail.readonly`, separate from Apple.
6. **Reviewer access**: email-code sign-in and bring-your-own-key paths must work for the reviewer.
7. **Spawning `osascript`**: allowed for a sandboxed child, but unusual; a reviewer or static check may flag it. A native
   module calling `CGEventPost` directly would be cleaner (new native code, needs its own build and signing).

## Remaining blockers

1. Apple Developer credentials and a Mac to sign on. Without them, nothing past "it packages" can be proven.
2. The PostEvent question (test 7) on a real sandboxed build, then App Review's answer about Auto mode. If both go the
   wrong way, the App Store copy can't have Auto mode's hands.
3. Decisions for you: reviewer sign-in and API-key path, encryption answer, whether to bundle the speech models.
   (Bundle ID is decided: shared `app.classmate.desktop`.)
4. CI: the workflow doesn't build MAS (it would need the certificates as secrets). `npm run pack:mas -- --arm64` can run
   on Linux as a packaging smoke test if you want one added.
