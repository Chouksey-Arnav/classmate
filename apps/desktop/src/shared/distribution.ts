// Which copy of Classmate this is (direct download vs Mac App Store) and what each copy can do. PURE MODULE (tested).
//
// The direct download (DMG / Windows installer) can do everything. The Mac App Store copy runs inside Apple's App
// Sandbox and must follow App Review Guideline 2.4.5, so some features are refused up front (never tried, said
// plainly) and some can only be proven on a real, signed, sandboxed Mac (tried, and any failure is reported).
// Full reasoning, sources and the test checklist: docs/MAC_APP_STORE.md.
//
// States:
//  available    works the same as the direct download.
//  unverified   allowed on paper but not yet proven in a signed sandbox build. The code tries it and reports a
//               failure in words; it never falls back to another way of doing the same thing.
//  unavailable  not possible or not allowed in the App Store copy. The code never tries it.

export type Channel = 'direct' | 'mas';

export const CAPABILITIES = [
  'selfUpdate', // download a DMG, check its hash, swap the app bundle (main/updater.ts)
  'permissionReset', // tccutil reset for a stale Accessibility / Screen Recording switch (permissions.ts)
  'browserAddress', // ask the browser for the open tab's address by Apple Events (hands/mac.ts browserTab)
  'pageAccessibility', // read / press a web page through the browser's accessibility tree (hands/page.ts)
  'focusProbe', // read which control has keyboard focus in another app (hands/mac.ts focusProbe)
  'pointerKeyboard', // move the mouse, press keys, type or paste into other apps (Auto, chores, <keys>/<type>/<do>, dictation paste)
  'screenCapture', // screenshots for Auto mode and Snap (desktopCapturer)
  'openApps', // list /Applications and open an app or a URL in a named browser
  'nativeSpeech', // onnxruntime-node in an Electron utility process (asr/)
  'modifierTaps', // "tap Shift twice" watcher (modTaps.ts)
  'openAtLoginByDefault', // start at login without the student turning it on
  'modelDownload', // download speech models after install (voiceModel.ts, wakeModel.ts)
] as const;
export type Capability = (typeof CAPABILITIES)[number];

export type CapabilityState =
  | { state: 'available' }
  | { state: 'unverified'; note: string; source: string }
  /** reason: for the student (short, plain). source: for us (where the rule comes from). */
  | { state: 'unavailable'; reason: string; source: string; userFacing: boolean };

/** process.mas (Electron's MAS build) or the stamp build/mas.cjs writes into package.json: either one means MAS.
 *  CLASSMATE_DISTRIBUTION=mas lets a direct build preview the App Store limits; no value turns MAS back into direct. */
export function channelFrom(src: { mas?: boolean; stamped?: string; env?: string }): Channel {
  if (src.mas === true || src.stamped === 'mas' || src.env === 'mas') return 'mas';
  return 'direct';
}

const SANDBOX_AX = 'Apple DTS: APIs gated by the Accessibility privilege are not compatible with the App Sandbox (developer.apple.com/forums/thread/780626, /820594)';

const MAS: Record<Capability, CapabilityState> = {
  selfUpdate: {
    state: 'unavailable',
    userFacing: true,
    reason: 'Updates come from the Mac App Store. Open the App Store to get the newest Classmate.',
    source: 'App Review Guideline 2.4.5(vii): Mac App Store apps must use the Mac App Store for updates',
  },
  permissionReset: {
    state: 'unavailable',
    userFacing: false,
    reason: 'To fix a stuck switch, turn Classmate off and on again in System Settings → Privacy & Security.',
    source: 'tccutil edits the system privacy database; a sandboxed app cannot run it for itself',
  },
  browserAddress: {
    state: 'unavailable',
    userFacing: false, // only Auto used it, and the App Store copy has no Auto (pointerKeyboard says so)
    reason: 'In the App Store version, Classmate can’t ask your browser which page is open.',
    source: 'App Sandbox blocks Apple Events to arbitrary apps without a temporary-exception entitlement (not requested)',
  },

  pageAccessibility: {
    state: 'unavailable',
    userFacing: false, // page clicks are hands too; the pointerKeyboard line covers them
    reason: 'In the App Store version, Classmate can’t read or click a web page through the browser.',
    source: SANDBOX_AX,
  },

  focusProbe: {
    state: 'unavailable',
    userFacing: true,
    reason: 'In the App Store version, Classmate Voice copies what you say instead of typing it. Press ⌘V to paste.',
    source: `${SANDBOX_AX}; and the App Store copy never pastes for you (pointerKeyboard)`,
  },

  pointerKeyboard: {
    state: 'unavailable',
    userFacing: true,
    // No pointer to the direct download in the app: a "the full version is elsewhere" line can read as a lite or demo
    // version to App Review (Guideline 2.2). docs/MAC_APP_STORE.md says where Auto mode is.
    reason: 'This version of Classmate doesn’t move your mouse or type in other apps, so Auto mode isn’t included.',
    source: 'App Review Guideline 2.4.5; Apple DTS forum 820594 (an app posting keystrokes was rejected twice). Decided Dec 19, 2026: the App Store copy has no hands',
  },
  screenCapture: {
    state: 'unverified',
    note: 'Needs Screen & System Audio Recording; Electron notes video capture may not work on some machines in MAS builds.',
    source: 'electronjs.org/docs/latest/tutorial/mac-app-store-submission-guide (Limitations of MAS Build)',
  },
  openApps: {
    state: 'unverified',
    note: 'Lists /Applications and opens apps with shell.openPath and links with shell.openExternal (no `open -a`); must be checked on a signed build.',
    source: 'App Sandbox file-system and process rules',
  },
  nativeSpeech: {
    state: 'unverified',
    note: 'onnxruntime-node (arm64 only) loads in a sandboxed utility process signed with the inherit entitlements; Intel uses WebAssembly.',
    source: 'electron-builder mas signing (entitlements.mas.inherit.plist)',
  },
  modifierTaps: {
    state: 'unavailable',
    userFacing: true,
    reason: 'Double-tap shortcuts aren’t in the App Store version. Use a key combo instead.',
    source: 'The watcher runs osascript; the App Store copy runs no osascript at all',
  },
  openAtLoginByDefault: {
    state: 'unavailable',
    userFacing: false,
    reason: 'Classmate starts at login only after you turn it on in Settings.',
    source: 'App Review Guideline 2.4.5(iii): no auto-launch at login without consent',
  },
  modelDownload: {
    state: 'unavailable',
    userFacing: true,
    reason: 'Classmate Voice understands English only in the App Store version.',
    source: 'App Review Guideline 2.4.5(iv): no downloading resources that add functionality. The App Store copy ships its models built in (shared/storeModels.ts), and only Parakeet V2 (English) fits',
  },
};

export function capability(channel: Channel, cap: Capability): CapabilityState {
  return channel === 'mas' ? MAS[cap] : { state: 'available' };
}

export function capabilities(channel: Channel): Record<Capability, CapabilityState> {
  return Object.fromEntries(CAPABILITIES.map((c) => [c, capability(channel, c)])) as Record<Capability, CapabilityState>;
}

/** True when the code may try it (available or unverified). Unavailable means: don't even try. */
export const mayTry = (channel: Channel, cap: Capability) => capability(channel, cap).state !== 'unavailable';

/** What the student should know this copy can't do, one plain line each (Settings → Permissions). */
export function unavailableLines(channel: Channel): string[] {
  return CAPABILITIES.map((c) => capability(channel, c)).flatMap((s) => (s.state === 'unavailable' && s.userFacing ? [s.reason] : []));
}
