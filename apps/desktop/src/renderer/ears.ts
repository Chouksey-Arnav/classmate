// The hidden "ears" page: runs the "Hey Classmate" recognizer and reports to the hub through the main process.
// Listens only while the setting is on and the offline model is on disk.
import type { State } from '../shared/types.ts';
import { WakeListener } from './lib/wake.ts';

type Bridge = { invoke: <T = unknown>(c: string, p?: unknown) => Promise<T>; on: (e: string, fn: (p: any) => void) => () => void };
const cm = (window as unknown as { classmate: Bridge }).classmate;
const emit = (e: Record<string, unknown>) => void cm.invoke('ears:event', e);

let listener: WakeListener | null = null;
let muted = false;
let lastLevel = 0;

async function sync(wanted: boolean) {
  if (!wanted) {
    listener?.stop();
    listener = null;
    return;
  }
  if (listener) return;
  const { ready } = await cm.invoke<{ ready: boolean }>('wake:status');
  if (!ready || listener) return;
  listener = new WakeListener({
    onState: (state, detail) => emit({ type: 'state', state, detail }),
    onWake: () => emit({ type: 'wake' }),
    onPartial: (text) => emit({ type: 'partial', text }),
    onCommand: (text) => emit({ type: 'command', text }),
    onLevel: (v, bins) => {
      // Only the hub's ribbon uses this, and only while hearing a command; ~20 updates a second is plenty.
      if (listener?.current !== 'capturing') return;
      const now = performance.now();
      if (now - lastLevel < 50) return;
      lastLevel = now;
      emit({ type: 'level', v, bins });
    },
    muted: () => muted,
  });
  await listener.start();
}

let wanted = false;
cm.on('state', (s: State) => {
  wanted = s.settings.wakeWord;
  void sync(wanted);
});
void cm.invoke<State>('state:get').then((s) => {
  wanted = s.settings.wakeWord;
  void sync(wanted);
});
cm.on('ears:command', (c: { type: 'capture' | 'cancel' | 'muted' | 'recheck'; value?: boolean }) => {
  if (c.type === 'capture') {
    const ok = listener?.capture() ?? false;
    if (!ok) emit({ type: 'unavailable' });
  } else if (c.type === 'cancel') listener?.cancelCapture();
  else if (c.type === 'muted') muted = !!c.value;
  else if (c.type === 'recheck') void sync(wanted);
});
