# Classmate for Windows: plan

Status (Dec 13, 2026): the code is cross-platform by design but **has never run on a real Windows PC**. Treat every
row marked "untested" as broken until someone has clicked through it on Windows 11.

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
| Installer | `electron-builder --win` → NSIS, per-user, choose directory | Unsigned → SmartScreen "Windows protected your PC". Needs a code-signing cert (EV clears SmartScreen fastest) |

## What needs designing or building
1. **Pill placement.** macOS: bottom-middle above the Dock. Windows: the taskbar can be on any edge and auto-hide.
   Use `screen.getPrimaryDisplay().workArea` (already done in `windows.ts` `anchor()`), but test taskbar-left/top
   and auto-hide; default to `bottom-right` on Windows, matching where the system tray lives.
2. **Shortcuts.** Alt+Shift+Space is free on Windows; Ctrl+Alt+Esc is the stop key (Ctrl+Alt+Del can't be caught).
   Copy already switches on `platform === 'darwin'`. Check Windows' own Win+Alt+Space / PowerToys Run clashes.
3. **Tray instead of menu bar.** Electron's Tray works; give it a 16/32 px `.ico` and a left-click = open behaviour.
4. **Auto-update.** The Mac self-updater (`updater.ts`) replaces an ad-hoc-signed .app. On Windows use
   electron-updater's NSIS flow with a GitHub Releases feed once builds are signed; until then, show "download the
   new version" instead of silently replacing the exe.
5. **CI.** Add `desktop-win.yml` on `windows-2025`: `npm ci`, typecheck, test, `npm run dist:win`, upload the
   installer. Add a smoke job that launches the app with the voice self-test (Chromium's fake-audio flags work on
   Windows too) so hearing is proven on every PR.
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
1. CI job that builds the installer + voice self-test (cheap, catches packaging mistakes).
2. One person, one VM, the checklist above; file every failure.
3. Fix hands/placement issues found.
4. Code signing + auto-update.
