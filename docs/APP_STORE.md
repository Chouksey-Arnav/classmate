# Getting Classmate for iPhone onto the App Store

The first App Store version is **Tasks + Focus timer only**. Everything else (Ask, Learn, Auto, Memory, voice) is
parked in `apps/mobile/src/later/` and is not in the app. This file covers how to ship that version through someone
else's Apple Developer account (yours: your uncle's).

## Straight answer: is sending him the GitHub repo enough?

**No.** A repo is source code. Apple needs a **signed build** uploaded to **App Store Connect**, plus a filled-in
listing. Someone has to:

1. Build and sign the app with **his** Apple team's certificates.
2. Upload it to **his** App Store Connect.
3. Fill in the listing, privacy answers and screenshots, then press Submit.

No Mac is needed for any of it: Expo's EAS builds and uploads in the cloud. Pick one of the two setups below.

> **Whose app is it?** On an individual account, the App Store shows **his name** as the seller, and legally it's his
> app. Apple only lets adults (18+) enrol, so this is the normal route for a younger founder. Later you can move the
> app to your own account with Apple's **App Transfer** (App Store Connect → App → App Information → Transfer App),
> keeping its reviews and users. Get a short written note between you two about who owns Classmate.

## Setup A (recommended): he gives you an API key once, you do the rest

He never shares his password or 2FA codes, and you can ship updates without him.

**He does (about 15 minutes):**
1. Be enrolled in the Apple Developer Program ($99/year): https://developer.apple.com/programs/
2. App Store Connect → **Apps → +  New App**: platform iOS, name (try `Classmate: Tasks & Focus` if `Classmate` is
   taken), language English, bundle ID **`app.classmate.ios`** (register it under Certificates, Identifiers & Profiles →
   Identifiers first if it isn't in the list; if Apple says it's taken, pick another and change `ios.bundleIdentifier`
   in `apps/mobile/app.json`), SKU `classmate-ios`.
3. App Store Connect → **Users and Access → Integrations → App Store Connect API → Team Keys → +**. Name it
   `EAS`, access **Admin** (EAS needs it to create the signing certificate; he can lower it to App Manager after the
   first build). Download the `.p8` file (only downloadable once) and send you, privately (not in GitHub, not in a
   group chat): the `.p8` file, the **Key ID**, the **Issuer ID**, and his **Team ID** (Membership details page).

**You do:**
1. Make a free Expo account at https://expo.dev and install nothing else: every command below runs with `npx`.
2. In `apps/mobile`, link the project (adds `extra.eas.projectId` to `app.json`; commit that change):
   ```bash
   npx eas-cli@latest init
   ```
3. Deploy `apps/web` (it serves `/privacy`, `/terms`, `/support`), e.g. on Vercel with root directory `apps/web`. Open
   `https://<your-domain>/privacy` and check it loads. Then tell the build where it lives (a release build refuses to
   start without an `https://` address, so a dead privacy link can't ship):
   ```bash
   npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_SITE_URL --value https://your-domain --visibility plaintext
   ```
4. Give EAS the key once. Choose iOS → production → **App Store Connect: Manage your API Key** → add the `.p8`,
   Key ID, Issuer ID. Then let it generate the **Distribution Certificate** and **Provisioning Profile**:
   ```bash
   npx eas-cli@latest credentials --platform ios
   ```
5. Build and upload in one go (about 20 minutes, in the cloud):
   ```bash
   npx eas-cli@latest build --platform ios --profile production --auto-submit
   ```
6. The build appears in App Store Connect → TestFlight after Apple processes it (10–30 min). Install it on a real
   iPhone through TestFlight and run the checklist at the bottom **before** submitting.

After the first time, updates are just step 5 (the build number goes up by itself: `eas.json` has `autoIncrement`).
The optional GitHub Action `.github/workflows/ios-release.yml` runs step 5 from the Actions tab once you add an
`EXPO_TOKEN` repository secret (expo.dev → Account settings → Access tokens).

## Setup B: he runs it himself

Only if he'd rather keep everything in his hands. He clones the repo, does Setup A's "You do" steps 1–5 himself, signing
in with his Apple ID when `eas build` asks. He has to be around for every update, so Setup A is better.

## What App Store Connect asks for (he or you, in the browser)

| Field | What to put |
| --- | --- |
| Category | Productivity (secondary: Education). **Not** the Kids category: that has extra rules this app doesn't need |
| Privacy Policy URL | `https://<your-domain>/privacy` |
| Support URL | `https://<your-domain>/support` |
| Age rating | Answer "None" to every content question → 4+. (Making an account asks the age range and refuses under 13; the app works fully without one) |
| Encryption | Already answered in the build (`ITSAppUsesNonExemptEncryption = false`), no question at upload |
| App Privacy ("nutrition label") | **Data collected: yes**, only when someone makes the optional account: *Email Address* (linked to user, App Functionality), *User ID* (linked, App Functionality), *Other User Content* = their tasks (linked, App Functionality). **Tracking: no**. Nothing else. This must match `ios.privacyManifests` in `app.json` (a test checks the manifest) |
| Screenshots | 6.9" iPhone, 1320 × 2868 (or 6.5", 1284 × 2778). 3–5 shots: Tasks with a few items, a task's reminder menu, Focus running, Tasks with the timer pinned at the bottom. Real screens from TestFlight, no mock-up phones with features the app lacks |
| Description | Say only what's there: tasks you type naturally ("bio test fri 8am"), reminders as notifications, Pomodoro focus timer that stays on screen, optional sync with the Classmate computer app. Don't mention AI, camera, voice or Auto mode |
| Review notes | "No sign-in is needed: every feature works without an account. The account is optional and only syncs tasks with our Mac/Windows app; sign-in is a 6-digit code sent to any email address. Notifications are requested the first time you add a task with a time or start a timer." |

## Where Apple is most likely to push back, and what's already done about it

Be honest with yourself here: **a to-do list + Pomodoro timer is one of the most crowded categories on the App
Store.** Guideline **4.2 (minimum functionality)** and **4.3 (spam / too similar to other apps)** are the real risk, not
the code. What helps: the natural-language input, the timer that follows you across the app, Focus started from a
task, and sync with the Classmate desktop app. Lead the description and screenshots with those. If it gets a 4.2/4.3
rejection, reply in Resolution Center explaining the desktop sync, and don't resubmit the same thing unchanged.

| Guideline | Status |
| --- | --- |
| 2.1 completeness | Release builds can't ship with dead legal links (`app.config.js`); no screens are half-built |
| 2.3.1 hidden features | Parked screens aren't routes and aren't bundled; only the logo intro plays (the long intro shows Camera Vision). Tests: `review.test.ts` |
| 2.5.2 / ITMS-90683 | Camera, audio, speech and clipboard modules removed, so no unused native code or purpose strings |
| 4.5.4 notifications | Asked at the moment it's needed, never at launch; optional; nothing promotional |
| 5.1.1(i) privacy policy | Linked in Settings; privacy policy updated Dec 19 to describe the iPhone app exactly |
| 5.1.1(v) account deletion | Settings → Account → Delete my account |
| 4.8 Sign in with Apple | Not required: no third-party/social sign-in, only an email code |
| Privacy manifest | Matches what an account syncs (email, user ID, tasks); tracking off |

Run the guards any time: `cd apps/mobile && npm test && npx tsc --noEmit`.

## Test on a real iPhone before you press Submit

- [ ] Fresh install → logo intro → "Get started" → Tasks.
- [ ] Type "test in 2 min" → iOS asks for notifications → allow → lock the phone → the reminder arrives in 2 minutes.
- [ ] Tap that notification → the app opens on Tasks.
- [ ] Long-press a task → In 1 hour / Tonight / Tomorrow → the 🔔 shows; "No reminder" removes it; Delete works.
- [ ] Tap ▶ on a task → Focus opens with the task's name and 25:00 counting down.
- [ ] Go to Tasks → the timer is pinned above the tab bar and keeps counting; pause/resume from it; tap it → Focus.
- [ ] Start a 15-minute sprint, close the app fully, wait → the break notification arrives; tapping it opens Focus.
- [ ] Settings → Privacy Policy, Terms, Support all open real pages (not localhost).
- [ ] Settings → Notifications shows the right state after turning them off in iOS Settings and coming back.
- [ ] Optional: sign in with an email code, see tasks from the desktop app, then Delete my account.
- [ ] Turn on VoiceOver and largest Dynamic Type: every button reads out and nothing is cut off.
