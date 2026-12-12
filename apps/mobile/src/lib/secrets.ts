// Keychain-backed storage for the developer API key. Never AsyncStorage, never logs, never memory.
import * as SecureStore from 'expo-secure-store';

const GEMINI_KEY = 'classmate.dev.geminiKey';
const opts = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const secrets = {
  getGeminiKey: () => SecureStore.getItemAsync(GEMINI_KEY, opts),
  setGeminiKey: (v: string) => SecureStore.setItemAsync(GEMINI_KEY, v.trim(), opts),
  clearGeminiKey: () => SecureStore.deleteItemAsync(GEMINI_KEY, opts),
};
