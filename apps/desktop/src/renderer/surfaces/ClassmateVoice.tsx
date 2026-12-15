// Classmate Voice (Parakeet on this computer) and Settings → Shortcuts. Used by AppShell:
//  - ClassmateVoiceAsk: the intro film + the one question on Home and in setup, "Do you want Classmate Voice?" Yes picks the model and
//    gets it ready in the background (main: cvoice:answer). The question itself doesn't talk about downloads.
//  - ClassmateVoiceSettings: on/off, which model (V2 / V3, download or remove either), the shortcut, privacy.
//  - ShortcutSettings: press the keys you want, that's the shortcut (shared/accelerator.ts, main: shortcut:set).
import { AudioLines, Check, Copy, Keyboard, Lock, Play, RotateCw, Trash2, Zap, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DOUBLE_TAP, isDoubleTap, modOfKey, recordShortcut, shortcutHowTo, shortcutLabel, SHORTCUTS, TapDetector, type Mod, type ShortcutName } from '../../shared/accelerator.ts';
import type { State } from '../../shared/types.ts';
import { errorText, invoke, on } from '../lib/api.ts';
import { Badge, Empty, Kbd, PageHeader, Panel, Row, Section, Toggle, accent, ghost, primary } from '../components/ui.tsx';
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

/** Mark the Classmate Voice film as seen: from now on it waits on its poster instead of playing by itself. */
const filmSeen = () => void invoke('settings:set', { voiceIntroSeen: true }).catch(() => {});

/** The first look at Classmate Voice: the intro film (public/classmate-voice-intro.webm, 25 s, muted, stops on its
 * last frame; made from Classmate-Animations' classmateVoiceVideo.ts). It plays by itself the first time only
 * (`autoPlay`), then waits on its poster with a play button. Nobody has to sit through it: the buttons around it
 * work from the first frame. Reduced motion, or a film that can't play: its last frame as a still. */
function VoiceIntroFilm({ compact, autoPlay = true }: { compact: boolean; autoPlay?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [ended, setEnded] = useState(false);
  const [playing, setPlaying] = useState(autoPlay);
  const replay = () => {
    const v = video.current;
    if (!v) return;
    v.currentTime = 0;
    setEnded(false);
    setPlaying(true);
    void v.play().catch(() => setStill(true));
  };
  useEffect(() => {
    if (!still && autoPlay) void video.current?.play().catch(() => setStill(true));
  }, [still, autoPlay]);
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
          onEnded={() => (setEnded(true), filmSeen())}
          onError={() => setStill(true)}
          className="h-full w-full object-cover"
        />
      )}
      {!still && !playing && !ended && (
        <button onClick={replay} aria-label="Play the Classmate Voice intro" className="absolute inset-0 grid place-items-center bg-black/[0.04] transition hover:bg-black/[0.08]">
          <span className="flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-[13px] font-medium text-ink shadow-md"><Play size={13} className="text-ember" />Watch the intro · 25 s</span>
        </button>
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
export function ClassmateVoiceAsk({ compact = false, seen = false, film = true }: { compact?: boolean; /** The film has played before: don't play it by itself again. */ seen?: boolean; film?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | 'yes' | 'no'>(null);
  const [err, setErr] = useState('');
  const answer = async (yes: boolean) => {
    setBusy(true);
    setErr('');
    try {
      await invoke('cvoice:answer', yes);
      filmSeen(); // answered: the film never needs to play by itself again
      setDone(yes ? 'yes' : 'no');
    } catch (e) {
      // A guest: Voice needs an account. Say so instead of claiming it's on its way.
      if (yes) setErr(errorText(e));
      else setDone('no');
    }
    setBusy(false);
  };
  if (done === 'no') return null;
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_18px_40px_-28px_rgba(16,18,20,0.45)] ${compact ? 'p-3' : 'mb-6'}`}>
      {done !== 'yes' && film && <VoiceIntroFilm compact={compact} autoPlay={!seen} />}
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
          {err && <p className="mt-2 text-[13px] text-danger">{err}</p>}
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
          {isDoubleTap(s.voiceShortcut) ? <>Tap <Kbd dark>{shortcutLabel(s.voiceShortcut, mac).split(' ')[0]}</Kbd> twice</> : <>Press <Kbd dark>{shortcutLabel(s.voiceShortcut, mac)}</Kbd></>} in any app, talk the way you’d explain it to a friend, then do it again. Your words land where your cursor is, punctuated, in under a second. The kind of speech-to-text that usually costs a subscription, built into Classmate.
        </p>
        <div className="mt-4 grid grid-cols-3 gap-3 text-[12px] text-white/75">
          <div className="flex items-start gap-2"><Lock size={13} className="mt-0.5 shrink-0 text-[#7fd1a8]" />Runs on this computer. Your voice is never collected or sent.</div>
          <div className="flex items-start gap-2"><Zap size={13} className="mt-0.5 shrink-0 text-[#E86A42]" />About 3× faster than typing. Works offline.</div>
          <div className="flex items-start gap-2"><Keyboard size={13} className="mt-0.5 shrink-0 text-white/60" />Any app: Docs, Word, email, search, chat.</div>
        </div>
      </div>

      {s.classmateVoice === 'unasked' && <ClassmateVoiceAsk compact seen={s.voiceIntroSeen} />}

      {!st.supported && (
        <Panel className="mb-4"><Row title="Classmate Voice needs an Apple Silicon Mac or a Windows PC." desc="This computer can’t run the speech model fast enough. “Hey Classmate” and accurate hearing still work." /></Panel>
      )}

      {s.classmateVoice !== 'unasked' && (
        <Panel title="Classmate Voice">
          <Row title="Use Classmate Voice" desc={on ? (st.active ? `Ready. ${current.name} hears you, and it also hears what you ask Classmate.` : downloading ? `Getting ready… ${downloading.progress}%. Keep using your computer; it finishes in the background.` : st.error ? `Couldn’t finish getting ready: ${st.error}` : 'Getting ready…') : 'Off. Turn it on to talk instead of type, anywhere.'}>
            <Toggle on={on} set={(v) => void act(() => invoke('cvoice:set', v))} label="Classmate Voice" />
          </Row>
          {on && st.error && !downloading && <Row title="Try again" desc="Picks up where it stopped."><button className={ghost} onClick={() => void act(() => invoke('cvoice:download', st.model))}><RotateCw size={13} />Retry</button></Row>}
          <VoiceShortcutRow state={state} mac={mac} />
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
        Classmate Voice turns speech into text with NVIDIA’s Parakeet models on your own processor. No audio is recorded to disk, uploaded or kept. When you dictate, the typed words go into the app you’re typing in, and your last 7 stay in the Classmate Voice tab on this computer so you can copy them again (clear them any time). When you ask Classmate a question, the words of your question go to your AI, the same as typing it.
      </p>
    </>
  );
}

/** Settings row: change the Classmate Voice shortcut right here (any combo, or a double tap). */
function VoiceShortcutRow({ state, mac }: { state: State; mac: boolean }) {
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null);
  return (
    <Row title="Shortcut" desc={msg ? <span className={msg.ok ? 'text-success' : 'text-danger'}>{msg.text}</span> : `${shortcutHowTo(state.settings.voiceShortcut, mac)} to start, the same to stop. Or just stop talking for 3 seconds. Click to change it.`}>
      <ShortcutRecorder name="voiceShortcut" state={state} mac={mac} onMessage={setMsg} />
    </Row>
  );
}

const ago = (at: number, now: number) => {
  const m = Math.round((now - at) / 60_000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return new Date(at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};

/** The Classmate Voice tab: is it ready, how to use it, and the last 7 things you said (copy any of them). */
export function ClassmateVoicePage({ state, mac, openSettings }: { state: State; mac: boolean; openSettings: () => void }) {
  const [st] = useCvoice();
  const [copied, setCopied] = useState<string | null>(null);
  const s = state.settings;
  const history = state.dictations ?? [];
  const now = Date.now();
  const copy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopied(id);
    window.setTimeout(() => setCopied((c) => (c === id ? null : c)), 1600);
  };
  const how = shortcutHowTo(s.voiceShortcut, mac);
  const ready = !!st?.active;
  const off = s.classmateVoice !== 'on';
  return (
    <>
      <PageHeader title="Classmate Voice" sub="Talk instead of type, in any app. Your words land where your cursor is." />
      {s.classmateVoice === 'unasked' && <ClassmateVoiceAsk seen={s.voiceIntroSeen} />}
      {s.classmateVoice !== 'unasked' && !s.voiceIntroSeen && (
        // Already answered (from Home or setup) but never saw the film: the first visit to this tab plays it once.
        <div className="relative mb-6 overflow-hidden rounded-2xl border border-line shadow-[0_18px_40px_-28px_rgba(16,18,20,0.45)]">
          <VoiceIntroFilm compact={false} />
          <button aria-label="Close the intro" onClick={filmSeen} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-ink-muted shadow-sm hover:text-ink"><X size={14} /></button>
        </div>
      )}
      {s.classmateVoice === 'off' && (
        <div className="mb-6 rounded-2xl border border-ember/25 bg-ember-soft/40 px-5 py-4">
          <div className="text-[14.5px] font-semibold">You’re still typing everything by hand.</div>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">Most people talk about 3× faster than they type. Essays, emails, notes and search bars: {how.charAt(0).toLowerCase() + how.slice(1)}, say it, done. It runs on your computer, so what you say is never sent anywhere.</p>
          <button className={`${accent} mt-3`} onClick={() => void invoke('cvoice:answer', true)}>Turn on Classmate Voice</button>
        </div>
      )}
      {!off && (
        <div className="mb-6 flex items-center gap-4 rounded-2xl bg-[#15171A] px-5 py-4 text-white">
          <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${ready ? 'bg-ember' : 'bg-white/10'}`}><AudioLines size={19} /></div>
          <div className="min-w-0 flex-1">
            <div className="text-[14.5px] font-semibold">{ready ? <>{how.replace(/ twice$/, '')}{isDoubleTap(s.voiceShortcut) ? ' twice' : ''} and start talking</> : st && !st.supported ? 'Needs an Apple Silicon Mac or a Windows PC' : 'Getting ready…'}</div>
            <div className="mt-0.5 text-[12.5px] text-white/65">{ready ? 'Do it again (or stop talking for 3 seconds) and the words are typed for you.' : st?.models.find((m) => m.progress !== null) ? `Downloading the speech model… ${st.models.find((m) => m.progress !== null)!.progress}%` : st?.error ? `Couldn’t finish: ${st.error}` : 'It finishes in the background.'}</div>
          </div>
          <button className="rounded-[10px] border border-white/15 px-3 py-1.5 text-[12.5px] text-white/80 hover:bg-white/10" onClick={openSettings}>Settings</button>
        </div>
      )}
      <Section title="Recent" action={history.length > 0 && <button className="text-[12px] text-ink-faint hover:text-ink" onClick={() => void invoke('cvoice:forget')}>Clear</button>}>
        {history.length === 0 ? (
          <Empty icon={<AudioLines size={18} />} title="Nothing yet">{off ? 'Turn on Classmate Voice, then what you say shows up here.' : `${how}, say something, and it shows up here. Your last 7 stay on this computer.`}</Empty>
        ) : (
          history.map((d) => (
            <div key={d.id} className="group flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-ink">{d.text}</p>
                <div className="mt-1 text-[11.5px] text-ink-faint">{ago(d.at, now)} · {d.text.split(/\s+/).filter(Boolean).length} words</div>
              </div>
              <button aria-label="Copy" className={`${ghost} !px-2.5 !py-1.5 text-[12px]`} onClick={() => void copy(d.id, d.text)}>{copied === d.id ? <><Check size={13} />Copied</> : <><Copy size={13} />Copy</>}</button>
              <button aria-label="Delete" className="grid h-8 w-8 place-items-center rounded-[9px] text-ink-faint opacity-0 transition hover:bg-ink/[0.05] hover:text-ink group-hover:opacity-100" onClick={() => void invoke('cvoice:forget', d.id)}><Trash2 size={13} /></button>
            </div>
          ))
        )}
      </Section>
      <p className="mt-4 text-[12px] leading-relaxed text-ink-faint">Only the words are kept, never the audio, and only here on this computer. They aren’t synced to your account.</p>
    </>
  );
}

type ShortcutsStatus = { taken: string[]; taps: { status: string; error: string }; tapsSupported: boolean };
function useShortcutsStatus(state: State) {
  const s = state.settings;
  const [st, setSt] = useState<ShortcutsStatus | null>(null);
  useEffect(() => {
    const get = () => void invoke<ShortcutsStatus>('shortcuts:status').then(setSt);
    get();
    const t = window.setInterval(get, 3000); // the key watcher takes a moment to start
    return () => window.clearInterval(t);
  }, [s.summonShortcut, s.voiceShortcut, s.stopShortcut, s.tasksShortcut]);
  return st;
}

/** One shortcut you set by pressing it: a combo (⌥⇧Space), an F key, or a modifier tapped twice (⇧ ⇧). */
export function ShortcutRecorder({ name, state, mac, onMessage }: { name: ShortcutName; state: State; mac: boolean; onMessage: (m: { text: string; ok?: boolean } | null) => void }) {
  const value = state.settings[name];
  const [recording, setRecording] = useState(false);
  const [held, setHeld] = useState('');
  const stop = useCallback(() => {
    setRecording(false);
    setHeld('');
    void invoke('shortcuts:pause', false);
  }, []);
  const save = useCallback((accelerator: string) => {
    setRecording(false);
    setHeld('');
    void invoke<{ ok: boolean; reason?: string }>('shortcut:set', { name, accelerator }).then((res) => {
      onMessage(res.ok ? { text: `Saved: ${shortcutHowTo(accelerator, mac)}.`, ok: true } : { text: res.reason ?? 'Couldn’t use that one.' });
      if (!res.ok) void invoke('shortcuts:pause', false);
    });
  }, [name, mac, onMessage]);
  useEffect(() => {
    if (!recording) return;
    void invoke('shortcuts:pause', true); // the current shortcuts mustn't fire while you press keys here
    const taps = new TapDetector();
    let lone: Mod | null = null;
    const onDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) return stop();
      const mod = modOfKey(e.key);
      if (mod) {
        taps.feed({ kind: 'down', mod, t: performance.now() });
        lone = [e.shiftKey, e.ctrlKey, e.altKey, e.metaKey].filter(Boolean).length === 1 ? mod : null;
        setHeld(shortcutLabel([e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean).join('+') + '+…', mac));
        return;
      }
      taps.feed({ kind: 'key', t: performance.now() });
      lone = null;
      const r = recordShortcut(e, mac);
      if (!r.ok) {
        if (!r.waiting) onMessage({ text: r.reason ?? 'Try another.' });
        return;
      }
      save(r.accelerator);
    };
    const onUp = (e: KeyboardEvent) => {
      const mod = modOfKey(e.key);
      if (!mod) return;
      e.preventDefault();
      const hit = taps.feed({ kind: 'up', mod, t: performance.now() });
      if (hit) {
        if (hit === 'Command' && !mac) return onMessage({ text: 'Tapping the Windows key opens Start. Pick Shift, Ctrl or Alt.' });
        return save(`${DOUBLE_TAP}${hit}`);
      }
      if (lone === mod) setHeld(`${shortcutLabel(`${DOUBLE_TAP}${mod}`, mac).split(' ')[0]} … tap it again`);
      else setHeld('');
    };
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    return () => (window.removeEventListener('keydown', onDown, true), window.removeEventListener('keyup', onUp, true));
  }, [recording, mac, stop, save, onMessage]);
  useEffect(() => () => void invoke('shortcuts:pause', false), []);
  return (
    <div className="flex items-center gap-2">
      <button
        aria-label={recording ? 'Press the new shortcut' : `Change shortcut, now ${shortcutHowTo(value, mac)}`}
        className={`min-w-[150px] rounded-[10px] border px-3 py-2 text-[13px] transition ${recording ? 'border-ember bg-ember-soft/50 text-ink shadow-[0_0_0_3px_rgba(216,89,52,0.12)]' : 'border-line bg-surface hover:bg-ink/[0.03]'}`}
        onClick={() => (onMessage(null), recording ? stop() : setRecording(true))}
      >
        {recording ? held || 'Press the keys…' : shortcutLabel(value, mac)}
      </button>
      <button className="text-[12px] text-ink-faint hover:text-ink" title="Back to the default" onClick={() => void invoke<{ ok: boolean; reason?: string }>('shortcut:reset', name).then((r) => onMessage(r.ok ? { text: 'Back to the default.', ok: true } : { text: r.reason ?? '' }))}>Reset</button>
    </div>
  );
}

export function ShortcutSettings({ state, mac }: { state: State; mac: boolean }) {
  const st = useShortcutsStatus(state);
  const [msg, setMsg] = useState<{ name: ShortcutName; text: string; ok?: boolean } | null>(null);
  return (
    <Panel title="Shortcuts" sub="Click one, then press what you want: a few keys together (⌥⇧Space), or tap one modifier twice (⇧ ⇧). They work from any app. Esc cancels.">
      {SHORTCUTS.filter((x) => !(x.name === 'voiceShortcut' && CLASSMATE_VOICE_PAUSED)).map((x) => (
        <Row key={x.name} title={x.label} desc={msg?.name === x.name ? <span className={msg.ok ? 'text-success' : 'text-danger'}>{msg.text}</span> : st?.taken.includes(x.name) ? <span className="text-danger">{isDoubleTap(state.settings[x.name]) ? 'Double taps don’t work on this computer. Pick a key combo.' : 'Another app is using this one, so it won’t work. Pick another.'}</span> : x.hint}>
          <ShortcutRecorder name={x.name} state={state} mac={mac} onMessage={(m) => setMsg(m && { name: x.name, ...m })} />
        </Row>
      ))}
      {st?.taps.status === 'failed' && <p className="px-1 pt-2 text-[12.5px] text-danger">Classmate couldn’t watch for double taps on this computer{st.taps.error ? ` (${st.taps.error.slice(0, 120)})` : ''}. Pick a key combo for those, or restart Classmate.</p>}
    </Panel>
  );
}
