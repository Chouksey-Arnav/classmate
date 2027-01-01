# Lock screen test (throwaway, never merge)

One question: **if you answer "Any homework for Biology?" from a locked iPhone while the app is fully closed, is the
answer saved?** Phase 1 depends on it. This is its own small app ("Lock Test"). It has no account, no internet use, and
can't touch Classmate's data.

## Put it on your iPhone
1. Open **Xcode → Settings → Accounts**, press **+**, and sign in with your Apple ID. Select it, press **Manage
   Certificates**, then **+ → Apple Development**.
2. Plug in the iPhone, unlock it and tap **Trust**. On the phone, turn on **Settings → Privacy & Security → Developer
   Mode** (it restarts).
3. In Terminal:
   ```bash
   git clone -b claude/lock-screen-test https://github.com/Chouksey-Arnav/classmate.git classmate-lock-test
   ```
   ```bash
   cd classmate-lock-test/spikes/lock-screen && npm install
   ```
   ```bash
   npm run iphone
   ```
   It needs Xcode 26.4 or newer, Node 22 or newer, and an iPhone on iOS 16.4 or newer. Say yes if it offers to install CocoaPods, and pick your iPhone.
4. If the phone says "Untrusted Developer": **Settings → General → VPN & Device Management**, tap your Apple ID, **Trust**.

If Xcode says the bundle id is taken, change `app.classmate.locktest` in `app.json` to anything unique, delete the `ios`
folder and run step 3's last command again.

## Run the test
"Swipe away" means swiping the app off the app switcher, so it's fully closed.

| # | Do this | Passes when |
| --- | --- | --- |
| A | **Ask me once**, go to the home screen, lock. Press and hold the notification, **Add**, type `read ch 12 due fri`, **Save**. | "Saved for Biology" appears while it's still locked |
| B | Same, but **swipe the app away** before locking | Same |
| C | Same as B, and press **No homework** | Same |
| D | **Ask me three times**, swipe away, lock, answer all three quickly | Three "Saved" messages, three answers in the app |
| E | Same as B, with Airplane Mode on | Same |

After each one, **wait 20 seconds before opening the app**, then read PASS or FAIL. Run B five times: one pass can be luck.
Send back a screenshot of the list, plus the iPhone model and iOS version.

## What the result means
- **B, C and E pass every time, D keeps all three:** Phase 1 saves answers straight from the lock screen.
- **Any FAIL or missing answer:** Add opens one quick screen with the keyboard up instead. Slower, but nothing is lost.
