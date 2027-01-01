# Classmate desktop: token-saver map

Electron 45 + electron-vite + React 19 + Tailwind 4 + motion. macOS and Windows (`docs/WINDOWS.md`).
Every file starts with a comment saying what it owns: read the first 3 lines before opening the whole thing.

## Commands
```
npm run typecheck   # tsc, must be clean
npm test            # node --test over src/shared/__tests__ (pure modules only)
npm run build       # copies ORT wasm → resources/ort, electron-vite build, prunes the duplicate wasm
npm run dev         # hot reload
npm run dist:mas:dev / dist:mas / pack:mas   # Mac App Store builds (build/mas.cjs; dist:* first fetch the built-in models); see docs/MAC_APP_STORE.md
npm run dist:win    # both Windows installers (dist/Classmate-win-{x64,arm64}.exe); needs Windows (or wine for the NSIS step)
```
CI (`.github/workflows/desktop-mac.yml`) runs typecheck, test, then `npm run dist:mac:unsigned` → DMGs, and on a
Windows runner `npm run dist:win` → installers (installed, opened, updated over itself, uninstalled). One release job
publishes both; a Windows failure carries the last good installers over and never blocks the Mac release.

## Where things live
| Need to change… | File |
| --- | --- |
| Settings fields + defaults | `src/shared/types.ts` (`Settings`) + `src/main/store.ts` (defaults) |
| A new IPC call | handler in `src/main/index.ts` (`handle('x:y', …)`) **and** allow-list it in `src/preload/index.ts` (`INVOKE` / `EVENTS`), or the renderer gets "Blocked channel" |
| Windows (size, placement, always-on-top) | `src/main/windows.ts` |
| Things said/typed that never hit the model ("open my notes", "note: …", "add X to my tasks", "pull up the camera") | `src/shared/intents.ts` (`taskToAdd`, `CAMERA`) |
| "Open X" for any installed app | `src/main/launcher.ts` → `src/main/installedApps.ts` (disk scan) + `matchInstalledApp` in `src/shared/apps.ts` |
| Tasks sidebar (left edge, full height, highlights a voice-added task) | `src/renderer/surfaces/TasksPanel.tsx` (`groupTasks`), placed by `tasksWindow` in `windows.ts`, IPC `tasks:addAndShow` |
| The listening wave in the pill | `src/renderer/components/VoiceFlow.tsx` (canvas; never show the transcript while capturing) |
| Tags the model writes that become actions (`<note>`, `<event>`, `<open>`, `<auto>`…) | `src/shared/actions.ts`, documented to the model in `src/shared/prompts.ts` |
| What the model is told (voice, learn, auto, notes rules) | `src/shared/prompts.ts`; context per request in `src/main/context.ts` |
| Auto mode loop (Claude computer use) | `src/main/agent.ts`; per-action safety gate `src/shared/safety.ts` |
| One-shortcut browser chores ("open a new tab", back, reload: no model) + small jobs sent to Auto run on the light `act` policy | `src/shared/chores.ts` (pure, tested); `runChore` + `handFocusBack` in `src/main/index.ts`; routed from the pill by `parseDesktopIntent` |
| The chat reply's own hands: `<keys>cmd+t</keys>` (shortcut), `<type>…</type>` (paste text it wrote at the cursor), `<do>…</do>` (start an on-screen job now, no "Run on Auto?") | parse + deny list `src/shared/quickHands.ts` (pure, tested); tags in `actions.ts`; prompt `HANDS` in `prompts.ts` (ask/learn only, never Auto: Auto acts by tool calls); IPC `hands:quick` → `quickHands` in `src/main/index.ts`; fired from `onActionsRef` in `Presence.tsx` |
| What Auto does with homework (default, one-time move of old files, per computer) | `src/shared/autoScope.ts` (pure, tested); `WORK` / `SCOPE` / `FINISH_LINE` in `prompts.ts`; what it says first `autoOffer` in `intents.ts` |
| Auto mode on Gemini | `src/main/geminiAgent.ts` (extends `Agent`); call → computer action mapping `src/shared/geminiActions.ts` |
| How much model a question gets (light / standard / heavy → model, prompt size, thinking, token cap) + today's usage | `src/shared/effort.ts` (pure, tested); applied in `streamAnswer` in `src/main/ai.ts` (also the no-words watchdog); shown by `UsageToday` in AppShell |
| Notes the model can read on each question | `src/shared/notes.ts` (`notesForModel`), called from `buildContext(extra, question)` |
| Several tasks in one line / `<task>` tags | `splitTasks` in `src/shared/intents.ts`; IPC `tasks:add` and `tasks:addAndShow` (also takes a list) |
| Photos in the pill (attach / paste / drop → 1600 px JPEG) | `toPic` + `addPic` in `Presence.tsx`; size/type checked again in `chat:start` |
| "Add the takeaways to your notes?" on Home + Notifications | `InboxItem.ask`; IPC `inbox:answer`; `Asks` / `NotesAsk` in AppShell |
| Gemini model per job (quick / learn / vision / deep / writing / auto), live model list, move-on-limit | rules `src/shared/geminiModels.ts` (pure, tested); calls `geminiFetch` + `geminiCatalog` in `src/main/ai.ts`; picker `GeminiModels` in AppShell; setting `geminiModels` |
| Google Classroom (read-only sync, school profile, unit notes) | rules `src/shared/classroom.ts` (pure); network `src/main/classroom.ts`; scopes `CLASSROOM_SCOPES` in `calendar.ts` |
| Drawings the model makes (`"type":"sketch"`) | validation + label placement (`placeLabels`) `../mobile/src/lib/ai/sketch.ts`; renderer `src/renderer/components/Drawing.tsx` |
| Flowcharts, graphs, geometry figures (`"type":"diagram"` / `"plot"` / `"geometry"`), laid out by the app | checkers + layouts `../mobile/src/lib/ai/diagram.ts`, formula reader `expr.ts`, scene + light-board colours + SVG copy `scene.ts` (all pure, tested in `diagram.test.ts`); renderer `src/renderer/components/Board.tsx`; card `Visual.tsx` (always the light board) |
| The check pass that fixes a diagram the app couldn't draw (one model call, only when one is broken) | `fixVisuals` in `src/main/index.ts` → event `chat:visualFix` → `replaceVisual` in `useChat.ts`; problems from `brokenVisuals` in `rich.ts` |
| Classmate account (email code → sign-in/sign-up, settings/focus/usage sync, devices, export, delete) | client + sync `src/main/account.ts` (token in secrets as `account:token`); rules `src/shared/account.ts` + `supabase/functions/api/rules.ts` (allow-list, tested); UI `AccountSettings`/`SignIn` in AppShell (Settings → Account, setup step 2); build var `CLASSMATE_API_URL` |
| Classmate Voice (dictation: shortcut → talk → typed where the cursor is, all local) | models `src/shared/parakeet.ts` (pinned V2/V3, `pickParakeet`, TDT decode) + `src/main/asr/parakeetRun.ts` (ONNX, in the ASR utility process); download `downloadParakeet` in `voiceModel.ts`; IPC `cvoice:*` + `typeDictation` (paste, restores clipboard) in `index.ts`; hesitation sounds removed by `src/shared/dictation.ts`; UI + intro film (`public/classmate-voice-intro.webm`, rendered frame by frame from Classmate-Animations `classmateVoiceVideo.ts`, cropped 1138×640 at 71,0 → 1280×720; plays by itself until `settings.voiceIntroSeen`) in `src/renderer/surfaces/ClassmateVoice.tsx`; on/off switch `src/shared/features.ts` |
| Auto mode's one-time setup (sign-ins + the blank sheet: links, teachers, about you) before any job | rules `src/shared/autoSetup.ts` (pure, tested: gaps, password check, `sheetForModel`); gate in `startRun` + IPC `auto:setup` in `index.ts`; sheet in `state.autoProfile`, to the model via `buildContext` → `autoSheet`; UI `AutoSetup` + shared `LoginForm` in AppShell |
| Keyboard shortcuts (record 2–3 keys live, clash check) | `src/shared/accelerator.ts`; `registerShortcuts` / `setShortcut` + IPC `shortcut:*` in `index.ts`; UI `ShortcutSettings` |
| Auto mode reading a page (`read_page`; with a URL: public fetch) | `src/shared/readable.ts` + `readPage` in `agent.ts`; read pages ground the run's notes (`briefingMaterial` in `src/shared/importance.ts`) |
| Auto working a web page without the pointer (macOS): `read_page` with no URL reads the open tab from the browser's accessibility tree (works behind a login), `click_on_page` presses a link/button by number or words, `copy_from_page` puts a passage on the clipboard | JXA `PAGE` in `src/main/hands/page.ts` (sets `AXManualAccessibility` on Chromium, AXPress, no screenshots); rules `src/shared/pageRead.ts` (pure, tested: numbering, matching, `riskyClick` asks first, `passageFor`); tools + `livePage`/`settleRead`/`clickOnPage` in `agent.ts`; checked on a real Mac by `scripts/hands-smoke.mts` (Safari + Chrome) |
| Auto keeps going when the mouse moves (only quick `act` chores pause); stops on Stop, Esc Esc, the stop shortcut or "Hey Classmate, stop" (`STOP` in `intents.ts`) | `computer()` in `agent.ts`; the Stop strip takes clicks mid-run after a 250 ms rest (`RunStrip` in `Presence.tsx` → IPC `presence:grab` → `presenceGrab` in `windows.ts`, refused right after Classmate's own pointer moves: `pointerByClassmate` in `hands/index.ts`) |
| Page clicks with no model, on Auto and off it (macOS): "click the Unit 3 link", "open the second link", "press Next", "copy the paragraph about mitosis" are read from the page tree and pressed by the app; only words that don't pick out one control go to act mode (Gemini). Icon-only and final-looking controls ask first. Scrolling is a one-key chore | parser + picker `src/shared/pageAsk.ts` (pure, tested); lane `src/main/pageLane.ts` + `runPageLane` in `startRun` (`index.ts`); routing in `parseDesktopIntent`; scroll rules in `src/shared/chores.ts`; Accessibility prompt + pane + watch-and-retry `helpWithAccessibility` in `permissions.ts`; failure reasons `pageLastProblem` in `hands/page.ts`; Settings → Permissions → Test (`permissions:testPage`) |
| Keep talking: after a spoken question the pill stays open and the mic reopens after each answer until X / Esc / "bye"; rests after ~1.5 min of quiet (setting `keepListening`) | rules `src/shared/conversation.ts` (pure, tested); `convo` state + relisten effect in `Presence.tsx` |
| Esc from any app (one press stops, two fold away / stop Auto) | `armEscape` in `src/main/index.ts` (global `Escape` held only while busy, ignores Classmate's own key presses via `pressedByClassmate` in `hands/index.ts`); handler `escRef` in `Presence.tsx` |
| Where secrets live (Keychain vs local store) | `src/main/secrets.ts` (read its header before touching it) |
| Cursor / keyboard per OS (macOS + Windows only; any other OS gets `noHands`, every action refused with the reason) | `src/main/hands/{mac,win}.ts`, picked in `hands/index.ts` |
| Real-Mac end-to-end test of the **installed** app's hands (launched with `open`, Accessibility off / on / on after an update; a local page logs every click, keystroke, drag and scroll it receives) | workflow `.github/workflows/desktop-hands-e2e.yml`; in-app runner `src/main/handsSelftest.ts` (env `CLASSMATE_HANDS_SELFTEST`, never reachable from the UI); page + log `scripts/hands-e2e/server.py`; verdict `scripts/hands-e2e/check.mts`; typing methods compared by `scripts/hands-e2e/type-variants.mts` |
| Does macOS really let Classmate's input through? (moves the pointer a few points and reads it back: off / stale / ok) | `checkHands` in `src/main/handsCheck.ts`; used by `handsMissing`/`pageHandsMissing` in `permissions.ts` (`HANDS_STALE`) and `permissions:testPage` |
| A page press that works on sites ignoring AXPress (falls back to a real pointer click on the control's box from the page tree, landing-checked) and "type X into the Y box" | `pressOrClick` / `clickFrame` in `src/main/pageClick.ts` (kept out of `hands/page.ts`, which the hands smoke runs outside Electron); boxes `frame` from `PAGE` (`frames: true`), `cleanFrame`/`frameCenter` in `pageRead.ts`; typing `pickField` + `type` in `pageAsk.ts`, done in `pageLane.ts` |
| macOS typing pastes (Command-V) and restores the clipboard item by item, marked transient + concealed (no key-event way carries text from JXA: `CGEventKeyboardSetUnicodeString` typed one "a" per chunk, NSEvent events typed nothing). Keys use a private event source and press/release modifier keys (the shared source left Command latched). Every JXA script must parse (`__tests__/jxaScripts.test.ts`) | `KEYBOARD` in `hands/mac.ts` |
| Did Auto's click land? A pointer that never left its spot, twice in a row, = the OS is dropping input (Accessibility off/stale, Windows secure desktop): the run stops with what to fix and opens the Accessibility pane. Clicks are never re-run (a second click could submit twice) | rules `src/shared/landing.ts` (pure, tested); check after each pointer action in `computer()` + `handsBlocked()` in `agent.ts`; `fatal` makes `start()` throw so the error card shows |
| Auto reading text from any app (Docs, Word, PDFs, Windows): `copy_selection` presses select-all (optional) + copy, reads the clipboard, restores the student's clipboard, refuses a selection holding a saved password | `copySelection` in `agent.ts`; prompt lines in `prompts.ts` (auto) and `HOW_TO_SEE` in `geminiAgent.ts` |
| macOS scrolling: `CGEventCreateScrollWheelEvent` is variadic and JXA drops variadic args, so the deltas are written into the event's fields and read back; `scroll()` throws if they differ | `POINTER` scroll op in `hands/mac.ts`; asserted on a real Mac by `scripts/hands-smoke.mts` |
| Permissions (one-click "Turn on all", missing list for Home) | `src/main/permissions.ts` |
| Tasks + timer sync with iPhone/web (push, pull since cursor, Realtime ping) | `src/main/sync.ts`; engine + realtime `../mobile/src/lib/sync/`; server `supabase/migrations/*_classmate_sync.sql` |
| Reminders, Pomodoro, timers | `src/main/scheduler.ts`; floating clock `src/renderer/surfaces/TimerChip.tsx`; menu-bar countdown + sidebar `TimerLine`; temporary app tab `PomodoroPage` (opened by `pomodoro:start`, gone when the timer ends; `pomodoro:pause`) |
| Quiz mode (validation, fair A/B/C/D key) | `src/shared/quiz.ts` (pure); `createQuiz` in `src/main/index.ts`; panel `src/renderer/surfaces/QuizPanel.tsx` |
| Tasks ⇄ Google Calendar (two-way) | rules `src/shared/taskSync.ts` (pure); network `src/main/taskCalendar.ts` + `calendar.ts` |
| The pill / hub (camera, snap, answers, cards) | `src/renderer/surfaces/Presence.tsx` (big; grep for the component) |
| The app window (Home, Notes, Tasks, Auto, Settings, Onboarding) | `src/renderer/surfaces/AppShell.tsx` (one file, one function per page) |
| Shared UI controls (`Section` = quiet list section, `Panel` = settings box) | `src/renderer/components/ui.tsx` |
| Look and feel | Granola/Wispr Flow-style: one calm column, rows split by hairlines, no card grids, `font-display` (system serif) for page titles only, sentence-case labels (never ALL CAPS), ember only for brand and attention. Tokens in `src/renderer/index.css` |
| Brand animations + sounds (verbatim from classmate-animations) | `src/renderer/brand/` — don't edit here |
| Memory tab (facts about the student: grouped, source, add/edit/forget) | page `MemoryPage` in AppShell; one save path `src/main/memory.ts` (`addMemory(text, source)`, same subject replaces); facts kept from the student's own words with no model `src/shared/learn.ts` (`factsFrom`, `memoryGroup`, tested; setting `learnFromChats`) |
| Gmail, read-only (school mail → tasks + teachers, on this computer, no AI) | rules `src/shared/gmail.ts` (pure, tested); network + 30-min sync `src/main/gmail.ts`; scope `GMAIL_SCOPES` in `calendar.ts`; UI `GmailPanel` (Settings → Integrations). `gmail.readonly` is a Google *restricted* scope: production needs verification + a yearly CASA assessment |
| Auto's helper tools (list_tasks, complete_task, remind_me, snooze_reminder, forget, start_focus, save_routine), repeating reminders, routines | rules `src/shared/assist.ts` (pure, tested: one match or none, `splitRepeat`, `nextRepeat`); tools `CUSTOM_TOOLS` in `agent.ts`; hooks `helperHooks` + `queueNextRepeat` + `runRoutine` (no model) in `index.ts`; routines UI `Routines` on the Links page |
| One page in a tab or a named browser ("open YouTube in a new tab", "open google.com in Chrome"): opened by the system (`open -a <browser> <url>` on macOS), no model, no Accessibility | `src/shared/openNow.ts` (pure, tested); `openPage` in `src/main/launcher.ts`; `runPage` in `startRun` (`index.ts`); routed from the pill by `parseDesktopIntent` |
| Saying links/apps to Auto opens them with no model ("open Canvas and Quizlet, then…") | `src/shared/openLane.ts` (pure, tested); `runOpens` in `index.ts` |
| Auto intro film (first visit to the Auto tab) | `public/auto-mode-intro.webm` (from Classmate-Animations `autoModeVideo.ts`), player `src/renderer/components/FeatureFilm.tsx`, setting `autoIntroSeen` |
| Copy chip after dictation when nothing's focused to type into | focus probe `src/shared/typingFocus.ts` + `focusProbe()` in `hands/mac.ts`; window `copyChipWindow` in `windows.ts`; `src/renderer/surfaces/CopyChip.tsx` |
| Wake timing (which step of "Hey Classmate" is slow) | `mark()`/`report()` in `src/renderer/lib/wake.ts` → `[wake-timing]` log + `WakeTimingLine` in Settings → Voice |
| Pill at the top middle (under the notch / menu bar, the default) | placement `top-center` in `windows.ts` (`hasNotch`), layout in `Presence.tsx` (`atTop`) |
| How the pill comes and goes (slides out of the top edge / notch with a spring, folds back up; reduced-motion = fade) | timings + where the awake window sits `src/shared/pillMotion.ts` (pure, tested); played in `Presence.tsx` (`AnimatePresence` + `onExitComplete` → `endFold`); inset event `presence:inset` + menu-bar click-through `presencePassThrough` in `windows.ts` |
| App window fades and sinks on close; every window fades on quit | `src/main/fade.ts` (`fadeOnClose`, `fadeOnQuit`, `isQuitting`); easing `src/shared/windowFade.ts` (tested). Linux skips it |
| Windows installer + self-update | `build.win` / `build.nsis` in `package.json`, `build/afterPack.cjs` (drops the other chip's onnxruntime); Windows branch of `handOff` in `src/main/updater.ts`; feed `win` block parsed by `parseManifest`/`assetFor` in `src/shared/update.ts` |
| Mac App Store copy (sandboxed, separate from the DMG; **no hands**, decided Dec 19): what it may try / must never try, and why | rules `src/shared/distribution.ts` (pure, tested: `channelFrom`, `capability`, `unavailableLines`); facts `src/main/distribution.ts` (`process.mas` or the `classmateDistribution` stamp; nothing turns MAS back into direct); no hands: `hands/store.ts` (picked in `hands/index.ts`, every input action refused, apps open with `shell.openPath`), `startRun` refuses early, `handsMissing`/`askForControl` refuse, permissions `control`/`accessibility`/`browsers` `restricted`, `modTaps` off, `typeDictation` copies only, `openPage` uses the usual browser; prompt `NO_HANDS` (`ctx.noHands`, tested in `noHandsPrompt.test.ts`); UI `useNoHands`/`useDistribution` (`renderer/lib/api.ts`) hide Auto, Logins and every Auto mention; built-in speech models `src/shared/storeModels.ts` + `scripts/fetch-store-models.mts` → `build/models` → `Contents/Resources/models`, read via `main/modelsRoot.ts`, never downloaded; AI consent before the first request per service `src/shared/aiConsent.ts` + `main/aiConsent.ts` (gates in `ai.ts`); build `build/mas.cjs` + `build/entitlements.mas*.plist` (config pinned by `masConfig.test.ts`); doc `docs/MAC_APP_STORE.md` |
| Natural-language dates ("essay MON") | `../mobile/src/lib/plan/when.ts` (shared, pure) |

## Voice pipeline (how hearing works)
Decisions and numbers: `docs/PRODUCT.md` (third pass) and `docs/VOICE.md` (benchmark method).
1. Hidden `ears` window (`src/renderer/ears.ts`, CSP allows `wasm-unsafe-eval`) owns the mic.
2. `src/renderer/lib/wake.ts`: Vosk grammar recognizer for "Hey Classmate" + an open-vocabulary Vosk recognizer.
   **Two-key wake** (rules in `src/shared/wakePhrase.ts`, tested): `acceptWake` (confidence, stable partials, name
   heard by the open recognizer, loud vs the room's noise) then `confirmsWake` on Whisper's text of the turn (the
   recording keeps 2 s from before the wake). Key 2 fails → `dismiss` event, the pill folds away silently.
   A confirmed wake with no question ("Hey Classmate." / "are you listening?") → `wakeTurnOutcome` says `listen`:
   the ears start the question's turn straight away (`listening` event), no second wake word.
   Everything heard while that turn was being checked is kept (`overhang`, up to 30 s) and replayed into the endpointer
   (`endpointFromHeld`), so a question said during the check isn't lost. Real transcripts: `__tests__/wakeAnswers.test.ts`.
   Turn end by energy VAD (`src/shared/vad.ts`: 1.2 s silence, learns the student's own voice level so other people
   and room noise don't hold the turn open, ignores clicks, 30 s cap); Whisper gets the audio cut at the end of speech.
3. Keywords: `listenFor(words)` runs a small Vosk grammar for fixed phrases. Presence sends
   `ears:command {type:'keywords'}` with `SNAP_WORDS` + `CLOSE_CAMERA_WORDS` (`src/shared/keywords.ts`) while the
   camera is open; "snap" → `keyword` event → the photo is taken.
4. Whisper **small.en** int8 transcribes (`src/renderer/lib/transcribe.ts`): first choice is the **native**
   onnxruntime-node path in an Electron utility process (`src/main/asr/{native,worker}.ts`, IPC `voice:transcribe`,
   ~5x faster); on error, or on Intel Macs (no darwin-x64 binary), threaded WebAssembly in the ears page
   (`SharedArrayBuffer` is switched on in `wakeModel.ts`). Falls back to Vosk text if neither works.
5. Models are downloaded once into userData with pinned SHA-256 (`src/main/voiceModel.ts`: `WHISPER_MODELS`,
   small.en preferred, base.en still accepted; `src/main/wakeModel.ts`) and served over
   `classmate-model://` (vosk | whisper/<id>/… | ort). The ORT web runtime ships in `resources/ort` (asarUnpacked).
   onnxruntime-node is a real dependency: its `bin/` is asarUnpacked and other platforms are excluded per OS in
   `package.json` `build.{mac,win,linux}.files`. The worker bundles transformers.js with `sharp` aliased to a stub
   (`electron.vite.config.ts`).
6. End-to-end test without a human (works on Linux under xvfb, also against a packaged build):
   `CLASSMATE_VOICE_SELFTEST=15000 xvfb-run -a npx electron . --no-sandbox --use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=speech.wav`
   → logs `[voice-selftest]` events and `native ok in N ms`; exit 0 when a non-empty command was heard, 5 on a
   dismissed (unconfirmed) wake. Needs the model in `~/.config/Classmate/models/whisper-small.en` and
   `{"settings":{"accurateVoice":true,"onboarded":true}}` in `classmate.json`. Pad the wav with ~3 s of silence so
   the turn ends. `CLASSMATE_WASM_ASR=1` forces the WebAssembly path.

## Speed (Claude)
`src/main/ai.ts`: system prompt = cached stable block + per-request block (`desktopSystemBlocks` in prompts.ts);
`speed: 'fast'` for ask/learn on Opus 5.5 when `settings.fastReplies` (falls back to standard before the first
delta, `maxRetries: 0` on fast); `warmClaude` (IPC `chat:warm`, 0-token request, throttled 4 min) is called by the pill
when capture starts, typing starts or the camera opens.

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
- **The pill used to pop**: the window resized in the same frame the content changed, so nothing could animate. Now the
  window grows first (while the pill is still hidden above the top edge), keeps its awake size through the whole
  open and fold animation (`stage` in `Presence.tsx`), and only shrinks after `onExitComplete`. Never shrink the root
  while the pill is still on screen, and never hide the window before the fold ends (`hideSoon`).
- On a Mac the awake window covers the menu-bar strip above the pill; that strip passes clicks through
  (`setIgnoreMouseEvents(true, { forward: true })`, decided by `passesThrough`). Reset to false whenever the pill rests,
  or the resting icon in the menu bar stops taking clicks.
- No React StrictMode: effects with cleanup side effects (e.g. deleting a blank new note) rely on single mount.
- `window:open` targets a window that may be loading: wait for `did-finish-load` before `send` (see index.ts).
- `@huggingface/transformers` is a devDependency on purpose: it's bundled (into the renderer and into
  `out/main/asrWorker.js`), so electron-builder never packages its deps. The only ones that ship are the two we list
  ourselves: `onnxruntime-node` + `onnxruntime-common` (same version, so transformers and the binding share one
  `Tensor`). `sharp` is stubbed, never packaged.
- The app window is destroyed on close, so its launch animation (`LaunchSequenceOverlay`) plays on each open;
  the pill plays a short `WakeLogoRibbon` boot on each app start.
- **Whisper in WebAssembly was 18 s per sentence** (one thread, no cross-origin isolation). Don't move transcription
  back to the renderer as the main path; the native utility process is the fast one.
- **Auto did nothing when started from the app window (macOS)**: minimizing our window doesn't hand focus to the app
  underneath, so Classmate stayed the front app and the hands-off list refused every click and key. `handFocusBack` hides
  the app (`app.hide()`) and shows the pill again without focus. It also blurs the pill, which keeps the keyboard while
  you type in it.
- `voice:transcribe` payloads are validated in main (Float32Array, ≤ 40 s, known model id). Keep it that way.
- **Screen Recording "still off" after switching it on**: macOS answers `getMediaAccessStatus('screen')` once per
  launch. `permissions.ts` also checks live (can it see another app's window?) and `permissions:screenRestart` makes
  the Permissions page offer a restart. Auto mode refuses to start without Accessibility + Screen (`handsMissing`):
  without Accessibility macOS drops every click and keystroke silently.
- "Paper" is often an essay. `vision.ts` `mentionsPage` only opens the camera for a real page (on paper, a worksheet,
  "check my paper"), never for "my research paper".
- Screenshot the real UI: Playwright `_electron.launch({ executablePath: 'node_modules/electron/dist/electron', args: ['.', '--no-sandbox'] })`
  under `xvfb-run`, then pick the window whose URL ends in `#app`.

## Product lines that are decided (see docs/PRODUCT.md before changing)
- Auto mode sets homework up and the student writes it ("Set it up, I write it", the default since Jan 2027); "Finish it for me" is their choice in
  Settings → General and never syncs (`src/shared/autoScope.ts`). Chat always coaches (`WORK` in `prompts.ts`). Auto **never on its own** submits,
  sends, buys, deletes, or takes a live quiz/test. The student reviews and hands it in.
- The model never sees a vault password (`src/shared/vault.ts`). Auto asks for a missing login with `request_login`
  (Classmate's own card), never in a question.
- On ad-hoc/dev Mac builds, never call `safeStorage` at startup: it's what showed "Classmate wants to access key
  Classmate Safe Storage" on every launch. Passwords open the Keychain lazily (`unlockVault`).
- Privacy copy must stay literally true.
- Gemini 3.5 Flash-Lite is the normal model; Flash only for hard questions, quizzes/notes and Auto (`GEMINI_DEFAULTS`).
- The server keeps switches and numbers, plus **tasks and the running timer** (Dec 14, asked for by the student so they
  follow them to the iPhone and web). Never the name, email, notes, memories or anything asked. A new setting syncs
  only if added to `SYNCED_SETTINGS` (and the privacy policy) on purpose. Tasks/timer sync: `src/main/sync.ts` over the
  shared engine `apps/mobile/src/lib/sync/engine.ts` (diff-based, so no task edit path needs to know about sync).
- No window navigates away from its own page (`web-contents-created` guard in index.ts). Don't remove it: a dropped
  file used to replace the pill.
