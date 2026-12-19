// One voice for the whole app: starting a new reply (or tapping 🔊 on another) silences the last one.
// The UI subscribes to which message is speaking, to show the speaker button as "stop".
import { useSyncExternalStore } from 'react';
import { secrets } from '../secrets.ts';
import { getState } from '../store.ts';
import { Speaker } from './speaker.ts';

let speaker: Speaker | null = null;
let speakingId: string | null = null;
let note: { id: string; text: string } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// The Keychain read is fast but async; cache the key so a reply's first sentence isn't waiting on it.
let fishKey: string | null | undefined;
export async function loadFishKey() {
  fishKey = await secrets.getFishKey().catch(() => null);
  return fishKey;
}
export function setCachedFishKey(k: string | null) {
  fishKey = k;
}

export function stopSpeaking() {
  const s = speaker;
  speaker = null;
  speakingId = null;
  s?.stop();
  emit();
}

/** Start a voice for message `id`. Returns the speaker to feed sentences into (say/end). */
export async function startSpeaking(id: string): Promise<Speaker> {
  stopSpeaking();
  const v = getState().voice;
  const key = v.engine === 'fish' ? (fishKey === undefined ? await loadFishKey() : fishKey) : null;
  const s: Speaker = new Speaker(
    { engine: v.engine, fishKey: key, fishVoice: v.fishVoice, fishModel: v.fishModel },
    {
      onDone: () => {
        if (speaker === s) {
          speaker = null;
          speakingId = null;
          emit();
        }
      },
      onNote: (text) => {
        note = { id, text: `${text} Using the iPhone voice for now.` };
        emit();
      },
    },
  );
  speaker = s;
  speakingId = id;
  emit();
  return s;
}

/** Read a finished reply aloud (the 🔊 button). Tapping it again while it speaks stops it. */
export async function toggleSpeak(id: string, sentences: string[]) {
  if (speakingId === id) return stopSpeaking();
  if (!sentences.length) return;
  const s = await startSpeaking(id);
  s.say(sentences);
  s.end();
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const useSpeakingId = () => useSyncExternalStore(subscribe, () => speakingId);
export const useVoiceNote = () => useSyncExternalStore(subscribe, () => note);
