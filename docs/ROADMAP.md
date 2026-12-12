# 20 days to App Store submission

Submit by day 17. Apple review usually takes 1–3 days, and first submissions often get rejected once. Leave room for that.

| Days | Goal | Done when |
| --- | --- | --- |
| 1–2 | Apple Developer account (needs a parent or guardian, since you must be 18 or use an org account). Pick the provider that's allowed for a teen audience (PRODUCT.md, blocker #1). | Account active; provider decided and documented |
| 3–4 | Deploy `apps/web` (Vercel). Dev build on your phone through EAS. Run every flow on a real iPhone. | You use Classmate for real homework for 2 days |
| 5–7 | Sign in with Apple + per-user quotas on `/api/chat`. Verify the app URL schemes on device. | No anonymous model usage possible |
| 8–10 | Voice: tap-to-talk with on-device speech, "take picture" by voice. Siri App Intent "Ask Classmate". | Hands-free photo works |
| 11–12 | Polish: real vector logo → icon/splash, empty states, error states, haptics, Dynamic Type check. | 5 classmates test it without you explaining anything |
| 13–14 | Legal review of privacy and terms. App Store privacy "nutrition label". Age rating. Screenshots. | App Store Connect listing complete |
| 15–16 | Fix the bugs from testers. TestFlight with 10–20 students. | Crash-free for 2 days |
| 17 | Submit. | — |
| 18–20 | Buffer for review feedback. | Approved |

## Added in Dec 2026 (already built)
Plan tab (natural-language reminders, due dates, Pomodoro, timers, local notifications), automatic diagrams, one-tap choices, Auto intake with time budget → schedule blocks, an optional 18+ own-key flow, and the prompt rewrite. Later in Dec 2026: Classmate reads answers aloud (iPhone voice by default, Fish Audio with a free key), quiz and math cards, build-up diagram animations, and no narrated reasoning (see PRODUCT.md). Days 8–10 now only need voice *input*. Test all of it on a real iPhone during days 3–4: notifications only fire in a development build, not on web.

## Explicitly NOT in v1
- Desktop/cursor control (needs a separate macOS app)
- Logging into Canvas or school accounts with stored passwords (never; use OAuth when the school enables it)
- Email summaries (needs accounts and an authenticated sender)
- Background Auto runs (needs a job queue and push notifications)
- Desktop companion that works on a second screen (see PRODUCT.md, "Desktop companion"; post-launch, built from the Roamies codebase)

Cutting these is what makes day 17 possible.
