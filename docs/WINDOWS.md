# Classmate for Windows: plan

Status (Dec 15, 2026): Windows builds ship. Every push builds `Classmate-win-x64.exe` and `Classmate-win-arm64.exe`
(NSIS, per-user, unsigned) in the `windows` job of `.github/workflows/desktop-mac.yml`, which on a real Windows Server
2025 runner installs it silently, checks it is still running after 20 s, updates it over the running copy the way the
app's updater does (`/S --updated --force-run`), and uninstalls it. Merges to main publish both installers in the same
GitHub Release as the DMGs, and the landing page offers them to visitors on Windows.
What CI can't prove: the mic, "Hey Classmate", the camera, hands (SendInput/UI Automation) and how it looks at
125–150 % scaling. Those still need a person on a Windows 11 PC: the checklist below.

## What already works the same on Windows (no new code)
| Piece | Why it carries over |
| --- | --- |
| App window, Notes, Tasks, Settings, Onboarding | Plain React in Electron |
| Hearing (Vosk wake word + Whisper) | Runs in WebAssembly inside Chromium; models download to `%APPDATA%\Classmate\models` |
| Answers, Auto-mode brain, prompts | Main process + Anthropic SDK, OS-agnostic |
| Secrets + Logins vault | `safeStorage` uses DPAPI on Windows |
| Reminders, Pomodoro, calendar | Timestamps + system notifications + loopback OAuth |

## What is Windows-specific and exists, untested
| Piece | Where | Risk to check |
| --- | --- | --- |
| Cursor/keyboard ("hands") | `apps/desktop/src/main/hands/win.ts`: one long-lived PowerShell hosting a C# helper (SendInput, UI Automation) | Antivirus/Defender flagging an Add-Type PowerShell process; typing into apps running as admin is impossible (UIPI); per-monitor DPI coordinates (`screen.ts` converts DIP → physical) |
| Browser tab URL for "save this link" / vault host check | UI Automation in `win.ts` | Chrome/Edge/Arc address bar names differ by version; vault must refuse when it can't read the host (already the rule) |
| Permissions | `permissions.ts`: Windows only gates mic/camera (Settings → Privacy) | Screen capture and input need no prompt; the Home banner must not show "Screen recording" / "Accessibility" on Windows (they report `granted`) |
| Installer | `npm run dist:win` → one NSIS installer per chip (`Classmate-win-<arch>.exe`), per-user, choose directory, Start menu + desktop shortcut. `build/afterPack.cjs` drops the other chip's onnxruntime (~70 MB) | Unsigned → SmartScreen "Windows protected your PC" (More info → Run anyway). Needs a code-signing cert (EV clears SmartScreen fastest) |
| Self-update | `src/main/updater.ts`: same `classmate-update.json` feed (its `win` block), SHA-256 checked, then the installer runs `/S --updated` as Classmate quits | Tested in CI (update over a running copy); a downloaded file has no Mark-of-the-Web, so no SmartScreen prompt on updates |

## What needs designing or building
1. **Pill placement.** Done: top-middle like the Mac, sliding down out of the top edge of the work area (below a
   taskbar at the top, if there is one); `awakeTop` in `src/shared/pillMotion.ts`. Bottom placements still work.
   Test taskbar-left/top and auto-hide on a real PC.
2. **Shortcuts.** Alt+Shift+Space is free on Windows; Ctrl+Alt+Esc is the stop key (Ctrl+Alt+Del can't be caught).
   Copy already switches on `platform === 'darwin'`. Check Windows' own Win+Alt+Space / PowerToys Run clashes.
3. **Tray instead of menu bar.** Electron's Tray works; give it a 16/32 px `.ico` and a left-click = open behaviour.
4. **Auto-update.** Done without electron-updater: `updater.ts` downloads the installer named in the feed's `win`
   block, checks size + SHA-256, and runs it silently on quit / "Restart to update".
5. **CI.** Done (`windows` job; it lives in `desktop-mac.yml` so it shares the run number the version is stamped
   from). Still to add: the voice self-test on the Windows runner (Chromium's fake-audio flags work there too).
6. **Fonts and look.** Inter isn't bundled (`index.css` falls back to Segoe UI on Windows, SF on Mac), so metrics
   differ: check the pill and sidebar don't wrap, or bundle Inter for both. Turn off `titleBarStyle: 'hiddenInset'` (already Mac-only) and check the custom drag regions.
7. **Auto mode on Windows.** The model is told the OS (`context.ts`); key combos map through `shared/keys.ts`
   (cmd → ctrl). Run the same task list as on Mac: Google Doc writing, Drive organising, opening a site and filling a
   saved login.

## Test checklist (do it on a clean Windows 11 VM before giving anyone a build)
- [ ] Install from the NSIS installer, first launch film, onboarding, quit/reopen resumes the step
- [ ] Mic prompt → "Hey Classmate" → question answered out loud (computer voice and Fish)
- [ ] Accurate hearing download (77 MB) completes, survives a restart, works offline afterwards
- [ ] Camera opens, Snap works on first click, steady-page auto snap
- [ ] "Look at my screen" on a 150 % scaled display
- [ ] Auto mode types a paragraph into Google Docs (accents, emoji, newlines), stops before Submit, moving the
      mouse pauses it, Ctrl+Alt+Esc stops it
- [ ] Pomodoro tiny clock in the top-left over a full-screen browser
- [ ] Tasks: "essay MON" → due Monday; reminder notification fires with the app in the tray
- [ ] Uninstall leaves no running process; reinstall keeps `%APPDATA%\Classmate` data

## Order of work
1. ~~CI job that builds the installer~~ (done Dec 15); voice self-test on Windows still to add.
2. One person, one VM, the checklist above; file every failure.
3. Fix hands/placement issues found.
4. Code signing + auto-update.
