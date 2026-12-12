// The hub: what appears when you say "Hey Classmate" or press the shortcut. One floating bar, top-centre, over
// whatever you're working in. It understands short commands itself (open my tasks, save this link, pomodoro…),
// asks the model everything else, and shows the cards the main process sends (reminders, Auto questions, briefings).
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Camera, Check, Clock3, Mic, Monitor, Pause, Play, Square, X, Zap } from 'lucide-react';
import { WakeLogoRibbon, type WakePhase } from '../brand/components/WakeLogoRibbon.tsx';
import { mmss, phaseAt } from '../../../../mobile/src/lib/plan/pomodoro.ts';
import { parseDesktopIntent, wantsAnswerNow } from '../../shared/intents.ts';
import { depthFor } from '../../shared/importance.ts';
import type { Cue, Run, State } from '../../shared/types.ts';
import { errorText, invoke, on, useAppState } from '../lib/api.ts';
import { playCue, stopThinking } from '../lib/sound.ts';
import { hush, isSpeaking, onSpeaking, say } from '../lib/speech.ts';
import { useChat } from '../lib/useChat.ts';
import type { WakeState } from '../lib/wake.ts';
import { Answer } from '../components/Answer.tsx';

type Card =
  | { type: 'reminder'; taskId: string; title: string }
  | { type: 'ask'; runId: string; question: string }
  | { type: 'confirm'; runId: string; question: string }
  | { type: 'done'; runId: string; text: string }
  | { type: 'briefing-offer'; runId: string; text: string }
  | { type: 'briefing-depth'; runId: string }
  | { type: 'error'; runId?: string; text: string }
  | { type: 'pomodoro'; title: string; body: string }
  | { type: 'paused'; runId: string }
  | { type: 'auto-confirm'; task: string }
  | { type: 'pomo-setup'; label?: string }
  | { type: 'save-link'; url: string; title: string };

type Mode = 'learn' | 'ask';
const SNAP_PROMPT = 'Here’s my work. Look at it and help me with the next step.';

export function Presence() {
  const state = useAppState();
  const settings = state?.settings;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem('cm.mode') as Mode) || 'learn');
  const [input, setInput] = useState('');
  const [card, setCard] = useState<Card | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [wake, setWake] = useState<WakeState>('off');
  const [wakeNote, setWakeNote] = useState<string | undefined>();
  const [partial, setPartial] = useState('');
  const [level, setLevel] = useState({ v: 0, bins: [] as number[] });
  const [speaking, setSpeaking] = useState(false);
  const [wokeAt, setWokeAt] = useState(0);
  const voiceTurn = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const ears = (type: 'capture' | 'cancel' | 'muted', value?: boolean) => void invoke('ears:command', { type, value });
  const pendingSnapQuestion = useRef<string | null>(null);

  const cue = useCallback((c: Cue) => settingsRef.current && playCue(c, settingsRef.current), []);
  const chat = useChat((e) => {
    if (e === 'start') cue('think-start');
    if (e === 'first') cue('answer-start');
    if (e === 'error') cue('retry');
    if (e === 'done' || e === 'error') stopThinking();
  });

  const flash = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((x) => (x === t ? null : x)), 3200);
  }, []);
  const reply = useCallback(
    (userText: string | null, text: string, speakIt = voiceTurn.current || !!settingsRef.current?.speakReplies) => {
      chat.local(userText, text);
      if (speakIt) say(text);
    },
    [chat],
  );

  // ----- body background + auto height -----
  useEffect(() => void (document.body.className = 'clear'), []);
  const ready = !!settings;
  useLayoutEffect(() => {
    const el = panelRef.current; // exists once settings have loaded (the panel isn't rendered before that)
    if (!el) return;
    const ro = new ResizeObserver(() => void invoke('presence:size', { height: Math.ceil(el.getBoundingClientRect().height) + 24 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);
  // While Classmate talks, the ears ignore what they hear, so it can't wake itself up.
  useEffect(() => onSpeaking((on) => (setSpeaking(on), ears('muted', on))), []); // eslint-disable-line react-hooks/exhaustive-deps

  // ----- events from the main process -----
  useEffect(() => {
    const offs = [
      on('cue', (c: Cue) => cue(c)),
      on('speak', (t: string) => settingsRef.current?.speakReplies !== false && say(t)),
      on('presence:show', ({ reason, card: c }: { reason: string; card?: Card }) => {
        if (c) setCard(c);
        if (reason === 'shortcut') window.setTimeout(() => inputRef.current?.focus(), 30);
      }),
      on('presence:toggle', () => void invoke('window:hide')),
      on('stop', () => {
        chat.cancel();
        hush();
        stopThinking();
        ears('cancel');
      }),
    ];
    return () => offs.forEach((f) => f());
  }, [chat, cue]);

  // ----- wake word (heard by the hidden ears page; see src/renderer/ears.ts) -----
  const handleRef = useRef<(text: string, voice: boolean) => void>(() => {});
  useEffect(
    () =>
      on('ears', (e: { type: string; state?: WakeState; detail?: string; text?: string; v?: number; bins?: number[] }) => {
        switch (e.type) {
          case 'state':
            setWake(e.state!);
            setWakeNote(e.detail);
            if (e.state !== 'capturing') setPartial('');
            break;
          case 'wake':
            setWokeAt(Date.now());
            hush();
            cue('wake');
            void invoke('presence:focus', { focus: false });
            break;
          case 'partial':
            setPartial(e.text ?? '');
            break;
          case 'level':
            setLevel({ v: e.v ?? 0, bins: e.bins ?? [] });
            break;
          case 'command':
            if (!e.text) cue('dismiss');
            else {
              cue('listen-commit');
              handleRef.current(e.text, true);
            }
            break;
          case 'unavailable':
            chat.local(null, 'Turn on “Hey Classmate” in Settings → Voice first (it downloads a small offline speech model once).');
            break;
        }
      }),
    [chat, cue],
  );

  const phase: WakePhase = wake === 'capturing' ? 'listening' : Date.now() - wokeAt < 500 ? 'waking' : chat.busy || speaking ? 'guiding' : 'dormant';
  const ribbonLevel = wake === 'capturing' ? level.v : speaking ? 0.35 + 0.25 * Math.sin(Date.now() / 140) : chat.busy ? 0.18 : 0;

  // ----- asking the model -----
  const ask = useCallback(
    (text: string, opts: { image?: { base64: string; mediaType: 'image/jpeg' | 'image/png' }; mode?: Mode } = {}) => {
      const s = settingsRef.current;
      chat.send(text, { mode: opts.mode ?? (opts.image ? 'learn' : mode), image: opts.image, wantsAnswer: wantsAnswerNow(text), speak: voiceTurn.current || !!s?.speakReplies });
    },
    [chat, mode],
  );

  const runAgent = useCallback(
    async (m: 'auto' | 'act', task: string) => {
      try {
        await invoke('agent:start', { mode: m, task });
        if (m === 'auto') reply(null, 'On it. I’ll work while you’re away and ping you when it’s done. Press ⌥⇧Esc any time to stop me.');
        setCard(null);
      } catch (e) {
        reply(null, errorText(e));
        cue('retry');
      }
    },
    [cue, reply],
  );

  const snapScreen = useCallback(
    async (question: string) => {
      try {
        const shot = await invoke<{ base64: string; mediaType: 'image/jpeg' }>('screen:capture');
        ask(question, { image: shot, mode: 'learn' });
      } catch (e) {
        reply(question, `I couldn’t see your screen: ${errorText(e)} Check Settings → Permissions → Screen.`);
      }
    },
    [ask, reply],
  );

  const handle = useCallback(
    async (raw: string, voice: boolean) => {
      const text = raw.trim();
      if (!text) return;
      voiceTurn.current = voice;
      setInput('');
      const intent = parseDesktopIntent(text);
      switch (intent.kind) {
        case 'stop':
          chat.cancel();
          hush();
          await invoke('agent:stop');
          setCard(null);
          return;
        case 'done': {
          if (card?.type === 'reminder') {
            await invoke('tasks:toggle', card.taskId);
            setCard(null);
            return reply(text, 'Checked off. Nice work.');
          }
          const run = state?.runs.find((r) => r.status === 'paused');
          if (run) return void invoke('agent:resume', run.id);
          return reply(text, 'Nothing’s waiting on you right now.');
        }
        case 'tasks':
          await invoke('window:open', 'tasks');
          return reply(text, 'Here are your tasks.');
        case 'notes':
          await invoke('window:open', 'notes');
          return reply(text, 'Opening your notes.');
        case 'sketch':
          await invoke('window:open', 'sketch');
          void invoke('window:hide');
          return;
        case 'camera':
          pendingSnapQuestion.current = /paper|work|math|problem/i.test(text) ? text : null;
          setCamera(true);
          return reply(text, 'Camera’s on. Hold your paper up and say “click the picture” when it’s in frame.');
        case 'capture':
          if (camera) return void document.dispatchEvent(new Event('cm-snap'));
          return snapScreen('Here’s my screen. Help me with what I’m working on.');
        case 'screen':
          return snapScreen(intent.question);
        case 'pomodoroSetup':
          setCard({ type: 'pomo-setup' });
          return reply(text, 'How long do you want to focus, and how long a break? Or go with your normal.');
        case 'pomodoro': {
          const r = await invoke<string>('pomodoro:start', { work: intent.work, rest: intent.rest, rounds: intent.rounds, save: false });
          return reply(text, r);
        }
        case 'timer': {
          const r = await invoke<string>('pomodoro:start', { work: intent.minutes, rest: 0, rounds: 1, label: 'Timer' });
          return reply(text, r);
        }
        case 'reminder': {
          const r = await invoke<{ say: string }>('tasks:add', intent.text);
          cue('seal');
          return reply(text, r.say);
        }
        case 'saveLink': {
          const tab = intent.url ? { url: intent.url, title: '' } : await invoke<{ url: string; title: string } | null>('browser:tab');
          if (!tab?.url) return reply(text, 'I couldn’t find a link. Open the page in your browser (or copy its address) and try again.');
          if (!intent.name) {
            setCard({ type: 'save-link', url: tab.url, title: tab.title });
            return reply(text, 'What should I call it?');
          }
          return reply(text, await invoke<string>('links:add', { name: intent.name, url: tab.url }));
        }
        case 'remember':
          return reply(text, await invoke<string>('memory:add', intent.fact));
        case 'forget': {
          const q = intent.query.toLowerCase();
          const hit = state?.memories.find((m) => m.text.toLowerCase().includes(q));
          if (!hit) return reply(text, 'I don’t have anything like that saved.');
          await invoke('memory:remove', hit.id);
          return reply(text, `Forgotten: “${hit.text}”.`);
        }
        case 'open':
          try {
            return reply(text, await invoke<string>('open:target', intent.target));
          } catch (e) {
            return reply(text, errorText(e));
          }
        case 'auto':
          setCard({ type: 'auto-confirm', task: intent.task || text });
          return reply(text, 'Want me to run this on Auto?');
        case 'act':
          return runAgent('act', intent.task);
        case 'ask':
          return ask(text);
      }
    },
    [ask, camera, card, chat, cue, reply, runAgent, snapScreen, state],
  );
  handleRef.current = (t, v) => void handle(t, v);

  // ----- keyboard -----
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (chat.busy || isSpeaking()) {
        chat.cancel();
        hush();
        cue('barge-in');
      } else if (camera) setCamera(false);
      else if (card) setCard(null);
      else void invoke('window:hide');
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [camera, card, chat, cue]);

  const mic = () => {
    if (wake === 'capturing') return ears('cancel');
    hush();
    cue('listen-heard');
    ears('capture'); // answers "unavailable" if the voice model isn't set up
  };

  const activeRun = state?.runs.find((r) => r.status === 'running' || r.status === 'paused' || r.status === 'waiting');
  const visibleMsgs = chat.msgs.slice(-6);
  const thread = useRef<HTMLDivElement>(null);
  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [chat.msgs]);

  if (!settings) return null;
  return (
    <div className="flex justify-center px-3 pt-2">
      <motion.div
        ref={panelRef}
        initial={{ opacity: 0, y: -10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
        className="w-full max-w-[596px] overflow-hidden rounded-[22px] border border-white/10 bg-[#141618]/95 text-white shadow-[0_18px_50px_-12px_rgba(0,0,0,0.55)] backdrop-blur-xl"
      >
        {/* input row */}
        <div className="drag flex items-center gap-2 px-3 py-2.5">
          <div className="grid h-9 w-[86px] shrink-0 place-items-center">
            <WakeLogoRibbon phase={phase} audioLevel={Math.max(0, ribbonLevel)} spectrumBins={wake === 'capturing' ? level.bins : undefined} surfaceTone="obsidian" />
          </div>
          <form
            className="no-drag flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              void handle(input, false);
            }}
          >
            <input
              ref={inputRef}
              autoFocus
              value={wake === 'capturing' ? partial : input}
              readOnly={wake === 'capturing'}
              onChange={(e) => setInput(e.target.value)}
              placeholder={wake === 'capturing' ? 'Listening…' : wake === 'armed' ? 'Say “Hey Classmate”, or type…' : 'Ask Classmate anything…'}
              className="w-full bg-transparent text-[15px] text-white placeholder:text-white/40 focus:outline-none"
            />
          </form>
          <div className="no-drag flex items-center gap-0.5">
            <Seg value={mode} onChange={(m) => (setMode(m), localStorage.setItem('cm.mode', m))} />
            <Btn title="Talk (or say “Hey Classmate”)" active={wake === 'capturing'} onClick={mic}><Mic size={16} /></Btn>
            <Btn title="Camera: work on paper" active={camera} onClick={() => setCamera((c) => !c)}><Camera size={16} /></Btn>
            <Btn title="Look at my screen" onClick={() => void snapScreen(input.trim() || 'Look at my screen and help me with what I’m working on.')}><Monitor size={16} /></Btn>
            <Btn title="Hide (Esc)" onClick={() => void invoke('window:hide')}><X size={16} /></Btn>
          </div>
        </div>
        {wakeNote && wake === 'error' && <div className="px-4 pb-2 text-[12px] text-[#ffb59e]">{wakeNote}</div>}

        <PomodoroStrip state={state} />
        {activeRun && <RunStrip run={activeRun} />}

        <AnimatePresence>{camera && <CameraPanel key="cam" onClose={() => setCamera(false)} onSnap={(img) => {
          cue('vision-lock');
          setCamera(false);
          ask(pendingSnapQuestion.current ?? SNAP_PROMPT, { image: img, mode: 'learn' });
          pendingSnapQuestion.current = null;
        }} />}</AnimatePresence>

        {card && <CardView card={card} state={state} close={() => setCard(null)} setCard={setCard} reply={reply} ask={ask} runAgent={runAgent} cue={cue} />}

        {visibleMsgs.length > 0 && (
          <div ref={thread} style={{ maxHeight: Math.round(window.screen.availHeight * 0.55) }} className="no-drag space-y-3 overflow-y-auto border-t border-white/[0.07] px-4 py-3">
            {visibleMsgs.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[80%] rounded-2xl rounded-br-md bg-white/[0.09] px-3 py-1.5 text-[13.5px] text-white/90">
                    {m.image && <img src={m.image} alt="" className="mb-1.5 max-h-28 rounded-lg" />}
                    {m.text}
                  </div>
                </div>
              ) : (
                <div key={m.id} className="rise text-white/95">
                  <Answer m={m} tone="dark" onToast={flash} onChoice={(c) => void handle(c, false)} />
                </div>
              ),
            )}
          </div>
        )}
        {toast && <div className="border-t border-white/[0.07] px-4 py-2 text-[12.5px] text-white/70">{toast}</div>}
      </motion.div>
    </div>
  );
}

function Btn({ children, title, onClick, active }: { children: React.ReactNode; title: string; onClick: () => void; active?: boolean }) {
  return (
    <button title={title} aria-label={title} onClick={onClick} className={`grid h-8 w-8 place-items-center rounded-xl transition ${active ? 'bg-ember text-white' : 'text-white/60 hover:bg-white/10 hover:text-white'}`}>
      {children}
    </button>
  );
}

function Seg({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  return (
    <div className="mr-1 flex rounded-xl bg-white/[0.07] p-0.5 text-[11.5px]" role="radiogroup" aria-label="Mode">
      {(
        [
          ['learn', 'Learn', <BookOpen key="l" size={12} />],
          ['ask', 'Quick', <Zap key="q" size={12} />],
        ] as const
      ).map(([m, label, icon]) => (
        <button key={m} role="radio" aria-checked={value === m} title={m === 'learn' ? 'Learn: walks you through it' : 'Quick: short, direct answers'} onClick={() => onChange(m)} className={`flex items-center gap-1 rounded-[10px] px-2 py-1 ${value === m ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'}`}>
          {icon}
          {label}
        </button>
      ))}
    </div>
  );
}

function PomodoroStrip({ state }: { state: State | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const p = state?.pomodoro;
  if (!p) return null;
  const ph = phaseAt(p, now);
  if (ph.phase === 'done') return null;
  return (
    <div className="no-drag flex items-center gap-2 border-t border-white/[0.07] px-4 py-2 text-[12.5px]">
      <Clock3 size={14} className={ph.phase === 'work' ? 'text-ember' : 'text-[#7fd1a8]'} />
      <span className="font-medium">{ph.phase === 'work' ? p.label ?? 'Focus' : 'Break'}</span>
      <span className="tabular-nums text-white/70">{mmss(ph.remainingMs)}</span>
      {p.rounds > 1 && <span className="text-white/40">round {ph.round} of {p.rounds}</span>}
      <div className="flex-1" />
      <button onClick={() => void invoke('pomodoro:stop')} className="rounded-lg px-2 py-0.5 text-white/60 hover:bg-white/10 hover:text-white">End</button>
    </div>
  );
}

function RunStrip({ run }: { run: Run }) {
  const last = [...run.steps].reverse().find((s) => s.kind !== 'action') ?? run.steps[run.steps.length - 1];
  return (
    <div className="no-drag flex items-center gap-2 border-t border-white/[0.07] px-4 py-2 text-[12.5px]">
      <span className={`h-2 w-2 shrink-0 rounded-full ${run.status === 'running' ? 'animate-pulse bg-ember' : 'bg-white/40'}`} />
      <span className="shrink-0 font-medium">{run.mode === 'auto' ? 'Auto' : 'On screen'}</span>
      <span className="truncate text-white/60">{last?.text ?? run.task}</span>
      <div className="flex-1" />
      {run.status === 'paused' ? (
        <button onClick={() => void invoke('agent:resume', run.id)} className="flex items-center gap-1 rounded-lg px-2 py-0.5 hover:bg-white/10"><Play size={12} /> Resume</button>
      ) : (
        <button onClick={() => void invoke('agent:pause', run.id)} className="flex items-center gap-1 rounded-lg px-2 py-0.5 text-white/70 hover:bg-white/10"><Pause size={12} /> Pause</button>
      )}
      <button onClick={() => void invoke('agent:stop', run.id)} className="flex items-center gap-1 rounded-lg px-2 py-0.5 text-[#ffb59e] hover:bg-white/10"><Square size={11} /> Stop</button>
    </div>
  );
}

function CameraPanel({ onClose, onSnap }: { onClose: () => void; onSnap: (img: { base64: string; mediaType: 'image/jpeg' }) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        stream = s;
        if (video.current) video.current.srcObject = s;
      })
      .catch((e: Error) => setErr(e.name === 'NotAllowedError' ? 'Camera access is off for Classmate. Turn it on in Settings → Permissions.' : 'No camera found.'));
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, []);
  const snap = useCallback(() => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 1568 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    setFlash(true);
    window.setTimeout(() => onSnap({ base64: c.toDataURL('image/jpeg', 0.86).split(',')[1], mediaType: 'image/jpeg' }), 160);
  }, [onSnap]);
  useEffect(() => {
    const f = () => snap();
    document.addEventListener('cm-snap', f);
    return () => document.removeEventListener('cm-snap', f);
  }, [snap]);
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="no-drag border-t border-white/[0.07] px-4 py-3">
      {err ? (
        <div className="text-[13px] text-[#ffb59e]">{err}</div>
      ) : (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={video} autoPlay playsInline muted className="block max-h-[300px] w-full object-contain" />
          {flash && <div className="absolute inset-0 animate-[cm-rise_.2s_reverse] bg-white" />}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2">
        <button onClick={snap} disabled={!!err} className="flex items-center gap-1.5 rounded-xl bg-ember px-3 py-1.5 text-[13px] font-medium disabled:opacity-40">
          <Camera size={14} /> Click the picture
        </button>
        <span className="text-[12px] text-white/50">or say “click the picture”</span>
        <div className="flex-1" />
        <button onClick={onClose} className="rounded-xl px-3 py-1.5 text-[13px] text-white/60 hover:bg-white/10">Close</button>
      </div>
    </motion.div>
  );
}

type CardProps = {
  card: Card;
  state: State | null;
  close: () => void;
  setCard: (c: Card | null) => void;
  reply: (u: string | null, t: string, speak?: boolean) => void;
  ask: (t: string, o?: { mode?: Mode }) => void;
  runAgent: (m: 'auto' | 'act', task: string) => Promise<void>;
  cue: (c: Cue) => void;
};

function CardView(p: CardProps) {
  const { card, close } = p;
  const wrap = (title: string, body: React.ReactNode, accent = false) => (
    <div className={`no-drag rise border-t border-white/[0.07] px-4 py-3 ${accent ? 'bg-ember/[0.08]' : ''}`}>
      <div className="mb-1 flex items-center gap-2">
        <div className="text-[13px] font-semibold">{title}</div>
        <div className="flex-1" />
        <button aria-label="Dismiss" onClick={close} className="text-white/40 hover:text-white"><X size={14} /></button>
      </div>
      {body}
    </div>
  );
  const row = 'mt-2 flex flex-wrap gap-2';
  const primary = 'rounded-xl bg-ember px-3 py-1.5 text-[13px] font-medium text-white';
  const ghost = 'rounded-xl bg-white/[0.08] px-3 py-1.5 text-[13px] text-white/85 hover:bg-white/[0.14]';

  switch (card.type) {
    case 'reminder':
      return wrap(
        '⏰ Reminder',
        <>
          <div className="chime text-[15px]">{card.title}</div>
          <div className="text-[12.5px] text-white/55">Do it now, and check it off when you’re done.</div>
          <div className={row}>
            <button className={primary} onClick={async () => { await invoke('tasks:toggle', card.taskId); close(); p.reply(null, 'Checked off. Nice work.'); }}>
              <Check size={13} className="mr-1 inline" />Done
            </button>
            <button className={ghost} onClick={() => p.setCard({ type: 'pomo-setup', label: card.title })}>Set a focus block</button>
            <button className={ghost} onClick={async () => { await invoke('tasks:snooze', { taskId: card.taskId, minutes: 10 }); close(); p.reply(null, 'Okay, I’ll remind you again in 10 minutes.', false); }}>Snooze 10 min</button>
          </div>
        </>,
        true,
      );
    case 'auto-confirm':
      return wrap(
        'Run this on Auto?',
        <>
          <div className="text-[14px]">{card.task}</div>
          <div className="mt-1 text-[12.5px] leading-snug text-white/55">I’ll use your screen while you’re away and ping you when it’s done. I stop and ask before anything is submitted, sent, bought or deleted. Moving the mouse pauses me.</div>
          <div className={row}>
            <button className={primary} onClick={() => void p.runAgent('auto', card.task)}>Run on Auto</button>
            <button className={ghost} onClick={() => { close(); p.ask(card.task, { mode: 'learn' }); }}>Help me do it instead</button>
          </div>
        </>,
      );
    case 'ask':
      return <AskCard {...p} card={card} />;
    case 'confirm':
      return wrap(
        'Classmate needs a yes or no',
        <>
          <div className="text-[14px]">{card.question}</div>
          <div className={row}>
            <button className={primary} onClick={() => { void invoke('agent:confirm', { runId: card.runId, ok: true }); close(); }}>Yes, go ahead</button>
            <button className={ghost} onClick={() => { void invoke('agent:confirm', { runId: card.runId, ok: false }); close(); }}>No</button>
          </div>
        </>,
        true,
      );
    case 'paused':
      return wrap(
        'Auto is paused',
        <>
          <div className="text-[13px] text-white/70">You moved the mouse, so I stopped touching anything.</div>
          <div className={row}>
            <button className={primary} onClick={() => { void invoke('agent:resume', card.runId); close(); }}>Keep going</button>
            <button className={ghost} onClick={() => { void invoke('agent:stop', card.runId); close(); }}>Stop</button>
          </div>
        </>,
      );
    case 'done':
      return wrap('Done ✓', <div className="text-[13.5px] text-white/85">{card.text}</div>);
    case 'error':
      return wrap('Something went wrong', <div className="text-[13px] text-[#ffb59e]">{card.text}</div>);
    case 'pomodoro':
      return wrap(card.title, <div className="text-[13px] text-white/70">{card.body}</div>, true);
    case 'briefing-offer':
      return wrap(
        'Auto mode finished ✓',
        <>
          <div className="text-[13.5px] text-white/85">{card.text}</div>
          <div className="mt-2 text-[13px]">Want a briefing of what’s done and the key learning points?</div>
          <div className={row}>
            <button className={primary} onClick={() => p.setCard({ type: 'briefing-depth', runId: card.runId })}>Yes</button>
            <button className={ghost} onClick={close}>No thanks</button>
          </div>
        </>,
      );
    case 'briefing-depth':
      return <BriefingDepth {...p} card={card} />;
    case 'pomo-setup':
      return <PomoSetup {...p} card={card} />;
    case 'save-link':
      return <SaveLink {...p} card={card} />;
  }
}

function AskCard({ card, close, reply }: CardProps & { card: Extract<Card, { type: 'ask' }> }) {
  const [a, setA] = useState('');
  return (
    <div className="no-drag rise border-t border-white/[0.07] bg-ember/[0.08] px-4 py-3">
      <div className="text-[13px] font-semibold">Classmate needs you</div>
      <div className="mt-1 text-[14px]">{card.question}</div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!a.trim()) return;
          void invoke('agent:answer', { runId: card.runId, answer: a.trim() });
          close();
          reply(a.trim(), 'Thanks, carrying on.', false);
        }}
      >
        <input autoFocus value={a} onChange={(e) => setA(e.target.value)} placeholder="Your answer…" className="flex-1 rounded-xl bg-white/[0.08] px-3 py-1.5 text-[13.5px] focus:outline-none" />
        <button className="rounded-xl bg-ember px-3 py-1.5 text-[13px] font-medium">Send</button>
      </form>
    </div>
  );
}

function BriefingDepth({ card, close, reply }: CardProps & { card: Extract<Card, { type: 'briefing-depth' }> }) {
  const [imp, setImp] = useState(5);
  const [busy, setBusy] = useState(false);
  const d = depthFor(imp);
  const desc = d.level === 'receipt' ? 'A quick receipt: what got done, in a few lines.' : d.level === 'key-points' ? `The ${d.learningPoints} key points worth knowing${d.flashcards ? `, plus ${d.flashcards} flashcards` : ''}.` : `A study sheet: ${d.learningPoints} key points, ${d.flashcards} flashcards and ${d.practice} practice questions.`;
  return (
    <div className="no-drag rise border-t border-white/[0.07] px-4 py-3">
      <div className="text-[13px] font-semibold">How important is this one?</div>
      <div className="mt-2 flex items-center gap-3">
        <span className="text-[11px] text-white/50">1</span>
        <input type="range" min={1} max={10} value={imp} onChange={(e) => setImp(Number(e.target.value))} className="flex-1 accent-[#D85934]" aria-label="Importance from 1 to 10" />
        <span className="text-[11px] text-white/50">10</span>
        <span className="w-6 text-right text-[15px] font-semibold tabular-nums text-ember">{imp}</span>
      </div>
      <div className="mt-1 text-[12.5px] text-white/60">{desc}</div>
      <div className="mt-2 flex gap-2">
        <button
          disabled={busy}
          className="rounded-xl bg-ember px-3 py-1.5 text-[13px] font-medium disabled:opacity-50"
          onClick={async () => {
            setBusy(true);
            try {
              await invoke('briefing:write', { runId: card.runId, importance: imp });
              close();
              reply(null, 'Your briefing is in Notes.', false);
              void invoke('window:open', 'notes');
            } catch (e) {
              setBusy(false);
              reply(null, errorText(e), false);
            }
          }}
        >
          {busy ? 'Writing…' : 'Write my briefing'}
        </button>
      </div>
    </div>
  );
}

function PomoSetup({ card, state, close, reply }: CardProps & { card: Extract<Card, { type: 'pomo-setup' }> }) {
  const normal = state?.settings.pomodoro ?? { work: 25, rest: 5, rounds: 4 };
  const [work, setWork] = useState(normal.work);
  const [rest, setRest] = useState(normal.rest);
  const [rounds, setRounds] = useState(normal.rounds);
  const [save, setSave] = useState(false);
  const chips = (vals: number[], v: number, set: (n: number) => void, unit: string) => (
    <div className="flex flex-wrap gap-1.5">
      {vals.map((n) => (
        <button key={n} onClick={() => set(n)} className={`rounded-full px-2.5 py-1 text-[12.5px] ${v === n ? 'bg-ember text-white' : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.14]'}`}>
          {n}{unit}
        </button>
      ))}
    </div>
  );
  const isNormal = work === normal.work && rest === normal.rest && rounds === normal.rounds;
  return (
    <div className="no-drag rise space-y-2 border-t border-white/[0.07] px-4 py-3">
      <div className="text-[13px] font-semibold">Pomodoro{card.label ? ` · ${card.label}` : ''}</div>
      <div className="grid grid-cols-[70px_1fr] items-center gap-y-2 text-[12.5px] text-white/60">
        <span>Focus</span>{chips([15, 25, 30, 45, 50], work, setWork, 'm')}
        <span>Break</span>{chips([5, 10, 15], rest, setRest, 'm')}
        <span>Rounds</span>{chips([1, 2, 3, 4, 6], rounds, setRounds, '')}
      </div>
      <div className="flex items-center gap-3 pt-1">
        <button
          className="rounded-xl bg-ember px-3 py-1.5 text-[13px] font-medium"
          onClick={async () => {
            const r = await invoke<string>('pomodoro:start', { work, rest, rounds, label: card.label, save });
            close();
            reply(null, r);
          }}
        >
          Start
        </button>
        {!isNormal && (
          <label className="flex items-center gap-1.5 text-[12.5px] text-white/70">
            <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} className="accent-[#D85934]" /> Make this my normal
          </label>
        )}
        {isNormal && <span className="text-[12px] text-white/45">Your normal</span>}
      </div>
    </div>
  );
}

function SaveLink({ card, close, reply }: CardProps & { card: Extract<Card, { type: 'save-link' }> }) {
  const [name, setName] = useState(() => card.title.replace(/\s*[-–|•].*$/, '').slice(0, 40));
  const host = useMemo(() => {
    try {
      return new URL(card.url).host;
    } catch {
      return card.url;
    }
  }, [card.url]);
  return (
    <div className="no-drag rise border-t border-white/[0.07] px-4 py-3">
      <div className="text-[13px] font-semibold">Save this link</div>
      <div className="truncate text-[12px] text-white/50">{host}</div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          try {
            const r = await invoke<string>('links:add', { name: name.trim(), url: card.url });
            close();
            reply(null, r);
          } catch (err) {
            reply(null, errorText(err));
          }
        }}
      >
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Call it… (e.g. TED Talk link)" className="flex-1 rounded-xl bg-white/[0.08] px-3 py-1.5 text-[13.5px] focus:outline-none" />
        <button className="rounded-xl bg-ember px-3 py-1.5 text-[13px] font-medium">Save</button>
      </form>
    </div>
  );
}
