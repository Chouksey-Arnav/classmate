// Keychain-backed storage for the student's own API keys (Gemini, Fish Audio). Never AsyncStorage, never logs, never memory.
import * as SecureStore from 'expo-secure-store';

const GEMINI_KEY = 'classmate.dev.geminiKey';
const FISH_KEY = 'classmate.voice.fishKey';
const opts = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const secrets = {
  getGeminiKey: () => SecureStore.getItemAsync(GEMINI_KEY, opts),
  setGeminiKey: (v: string) => SecureStore.setItemAsync(GEMINI_KEY, v.trim(), opts),
  clearGeminiKey: () => SecureStore.deleteItemAsync(GEMINI_KEY, opts),
  getFishKey: () => SecureStore.getItemAsync(FISH_KEY, opts),
  setFishKey: (v: string) => SecureStore.setItemAsync(FISH_KEY, v.trim(), opts),
  clearFishKey: () => SecureStore.deleteItemAsync(FISH_KEY, opts),
};
