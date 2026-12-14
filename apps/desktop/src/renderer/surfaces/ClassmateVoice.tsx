// Classmate Voice (Parakeet on this computer) and Settings → Shortcuts. Used by AppShell:
//  - ClassmateVoiceAsk: the intro film + the one question on Home and in setup, "Do you want Classmate Voice?" Yes picks the model and
//    gets it ready in the background (main: cvoice:answer). The question itself doesn't talk about downloads.
//  - ClassmateVoiceSettings: on/off, which model (V2 / V3, download or remove either), the shortcut, privacy.
//  - ShortcutSettings: press the keys you want, that's the shortcut (shared/accelerator.ts, main: shortcut:set).
import { AudioLines, Check, Keyboard, Lock, RotateCw, Trash2, Zap } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { recordShortcut, shortcutLabel, SHORTCUTS, type ShortcutName } from '../../shared/accelerator.ts';
import type { State } from '../../shared/types.ts';
import { errorText, invoke, on } from '../lib/api.ts';
import { Badge, Kbd, Panel, Row, Toggle, accent, ghost, primary } from '../components/ui.tsx';
import { CLASSMATE_VOICE_PAUSED } from '../../shared/features.ts';

type Model = { id: 'parakeet-v2' | 'parakeet-v3'; name: string; languages: string; mb: number; ready: boolean; progress: number | null };
type Status = { setting: 'unasked' | 'off' | 'on'; model: Model['id']; models: Model[]; supported: boolean; active: boolean; shortcut: string; error: string | null };

function useCvoice() {
  const [st, setSt] = useState<Status | null>(null);
  const refresh = useCallback(() => void invoke<Status>('cvoice:status').then(setSt), []);
  useEffect(() => {
    refresh();
    const off = on('cvoice:progress', () => refresh());
    const t = window.setInterval(refresh, 4000);
    return () => (off(), window.clearInterval(t));
  }, [refresh]);
  return [st, refresh] as const;
}

/** The first look at Classmate Voice: the intro film (public/classmate-voice-intro.webm, 25 s, plays once, muted,
 * stops on its last frame) above the one question. The buttons are there from the first frame: nobody has to sit
 * through the film to answer. Reduced motion, or a film that can't play: its last frame as a still. */
function VoiceIntroFilm({ compact }: { compact: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [ended, setEnded] = useState(false);
  const replay = () => {
    const v = video.current;
    if (!v) return;
    v.currentTime = 0;
    setEnded(false);
    void v.play().catch(() => setStill(true));
  };
  useEffect(() => {
    if (!still) void video.current?.play().catch(() => setStill(true));
  }, [still]);
  return (
    <div className={`relative overflow-hidden bg-[#EEF0F3] ${compact ? 'rounded-xl' : 'rounded-t-2xl'}`} style={{ aspectRatio: '16 / 9' }}>
      {still ? (
        <img src="./classmate-voice-intro.jpg" alt="Classmate Voice: talk at about 165 words a minute instead of typing at about 40." className="h-full w-full object-cover" />
      ) : (
        <video
          ref={video}
          src="./classmate-voice-intro.webm"
          poster="./classmate-voice-intro.jpg"
          muted
          playsInline
          preload="auto"
          aria-label="Classmate Voice intro"
          onEnded={() => setEnded(true)}
          onError={() => setStill(true)}
          className="h-full w-full object-cover"
        />
      )}
      {!still && ended && (
        <button onClick={replay} className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full border border-black/10 bg-white/90 px-3 py-1 text-[12px] font-medium text-ink-muted shadow-sm backdrop-blur hover:text-ink">
          <RotateCw size={12} />Watch again
        </button>
      )}
    </div>
  );
}

/** The one question. No talk of downloads or sizes here: they say yes to the feature, Classmate handles the rest. */
export function ClassmateVoiceAsk({ compact = false }: { compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | 'yes' | 'no'>(null);
  const answer = async (yes: boolean) => {
    setBusy(true);
    await invoke('cvoice:answer', yes).catch(() => {});
    setDone(yes ? 'yes' : 'no');
    setBusy(false);
  };
  if (done === 'no') return null;
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_18px_40px_-28px_rgba(16,18,20,0.45)] ${compact ? 'p-3' : 'mb-6'}`}>
      {done !== 'yes' && <VoiceIntroFilm compact={compact} />}
      <div className={`flex items-start gap-3.5 ${compact ? 'px-1 pb-1 pt-3.5' : 'px-5 py-5'}`}>
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ember text-white shadow-[0_6px_16px_-6px_rgba(216,89,52,0.6)]">{done === 'yes' ? <Check size={19} /> : <AudioLines size={19} />}</div>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">{done === 'yes' ? 'Classmate Voice is on its way.' : 'Do you want Classmate Voice?'}</div>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
            {done === 'yes'
              ? 'You’ll get a note when it’s ready. Then press the Classmate Voice shortcut in any app, talk, and press it again: your words appear where your cursor is.'
              : 'Talk instead of type, in any app: essays, emails, notes, search bars. Most people talk about 3× faster than they type. It runs entirely on your computer, so what you say is never sent anywhere.'}
          </p>
          {done !== 'yes' && (
            <div className="mt-3 flex items-center gap-2">
              <button className={accent} disabled={busy} onClick={() => void answer(true)}>Yes, I want it</button>
              <button className="px-2 text-[13px] text-ink-faint hover:text-ink" disabled={busy} onClick={() => void answer(false)}>Not now</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ClassmateVoiceSettings({ state, mac }: { state: State; mac: boolean }) {
  const [st, refresh] = useCvoice();
  const [err, setErr] = useState('');
  if (!st) return null;
  const s = state.settings;
  const on = s.classmateVoice === 'on';
  const current = st.models.find((m) => m.id === st.model)!;
  const downloading = st.models.find((m) => m.progress !== null);
  const act = async (fn: () => Promise<unknown>) => {
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(errorText(e));
    }
    refresh();
  };
  return (
    <>
      <div className="mb-5 overflow-hidden rounded-2xl bg-[#15171A] px-6 py-6 text-white">
        <div className="flex items-center gap-2 text-[12px] font-medium text-[#E86A42]"><AudioLines size={14} />Classmate Voice</div>
        <div className="mt-2 font-display text-[26px] leading-tight tracking-[-0.01em]">Say it. It’s written.</div>
        <p className="mt-2 max-w-[520px] text-[13.5px] leading-relaxed text-white/70">
          Press <Kbd dark>{shortcutLabel(s.voiceShortcut, mac)}</Kbd> in any app, talk the way you’d explain it to a friend, press it again. Your words land where your cursor is, punctuated, in under a second. The kind of speech-to-text that usually costs a subscription, built into Classmate.
        </p>
        <div className="mt-4 grid grid-cols-3 gap-3 text-[12px] text-white/75">
          <div className="flex items-start gap-2"><Lock size={13} className="mt-0.5 shrink-0 text-[#7fd1a8]" />Runs on this computer. Your voice is never collected or sent.</div>
          <div className="flex items-start gap-2"><Zap size={13} className="mt-0.5 shrink-0 text-[#E86A42]" />About 3× faster than typing. Works offline.</div>
          <div className="flex items-start gap-2"><Keyboard size={13} className="mt-0.5 shrink-0 text-white/60" />Any app: Docs, Word, email, search, chat.</div>
        </div>
      </div>

      {s.classmateVoice === 'unasked' && <ClassmateVoiceAsk compact />}

      {!st.supported && (
        <Panel className="mb-4"><Row title="Classmate Voice needs an Apple Silicon Mac or a Windows PC." desc="This computer can’t run the speech model fast enough. “Hey Classmate” and accurate hearing still work." /></Panel>
      )}

      {s.classmateVoice !== 'unasked' && (
        <Panel title="Classmate Voice">
          <Row title="Use Classmate Voice" desc={on ? (st.active ? `Ready. ${current.name} hears you, and it also hears what you ask Classmate.` : downloading ? `Getting ready… ${downloading.progress}%. Keep using your computer; it finishes in the background.` : st.error ? `Couldn’t finish getting ready: ${st.error}` : 'Getting ready…') : 'Off. Turn it on to talk instead of type, anywhere.'}>
            <Toggle on={on} set={(v) => void act(() => invoke('cvoice:set', v))} label="Classmate Voice" />
          </Row>
          {on && st.error && !downloading && <Row title="Try again" desc="Picks up where it stopped."><button className={ghost} onClick={() => void act(() => invoke('cvoice:download', st.model))}><RotateCw size={13} />Retry</button></Row>}
          <Row title="Shortcut" desc="Press it, talk, press it again. Or just stop talking for 3 seconds."><Kbd>{shortcutLabel(s.voiceShortcut, mac)}</Kbd></Row>
        </Panel>
      )}

      <Panel className="mt-4" title="Speech models" sub="Both run fully on this computer. Classmate picked the best one for your languages; you can download the other or switch any time.">
        {st.models.map((m) => (
          <Row
            key={m.id}
            title={<span className="flex items-center gap-2">{m.name}{m.id === st.model && on && <Badge tone="ember">In use</Badge>}{m.ready && <Badge tone="success"><Check size={10} />Downloaded</Badge>}</span>}
            desc={`${m.languages}. ${m.id === 'parakeet-v2' ? 'The most accurate for English.' : 'Pick this if you speak or write in another European language.'} ${m.mb} MB.${m.progress !== null ? ` Downloading… ${m.progress}%` : ''}`}
          >
            <div className="flex items-center gap-2">
              {!m.ready && m.progress === null && <button className={ghost} disabled={!st.supported} onClick={() => void act(() => invoke('cvoice:download', m.id))}>Download</button>}
              {m.ready && m.id !== st.model && <button className={primary} onClick={() => void act(() => invoke('cvoice:use', m.id))}>Use this</button>}
              {m.ready && <button className={ghost} title="Remove from this computer" onClick={() => void act(() => invoke('cvoice:remove', m.id))}><Trash2 size={13} /></button>}
            </div>
          </Row>
        ))}
      </Panel>
      {err && <p className="mt-3 text-[13px] text-danger">{err}</p>}
      <p className="mt-4 text-[12px] leading-relaxed text-ink-faint">
        Classmate Voice turns speech into text with NVIDIA’s Parakeet models on your own processor. No audio is recorded to disk, uploaded or kept. When you dictate, only the typed words go anywhere: into the app you’re typing in. When you ask Classmate a question, the words of your question go to your AI, the same as typing it.
      </p>
    </>
  );
}

export function ShortcutSettings({ state, mac }: { state: State; mac: boolean }) {
  const s = state.settings;
  const [recording, setRecording] = useState<ShortcutName | null>(null);
  const [msg, setMsg] = useState<{ name: ShortcutName; text: string; ok?: boolean } | null>(null);
  const [taken, setTaken] = useState<string[]>([]);
  const [held, setHeld] = useState('');
  useEffect(() => void invoke<{ taken: string[] }>('shortcuts:status').then((r) => setTaken(r.taken)), [s.summonShortcut, s.voiceShortcut, s.stopShortcut, s.tasksShortcut]);

  const stop = useCallback(() => {
    setRecording(null);
    setHeld('');
    void invoke('shortcuts:pause', false);
  }, []);
  useEffect(() => {
    if (!recording) return;
    void invoke('shortcuts:pause', true); // the current shortcuts mustn't fire while you press keys here
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) return stop();
      const r = recordShortcut(e, mac);
      if (!r.ok) {
        if (r.waiting) setHeld(shortcutLabel([e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean).join('+') + '+…', mac));
        else setMsg({ name: recording, text: r.reason ?? 'Try another.' });
        return;
      }
      const name = recording;
      setRecording(null);
      setHeld('');
      void invoke<{ ok: boolean; reason?: string }>('shortcut:set', { name, accelerator: r.accelerator }).then((res) => {
        setMsg(res.ok ? { name, text: `Saved: ${shortcutLabel(r.accelerator, mac)}`, ok: true } : { name, text: res.reason ?? 'Couldn’t use that one.' });
        if (!res.ok) void invoke('shortcuts:pause', false);
      });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, mac, stop]);
  useEffect(() => () => void invoke('shortcuts:pause', false), []);

  return (
    <Panel title="Shortcuts" sub="Click one, then press the 2 or 3 keys you want together. They work from any app.">
      {SHORTCUTS.filter((x) => !(x.name === 'voiceShortcut' && CLASSMATE_VOICE_PAUSED)).map((x) => (
        <Row key={x.name} title={x.label} desc={msg?.name === x.name ? <span className={msg.ok ? 'text-success' : 'text-danger'}>{msg.text}</span> : taken.includes(x.name) ? <span className="text-danger">Another app is using this one, so it won’t work. Pick another.</span> : x.hint}>
          <div className="flex items-center gap-2">
            <button
              className={`min-w-[150px] rounded-[10px] border px-3 py-2 text-[13px] transition ${recording === x.name ? 'border-ember bg-ember-soft/50 text-ink shadow-[0_0_0_3px_rgba(216,89,52,0.12)]' : 'border-line bg-surface hover:bg-ink/[0.03]'}`}
              onClick={() => (setMsg(null), setRecording(recording === x.name ? null : x.name))}
            >
              {recording === x.name ? held || 'Press the keys…' : shortcutLabel(s[x.name], mac)}
            </button>
            <button className="text-[12px] text-ink-faint hover:text-ink" title="Back to the default" onClick={() => void invoke<{ ok: boolean; reason?: string }>('shortcut:reset', x.name).then((r) => setMsg(r.ok ? null : { name: x.name, text: r.reason ?? '' }))}>Reset</button>
          </div>
        </Row>
      ))}
    </Panel>
  );
}
