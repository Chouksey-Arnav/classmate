# Parked: not in the App Store build

The first iPhone release is **Tasks + Focus timer only** (decided Dec 19). These screens and the modules only they
use (Ask, Learn with the camera, Auto, Memory, own Gemini key, voice, AI consent, report) live here so they are:

- **not routes**: Expo Router only turns files under `src/app/` into screens, so nothing here can be opened, even by a
  `classmate://` link. Hidden features are an App Review 2.3.1 rejection; parked code is not.
- **not bundled**: nothing in `src/app` imports them, so Metro leaves them out of the app.
- **not type-checked**: `tsconfig.json` excludes `src/later`. Their relative imports point at their old places.

To bring one back: move it back to the path in its git history, reinstall what it needs
(`npx expo install expo-camera expo-image-manipulator expo-audio expo-speech expo-clipboard`), restore the matching
plugin in `app.json` (camera purpose string), the privacy manifest entries, and the App Review guard tests that
went with it (`git log -- src/lib/__tests__/review.test.ts`). Update the App Store privacy answers too.
