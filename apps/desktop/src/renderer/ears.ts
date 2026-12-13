// The hidden "ears" page: "Hey Classmate" (Vosk) and what you say to Classmate (Whisper), reporting to the hub
// through the main process. Runs when either is available:
//  - "Hey Classmate" on + its model downloaded  → mic open, listening for the phrase;
//  - accurate voice (Whisper) downloaded         → push-to-talk from the mic button, mic closed otherwise.
import type { State } from '../shared/types.ts';
import { transcribe, warmUp } from './lib/transcribe.ts';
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
  const [wake, voice] = await Promise.all([cm.invoke<{ ready: boolean }>('wake:status'), cm.invoke<{ ready: boolean }>('voice:status')]);
  const wakeOn = settings.wakeWord && wake.ready;
  const whisper = settings.accurateVoice && voice.ready;
  const key = wakeOn || whisper ? `${wakeOn}:${whisper}` : '';
  if (key === listenerKey) return;
  listener?.stop();
  listener = null;
  listenerKey = key;
  if (!key) return emit({ type: 'state', state: 'off' });
  if (whisper) void warmUp().catch(() => {}); // load Whisper now, so the first question isn't the slow one
  const l = new WakeListener(
    {
      onState: (state, detail) => emit({ type: 'state', state, detail }),
      onWake: () => emit({ type: 'wake' }),
      onPartial: (text) => emit({ type: 'partial', text }),
      onCommand: (text) => emit({ type: 'command', text }),
      onTranscribing: () => emit({ type: 'transcribing' }),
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
    { wakeWord: wakeOn },
  );
  listener = l;
  await l.start();
}

cm.on('state', (s: State) => {
  const changed = !settings || settings.wakeWord !== s.settings.wakeWord || settings.accurateVoice !== s.settings.accurateVoice;
  settings = s.settings;
  if (changed) void sync();
});
void cm.invoke<State>('state:get').then((s) => {
  settings = s.settings;
  void sync();
});
cm.on('ears:command', (c: { type: 'capture' | 'cancel' | 'muted' | 'recheck'; value?: boolean }) => {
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
