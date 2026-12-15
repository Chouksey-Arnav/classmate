// The hidden "ears" page: "Hey Classmate" (Vosk) and what you say to Classmate (Whisper), reporting to the hub
// through the main process. Runs when either is available:
//  - "Hey Classmate" on + its model downloaded  → mic open, listening for the phrase;
//  - accurate voice (Whisper) downloaded         → push-to-talk from the mic button, mic closed otherwise.
import type { State } from '../shared/types.ts';
import { transcribe, useModel, warmUp } from './lib/transcribe.ts';
import { WakeListener } from './lib/wake.ts';

type Bridge = { invoke: <T = unknown>(c: string, p?: unknown) => Promise<T>; on: (e: string, fn: (p: any) => void) => () => void };
const cm = (window as unknown as { classmate: Bridge }).classmate;
const emit = (e: Record<string, unknown>) => void cm.invoke('ears:event', e);

let listener: WakeListener | null = null;
let listenerKey = '';
let muted = false;
let lastLevel = 0;
let settings: State['settings'] | null = null;

async function sync() {
  if (!settings) return;
  const [wake, voice] = await Promise.all([cm.invoke<{ ready: boolean }>('wake:status'), cm.invoke<{ ready: boolean; model?: string | null; native?: boolean }>('voice:status')]);
  const wakeOn = settings.wakeWord && wake.ready;
  // Classmate Voice on (Parakeet downloaded) or accurate hearing on (Whisper): main says which model is on disk.
  // Classmate Voice's model keeps hearing while dictation is paused (main/index.ts classmateVoiceModel).
  const whisper = (settings.accurateVoice || settings.classmateVoice === 'on') && voice.ready;
  // Keywords ("snap" while the camera is open) need the small Vosk model even when "Hey Classmate" is off.
  const key = wakeOn || whisper || wake.ready ? `${wakeOn}:${whisper}:${wake.ready}:${whisper ? voice.model : ''}` : '';
  if (key === listenerKey) return;
  listener?.stop();
  listener = null;
  listenerKey = key;
  if (!key) return emit({ type: 'state', state: 'off' });
  if (whisper) useModel(voice.model, voice.native);
  if (whisper) void warmUp().catch(() => {}); // load Whisper now, so the first question isn't the slow one
  const l = new WakeListener(
    {
      onState: (state, detail) => emit({ type: 'state', state, detail }),
      onWake: () => emit({ type: 'wake' }),
      onCommand: (text, missed) => emit({ type: 'command', text, missed }),
      onDismiss: () => emit({ type: 'dismiss' }),
      onListening: () => emit({ type: 'listening' }),
      onKeyword: (kw) => emit({ type: 'keyword', kw }),
      onDictation: (text) => emit({ type: 'dictation', text }),
      onTranscribing: () => emit({ type: 'transcribing' }),
      onTiming: (t) => emit({ type: 'timing', ...t }),
      onLevel: (v, bins) => {
        // Only the hub's ribbon uses this, and only while hearing a command; ~20 updates a second is plenty.
        if (l.current !== 'capturing') return;
        const now = performance.now();
        if (now - lastLevel < 50) return;
        lastLevel = now;
        emit({ type: 'level', v, bins });
      },
      muted: () => muted,
      transcribe: whisper ? transcribe : null,
    },
    { wakeWord: wakeOn, vosk: wake.ready },
  );
  listener = l;
  await l.start();
  if (keywords) void l.listenFor(keywords);
}

cm.on('state', (s: State) => {
  const changed = !settings || settings.wakeWord !== s.settings.wakeWord || settings.accurateVoice !== s.settings.accurateVoice || settings.classmateVoice !== s.settings.classmateVoice || settings.classmateVoiceModel !== s.settings.classmateVoiceModel;
  settings = s.settings;
  if (changed) void sync();
});
void cm.invoke<State>('state:get').then((s) => {
  settings = s.settings;
  void sync();
});
// What the hub is waiting to hear without a wake word (e.g. "snap" while the camera is open), or null.
let keywords: string[] | null = null;

cm.on('ears:command', (c: { type: 'capture' | 'cancel' | 'muted' | 'recheck' | 'keywords' | 'dictate'; value?: boolean; words?: string[] | null }) => {
  if (c.type === 'dictate') {
    const r = listener?.dictate() ?? false;
    emit({ type: r === 'started' ? 'dictation-start' : r === 'stopping' ? 'dictation-stopping' : 'dictation-unavailable' });
    return;
  }
  if (c.type === 'keywords') {
    keywords = c.words?.length ? c.words : null;
    void (listener?.listenFor(keywords) ?? Promise.resolve(false)).then((ok) => keywords && !ok && emit({ type: 'keywords-unavailable' }));
    return;
  }
  if (c.type === 'capture') {
    const ok = listener?.capture() ?? false;
    if (!ok) emit({ type: 'unavailable' });
  } else if (c.type === 'cancel') listener?.cancelCapture();
  else if (c.type === 'muted') muted = !!c.value;
  else if (c.type === 'recheck') {
    listenerKey = '__recheck__';
    void sync();
  }
});
