# Classmate: product decisions

This file records the decisions behind the scaffold. Each one exists because the obvious version would get the app rejected, banned, or sued.

## Launch blockers (fix before submitting)

### 1. Model provider terms vs. a teen audience
Google's Gemini API terms (ai.google.dev/gemini-api/terms, checked Dec 2026) say:
> "You must be 18 years of age or older to use the APIs."
> "You also will not use the Services as part of a website, application, or other service … that is directed towards or is likely to be accessed by individuals under the age of 18."

A study app for high schoolers is exactly that. So:
- **Bring-your-own Gemini key cannot be the product.** Most students are under 18 and can't agree to those terms, and almost none of them have a key anyway, so the onboarding would lose them.
- **What we ship instead (Dec 2026):** an *optional* "Use your own free Gemini key" flow (`src/app/key.tsx`), gated on "I'm 18 or older", with a step-by-step Google AI Studio walkthrough, paste-from-clipboard, and live verification. The key sits in the iOS Keychain and the phone calls Google directly, so it truly never reaches us. This lowers our bill only for adult users (seniors who turned 18, college students, parents). It does **not** remove this blocker: the under-18 majority still runs on our backend.
- **Production goes through our backend** (`apps/web/src/app/api/chat`). The provider lives in one file (`apps/web/src/lib/provider.ts`). Before launch, switch to a provider or plan whose terms explicitly allow a teen-facing product, and get that confirmed in writing or by counsel. Nothing else in the app changes.

### 2. Backend has no auth
Anyone who finds `/api/chat` can spend our model budget. The per-IP limiter only slows abuse down. Add Sign in with Apple and per-user daily quotas before any public link exists.

### 3. Legal pages are drafts
`/privacy` and `/terms` are placeholders. App Store Connect requires a privacy policy URL. Get them reviewed. The founder is a minor, so a parent or guardian needs to be on the Apple Developer account and the business side anyway.

## App Store compliance pass (Dec 12, 2026)
What was changed in code, the guideline each fix answers, and what code can't settle. `src/lib/__tests__/review.test.ts` pins each fix so it can't silently regress.

| Guideline | Risk | Fix |
| --- | --- | --- |
| 5.1.2(i): permission before personal data goes to a third-party AI (added Nov 2025) | Top rejection reason for AI apps | Onboarding shows exactly what goes to Google Gemini (and Fish Audio, if turned on) above **Agree & get started**. **Not now** still works (plan, timers, memory, links). The first AI request after that opens `/consent`, and the question goes through once they agree. Settings → AI answers turns it off. `AI_CONSENT_VERSION` in `store.ts`: bump it whenever data flows change, so everyone is asked again. |
| 1.2: generated content needs a way to report it | AI chat apps get rejected without one | **Report** under every AI reply (iOS action sheet with reasons). The reply is hidden at once; the text and reason go to `POST /api/report` → server log + `REPORT_WEBHOOK_URL`. Someone has to read those. |
| 1.1 / teen safety | Harmful output to minors | Gemini `safetySettings` stricter than default on both the backend and the own-key path (kept identical by a test). A SAFETY section in the prompt (self-harm → 988 / trusted adult, no sexual content, no dangerous instructions, no harassment). Blocked prompts/replies show a clear message with 988 instead of "came up empty". |
| 5.1.1(i): privacy policy reachable in the app | Rejection | Settings → Help & legal (Support, Privacy, Terms), links on the consent card. `/support` page added for the App Store Connect Support URL. The "DRAFT" banner no longer renders in production (a reviewer seeing "DRAFT" is a rejection). The policy now names Gemini, Fish Audio, reports and hosting accurately. |
| 2.1: completeness | A release build pointed at `http://localhost:3000` (no URL set) means every question fails on the reviewer's phone | `app.config.js` fails any `preview`/`production` EAS build unless `EXPO_PUBLIC_API_URL` is `https://`. `eas.json` added. |
| 2.3.1: accurate features | The launch intro opened on "01 · Voice Wake — 'Hey, Classmate.'"; there's no wake word or voice input | The app's `launch-intro.mp4` now starts at 3.85s (camera slide), with a fade from the paper color: 8.6s instead of 12.4s. Originals untouched in `brand/animations`; restore when voice input ships (command in `IntroVideo.tsx`). Both intros are tap-to-skip. The landing page still plays the full original. |
| 2.3.1 / 2.1 | Auto said "your plan is waiting when it pings", but iOS suspends the app when the screen locks and the stream died | Copy says to keep Classmate open. If the reply dies in the background anyway, it restarts by itself when the app is active again (once). |
| 3.1.1: no license-key unlocks; external purchases | "Faster replies with no daily cap" framed the own key as an unlock; Fish "S3 Pro" spent credit bought outside the app (by a minor) | Own-key copy reframed as an alternative connection with the same features. Paid Fish model removed; old saves fall back to the free model. |
| 2.4.1 / review surface | `supportsTablet: true` means iPad screenshots and an iPad review of a layout designed for iPhone | `supportsTablet: false` (runs in iPhone mode on iPad). |
| Privacy manifest | Missing required-reason declarations | `ios.privacyManifests` in `app.json`: UserDefaults, file timestamps, boot time, disk space; no tracking; collected data types (user content, photos, name, not linked to identity). |

### Dec 14: iPhone sign-in + sync
| Guideline | Decision |
| --- | --- |
| 5.1.1(v): account sign-in | **Optional on iPhone.** Apple rejects apps that force an account for features that don't need one. On the Mac and the web an account is required for Auto/Home/links (they aren't App Store apps); on the iPhone signing in only adds sync. Don't gate the iPhone's chat or planner behind it. |
| 5.1.1(v): account deletion | Settings → Account → **Delete my account** (`DELETE /me`), plus sign out, devices and "Download everything my account holds", the controls `/privacy` promises. |
| 4.8: Sign in with Apple | Not required: the only sign-in is Classmate's own email code (no Google/Facebook login). Adding a third-party login would make it required. |
| Privacy manifest | Email Address, User ID, User Content now **linked** (synced tasks belong to the account). |
| Erase everything | Signs the phone out first, so erasing the phone never syncs as "delete all tasks" on the Mac. The daily tidy of finished tasks is local too (`forgetLocally`). |

**Still open, can't be fixed in code (in order):**
1. **Provider terms (launch blocker #1 below).** Google's Gemini API terms forbid apps "likely to be accessed by individuals under the age of 18", and Google Cloud's generative AI terms reportedly say the same. This isn't an Apple guideline, but Google can shut off the key, which takes the app down with it. Get a written answer, or move to a provider whose terms allow a teen product, before launch.
2. **Backend auth (blocker #2).** Anyone can spend the model budget. Not a rejection reason, but a cost and abuse risk on day one.
3. **Legal review** of `/privacy` and `/terms`, a real `SUPPORT_EMAIL`, and an Apple Developer account with a parent or guardian.
4. **App Store Connect answers (updated Dec 14, the iPhone now has optional sign-in):** privacy label = Email Address, User ID and User Content (synced tasks): collected, **linked to the user**, App Functionality, not tracking. Photos and Name: collected, not linked. Age rating: answer the AI chatbot / user-generated-content questions honestly (expect 13+ or higher). Review notes: "Sign-in is optional and only syncs tasks and the focus timer with the Mac/web app. Everything else works signed out. Settings → Account → Delete my account deletes it. AI answers need the consent on first launch. Camera is used in Learn; reminders use local notifications." Give the reviewer a demo email inbox they can read the code from, or they can't test sign-in.
5. **Name:** check that "Classmate" is free in App Store Connect and isn't someone's trademark.
6. **Default Fish voice:** confirm you have the rights to the voice behind `DEFAULT_FISH_VOICE` (5.2).

## Credentials: why Classmate does not store school passwords
The original idea was: "It looks at the saved passwords, prompts for the password if missing, and saves it in memory." **We're not doing that, at any stage.**
- Holding a minor's school SSO credentials (e.g. a Wake ID) makes us a target for a breach and a liability magnet. The school's acceptable-use policy almost certainly forbids sharing them, and FERPA/district data agreements become our problem.
- iOS doesn't give third-party apps access to saved passwords. The "look at saved passwords" step can't be built.
- Instead: official integrations through OAuth. Canvas supports developer keys and OAuth2, but it's per school, so the WCBS IT admin has to enable it. Until then, deep-link the student into the Canvas app.
- Enforced in code: `src/lib/guardrails.ts` blocks secret-shaped text from memory and redacts it before any network call. It has tests.

### Re-asked Dec 2026, answer unchanged
The request came back as "find the school login in saved passwords, sign in, do the assignment, submit it after I approve". Every reason above still holds, and an approval tap doesn't change who did the work. What we built instead targets the same goal (time back for busy juniors): Auto mode does the slow prep now, the plan drops into the Plan tab with reminders, and the 9 pm "stop and submit" nudge makes sure the student hits submit.

### Desktop exception: the Logins vault (Dec 12, 2026)
Asked a third time, for the desktop app ("save passwords in a fully safe environment, like a school account, for Auto mode"). On desktop, the iPhone's technical blocker doesn't apply, and the alternative (the browser's own signed-in session) fails when a session expires mid-run. So the desktop app has an **opt-in** vault, with the reasons above handled rather than ignored:
- Encrypted with the OS keychain (`safeStorage`, async API). On Linux without a real keyring (`basic_text`), the vault refuses to save.
- **The model never sees a credential.** It can only call `fill_login("Canvas")`, and the app types the username and password itself. Passwords never enter prompts, memory or logs, and the safety gate blocks the agent from typing any vault password through the normal `type` tool.
- Fills only when the browser's address is `https://` and the host is exactly the saved host or a subdomain of it. On a mismatch, or when the address can't be read, it **refuses with no override**. An earlier draft asked "fill anyway?", and that button is what phishing pages and prompt injection count on. Lookalike hosts, `user@host` tricks and `http` are covered by tests (`src/shared/__tests__/shared.test.ts`).
- Per-login "allow in Auto". Without it, Auto asks before signing in.
- The school-AUP and liability points still stand. The Logins tab explains them, and the landing/privacy copy must change before desktop launches (see "Desktop app").

## Auto mode: why "plan and prep", not "do my homework"
Your own launch animation says "Guided steps, never shortcuts." An agent that logs in and completes assignments while you shower contradicts that. It also:
- is cheating under every school's integrity policy, so schools will block the app and teachers will warn parents about it;
- is the easiest App Store review rejection or removal story there is ("facilitates academic dishonesty"), and the PR story that kills a student founder's product;
- can't run on iPhone anyway. iOS apps can't drive other apps or a browser in the background.

**v1 Auto** asks at most 2 quick questions (task/class, time available; one-tap `<choices>`), thinks at high effort (`deep` tier), then delivers a timed plan (a `steps` diagram), the prep itself (thesis options + outline, likely test topics + flashcards + practice, or a worked *similar* problem), and the first action. "Add to my plan + remind me" turns the plan into timed blocks with notifications; "back in 10" (`<timer>`) sets a real timer. **Next:** background runs with a push notification when the briefing is ready, plus an "email me the summary" option. That option needs accounts first, because an unauthenticated "send email to any address" endpoint is an open spam relay.

## What iOS can and can't do (scope reality)
| Idea | iPhone v1 | Notes |
| --- | --- | --- |
| "Open Claude" → app if installed, else browser | ✅ Built | `canOpenURL` only works for schemes listed in `app.json`. Several schemes are unverified (see `src/lib/apps.ts`), so test on a device. A wrong scheme falls back to the web, so nothing breaks. |
| Navigate *inside* another app ("open my recent chat") | ❌ | iOS sandbox. Only possible where that app has a deep link. |
| Control cursor, desktop, browser tabs | ❌ on iPhone, ✅ on desktop | Built in `apps/desktop` (Dec 2026). Needs Accessibility permission, so the Mac build can't ship on the Mac App Store sandbox: it's a notarized Developer ID download. |
| "Save this link as my TED Talk" | ✅ Built | Reads the copied link from the clipboard (iOS shows a paste prompt). A Share Extension is the better v1.1. |
| "Hey Classmate" always-listening wake word | ❌ | iOS doesn't allow background always-on mic for third-party apps. Use a Siri Shortcut / App Intent ("Hey Siri, ask Classmate…") and tap-to-talk in the app. The "Hey, Classmate." slide was cut from the in-app launch intro (Dec 12, 2026) so it doesn't advertise a missing feature. Put it back when the Siri path ships. |
| "Take picture" by voice | ⚠️ Partly | Typing it works now. Speech needs an on-device speech-recognition module in a dev build. Next step. |
| Camera snap → help | ✅ Built | Downscaled to 1280px before upload so it's fast. |
| Memory you can see and edit | ✅ Built | On-device only in v1. |
| Fast answers for simple questions | ✅ Built | Local intent parsing (0 network) → `fast` model tier (low thinking) → streaming. |
| Schedule, reminders, "stop at 9 and submit" nudges | ✅ Built | Plan tab + natural-language input (`src/lib/plan/when.ts`). Local notifications fire with the app closed. |
| Pomodoro / timers | ✅ Built | Computed from timestamps, so they survive the app being killed. Every phase change is a scheduled local notification. |
| Diagrams Classmate decides on itself | ✅ Built | Model emits validated JSON in `<visual>` (flow, cycle, timeline, table, mindmap, bars, steps); drawn natively. Same no-code-runs approach as Roamies' draw tool. |
| Works on one screen while you're away (desktop agent) | ❌ on iPhone, ✅ on desktop | See "Desktop app" below. |

## Desktop app (built Dec 12, 2026; not released)
`apps/desktop` is an Electron app for macOS and Windows. Run and package instructions are in the README.

**What it does:** "Hey Classmate" wake word, recognized on-device with Vosk. Nothing leaves the computer until a question is asked, and it's off by default. It also has a floating presence bar with Learn/Quick modes, plus camera ("I'm working on paper" opens it, "click the picture" snaps it) and screen look. It can open saved quick links, then an installed app, then the website. It types, clicks and navigates on command. Auto mode runs on the screen while the student is away. Since Dec 17, 2026 it keeps going when the mouse moves (the student asked for that); it stops on "Hey Classmate, stop", the Stop button on the hub, Esc twice, or the stop shortcut. Quick on-screen chores (act) still pause when the mouse moves. When it finishes, a notification-bar card offers a briefing, and a 1–10 importance slider sets how deep the notes go. Briefings land in **Notes**, not email. Other parts: a minimal tasks panel (top right, "open my tasks"), reminders with a chime and "Do it now", Pomodoro that asks for work and rest lengths once and can save them as the default, diagrams anywhere (pinnable to the screen), a quick-sketch overlay, tone-aware answers, and the bring-your-own Claude key (stored with the OS keychain).

**Built from scratch, not from Roamies.** The earlier proposal in this doc said "fork Roamies". Roamies/Jarvis is **AGPL-3.0**: forking it would force Classmate's desktop source to be AGPL, including over the network. Jarvis was used only as a visual reference, and no code was copied. **Action for you:** the Voice section below says the mobile speech pipeline was "ported from Roamies' `speech.mjs`/`fish.mjs`". If that means code was copied rather than re-implemented from the idea, the iPhone app has the same licence problem. Check it and rewrite those files before launch if needed.

**Sounds and animations** come from the Classmate-Animations repo verbatim (`src/renderer/brand/`): the 21 Web Audio presets, the wake ribbon, the launch sequence and the logo geometry. The tray icon is rendered from the logo paths.

**Auto mode integrity line (changed Dec 13, 2026 for desktop; see "Desktop decisions, Dec 13" below):** the agent stops and asks the student before anything that submits, sends, buys or deletes. It doesn't ghostwrite graded work "in the student's voice". The request was to make it "sound like how the user writes… believable". That is the definition of the cheating case in the Auto mode section above, and it's the feature that gets a student expelled and the app banned by districts. Auto mode does the setup, research, notes and drafts the student edits. The student writes and submits.

**Mac App Store: no.** Cursor control and typing need Accessibility and Apple Events, which the MAS sandbox forbids. The Mac build is a notarized DMG (hardened runtime, `build/entitlements.mac.plist`). Windows can go through NSIS now and MSIX/Microsoft Store later.

**Desktop launch blockers:**
1. ~~The privacy policy, terms and landing page are iPhone-only.~~ **Done Dec 12, 2026:** the landing page is now the Mac download page, the privacy policy has a "Classmate for Mac" section (keys, screenshots to the student's own provider, on-device wake word, the vault), and terms/support cover the vault and the first-open warning. Still needs the legal review in blocker #3. Original note: They promise "never asks for or stores your passwords" (landing "Never" rail, FAQ, terms). That stops being true on desktop the day the Logins vault ships. Before any public desktop build, rewrite all three: screenshots go to Anthropic under the student's own key, the vault is on-device and encrypted, and the microphone is on-device only.
2. The model provider for under-18s (blocker #1 above) also applies here. Desktop defaults to the student's own Claude key, and Anthropic's consumer terms are 18+, so an under-18 user needs a parent/guardian-owned key or an org account.
3. Hands (typing and clicking), real OS permission prompts, notarization and the Windows installer have only been tested in Linux CI, not on a real Mac or PC. Test every flow on both before anyone else gets a build.

## Voice (Dec 2026)
Classmate talks. Tap the speaker in the header (or **Listen** under any reply) and answers are read aloud as they stream in, so the student can keep their eyes on their paper.
- **Two engines.** The **iPhone voice** (`expo-speech`) is the default: free, offline, no key, no age gate, so every student has a voice on day one. **Fish Audio** is the natural voice, with the student's *own free key* (`src/app/voice.tsx` links to fish.audio/app/api-keys; the `s3-pro-free` model costs $0 under fair use, and since Dec 12, 2026 it's the only model offered). If Fish fails mid-reply (bad key, no credit, offline), the rest of the reply continues on the iPhone voice instead of going silent.
- **Why own-key and not ours:** a Classmate-paid key in the app binary would be extracted and drained within days. A key on our backend is fine later, but needs the same auth and quotas as `/api/chat` (launch blocker #2) first.
- **Age:** Fish Audio's terms (fish.audio/terms) allow 13+, with a parent's or guardian's permission under 18. The setup screen asks exactly that. This is much friendlier than Gemini's 18+, but it is still a *representation by the student*, not verification. Have counsel confirm before launch.
- **Pipeline (ported from Roamies' `speech.mjs`/`fish.mjs`):** `src/lib/voice/speakable.ts` picks the spoken part of the streaming text a sentence at a time (lists, flashcards, tables and diagrams stay on screen; maths is said as words), the first chunk is cut early at a clause break so speech starts sooner, and `speaker.ts` fetches up to 3 sentences in parallel (Fish allows 5 concurrent) while playing strictly in order. Roamies streams PCM over Fish's WebSocket; React Native has no PCM player without a custom native module, so Classmate uses one REST call per sentence (MP3) instead. Same perceived latency for short first sentences; if it ever isn't, the next step is a native PCM player plus the WebSocket.
- **App Review:** the `expo-audio` plugin is configured with no microphone permission and no background audio mode. Neither is used; declaring them is a rejection risk.

## Straight to the answer (Dec 2026)
Roamies' weakness is narrating its reasoning ("Okay, now I'm going to give the user…"). Classmate never shows reasoning, in three layers:
1. Thought parts (`thought: true`) from Gemini are dropped on the backend and in the own-key path. They are never shown or spoken.
2. The default (`smart`) tier now thinks at **low** effort. Gemini 3 defaults to high, which is what made answers slow to start. Only Auto mode, where the student has walked away, thinks high.
3. `stripNarration` (`src/lib/ai/rich.ts`) drops leading process-narration sentences that a fast model leaks, and holds back an opener like "Okay, so the stu…" while it streams so it never flashes on screen. It only touches leading sentences with thinking verbs, so "Okay, I'll ping you in 10." stays. Tested in `src/lib/__tests__/answer.test.ts`.

## Diagrams and animations (Dec 2026)
Diagrams stay inline (`<visual>` in the reply), not a separate draw tool call as in Roamies: one round trip instead of two, so they arrive with the answer. From Roamies' draw tool we ported the **quiz** card (tap to answer, right/wrong with the why, score) and the **math** card (one equation per step with a note), plus its `loosen()` JSON repair for Python-style JSON from fast models. Diagrams build up piece by piece (`src/components/motion.tsx`, `Reveal`), the way Roamies draws a card in beats, and all motion switches off with iOS Reduce Motion.

**Classmate-Animations repo:** *Update Dec 13, 2026: the repo now has the real components (launch sequence, wake ribbon, logo stage, optical lock, soundscape). The desktop app uses them verbatim from `apps/desktop/src/renderer/brand/`; the paragraph below is historical.* Re-checked Dec 12, 2026 (afternoon): still only Google AI Studio's template README (one commit, 0 KB, no code or assets), so there's nothing to port or check against. The intros the app plays were checked frame by frame against `brand/animations`: the H.264 copies match the VP9 originals (same frames, 1280×720), apart from the deliberate launch-intro trim described in the compliance section. The motion language here follows the brand intro animations in `brand/animations`. When the animations are pushed there, port them into `src/components/motion.tsx` / `Visual.tsx`.

## Prompt design
One prompt, shared byte-for-byte by the backend and the own-key path (a test fails on drift). It makes the model triage silently (what kind of request, the smallest reply that fully solves it, would a diagram help, is anything missing), lead with the answer, and say each thing once. That rule targets the "explains it twice" failure, with a client-side `dedupeParagraphs` as a backstop. It decides on diagrams itself, and uses `<choices>` so students tap instead of type. The student's name, local time, memory and upcoming plan go in as context, so "what's due" questions are answered with real data.

## Loading / perceived speed
1. On-device commands (open, save, remember, camera) never touch the network.
2. Simple questions route to the fast tier with **low thinking** (`GENERATION` in `client.ts` / `provider.ts`). Gemini 3 thinks at high effort by default and thinking tokens count against `maxOutputTokens`; the old 400-token cap with default thinking could return an empty answer.
3. The loader acknowledges instantly with a context-aware shimmer ("Reading your page…"), then streams tokens the moment they arrive (`src/components/Thinking.tsx`).

## Positioning
Don't market this as "the world's first AI agent for students." It isn't (there are many AI study apps), and an unverifiable "first" claim is the kind of thing that gets called out and can create false-advertising problems. Lead with the specific thing that's different: it remembers your classes and gets you there faster, and it coaches instead of cheating.

## Desktop decisions, Dec 13, 2026

### Auto mode now finishes assignments (founder's call, risks recorded)
The founder asked for Auto mode to "actually do assignments" for productivity: repetitive work and quick papers, so
students can focus on what matters. That reverses the "plan and prep only" line above **for the desktop app**.
What shipped, and the guardrails that stayed:
- **Settings → General → "What Auto mode does with homework":** *Finish it for me* (default) or *Set it up, I write it*
  (the old behaviour). Prompt text in `apps/desktop/src/shared/prompts.ts` (`FINISH IT` / `PREP ONLY`).
- **Never on its own, in either mode:** submit, send, buy, delete, or start a live/timed quiz or test. The student reviews the
  work and hands it in. Enforced twice: the prompt, and in code (`agent.ts`): when the agent's own narration
  for a turn says it's about to submit/send/buy/delete/start a quiz (`needsStudent`) and that turn clicks or presses a
  key, the run pauses for a Yes/No; No blocks those actions. Limit: an agent that clicks Submit *without saying so*
  isn't caught. Reading the button under the cursor (accessibility API) would close that gap.
- Auto saves a note of what it did and what to check (Settings: *Classmate writes notes*), so the student can learn
  from it and isn't handing in something they've never read.

**Risks this accepts (unchanged by the guardrails):** it is still academic dishonesty under most school policies when
used on graded work; districts can block the app; the App Store/press story is worse than for any other feature.
The iPhone app keeps "plan and prep" (it can't drive other apps anyway). Before a public launch: decide the default
(*Finish it* vs *Set it up*), and get the landing page and terms to describe it honestly rather than hide it.

### Auto sets homework up by default (Jan 1, 2027; replaces the default above)
The site said Classmate doesn't write graded work while the app did it by default. Now:
- **Default: *Set it up, I write it*.** *Finish it for me* stays as a choice in Settings → General. Everyone moves once
  (saved-file version 8): the file can't tell who picked "Finish it" and who just had the old default.
- **The choice stays on one computer.** It used to sync, so signing in to an older account, or an old copy of the app,
  would have switched it back.
- **Chat coaches, whatever Auto is set to:** teach, outline, feedback, a similar worked example. It still gives the full
  answer to a problem they're stuck on, with the why. It doesn't write what they hand in, or type it into their document.
- **"Do my homework" says what will happen** before it runs: "I'll set it up so you can write it."
- Still true in both: never submits, sends, buys, deletes or takes a live quiz. This is prompt text, so a model can slip.

### Hearing: Whisper on-device
Students said pickup was "very poor": Vosk-small (a 40 MB keyword-grade model) was transcribing whole questions and
cutting them off at the first pause. Now Vosk only listens for "Hey Classmate"; the question itself is transcribed by
Whisper base.en (int8, ~77 MB, one-time download, pinned SHA-256, runs in WebAssembly on the computer), with
voice-activity endpointing that waits 1.4 s of silence and keeps 1.2 s of audio from before the wake word. The mic
button works with the wake word off. Proven end-to-end in CI-style tests on a packaged build (see
`apps/desktop/CLAUDE.md`). Not yet measured on a real Mac in a noisy classroom.

### Smaller calls
- **Always-on icon** sits bottom-middle above the Dock (bottom-right optional) and shows in the Dock too.
- **Pomodoro clock:** asks once whether to hover a tiny clock top-left or run in the background; "always do this" saves it.
- **Tasks:** "essay MON" is due Monday (reminder 8 am); the done list shows today by default, up to 7 days.
- **Permissions:** one "Turn on all" button; Home shows a banner while any are missing. Copy promises only what's true.
- **Google Calendar:** until the owner sets `CLASSMATE_GOOGLE_CLIENT_ID`/`_SECRET` (repo variable/secret) for CI
  builds, students follow a 6-step in-app guide with direct links. In Google's "Testing" mode sign-ins expire after
  7 days; publishing the OAuth app (it needs Google verification for the calendar scope) is the real fix.
- **"Things to say" removed** from Home: a static list of example phrases isn't something Classmate knows to say.
- **Windows:** plan and test checklist in `docs/WINDOWS.md`.


## Desktop decisions, Dec 13, 2026 (second pass): quiz mode, two-way Calendar, the pill

### Quiz mode
- The chat model only *asks* for a quiz (`<quiz>{topic, level, count, focus}</quiz>`); a separate call writes it. Two gates
  stop vague quizzes: the chat prompt says don't emit the tag without a known topic + level + material (ask one question
  instead), and `parseQuizDraft` refuses a draft with no topic or level. The writer can still answer `{"ok":false,"ask"}`,
  optionally with a study guide, which goes to Notes. A vague quiz wastes a student's time; a question back doesn't.
- **The answer key is set in code, not by the model** (`shared/quiz.ts` `balanceQuiz`). Models favour B and fall into
  patterns. Every quiz gets counts within 1 of each other (10 questions → 3/3/2/2), no run of 3 of the same letter,
  no repeating cycle (ABAB, ABCDABCD) and no straight walk (ABCD). Tested across thousands of seeded quizzes.
- Questions with position-dependent choices ("all of the above", "both A and B") are dropped, not shuffled into nonsense.
- Difficulty target in the prompt: a student who studied scores ~70-80%; mix of recall / apply / analyze; distractors
  from real misconceptions, same length as the answer. The model can't be forced to do this; the prompt asks for it.
- First pick is final (like a real quiz). Retake resets. "Save review to Notes" writes the misses with the why.
- Opens top-left as a floating panel (under the Pomodoro clock when that's on screen). Quizzes are practice the student
  asked for; the "never take a live quiz or test" line for Auto mode is unchanged.

### Tasks ⇄ Google Calendar (two-way)
- Tasks with a day or time become events Classmate owns (`extendedProperties.private.classmate = "task"`). Every change
  is pushed at once; Calendar is pulled every 2 minutes, on wake and on window focus. Rules in `shared/taskSync.ts`.
- **Google Calendar events have no checkbox.** A finished task's event gets "✓ " and turns grey; a ✓ / "done:" typed at
  the start of the event's name in Calendar checks it off in Classmate. Google Tasks has real checkboxes but only
  date-level due times and needs another OAuth scope (re-consent for every user); revisit if students ask for it.
- Deleting the event in Calendar unlinks the task (it stays in Classmate). We never delete a student's task because of a
  remote change. Deleting the task in Classmate deletes its event.
- Last change wins: a pull only applies events whose `updated` time is newer than what Classmate last pushed or saw, and
  skips tasks with a push in flight.

### The pill and the Dock icon
- The pill defaults to bottom-right (it was bottom-center); existing installs move once (`layoutVersion` 2), and a later
  choice in Settings sticks.
- Floating windows are macOS panels (`type: 'panel'`), set "all workspaces" once. We used to re-call
  `setVisibleOnAllWorkspaces` every 4 s; Electron documents that this hides the window and Dock icon each time, which is
  why the pill kept vanishing over Safari and other apps.
- The Dock icon is a pre-rounded square on Apple's grid (`resources/icon-mac.png`): macOS shows the PNG as given, so the
  old full-bleed square looked like a tile.

## Desktop decisions, Dec 13, 2026 (third pass): hearing, speed, camera, tasks, look

### Wake word: two keys, never one
Students said Classmate woke up when nobody said "Hey Classmate". Cause: the 4-word Vosk grammar recognizer fired on a
single unstable partial result. A wake now needs both keys: (1) Vosk's grammar hears "hey classmate" with high word
confidence, or medium confidence backed by the open-vocabulary recognizer hearing something name-like, or two stable
partials plus that; and the audio is loud relative to the room (a TV across the room doesn't count); (2) Whisper hears
"Hey Classmate" in the recording, which starts 2 s before the wake. If key 2 fails the pill folds away silently.
Rules and tests: `apps/desktop/src/shared/wakePhrase.ts`, `src/shared/__tests__/voice.test.ts`.

### Hearing: Whisper small.en on the native ONNX runtime
Measured on a noisy, fast, echoey set of student questions (piper TTS + babble/noise, method in `docs/VOICE.md`):
base.en 11.7% word errors, distil-small.en 12.6%, small.en 6.5%. We ship small.en (int8, ~249 MB, pinned SHA-256).
In WebAssembly it took 18 s for a 6 s sentence (10.5 s with threads), so it runs on onnxruntime-node in an Electron
utility process: ~3 s on a 4-core cloud box, faster on Apple Silicon. Intel Macs have no onnxruntime-node binary
(1.30 dropped darwin-x64) and use the threaded WebAssembly path. Installs that already had base.en keep it working and
fetch small.en in the background; Settings → Voice offers "Get it now".

### While you talk, no transcript
The pill shows a flowing voice wave that follows your voice (`VoiceFlow.tsx`), never the half-heard words.

### Camera: "snap"
"Pull up the camera", "let me show you my worksheet", "can you see my paper" open it. While it's open, a tiny keyword
recognizer (Vosk grammar, on the computer) listens for "snap", "take a picture", "take it", "cheese"... and takes the
shot at once; "close the camera" / "never mind" closes it. It still auto-snaps when the page holds still.

### Learn mode speed
Students leave after ~5 s. Changes: the system prompt is split so the large stable part is cached by the API; Claude's
fast mode (Opus 5.5, ~2x price per token, replies stream ~2x faster) is on by default for quick and Learn answers
with a Settings switch, and falls back to standard speed before any text shows if fast mode is busy or not on the
account; Claude is warmed (connection + cache, a 0-token request, at most every 4 min) when the student starts talking
or opens the camera; the pill says "Looking at your page…" and after 6 s "Still on it, almost there…". The model stays
Opus 5.5: switching to a smaller model is the founder's call. Not measured against the live API in this pass (no key
in the build environment).

### Tasks by voice, in a left sidebar
"Add X to my tasks", "add to my daily to-dos, X", "put X on my to-do list", "todo: X" add it and slide Tasks in as a
full-height left sidebar (Classmate icon at the top, the new task highlighted) without stealing focus. "Add to my
tasks" alone asks "What should I add?" and takes the next sentence. Whisper often hears "add" as "I had": "I had X to
my tasks" also counts, only when it ends in tasks/to-dos.

### Open any installed app
"Open X" now checks every installed app (macOS app folders, Windows Start Menu), with a forgiving name match ("vs code",
"photoshop", "teams", "garage band"), before falling back to the website.

### The look
Wispr Flow / Granola as the reference: one calm column, plain rows split by hairlines instead of cards, the system
serif for page titles, sentence-case labels, the ember accent kept for the brand and for what needs attention.

## Desktop decisions, Dec 13, 2026 (fourth pass): Keychain, drawings, Classroom, Gemini Auto, notes

### No Keychain prompt on every launch
Ad-hoc signed builds (no paid Apple Developer ID) count as a new app after every update, so macOS asked "Classmate
wants to access key Classmate Safe Storage" each time. On those builds (and `npm run dev`) API keys and Google tokens
live in a local AES-256-GCM store (`secrets.local.json` + a random key file, both mode 0600). School passwords stay in
the Keychain, which is now opened only when Auto mode fills or checks a login, never at startup. Trade-off, said
plainly: any program running as the student can read the local store, which the Keychain would have stopped. The real
fix is a Developer ID; signed builds (`npm run dist:mac`) keep everything in the Keychain.

### Drawings
For anything you can SEE (a plant, a cell, a circuit, forces on a box) Classmate draws a small labelled picture on its
own: `{"type":"sketch"}` inside `<visual>`, validated in `apps/mobile/src/lib/ai/sketch.ts`. The model writes shapes
and labels on a 400×260 canvas; the app draws them (outlines first, labels last). No model-written SVG or code is ever
rendered. "Save to Notes" keeps a still SVG built from the same validated data.

### Google Classroom (read-only, and why not two-way)
A separate "Connect Google Classroom" button (schools often block Classroom for outside apps, and that must not break
Calendar). Every 30 minutes: classes, teachers, the unit each class is on (its newest Classroom topic), open
assignments as tasks with due dates and links, turned in there → checked off here, teacher changes followed,
deleted → its open task goes, and one "Unit: <class>, <unit>" note per class built from what the teacher posted (no AI).
Google's Classroom API does not let an outside app turn in work for an assignment it didn't create, so checking a task
off in Classmate never hands anything in; the task says "Turn in on Classroom". The model gets one line per class
(teacher, unit, open work, link) so it knows who teaches what and Auto mode goes straight to the right class.

### Auto mode on Gemini
Settings → AI → "Who runs Auto mode": Claude (default) or Gemini (own key, 18+). `GeminiAgent` extends `Agent`: each
Gemini call (0-999 grid) becomes the same computer action Claude would send, so the hands-off apps, the "never type a
saved password" check, the mouse-moved pause (act chores only since Dec 17, 2026) and the "that looks final, should I?" gate all apply unchanged.

### Logins in Auto mode
When a page needs a login no saved one fits, Auto calls `request_login`: Classmate shows its own sign-in card for the
site that's open (host shown, "only continue if this is really your school's page"). It's saved for that exact site
and filled by the app. The AI never sees it, and is told never to ask for a password in a question.

### After an assignment: "Want notes on the key points? How long?"
Short / Medium / Full study sheet / No thanks. A plain "yes" (or no length) means short: students rarely want to read
much. Notes are no longer written unasked (the old default flipped once, via `layoutVersion` 3).

### Studying and school
The prompt asks once whether they're prepping for a test, quiz or graded assignment (then keeps one running
"Study notes: <unit>" note and remembers the date), asks whether the teacher gave them anything, and learns school,
classes, teachers and units one question at a time.

### Hearing, Esc, the corner
- Whisper ran and heard no words → "I didn't catch that", never the wake-word model's guess (that guess was how
  "everything I say is taken for something else" happened).
- One Esc stops what's happening; two quick presses fold Classmate away.
- Bottom-right on a Mac drops into the Dock's strip (the Dock is centred, the corner is free), 6 px from the edges.

### Speed and credits: every question is graded first (Dec 13 2026)
- Students are lazy in the best way: most questions are a fact, a word or a bit of maths, and they want the answer in
  a second or two. `shared/effort.ts` grades each request by its words (no extra model call, so grading is free):
  **light** (small talk, lookups, arithmetic, ≤ 8 words) gets the fast model, a prompt a third the size, "minimal"
  thinking and a small token cap; **standard** gets the normal model with low thinking; **heavy** (step-by-step,
  essays, proofs, compare/analyse, study guides, > 80 words, a photo with a hard ask) gets the stronger model.
  Same idea as Jarvis's job routing (read for ideas, not copied: Jarvis is AGPL).
- Gemini 3.5 Flash-Lite is the normal model for quick questions, explaining and photos. Flash stays on the three
  jobs where a mistake costs the student: hard questions (new "Hard questions" job), quizzes/notes, and Auto mode.
  Picks still on the old defaults move once (store.ts v4); a model the student chose stays. New installs start on Gemini.
- Settings → AI shows today's answers by grade and tokens by model, so the spend is visible.
- Never a silent pill: no words for 20 s (light) / 35 s / 90 s (heavy), or 30 s between words, aborts with a plain
  message; a Gemini stream that ends with nothing (all thinking, cut short) is retried once with less thinking; a model
  that refuses a thinking level is asked again without it.

### Photos in the pill
- Attach button, paste (⌘V) and drag-and-drop. Every picture is shrunk to a 1600 px JPEG first (a phone photo went
  from ~6 MB to ~300 KB, and answers sooner). HEIC says plainly what to do instead.
- No window may navigate away from Classmate's own page: a dropped file used to replace the pill with the picture.

### Tasks and notes the model can use
- One line can hold several tasks ("essay MON and read ch 4 fri"): `splitTasks` splits on lines, ";", "then",
  commas between real tasks, and "and" only before a task verb ("read and annotate ch 4" stays one).
- The model adds tasks with `<task>Title|when</task>`, one per task, verb first, short. It never merges two jobs.
- On each question the model sees the notes that match its words (with text) and the newest titles
  (`shared/notes.ts`), so "quiz me on my bio notes" works. Auto mode doesn't get them.

### "Add the takeaways to your notes?" waits until answered
- After Auto mode (and after an on-screen job of 6+ steps), the question lives on Home and in Notifications
  (renamed from Inbox) until answered, not only in the pill card that goes away. Short / Medium / Full study sheet /
  No thanks; answering anywhere answers it everywhere.

### "On in System Settings, still off in Classmate"
- Home offers "Already switched on? Restart Classmate" (macOS applies Screen Recording after a restart); if it's still
  off within 15 minutes of that restart, "Fix it" clears the stale grant (tccutil) so the switch can be turned on again.

## Accounts, Esc, turn end, browser permission (Dec 13, 2026, fifth pass)

### Accounts: optional, email code, and the server never gets personal data
- **Why an account at all:** settings and focus time that follow the student between computers and the web app,
  real per-user identity for the backend (launch blocker #2 can now be closed with per-account quotas), and App Store
  rule 5.1.1(v): an app with accounts must offer deletion in the app, which both apps now do.
- **Sign-in is a 6-digit code emailed over SMTP (Nodemailer; a Gmail mailbox until there's a domain).** No passwords to leak or reset. One flow for sign in and sign up:
  a new email gets a short-lived sign-up ticket after the code, then age range + agree.
- **"Not any personal data" taken literally:** the server stores an HMAC fingerprint of the email, not the email.
  The cost, accepted on purpose: we can't email students anything (no newsletters, no "your account was deleted"
  mail), and support can only find an account if the student gives us the address again. Name, notes, tasks,
  memories, school, classes, teachers, logins, keys and everything asked stay on the device. Settings sync is an
  allow-list of switches and numbers (`supabase/functions/api/rules.ts`), enforced on both ends and by tests.
- **One backend, not two.** Supabase only. Adding Firebase too would mean two places personal data could leak, two
  sets of keys, and a privacy policy that has to describe both. There was no feature that needed it.
- **Supabase Auth was not used:** it stores the email in plain text (`auth.users`), which breaks the line above.
  The custom flow is small, lives in SQL (`cm_*` functions, atomic, row-locked), and is tested end to end.
- **Under 13: no accounts** (COPPA needs verified parental consent; we don't do that). 13–17 is asked to read the
  terms with a parent. Age is self-declared; it's a band, not a birth date.
- **Tasks don't sync.** *(Superseded Dec 14, 2026: see "Tasks and the timer sync" below.)*
- **Web:** tasks + Pomodoro at `/app`. No AI on the web (that's the Mac app). The token sits in an httpOnly cookie
  behind a same-site proxy, so page scripts can't read it.

### Esc from any app
The pill only heard Esc when it had focus, so "press Esc twice to get rid of it" did nothing from Chrome or Docs.
Main now holds Esc system-wide **only while Classmate is busy** (listening, answering, speaking, a card, the camera,
Auto) and releases it the moment it's idle: grabbing Esc permanently would break Esc in every other app. One press
stops; two within 0.8 s fold Classmate away, also mid-answer (it used to take three) and also stop an Auto run.
Esc presses made by Classmate's own hands (Auto pressing Esc on a page) are ignored. Works the same on Windows.

### "When I'm done speaking it takes a lot of time"
Cause: the end of a turn was decided against room noise learned before the student spoke and frozen after. Other
students talking, a TV or a fan that came on kept "speech" going until the 30 s cap, then Whisper had all 30 s to
do. Now: the student's own voice level is learned during the turn and sound under 30% of it (about −10 dB, which is
where other people across a room sit) doesn't hold the turn open; the room keeps being learned; a single knock or
click doesn't restart the wait; silence to end is 1.2 s (was 1.4 s); Whisper only gets audio up to the end of
speech. Target from the founder: an answer starting about 4 s after they stop (1.2 s wait + transcription + first
words). Tested on synthetic levels (`features.test.ts`); **not yet measured on a real Mac in a real classroom**: do
that before trusting the number, and loosen `voiceShare` if quiet speakers get cut off.

### "Read the page address" permission (macOS)
Auto mode's sign-in refuses to type a password unless it can read the browser's address (anti-phishing, see the
Logins vault). On macOS that needs Automation permission per browser, which no screen asked for, so automatic
sign-in silently failed for anyone who never saw the prompt. It's now a row on the Permissions page and part of
"Turn on all". It's never probed before the student clicks (probing would pop the prompt).

### What was asked and not done
- **"Full access over the computer."** Classmate asks for what Auto mode actually uses: Accessibility (cursor and
  keys), Screen Recording (seeing), Automation for browsers (reading the address), mic and camera. It does not ask
  for Full Disk Access or admin rights: nothing needs them, and an app that asks a teenager for everything is the
  app a school's IT blocks first.

## Tasks and the timer sync (Dec 14, 2026)
- **What changed:** the student asked for a timer started on the Mac to show on the phone, and tasks to follow them
  too. Tasks (title, due time, done, source, Classroom ref) and the one running timer are now stored on the account.
  That breaks the Dec 13 "never words" line on purpose; the privacy policy, the Account settings copy and the export
  say so. Notes, memories, names, emails and anything asked still never leave the device.
- **Why not end-to-end encryption first:** it needs a key every device shares, which means a recovery story for a
  student who loses their only device. Worth doing; not needed to ship. Titles are stored as typed; they are only
  ever readable by the service role, never by the browser.
- **How:** per-account counter `sync_seq`; every write stamps rows with it. Clients push changed rows, then pull
  "everything after my cursor". Conflicts: last edit wins per task, by the client's clock clamped to the server's
  (a Mac with a clock a year fast can't win forever). Deletes are tombstones for 60 days; a device offline longer
  starts over from the server copy (`reset`). Live updates: a Realtime broadcast with no data, only "something
  changed", on a channel name only the account's devices know; on a ping a device just pulls.
- **Edits are never lost to a sync in flight:** the engine (`apps/mobile/src/lib/sync/engine.ts`, shared by Mac,
  iPhone and web) diffs against the last agreed state and never overwrites a local edit it hasn't sent yet.
- **Focus time counted once:** a finished session gets a deterministic id from its start and end, so two devices
  showing the same timer don't record it twice.
- **Sign-ins are logged** (`auth_events`: code sent, wrong/expired code, lockout, rate limit, sign in/up/out, device
  removed, account deleted). No IP, no email; kept 180 days; included in the export.


## Diagrams the app lays out (Dec 14, 2026)
Asked for: a draw tool like the one in the Jarvis repo (flowcharts and diagrams that actually look right), in
Classmate's light look (white and sage), working in the Mac app.
- **Why the old drawings looked off:** the model placed every shape by raw x/y on a 400×260 canvas without ever seeing
  the result. Models are bad at that: labels collide, arrows miss, boxes overlap.
- **The fix is the same idea Jarvis uses, written fresh:** the model says *what* is in the picture, the app decides
  *where*. Three new kinds: `diagram` (nodes + links; layered layout, fewer crossings, loops along the edge, boxes
  sized to their words), `plot` (formulas the app computes itself, so the curve is exactly right) and `geometry`
  (points in the problem's units; the app keeps the true shape and measures the angles it labels). Drawings (`sketch`)
  stay for things with real shapes (a cell, the heart) and now get app-placed labels.
- **Check pass:** each kind has a checker that names the exact problem ("link 3 points to "x", but no node has that
  id"). If a finished answer has a drawn visual that fails it, the Mac app asks the model once to fix exactly that and
  swaps the fixed picture in. It costs one extra call only when a picture is broken.
- **Look:** every visual card sits on the light board (paper `#FBFBF8`, sage `#4F7A62`, ember only for the one thing
  that matters most), also inside the dark pill.
- **Jarvis is AGPL-3.0.** None of its code is in Classmate (see the root `CLAUDE.md`). The schema, layout, formula reader
  and checkers were written for Classmate. Copying AGPL code would oblige Classmate to publish its own source under the
  AGPL.
- The phone shows the words of these kinds as a list (it doesn't draw them yet), and its prompt doesn't ask for them.

## Classmate Voice back, Auto mode setup, Hey Classmate picks up the question (Dec 15, 2026)

### Classmate Voice is back, as its own tab
Paused on Dec 14 and turned back on at the student's ask (`CLASSMATE_VOICE_PAUSED = false` in `shared/features.ts`).
Same two models (Parakeet V2 for English, V3 for 25 European languages, both on this computer). The intro film from
Classmate-Animations plays by itself the first time the student opens the tab (or meets the question on Home or in
setup), then waits on its poster with "Watch the intro" (`settings.voiceIntroSeen`). The tab shows "New" until then.
The film used to show Parakeet V3 doing Japanese and claim "sub-100 ms stream" / "78 ms lock". V3 doesn't hear
Japanese and the app transcribes after you stop, so the film was fixed at the source (Classmate-Animations 6b69f43)
and re-rendered frame by frame: Italian sample, "25 European languages", "On this computer", "Offline".

### Auto mode asks for everything once, before the first job
Asked for by the student: before Auto does any job, it gets every sign-in, then a blank sheet where they paste every
link, name their teachers and say a bit about themselves. Rules in `shared/autoSetup.ts` (tested); the gate is in
`startRun` (main), so a job asked for from the pill is stopped too, with the Auto tab opened. One-step chores ("open
a new tab", "scroll down") don't need it.
- Sign-ins go in the vault, never the sheet: the sheet is sent to the AI with each Auto job, so a line that looks like
  a password ("password: …", "pw - …", "me@school.org / secret") is refused, and the Save button stays off.
- At least one sign-in is required (the student said "give it everything, then it can automate"). A two-step code
  sent to a phone still needs the student; a school sign-in that jumps to another site (NCEdCloud, ClassLink) needs
  that site saved too, because a login only fills on the exact site it was saved for.
- Links and teachers in the sheet are sorted into Links and Memory (`saveLinksFrom`), and the whole sheet goes to Auto
  and act modes, framed as the student's own words (facts, not instructions). It never goes to normal answers.

### "Hey Classmate" kept dropping or mis-hearing the question
Found by running real Whisper transcripts and an end-to-end test with synthetic speech (`CLASSMATE_VOICE_SELFTEST`):
- "Hey Classmate." + a pause + the question lost the question: the first turn ended as the question began, Whisper
  took ~1.5 s to check it, and the next turn only kept 2 s and waited for speech that was already over. Now everything
  said while the check runs is kept (up to 30 s) and counted (`endpointFromHeld` in `shared/vad.ts`).
- Key 2 threw away real wakes when Whisper dropped the comma ("Classmate what is…"), wrote "Hey" as "A"/"Eh", or split
  the name ("Class, mate", "Klassmate"). Talk about a classmate ("my classmate said…") still never wakes it.
- Whisper's silence words after "Hey Classmate." ("Thank you.", "you", "Bye.") were sent to the AI as the question;
  now they mean "keep listening". A bare "Hey Classmate." then nothing folds the pill away.
- "Remind me what a noun is" set a reminder; questions starting "remind me what/how/the difference…" are answered.

## Every reply has hands (Dec 15)
Asked to "open a new tab" in words the regexes missed, Classmate answered "I can't open a new tab": the chat model had no
way to act, and the light prompt didn't even mention Auto. Now every chat reply can press a shortcut (`<keys>`), type
text it wrote where the cursor is (`<type>`, pasted at once), or start an on-screen job the student asked for (`<do>`,
no "Run this on Auto?" card: they already asked). `<auto>` stays for *offering* a job they didn't ask for. Same gates
as Auto: Accessibility, the hands-off apps, never typing a saved password, and no quit/lock/log-out/delete shortcuts
(`shared/quickHands.ts`). The never-submit/send/buy/delete rule for Auto runs is unchanged.

## The pill comes out of the top edge; Windows ships (Dec 15)
The student said the pill "pops" and closing it just snapped away. Cause: the pill window resized in the same frame
its content changed, so nothing could animate. Now the window takes its awake size first, the pill slides down out
of the top edge of the screen (on a notched Mac, out from behind the notch) and widens with a small spring, and on
close the words fade first, it narrows and lifts back out the top; the window only shrinks once that has played
(`shared/pillMotion.ts`). Reduced motion gets a plain fade. Closing the app window fades it and sinks it a few points;
quitting fades every window together (`main/fade.ts`). Idea taken from how the notch capsule in the Jarvis showcase
behaves (watched, not copied: it's AGPL).
Windows: one unsigned NSIS installer per chip, per-user (no admin), offered by the landing page on a PC. CI installs,
opens, updates and uninstalls it on a real Windows runner before it's released; the same update feed carries it.
Copy says "test build" and tells the student how to get past SmartScreen until there's a signing certificate.

## Auto works pages like Jarvis, keeps going, and Classmate keeps listening (Dec 17, 2026)
The student asked for four things, matching the Jarvis app they have installed.
- **Auto keeps going when the mouse moves.** It used to pause on any mouse move over 24 px. Now only quick `act` chores
  pause (the student is right there); Auto stops on "Hey Classmate, stop" (and "stop it", "okay stop", "turn off auto
  mode"…), the Stop button on the hub, Esc twice, or the stop shortcut. The hub lets clicks through to the work while
  Auto runs, so its Stop/Pause strip takes clicks back once the pointer rests on it for 250 ms; Auto's own clicks never
  rest that long, and main refuses the grab right after Classmate's own pointer moves.
- **Tabs open fast from Auto too.** PR 33's system `open` path already ran before any Auto job; inside a run, `open` and
  `search_web` now read the page as soon as it loads instead of asking the model for a screenshot.
- **Clicking links, reading and copying, without screenshots (macOS).** Jarvis reads the window's accessibility tree and
  presses controls by their words. Classmate does the same with its own JXA (`main/hands/page.ts`): `read_page` with no
  URL reads the open tab (text + numbered links, even behind a login), `click_on_page` presses one by number or words
  and returns the next page, `copy_from_page` puts a passage on the clipboard and in the run's notes. A click that looks
  final (submit, send, buy, delete, start a quiz, sign out) asks the student first, in code. Screenshot clicking stays
  as the fallback (apps, PDFs, Firefox, Windows for now). No Jarvis code is used.
- **Keep talking.** After a spoken question the pill stays open and the mic comes back on after each answer, no wake word
  needed, until X, Esc, or "bye". Unlike Jarvis, silence doesn't end it: after ~1.5 min of quiet the mic rests (the wake
  word still works) and the pill stays open. Setting: Voice → "Keep listening after an answer" (on by default).

## Clicking works when asked, with no model, and says why when it can't (Dec 17, 2026)
On v0.1.150 the student said clicking links did nothing. Two causes in the code: "can you click on X", "open the X link"
and "go to the second link" never reached the clicking code (the chat model, which can only talk, or the app launcher,
looking for an app called "the X link", got them), and when reading the page failed the reason was dropped ("use the
screen"), so a click quietly turned into a slow screenshot run or nothing.
- **A page lane with no model.** "Click the Unit 3 link", "press Next", "open the second link", "click link 3", "copy the
  paragraph about mitosis" (`shared/pageAsk.ts`): the app reads the tab from the browser, finds the one control the
  words mean, and presses it (or copies the passage). No screenshot, no Gemini call, no account needed, same on Auto and
  off it. Only when the words match nothing, match loosely, or match several different things does the request go to act
  mode, which looks at the screen. "Scroll down/up/to the top/to the bottom" is one key.
- **Asks first** for a control with no words (an icon-only button could be Submit or Delete) as well as anything that
  looks final, in the page lane and in Auto's `click_on_page`. Act chores also pause on a mouse move before a page
  click now, and the run's notes keep two pages with the same title (keyed by address).
- **Permissions said plainly.** No Accessibility: macOS's prompt plus the exact System Settings pane, and the click
  happens by itself once the switch is on (watched for 3 minutes). Switched on but held for an older build (Classmate
  trusted, its page helper not): says so and points at Fix it. Settings → Permissions has **Test clicking on a web
  page**, which reads the open tab and reports what's in the way. Reading the page needs only Accessibility: no
  Automation switch, and no Chrome "Allow JavaScript from Apple Events".

## The installed app's mouse and keyboard, tested on a real Mac; typing fixed (Dec 22, 2026)
The student said Auto opened tabs but couldn't click, move through links, drag or type. Instead of guessing, a new
workflow (`.github/workflows/desktop-hands-e2e.yml`) installs the built Classmate.app, starts it with `open` like a
student does (so macOS judges Classmate itself, not a trusted terminal), and has a local test page report every click,
keystroke, drag and scroll it receives. It runs three times: Accessibility off, on, and on after an update.
- **What it found.** With Accessibility on, pointer clicks, drags, the scroll wheel, link presses through the page tree
  and pointer clicks on a link's box all reach the page, in Safari and Chrome, and the switch survives an update (same
  signing, new code hash). With it off, nothing reaches the page. **Typing was broken on every Mac:** the text set with
  `CGEventKeyboardSetUnicodeString` arrived empty (JXA can't pass it a UniChar buffer), so each 16-character chunk typed
  key code 0, an "a"; Chrome even read it as Command-A. None of four key-event ways to carry text works from JXA, so
  text is now **pasted** (Command-V) and the student's clipboard is put back item by item; the pasted text is marked
  transient and concealed so clipboard managers skip it (`hands/mac.ts`). Any language, accent or emoji types on any
  keyboard layout. Every hands script must parse in `npm test`.
- **No stuck Command key.** Key presses used the shared keyboard state, so a shortcut's Command stayed latched: later
  keys reached Chrome as Command shortcuts and Classmate Voice's Shift double tap went unseen. Keys now come from a
  private event source, and shortcuts press and release their modifier keys like a person.
- **macOS dropping input is checked for real** (`main/handsCheck.ts`): the pointer is moved a few points and read back.
  Off → "turn on Accessibility"; listed on but dropped (an older copy's switch) → Fix it, before an Auto run starts and
  in Settings → Permissions → **Test the mouse and keyboard**, instead of after two clicks that went nowhere.
- **Clicks work on sites that ignore AXPress**: the press falls back to a real pointer click on the same control's box
  from the page tree, after scrolling it into view, with the landing check (`main/pageClick.ts`). Never clicked twice.
- **"Type photosynthesis into the search box"** types the student's own short words into the box they named, with no
  model (`pageAsk.ts` `type`). Never into a password field, never more than 80 characters, never "my answer" or "the
  essay", and never Enter: nothing is sent or submitted.
- **One list of what's missing.** Settings → Permissions starts with the mouse-and-keyboard checklist (your OK,
  Accessibility, Screen Recording for Auto, reading the page address for sign-ins) and opens right after the student
  says yes if macOS still has switches to flip. Clicking needs only Accessibility; Automation (per browser) is only for
  checking a sign-in page's address.
- **App Store:** this all works in the direct download (DMG) only. The Mac App Store copy has no hands (Dec 19, see
  `docs/MAC_APP_STORE.md`): Mac App Store apps must be sandboxed (guideline 2.4.5(i)), App Review has rejected apps
  for posting events under 2.4.5, and self-updating is not allowed there (2.4.5(vii)).

## The landing page is one live 3D moment (rebuilt Jan 1, 2027)
`apps/web/src/app/page.tsx`, with the live picture in `apps/web/src/components/landing/live/` and the rest of the page's motion in
`apps/web/src/components/landing/one-moment/`. Arnav asked for a short page made for the Stevens judges: one glance has to be enough
on a video, the situation has to fit every student, and the 3D has to look professional. So it is three screens of scrolling.

- **The point:** AI can explain any lesson, but it wasn't in your class. Show Classmate your friends' notes and it teaches you what
  you missed. Everyone has missed a day, so nothing else needs explaining.
- **Five moments in one room:** the first screen, "You missed Tuesday." (your desk, empty), "Your friends were there." (notes lift off
  the other desks and circle yours), "It teaches you what you missed." (they pour into the logo and come out as three cards: what you
  missed, a small question, a quiz), "Walk in ready." (the next morning).
- **One lesson, told once.** Two dozen pages of notes in the air, every one different, then one of them followed from start to finish: why
  leaves turn yellow. The card names whose note each part came from. Change them in the picture files `pages.webp` and `cards.webp`.
- **Honest lines.** You show it the notes. Asking your friends for you is marked "Coming next" on the page. Setup (the Google AI key,
  the first open warning), questions and what's planned are on `/start`, one press away.
- **How the picture is made:** `draw.js` is a small WebGL renderer written for this room, with no library. Bounced light is worked out
  beforehand and stored on the meshes, once for the sun and once for the sky, so the time of day can change. Sun and shadows, light
  through paper, floor reflections, light shafts, depth of field and glow are live. `scene.js` says where everything is for any
  place from 0 to 4; `ride.js` turns scrolling into that place. If a computer can't keep up, it draws softer instead of stuttering.
- **Without 3D or with Reduce Motion** the page shows five still pictures of the same moments. Redraw them when the scene changes.
- **Filming:** G plays the page by itself in 15.6 seconds, H hides the menu and buttons, Esc or a scroll stops it. Times are in
  `timing.js`, matched to the pitch.
- **Files:** `public/landing`, about 1.1 MB for the live version, loaded after the text. Everything is our own, see `CREDITS.txt`.

