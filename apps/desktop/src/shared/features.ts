// Switches for features that are built but paused. PURE MODULE.
//
// Classmate Voice (dictation anywhere: shortcut → talk → typed where the cursor is) is paused as of Dec 14, 2026, at
// the student's ask. While paused: no shortcut is registered, no model downloads, the ears don't load it, and the app
// doesn't offer it (Home, setup, Settings). Everything stays in the code and in their settings, so flipping this
// back to false brings it back exactly as it was.
export const CLASSMATE_VOICE_PAUSED = true;
