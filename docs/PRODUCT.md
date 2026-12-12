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

**Still open, can't be fixed in code (in order):**
1. **Provider terms (launch blocker #1 below).** Google's Gemini API terms forbid apps "likely to be accessed by individuals under the age of 18", and Google Cloud's generative AI terms reportedly say the same. This isn't an Apple guideline, but Google can shut off the key, which takes the app down with it. Get a written answer, or move to a provider whose terms allow a teen product, before launch.
2. **Backend auth (blocker #2).** Anyone can spend the model budget. Not a rejection reason, but a cost and abuse risk on day one.
3. **Legal review** of `/privacy` and `/terms`, a real `SUPPORT_EMAIL`, and an Apple Developer account with a parent or guardian.
4. **App Store Connect answers:** privacy label = User Content, Photos, Name: collected, used for App Functionality, not linked to you, not used for tracking. Age rating: answer the AI chatbot / user-generated-content questions honestly (expect 13+ or higher). Review notes: "No login. AI answers need the consent on first launch. Camera is used in Learn; reminders use local notifications."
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
| Control cursor, desktop, browser tabs | ❌ on iPhone | Needs a separate macOS app with Accessibility permission. It can't ship on the Mac App Store sandbox, so it would be a notarized direct download. Post-launch project. |
| "Save this link as my TED Talk" | ✅ Built | Reads the copied link from the clipboard (iOS shows a paste prompt). A Share Extension is the better v1.1. |
| "Hey Classmate" always-listening wake word | ❌ | iOS doesn't allow background always-on mic for third-party apps. Use a Siri Shortcut / App Intent ("Hey Siri, ask Classmate…") and tap-to-talk in the app. The "Hey, Classmate." slide was cut from the in-app launch intro (Dec 12, 2026) so it doesn't advertise a missing feature. Put it back when the Siri path ships. |
| "Take picture" by voice | ⚠️ Partly | Typing it works now. Speech needs an on-device speech-recognition module in a dev build. Next step. |
| Camera snap → help | ✅ Built | Downscaled to 1280px before upload so it's fast. |
| Memory you can see and edit | ✅ Built | On-device only in v1. |
| Fast answers for simple questions | ✅ Built | Local intent parsing (0 network) → `fast` model tier (low thinking) → streaming. |
| Schedule, reminders, "stop at 9 and submit" nudges | ✅ Built | Plan tab + natural-language input (`src/lib/plan/when.ts`). Local notifications fire with the app closed. |
| Pomodoro / timers | ✅ Built | Computed from timestamps, so they survive the app being killed. Every phase change is a scheduled local notification. |
| Diagrams Classmate decides on itself | ✅ Built | Model emits validated JSON in `<visual>` (flow, cycle, timeline, table, mindmap, bars, steps); drawn natively. Same no-code-runs approach as Roamies' draw tool. |
| Works on one screen while you're away (desktop agent) | ❌ on iPhone | See "Desktop companion" below. |

## Desktop companion (proposal, not started)
The "set it to run on my second monitor while I shower" idea needs a desktop app with screen and input access, which an iPhone app can never be. The fastest credible path is the Roamies codebase (the Jarvis fork): it already has the Tauri shell, screen reading, the hands helpers with a `HANDS_OFF` list, a safety gate on every tool, reminders and the draw engine. A Classmate desktop build would be Roamies plus the Classmate prompt, paired with the phone. Its job stays legitimate: open the right Canvas page, collect the assignment's requirements and rubric, gather sources, set up the doc, and ping the phone when it needs the student. It should never type graded work or submit, and it should never hold school passwords (it uses the browser's own signed-in session). Estimate: weeks of work, plus a notarized macOS build. Do it after the App Store launch, not before.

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

**Classmate-Animations repo:** re-checked Dec 12, 2026 (afternoon): still only Google AI Studio's template README (one commit, 0 KB, no code or assets), so there's nothing to port or check against. The intros the app plays were checked frame by frame against `brand/animations`: the H.264 copies match the VP9 originals (same frames, 1280×720), apart from the deliberate launch-intro trim described in the compliance section. The motion language here follows the brand intro animations in `brand/animations`. When the animations are pushed there, port them into `src/components/motion.tsx` / `Visual.tsx`.

## Prompt design
One prompt, shared byte-for-byte by the backend and the own-key path (a test fails on drift). It makes the model triage silently (what kind of request, the smallest reply that fully solves it, would a diagram help, is anything missing), lead with the answer, and say each thing once. That rule targets the "explains it twice" failure, with a client-side `dedupeParagraphs` as a backstop. It decides on diagrams itself, and uses `<choices>` so students tap instead of type. The student's name, local time, memory and upcoming plan go in as context, so "what's due" questions are answered with real data.

## Loading / perceived speed
1. On-device commands (open, save, remember, camera) never touch the network.
2. Simple questions route to the fast tier with **low thinking** (`GENERATION` in `client.ts` / `provider.ts`). Gemini 3 thinks at high effort by default and thinking tokens count against `maxOutputTokens`; the old 400-token cap with default thinking could return an empty answer.
3. The loader acknowledges instantly with a context-aware shimmer ("Reading your page…"), then streams tokens the moment they arrive (`src/components/Thinking.tsx`).

## Positioning
Don't market this as "the world's first AI agent for students." It isn't (there are many AI study apps), and an unverifiable "first" claim is the kind of thing that gets called out and can create false-advertising problems. Lead with the specific thing that's different: it remembers your classes and gets you there faster, and it coaches instead of cheating.
