# Classmate: product decisions

This file records the decisions behind the scaffold. Each one exists because the obvious version would get the app rejected, banned, or sued.

## Launch blockers (fix before submitting)

### 1. Model provider terms vs. a teen audience
Google's Gemini API terms (ai.google.dev/gemini-api/terms, checked Dec 2026) say:
> "You must be 18 years of age or older to use the APIs."
> "You also will not use the Services as part of a website, application, or other service … that is directed towards or is likely to be accessed by individuals under the age of 18."

A study app for high schoolers is exactly that. So:
- **Bring-your-own Gemini key cannot be the product.** Most students are under 18 and can't agree to those terms, and almost none of them have a key anyway, so the onboarding would lose them. It stays in the app only as a hidden **developer mode**, for an adult tester.
- **Production goes through our backend** (`apps/web/src/app/api/chat`). The provider lives in one file (`apps/web/src/lib/provider.ts`). Before launch, switch to a provider or plan whose terms explicitly allow a teen-facing product, and get that confirmed in writing or by counsel. Nothing else in the app changes.

### 2. Backend has no auth
Anyone who finds `/api/chat` can spend our model budget. The per-IP limiter only slows abuse down. Add Sign in with Apple and per-user daily quotas before any public link exists.

### 3. Legal pages are drafts
`/privacy` and `/terms` are placeholders. App Store Connect requires a privacy policy URL. Get them reviewed. The founder is a minor, so a parent or guardian needs to be on the Apple Developer account and the business side anyway.

## Credentials: why Classmate does not store school passwords
The original idea was: "It looks at the saved passwords, prompts for the password if missing, and saves it in memory." **We're not doing that, at any stage.**
- Holding a minor's school SSO credentials (e.g. a Wake ID) makes us a target for a breach and a liability magnet. The school's acceptable-use policy almost certainly forbids sharing them, and FERPA/district data agreements become our problem.
- iOS doesn't give third-party apps access to saved passwords. The "look at saved passwords" step can't be built.
- Instead: official integrations through OAuth. Canvas supports developer keys and OAuth2, but it's per school, so the WCBS IT admin has to enable it. Until then, deep-link the student into the Canvas app.
- Enforced in code: `src/lib/guardrails.ts` blocks secret-shaped text from memory and redacts it before any network call. It has tests.

## Auto mode: why "plan and prep", not "do my homework"
Your own launch animation says "Guided steps, never shortcuts." An agent that logs in and completes assignments while you shower contradicts that. It also:
- is cheating under every school's integrity policy, so schools will block the app and teachers will warn parents about it;
- is the easiest App Store review rejection or removal story there is ("facilitates academic dishonesty"), and the PR story that kills a student founder's product;
- can't run on iPhone anyway. iOS apps can't drive other apps or a browser in the background.

**v1 Auto** builds a plan with checkpoints, study materials (outlines, flashcards, research questions), and a briefing with key ideas. **Next:** background runs with a push notification when the briefing is ready, plus an "email me the summary" option. That option needs accounts first, because an unauthenticated "send email to any address" endpoint is an open spam relay.

## What iOS can and can't do (scope reality)
| Idea | iPhone v1 | Notes |
| --- | --- | --- |
| "Open Claude" → app if installed, else browser | ✅ Built | `canOpenURL` only works for schemes listed in `app.json`. Several schemes are unverified (see `src/lib/apps.ts`), so test on a device. A wrong scheme falls back to the web, so nothing breaks. |
| Navigate *inside* another app ("open my recent chat") | ❌ | iOS sandbox. Only possible where that app has a deep link. |
| Control cursor, desktop, browser tabs | ❌ on iPhone | Needs a separate macOS app with Accessibility permission. It can't ship on the Mac App Store sandbox, so it would be a notarized direct download. Post-launch project. |
| "Save this link as my TED Talk" | ✅ Built | Reads the copied link from the clipboard (iOS shows a paste prompt). A Share Extension is the better v1.1. |
| "Hey Classmate" always-listening wake word | ❌ | iOS doesn't allow background always-on mic for third-party apps. Use a Siri Shortcut / App Intent ("Hey Siri, ask Classmate…") and tap-to-talk in the app. **Your launch animation advertises "Hey, Classmate." Either change that slide or build the Siri path, or App Review may flag the mismatch.** |
| "Take picture" by voice | ⚠️ Partly | Typing it works now. Speech needs an on-device speech-recognition module in a dev build. Next step. |
| Camera snap → help | ✅ Built | Downscaled to 1280px before upload so it's fast. |
| Memory you can see and edit | ✅ Built | On-device only in v1. |
| Fast answers for simple questions | ✅ Built | Local intent parsing (0 network) → `fast` model tier → streaming. |

## Loading / perceived speed
1. On-device commands (open, save, remember, camera) never touch the network.
2. Simple questions route to the fast tier with short output caps (`src/lib/ai/route.ts`).
3. The loader acknowledges instantly with a context-aware shimmer ("Reading your page…"), then streams tokens the moment they arrive (`src/components/Thinking.tsx`).

## Positioning
Don't market this as "the world's first AI agent for students." It isn't (there are many AI study apps), and an unverifiable "first" claim is the kind of thing that gets called out and can create false-advertising problems. Lead with the specific thing that's different: it remembers your classes and gets you there faster, and it coaches instead of cheating.
