// The hub. Not a chat window: a small Classmate icon at the bottom of the screen (over every app) that grows into a
// single quiet pill while it listens, thinks and talks, then folds back into the icon. It speaks its answers; the
// pill shows one line of what it's saying. Diagrams, choices and questions that need you open just above the pill.
//
// It decides things itself and asks before anything big:
//  - needs to see your paper? it opens the camera and snaps when the page is steady (shared/vision.ts, <look>);
//  - a multi-step job? it offers Auto mode, out loud and as a notification, and waits for "yes";
//  - links, searches and calendar events it was asked for happen straight away (shared/actions.ts).
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, ChevronDown, ChevronUp, Clock3, ImagePlus, Mic, Monitor, Pause, Play, Square, X } from 'lucide-react';
import { ClassmateMarkSeal } from '../brand/components/StepSettlementStage.tsx';
import { WakeLogoRibbon } from '../brand/components/WakeLogoRibbon.tsx';
import { extractRich, plainText } from '../../../../mobile/src/lib/ai/rich.ts';
import { mmss, phaseAt } from '../../../../mobile/src/lib/plan/pomodoro.ts';
import { stripActions, type Actions, type Look } from '../../shared/actions.ts';
import { autoOffer, parseDesktopIntent, wantsAnswerNow } from '../../shared/intents.ts';
import { DEFAULT_AUTO_SCOPE } from '../../shared/autoScope.ts';
import { openLane } from '../../shared/openLane.ts';
import { routineFor } from '../../shared/assist.ts';
import { contentMotion, passesThrough, pillMotion } from '../../shared/pillMotion.ts';
import { isSmallChore } from '../../shared/chores.ts';
import { wantsLinks } from '../../shared/linksNote.ts';
import { depthFor, NOTE_LENGTHS, notesLengthFrom } from '../../shared/importance.ts';
import { visionNeed } from '../../shared/vision.ts';
import { steerKind } from '../../shared/autoEngine.ts';
import type { Cue, Run, State } from '../../shared/types.ts';
import { errorText, invoke, on, useAppState, useNoHands } from '../lib/api.ts';
import { playCue, stopThinking } from '../lib/sound.ts';
import { configureVoice, hush, isSpeaking, onSpeaking, onVoiceNotice, say } from '../lib/speech.ts';
import { useChat } from '../lib/useChat.ts';
import type { WakeState } from '../lib/wake.ts';
import { Answer } from '../components/Answer.tsx';
import { VoiceFlow } from '../components/VoiceFlow.tsx';
import { CLOSE_CAMERA_WORDS, isSnapWord, SNAP_WORDS } from '../../shared/keywords.ts';
import { convoResting, RELISTEN_DELAY_MS, saysGoodbye, shouldRelisten } from '../../shared/conversation.ts';

type Card =
  | { type: 'reminder'; taskId: string; title: string }
  | { type: 'ask'; runId: string; question: string }
  | { type: 'confirm'; runId: string; question: string }
  | { type: 'login-request'; runId: string; site: string; reason: string }
  | { type: 'done'; runId: string; text: string }
  | { type: 'briefing-offer'; runId: string; text: string }
  | { type: 'briefing-depth'; runId: string }
  | { type: 'error'; runId?: string; text: string }
  | { type: 'pomodoro'; title: string; body: string }
  | { type: 'paused'; runId: string }
  | { type: 'auto-confirm'; task: string }
  | { type: 'pomo-setup'; label?: string }
  | { type: 'pomo-float' }
  | { type: 'save-link'; url: string; title: string };

type Mode = 'learn' | 'ask';
/** Camera session: who asked (the student, the model, or an Auto run waiting on a photo) and for what. */
type Cam = { question: string | null; auto: boolean; reqId?: string; reason?: string };
type Pic = { base64: string; mediaType: 'image/jpeg'; url: string };

/** Any picture the browser can open (JPG, PNG, WebP, GIF, a screenshot) → a JPEG no bigger than the models need.
 *  A 12-megapixel phone photo is ~6 MB of base64; shrunk to 1600 px it's ~300 KB and answers several seconds sooner. */
async function toPic(file: Blob): Promise<Pic> {
  if (!file.type.startsWith('image/')) throw new Error('That isn’t a picture. Drop a photo or a screenshot.');
  if (file.size > 40 * 1024 * 1024) throw new Error('That picture is too big. Try a smaller one.');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error(/heic|heif/i.test(file.type) ? 'I can’t open iPhone HEIC photos yet. Export it as a JPG, or take a screenshot of it.' : 'I couldn’t open that picture. Try a JPG or PNG.');
  }
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale));
  c.height = Math.max(1, Math.round(bmp.height * scale));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; // transparent PNGs would turn black in a JPEG
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const url = c.toDataURL('image/jpeg', 0.85);
  return { base64: url.split(',')[1], mediaType: 'image/jpeg', url };
}

const SNAP_PROMPT = 'Here’s my work. Look at it and help me with the next step.';
const PILL_W = 368;
const LINGER_MS = 7000;
/** Two Esc presses this close together fold Classmate away. */
const ESC_TWICE_MS = 800;

export function Presence() {
  const state = useAppState();
  const settings = state?.settings;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [input, setInput] = useState('');
  /** A photo they attached, pasted or dropped, waiting for their question (or sent as is with Enter). */
  const [pic, setPic] = useState<Pic | null>(null);
  const picRef = useRef<Pic | null>(null);
  picRef.current = pic;
  const fileRef = useRef<HTMLInputElement>(null);
  const [typing, setTyping] = useState(false);
  // Boot moment every launch: the mark opens into a voice wave and settles back into the icon (~2 s).
  const [boot, setBoot] = useState<'off' | 'open' | 'close'>(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'open'));
  useEffect(() => {
    if (boot === 'off') return;
    const a = window.setTimeout(() => setBoot('close'), 1100);
    const b = window.setTimeout(() => setBoot('off'), 1900);
    return () => (window.clearTimeout(a), window.clearTimeout(b));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [card, setCard] = useState<Card | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [cam, setCam] = useState<Cam | null>(null);
  // Get Claude ready while they're still talking / framing the page (main/ai.ts warmClaude; throttled there).
  const camOn = !!cam;
  useEffect(() => void (camOn && invoke('chat:warm', 'learn').catch(() => {})), [camOn]);
  const [wake, setWake] = useState<WakeState>('off');
  const [wakeNote, setWakeNote] = useState<string | undefined>();
  /** Speech ended and Whisper is turning it into text (the waves settle). */
  const [transcribing, setTranscribing] = useState(false);
  const [level, setLevel] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [detail, setDetail] = useState(false);
  const [hover, setHover] = useState(false);
  const [hands, setHands] = useState(false);
  /** The Auto run the student folded away with X: it keeps working, the pill just stops covering the screen. */
  const [foldedRun, setFoldedRun] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // ----- coming and going (shared/pillMotion.ts) -----
  /** How far below the window's top edge the awake pill sits (main sends it: the menu bar + a gap on a Mac). */
  const [inset, setInset] = useState(0);
  useEffect(() => on('presence:inset', (v: unknown) => setInset(typeof v === 'number' && v >= 0 ? v : 0)), []);
  const reducedMotion = !!useReducedMotion();
  /** The pill is folding away: the window keeps its awake size until the animation has finished. */
  const [leaving, setLeaving] = useState(false);
  const [wasExpanded, setWasExpanded] = useState(false);
  /** Hide the window once the fold has played (the icon is off), instead of cutting the animation short. */
  const hideAfterFold = useRef(false);
  /** Whether the pill is on screen or on its way out, as of the last render (read from callbacks). */
  const stageRef = useRef(false);
  const passRef = useRef(false);
  const pass = useCallback((v: boolean) => {
    if (passRef.current === v) return;
    passRef.current = v;
    void invoke('presence:passThrough', { on: v }).catch(() => {});
  }, []);
  const endFold = useCallback(() => {
    setLeaving(false);
    if (hideAfterFold.current) {
      hideAfterFold.current = false;
      void invoke('window:hide');
    }
  }, []);
  /** Hides the window after the fold, or now when nothing is showing. */
  const hideSoon = () => {
    if (stageRef.current) hideAfterFold.current = true;
    else void invoke('window:hide');
  };
  const openRef = useRef(open);
  openRef.current = open;
  const [platform, setPlatform] = useState('darwin');
  const voiceTurn = useRef(false);
  // ----- keep talking (shared/conversation.ts): after a spoken question, the mic comes back on after every answer -----
  const [convo, setConvoState] = useState(false);
  const convoRef = useRef(false);
  const [quiet, setQuiet] = useState(0);
  /** Bumped when a listen ends with nothing usable, so the next one opens even if nothing else changed. */
  const [relistenTick, setRelistenTick] = useState(0);
  const setConvo = useCallback((on: boolean) => {
    convoRef.current = on;
    setConvoState(on);
    setQuiet(0);
  }, []);
  /** Classmate just asked "What should I add?": the next thing said or typed is the task. */
  const awaitingTask = useRef(false);
  /** "Set a timer" … "How long?" … this is the answer. Same for "turn on Auto mode" … "What should I do?". */
  const awaitingTimer = useRef(false);
  const awaitingAuto = useRef(false);
  const [listenForTask, setListenForTask] = useState(0);
  const lastLook = useRef<Look | null>(null);
  const lastUserText = useRef('');
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const ears = (type: 'capture' | 'cancel' | 'muted', value?: boolean) => void invoke('ears:command', { type, value });
  const mac = platform === 'darwin';

  useEffect(() => void invoke<string>('platform').then(setPlatform), []);
  useEffect(() => {
    if (settings) configureVoice(settings);
  }, [settings]);

  const cue = useCallback((c: Cue) => settingsRef.current && playCue(c, settingsRef.current), []);
  snapCue = () => cue('vision-lock');
  const onActionsRef = useRef<(a: Actions) => void>(() => {});
  const chat = useChat(
    (e) => {
      if (e === 'error') cue('retry');
      if (e === 'done' || e === 'error') stopThinking();
      // A drawing added after the answer finished: open it, unless they already closed the hub.
      if (e === 'visual' && openRef.current) setDetail(true);
    },
    (a) => onActionsRef.current(a),
  );

  const flash = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((x) => (x === t ? null : x)), 4200);
  }, []);
  const reply = useCallback(
    (userText: string | null, text: string, speakIt = voiceTurn.current || !!settingsRef.current?.speakReplies) => {
      chat.local(userText, text);
      if (speakIt) say(text);
    },
    [chat],
  );

  // ----- the window is exactly the size of what it shows, pinned to the bottom-right corner -----
  useEffect(() => void (document.body.className = 'clear'), []);
  const ready = !!settings;
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const send = () => {
      const r = el.getBoundingClientRect();
      void invoke('presence:size', { width: Math.ceil(r.width), height: Math.ceil(r.height) });
    };
    const ro = new ResizeObserver(send);
    ro.observe(el);
    send();
    return () => ro.disconnect();
  }, [ready]);
  // While Classmate talks, the ears ignore what they hear, so it can't wake itself up.
  useEffect(() => onSpeaking((v) => (setSpeaking(v), ears('muted', v))), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onVoiceNotice(flash), [flash]);

  // ----- events from the main process -----
  useEffect(() => {
    const offs = [
      on('cue', (c: Cue) => cue(c)),
      on('speak', (t: string) => settingsRef.current?.speakReplies !== false && say(t)),
      on('presence:show', ({ reason, card: c }: { reason: string; card?: Card }) => {
        setOpen(true);
        if (c) setCard(c);
        if (reason === 'shortcut') {
          setTyping(true);
          window.setTimeout(() => inputRef.current?.focus(), 40);
        }
      }),
      on('presence:toggle', () => collapse()),
      on('presence:hands', (v: boolean) => setHands(v)),
      on('presence:flash', (t: string) => flash(t)),
      on('presence:orb', (v: boolean) => !v && void invoke('window:hide')),
      on('camera:request', ({ reqId, reason }: { reqId: string; reason: string }) => {
        setOpen(true);
        setCam({ question: null, auto: true, reqId, reason });
        say(reason);
      }),
      on('stop', () => {
        chat.cancel();
        hush();
        stopThinking();
        ears('cancel');
      }),
    ];
    return () => offs.forEach((f) => f());
  }, [chat, cue]); // eslint-disable-line react-hooks/exhaustive-deps

  // ----- wake word (heard by the hidden ears page; see src/renderer/ears.ts) -----
  const handleRef = useRef<(text: string, voice: boolean) => void>(() => {});
  const dismissRef = useRef<() => void>(() => {});
  /** Classmate Voice dictation is running: words go to the student's app, never to the AI. */
  const dictatingRef = useRef(false);
  /** The ears are listening for the question after a bare "Hey Classmate." (no second wake word needed). */
  const listeningRef = useRef(false);
  const keywordRef = useRef<(kw: string) => void>(() => {});
  /** No on-device keyword model: while the camera is open, listen with the normal mic turn instead. */
  const keywordFallbackRef = useRef(false);
  useEffect(
    () =>
      on('ears', (e: { type: string; state?: WakeState; detail?: string; text?: string; v?: number }) => {
        switch (e.type) {
          case 'state':
            setWake(e.state!);
            setWakeNote(e.detail);
            if (e.state !== 'capturing') setLevel(0);
            if (e.state === 'capturing') {
              setTranscribing(false);
              void invoke('chat:warm', 'ask').catch(() => {});
            }
            break;
          case 'wake':
            hush();
            cue('wake');
            setOpen(true);
            void invoke('presence:focus', { focus: false });
            break;
          case 'level':
            setLevel(e.v ?? 0);
            break;
          case 'transcribing':
            setTranscribing(true);
            break;
          case 'command': {
            setTranscribing(false);
            const afterCheckIn = listeningRef.current;
            listeningRef.current = false;
            if (e.text) {
              cue('listen-commit');
              handleRef.current(e.text, true);
            } else if ((e as { missed?: boolean }).missed) {
              cue('retry');
              flash('I didn’t catch that. Try again, a little closer to the mic.');
              if (convoRef.current) setRelistenTick((n) => n + 1);
            } else if (convoRef.current) {
              // Keep talking: nobody spoke this time. Listen again (until the quiet limit), never fold away.
              setQuiet((q) => q + 1);
            } else if (afterCheckIn) {
              // "Hey Classmate." and then nothing: fold away instead of sitting open on "I'm listening."
              dismissRef.current();
            }
            break;
          }
          case 'listening':
            // "Hey Classmate." with no question yet: say so on screen (no sound: the mic is open and would hear it) and
            // keep listening for the question.
            setTranscribing(false);
            listeningRef.current = true;
            flash('I’m listening. Go ahead.');
            break;
          case 'dismiss':
            listeningRef.current = false;
            // Woke on something that wasn't "Hey Classmate" (Whisper didn't hear it): fold away without a word.
            setTranscribing(false);
            dismissRef.current();
            break;
          case 'keyword':
            keywordRef.current(String((e as { kw?: string }).kw ?? ''));
            break;
          case 'dictation-start':
            // Classmate Voice: the pill shows the voice moving (capturing state) but never takes focus, so the words
            // land in the app the student was typing in.
            hush();
            cue('wake');
            dictatingRef.current = true;
            break;
          case 'dictation':
            dictatingRef.current = false;
            setTranscribing(false);
            if ((e as { text?: string }).text) cue('listen-commit');
            else flash('I didn’t hear anything to type.');
            dismissRef.current();
            break;
          case 'dictation-unavailable':
            dictatingRef.current = false;
            flash('Classmate Voice can’t start right now. Finish the question first, or check Settings → Classmate Voice.');
            break;
          case 'keywords-unavailable':
            keywordFallbackRef.current = true;
            break;
          case 'unavailable':
            flash('Voice isn’t set up yet. Opening Settings → Voice: one download and you can talk to Classmate.');
            void invoke('window:open', 'voice');
            break;
        }
      }),
    [cue, flash],
  );

  // ----- asking the model -----
  const ask = useCallback(
    (text: string, opts: { image?: { base64: string; mediaType: 'image/jpeg' | 'image/png' }; mode?: Mode } = {}) => {
      const s = settingsRef.current;
      setDetail(false);
      // Spoken answers stay short (quick) unless they're working something through (learn).
      const learn = !!opts.image || /\b(explain|how do (?:i|you)|walk me|help me (?:understand|with|solve)|stuck|step by step|why does|practice|quiz me)\b/i.test(text);
      chat.send(text, { mode: opts.mode ?? (learn ? 'learn' : 'ask'), image: opts.image, wantsAnswer: wantsAnswerNow(text), speak: voiceTurn.current || !!s?.speakReplies });
    },
    [chat],
  );

  const runAgent = useCallback(
    async (m: 'auto' | 'act', task: string) => {
      try {
        await invoke('agent:start', { mode: m, task });
        if (m === 'auto') reply(null, `On it. Take a break, I’ll tell you when it’s done. ${mac ? '⌥⇧Esc' : 'Ctrl+Alt+Esc'} stops me any time.`);
        setCard(null);
      } catch (e) {
        reply(null, errorText(e));
        cue('retry');
      }
    },
    [cue, mac, reply],
  );

  const snapScreen = useCallback(
    async (question: string) => {
      lastLook.current = 'screen';
      try {
        const shot = await invoke<{ base64: string; mediaType: 'image/jpeg' }>('screen:capture');
        ask(question, { image: shot, mode: 'learn' });
      } catch (e) {
        reply(question, `I couldn’t see your screen: ${errorText(e)}`);
      }
    },
    [ask, reply],
  );

  /** Open the camera on its own: say so once, then snap when the page holds still. */
  const lookAtPaper = useCallback(
    (question: string | null, line = 'Hold your paper up to the camera. Say “snap”, or I’ll take it when it’s steady.') => {
      lastLook.current = 'camera';
      setOpen(true);
      setCam({ question, auto: true });
      say(line);
    },
    [],
  );

  // The model asked for something in its reply (shared/actions.ts).
  const noHands = useNoHands(); // Mac App Store copy: the reply's hands tags are dropped (its prompt never offers them)
  onActionsRef.current = (a: Actions) => {
    const s = settingsRef.current;
    const last = chat.msgs[chat.msgs.length - 1];
    const prevUser = [...chat.msgs].reverse().find((m) => m.role === 'user');
    if (a.look && s?.autoLook !== false && !prevUser?.image) {
      if (a.look === 'camera') lookAtPaper(lastUserText.current || null, '');
      else void snapScreen(lastUserText.current || 'Look at my screen and help me with what I’m working on.');
    }
    for (const l of a.links) void invoke<string>('links:add', l).then(() => flash(`Saved link “${l.name}”. Say “open ${l.name}” any time.`)).catch((e) => flash(errorText(e)));
    for (const o of a.open) void (/^https?:\/\//i.test(o) ? invoke('open:url', o) : invoke('open:target', o)).catch(() => {});
    for (const ev of a.events) void invoke<string>('calendar:add', ev).then(flash).catch((e) => flash(errorText(e)));
    if (a.tasks.length) void invoke<{ say: string }>('tasks:addAndShow', a.tasks).then((r) => flash(r.say)).catch((e) => flash(errorText(e)));
    for (const n of a.notes) void invoke<string>('notes:add', { title: n.title, body: n.body, source: 'classmate' }).then(() => flash(`Saved a note: “${n.title}”. It’s in Notes.`)).catch((e) => flash(errorText(e)));
    if (a.quiz) {
      // What they've been studying in this chat is the quiz's material (the tags stripped, newest last).
      const material = chat.msgs.slice(-12).map((m) => `${m.role === 'user' ? 'Student' : 'Classmate'}: ${stripActions(m.text)}`).join('\n\n');
      void invoke<{ ok: true; quizId: string } | { ok: false; ask: string; noteId?: string }>('quiz:create', { ...a.quiz, material })
        .then((r) => {
          if (r.ok) return;
          // Not enough to write a fair quiz: ask back instead of guessing.
          reply(null, r.ask);
          if (r.noteId) flash('I put a study guide in your Notes to go over first.');
        })
        .catch((e) => flash(errorText(e)));
    }
    // Its own hands: a shortcut, text it wrote typed where their cursor is, or an on-screen job it starts right away.
    if (!noHands && (a.keys.length || a.type)) void invoke<string>('hands:quick', { keys: a.keys, text: a.type }).catch((e) => { flash(errorText(e)); cue('retry'); });
    if (noHands) {
      /* no <do>, no "Run this on Auto?" */
    } else if (a.do) void runAgent(isSmallChore(a.do) ? 'act' : 'auto', a.do);
    else if (a.auto && s?.suggestAuto !== false) offerAuto(a.auto);
    if (last && extractRich(last.text).visuals.length) setDetail(true);
  };

  /** "Want me to run this on Auto?" on screen, out loud, and as a notification if they're in another app. */
  const offerAuto = useCallback((task: string) => {
    setOpen(true);
    setCard({ type: 'auto-confirm', task });
    cue('guardrail');
    if (!document.hasFocus() && 'Notification' in window) {
      const n = new Notification('Run this on Auto?', { body: task, silent: true });
      n.onclick = () => void invoke('presence:focus', { focus: true });
    }
  }, [cue]);

  // After Classmate asks a yes/no out loud, listen for the answer without needing "Hey Classmate" again.
  const awaitingAnswer = card?.type === 'auto-confirm' || card?.type === 'confirm' || card?.type === 'briefing-offer' || card?.type === 'pomo-float';
  const listenedFor = useRef<Card | null>(null);
  useEffect(() => {
    if (!awaitingAnswer || speaking || wake !== 'armed' || listenedFor.current === card) return;
    listenedFor.current = card;
    const t = window.setTimeout(() => ears('capture'), 350);
    return () => window.clearTimeout(t);
  }, [awaitingAnswer, card, speaking, wake]); // eslint-disable-line react-hooks/exhaustive-deps

  const heardTaskAsk = useRef(0);
  useEffect(() => {
    if (!listenForTask || heardTaskAsk.current === listenForTask || speaking || (wake !== 'armed' && wake !== 'ready')) return;
    const t = window.setTimeout(() => {
      heardTaskAsk.current = listenForTask;
      ears('capture');
    }, 350);
    return () => window.clearTimeout(t);
  }, [listenForTask, speaking, wake]); // eslint-disable-line react-hooks/exhaustive-deps

  const writeNotes = useCallback(
    async (runId: string, importance: number, said: string | null) => {
      setCard(null);
      const len = NOTE_LENGTHS.find((l) => l.importance === importance)?.label.toLowerCase() ?? 'short';
      reply(said, `Writing your ${len} notes.`, false);
      try {
        await invoke('briefing:write', { runId, importance });
        reply(null, 'Your notes are in Notes.', false);
        void invoke('window:open', 'notes');
      } catch (e) {
        reply(null, errorText(e), false);
      }
    },
    [reply],
  );
  const answerCard = useCallback(
    async (yes: boolean): Promise<boolean> => {
      if (!card) return false;
      if (card.type === 'auto-confirm') {
        if (yes) await runAgent('auto', card.task);
        else (setCard(null), reply(null, 'Okay, I won’t.', false));
        return true;
      }
      if (card.type === 'confirm') {
        void invoke('agent:confirm', { runId: card.runId, ok: yes });
        setCard(null);
        return true;
      }
      if (card.type === 'pomo-float') {
        void invoke('pomodoro:float', yes);
        setCard(null);
        return true;
      }
      if (card.type === 'briefing-offer') {
        if (yes) void writeNotes(card.runId, 3, null); // no length given: short (students rarely want to read much)
        else (void invoke('inbox:answer', { runId: card.runId, yes: false }), setCard(null));
        return true;
      }
      return false;
    },
    [card, reply, runAgent],
  );

  /** A plain countdown: starts at once (no model), then the same "float the clock?" choice as Pomodoro. */
  const startTimer = useCallback(
    async (text: string, minutes: number) => {
      const pref = settingsRef.current?.pomodoroFloat;
      const r = await invoke<string>('pomodoro:start', { work: minutes, rest: 0, rounds: 1, label: 'Timer', float: pref === 'float' });
      cue('seal');
      if (pref === 'ask') setCard({ type: 'pomo-float' });
      return reply(text, r);
    },
    [cue, reply],
  );

  const handle = useCallback(
    async (raw: string, voice: boolean) => {
      const text = raw.trim();
      const photo = picRef.current;
      if (!text && !photo) return;
      voiceTurn.current = voice;
      if (voice && convoRef.current && saysGoodbye(text)) {
        setConvo(false);
        setInput('');
        return reply(text, 'Talk soon.');
      }
      // A spoken question starts (or carries on) a conversation: the mic comes back on after the answer.
      if (voice && settingsRef.current?.keepListening !== false) {
        if (!convoRef.current) setConvo(true);
        else setQuiet(0);
      }
      setInput('');
      setTyping(false);
      setOpen(true);
      // A photo they added: it goes with whatever they typed (or a plain "help me with this").
      if (photo) {
        setPic(null);
        lastUserText.current = text;
        return ask(text || 'Help me with this.', { image: { base64: photo.base64, mediaType: photo.mediaType }, mode: 'learn' });
      }
      // "Add to my to-do list" … "What should I add?" … this is the answer.
      if (awaitingTask.current) {
        awaitingTask.current = false;
        const k = parseDesktopIntent(text).kind;
        if (k !== 'stop' && k !== 'no') {
          const r = await invoke<{ say: string }>('tasks:addAndShow', text.replace(/[.!?]+$/, ''));
          return reply(text, r.say);
        }
      }
      if (awaitingTimer.current) {
        awaitingTimer.current = false;
        const asked = parseDesktopIntent(/\btimer\b/i.test(text) ? text : `timer ${text}`);
        if (asked.kind === 'timer') return startTimer(text, asked.minutes);
      }
      if (awaitingAuto.current) {
        awaitingAuto.current = false;
        const k = parseDesktopIntent(text).kind;
        if (k !== 'stop' && k !== 'no') return runAgent('auto', text.replace(/[.!?]+$/, ''));
      }
      // "Want notes on the key points? How long?" A length, a yes (= short) or a no, said out loud.
      if (card?.type === 'briefing-offer') {
        const imp = notesLengthFrom(text);
        if (imp !== null) return void writeNotes(card.runId, imp, text);
        if (parseDesktopIntent(text).kind === 'no') return void (void invoke('inbox:answer', { runId: card.runId, yes: false }), setCard(null), reply(text, 'Okay, no notes.', false));
      }
      const intent = parseDesktopIntent(text);
      if ((intent.kind === 'yes' || intent.kind === 'no') && (await answerCard(intent.kind === 'yes'))) return;
      // Auto asked them something: whatever they say (typed or spoken) is the answer, not a new question for chat.
      if (card?.type === 'ask' && intent.kind !== 'stop') {
        await invoke('agent:answer', { runId: card.runId, answer: text });
        setCard(null);
        return reply(text, 'Got it. Back to work.');
      }
      // A saved routine ("homework time"): Classmate replays it itself, no model (main/index.ts runRoutine).
      if (routineFor(text, state?.routines ?? [])) return runAgent('act', text);
      // Auto is working: talking to Classmate talks to the job. "How's it going?" gets where it's at; anything else
      // ("use the other tab", "skip number 4") goes to the agent, which reads it before its next step.
      const working = state?.runs.find((r) => r.status === 'running' || r.status === 'paused');
      // "Open YouTube" / "open spotify" by a name Classmate knows is done on the spot, even mid-job: as steering it went
      // through the agent's screenshot loop, and a forgotten paused run made every open take minutes.
      const openNow = intent.kind === 'open' ? openLane(text, state?.links ?? []) : null;
      const plainOpen = !!openNow?.opens.length && !openNow.rest;
      if (working && !plainOpen && !['stop', 'timerControl', 'done', 'yes', 'no', 'auto', 'act'].includes(intent.kind)) {
        if (steerKind(text) === 'status') return reply(text, `${working.status === 'paused' ? 'Paused' : 'Working on it'}: ${lastStep(working)}`);
        if (await invoke<boolean>('agent:tell', text)) return reply(text, 'Got it. I’ll work that in.');
      }
      switch (intent.kind) {
        case 'stop':
          setConvo(false);
          chat.cancel();
          hush();
          await invoke('agent:stop');
          setCard(null);
          setCam(null);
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
          await invoke('tasks:show');
          return reply(text, 'Here are your tasks.');
        case 'addTask': {
          if (!intent.text) {
            awaitingTask.current = true;
            await invoke('tasks:show');
            reply(text, 'What should I add?');
            if (voice) setListenForTask((n) => n + 1); // listen once it's done talking; no "Hey Classmate" needed
            return;
          }
          const r = await invoke<{ say: string }>('tasks:addAndShow', intent.text);
          return reply(text, r.say);
        }
        case 'notes':
          await invoke('window:open', 'notes');
          return reply(text, 'Opening your notes.');
        case 'note': {
          const firstLine = intent.text.split(/[.!?\n]/)[0].trim();
          await invoke('notes:add', { title: firstLine.length > 60 ? `${firstLine.slice(0, 57)}…` : firstLine, body: intent.text, source: 'you' });
          cue('seal');
          return reply(text, 'Noted. It’s in your Notes.');
        }
        case 'sketch':
          await invoke('window:open', 'sketch');
          return collapse();
        case 'camera':
          lastUserText.current = text;
          return lookAtPaper(/paper|work|math|problem|sheet|notebook/i.test(text) ? text : null);
        case 'capture':
          if (cam) return void document.dispatchEvent(new Event('cm-snap'));
          // "Take a picture" with no camera up: open it; it snaps as soon as the page holds still.
          return lookAtPaper(null);
        case 'screen':
          lastUserText.current = text;
          return snapScreen(intent.question);
        case 'search':
          await invoke('open:search', { query: intent.query, site: intent.site });
          return reply(text, `Searching ${intent.site === 'youtube' ? 'YouTube' : 'Google'} for ${intent.query}.`);
        case 'pomodoroSetup':
          setCard({ type: 'pomo-setup' });
          return reply(text, 'How long do you want to focus, and how long a break? Or go with your normal.');
        case 'pomodoro': {
          const r = await invoke<string>('pomodoro:start', { work: intent.work, rest: intent.rest, rounds: intent.rounds, save: false });
          if (settingsRef.current?.pomodoroFloat === 'ask') setCard({ type: 'pomo-float' });
          return reply(text, r);
        }
        case 'timer':
          return startTimer(text, intent.minutes);
        case 'timerSetup':
          awaitingTimer.current = true;
          reply(text, 'For how long?');
          if (voice) setListenForTask((n) => n + 1); // listen for the answer; no "Hey Classmate" needed
          return;
        case 'timerControl': {
          const p = state?.pomodoro;
          const run = state?.runs.find((r) => r.status === 'running' || r.status === 'paused');
          if (!p) {
            // "Pause" with no timer but Auto working: pause Auto. "Resume": carry on.
            if (run && intent.action === 'pause') return void (await invoke('agent:pause', run.id));
            if (run && intent.action === 'resume') return void (await invoke('agent:resume', run.id));
            return reply(text, 'There’s no timer running.');
          }
          if (intent.action === 'stop') {
            await invoke('pomodoro:stop');
            return reply(text, 'Timer stopped.');
          }
          if (intent.action === 'pause') {
            if (p.pausedAt) return reply(text, 'It’s already paused.');
            await invoke('pomodoro:pause', true);
            return reply(text, 'Paused. Say “resume the timer” when you’re ready.');
          }
          if (intent.action === 'resume') {
            if (!p.pausedAt) return reply(text, 'It’s already running.');
            await invoke('pomodoro:pause', false);
            return reply(text, 'Back on.');
          }
          const ph = phaseAt(p, Date.now());
          const left = mmss(ph.remainingMs);
          return reply(text, ph.phase === 'rest' ? `${left} left on your break.` : p.rounds > 1 ? `${left} left in round ${ph.round} of ${p.rounds}.` : `${left} left.`);
        }
        case 'reminder': {
          const r = await invoke<{ say: string }>('tasks:add', intent.text);
          cue('seal');
          return reply(text, r.say);
        }
        case 'saveLink': {
          const tab = intent.url ? { url: intent.url, title: '' } : await invoke<{ url: string; title: string } | null>('browser:tab');
          if (!tab?.url) return reply(text, 'I couldn’t find a link. Open the page in your browser, or copy its address, and try again.');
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
          if (!intent.task) {
            // "Turn on Auto mode": nothing to do yet. Ask, and take the next thing they say as the job.
            awaitingAuto.current = true;
            reply(text, 'Auto mode is ready. What should I do?');
            if (voice) setListenForTask((n) => n + 1);
            return;
          }
          // They said "Auto" themselves: start now. Inferred ("do my homework"): one yes first, because Auto takes
          // over the mouse and keyboard.
          if (intent.direct) return runAgent('auto', intent.task);
          offerAuto(intent.task);
          return reply(text, autoOffer(intent.task, settingsRef.current?.autoScope ?? DEFAULT_AUTO_SCOPE));
        case 'act':
          return runAgent('act', intent.task);
        case 'yes':
        case 'no':
        case 'ask': {
          lastUserText.current = text;
          // Decide whether to look first: paper → camera, screen → screenshot, otherwise just answer.
          const need = settingsRef.current?.autoLook !== false ? visionNeed(text, lastLook.current) : null;
          if (need === 'camera') return lookAtPaper(text);
          if (need === 'screen') return snapScreen(text);
          return ask(text);
        }
      }
    },
    [answerCard, ask, cam, card, chat, cue, lookAtPaper, offerAuto, reply, runAgent, snapScreen, startTimer, state, writeNotes], // eslint-disable-line react-hooks/exhaustive-deps
  );
  handleRef.current = (t, v) => void handle(t, v);

  // ----- folding back into the icon -----
  const activeRun = state?.runs.find((r) => r.status === 'running' || r.status === 'paused' || r.status === 'waiting');
  const runShown = !!activeRun && foldedRun !== activeRun.id;
  const pomodoroOn = !!state?.pomodoro && phaseAt(state.pomodoro, Date.now()).phase !== 'done';
  const capturing = wake === 'capturing';
  const busyish = capturing || chat.busy || speaking || !!card || !!cam || typing || detail || hover || runShown || convo;
  const resting = convoResting(convo, quiet);
  // X / Esc Esc / the shortcut: fold away for real. Before, the pill stayed open whenever it was listening, thinking
  // or running Auto (each of those kept it "expanded"), so X looked broken. Now X stops listening and the answer,
  // closes the camera properly, and folds an Auto run's strip away (the run keeps going; the stop key ends it).
  function collapse() {
    setConvo(false);
    if (capturing) ears('cancel');
    if (chat.busy) chat.cancel();
    if (cam) void invoke('ears:command', { type: 'keywords', words: null });
    if (activeRun) setFoldedRun(activeRun.id);
    setTyping(false);
    setDetail(false);
    setCard(null);
    setCam(null);
    setPic(null);
    setInput('');
    setOpen(false);
    setLevel(0);
    setTranscribing(false);
    hush();
    if (!settingsRef.current?.showOrb) hideSoon();
  }
  useEffect(() => {
    if (!open || busyish) return;
    const t = window.setTimeout(() => {
      setOpen(false);
      if (!settingsRef.current?.showOrb) hideSoon();
    }, LINGER_MS);
    return () => window.clearTimeout(t);
  }, [open, busyish]);

  // Keep talking: once the answer has been said, open the mic for the next question (no wake word needed).
  useEffect(() => {
    const view = { on: convo, quiet, speaking, busy: chat.busy, capturing, transcribing, wake, blocked: !!card || !!cam || typing || dictatingRef.current };
    if (!shouldRelisten(view)) return;
    const t = window.setTimeout(() => {
      if (convoRef.current && !isSpeaking()) ears('capture');
    }, RELISTEN_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [convo, quiet, speaking, chat.busy, capturing, transcribing, wake, card, cam, typing, relistenTick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Classmate started talking while the mic was open for the next question: close it, so it never hears itself.
  useEffect(() => {
    if (convo && speaking && capturing) ears('cancel');
  }, [convo, speaking, capturing]); // eslint-disable-line react-hooks/exhaustive-deps

  // If the exit animation never reports back (interrupted), still shrink the window and hide on time.
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(endFold, pillMotion(settings?.orbPlacement ?? 'top-center', inset, reducedMotion).exitMs + 200);
    return () => window.clearTimeout(t);
  }, [leaving]); // eslint-disable-line react-hooks/exhaustive-deps
  // Resting: the icon lives in the menu bar itself, so it must take every click again.
  useEffect(() => {
    if (!leaving && !wasExpanded) pass(false);
  }, [leaving, wasExpanded, pass]);

  // ----- keyboard -----
  // Esc works from any app (main grabs it system-wide only while Classmate is busy; see armEscape in main/index.ts).
  // One press stops what's happening (an answer, speech, listening, the camera, a card). A second quick press folds
  // Classmate away and stops an Auto run: "Esc Esc" always means "I'm done", even in the middle of an answer.
  const lastEsc = useRef(0);
  const lastEscEvent = useRef(0);
  const escRef = useRef<() => void>(() => {});
  escRef.current = () => {
    // The window's own keydown and the global shortcut can both see one press: handle it once.
    if (Date.now() - lastEscEvent.current < 60) return;
    lastEscEvent.current = Date.now();
    if (Date.now() - lastEsc.current < ESC_TWICE_MS) {
      lastEsc.current = 0;
      chat.cancel();
      hush();
      if (capturing) ears('cancel');
      if (cam) closeCamera();
      if (activeRun) void invoke('agents:stopAll');
      collapse();
      return;
    }
    lastEsc.current = Date.now();
    if (chat.busy || isSpeaking()) {
      chat.cancel();
      hush();
    } else if (capturing) {
      setConvo(false); // Esc while it listens for the next question: stop listening (the pill folds as usual)
      ears('cancel');
    } else if (cam) closeCamera();
    else if (card) setCard(null);
    else flash(activeRun ? 'Press Esc again to stop Auto mode' : 'Press Esc again to fold me away');
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && escRef.current();
    window.addEventListener('keydown', k);
    const off = on('presence:esc', () => escRef.current());
    return () => (window.removeEventListener('keydown', k), off());
  }, []);
  // Ask main to hold Esc system-wide only while there's something to stop or fold.
  // A conversation that has gone quiet stays open but lets go of Esc, so Esc works in their other apps again.
  const escActive = capturing || chat.busy || speaking || !!card || !!cam || typing || (open && !resting) || !!activeRun;
  useEffect(() => {
    void invoke('presence:escape', { active: escActive }).catch(() => {});
  }, [escActive]);

  const mic = () => {
    if (capturing) {
      setConvo(false); // pressing the mic while it listens means "stop listening"
      return ears('cancel');
    }
    hush();
    setOpen(true);
    ears('capture'); // answers "unavailable" if the voice model isn't set up
  };
  const closeCamera = () => {
    if (cam?.reqId) void invoke('camera:result', { reqId: cam.reqId, base64: null });
    setCam(null);
  };
  const startTyping = () => {
    void invoke('chat:warm', 'ask').catch(() => {});
    setOpen(true);
    setTyping(true);
    void invoke('presence:focus', { focus: true });
    window.setTimeout(() => inputRef.current?.focus(), 40);
  };

  // ----- photos: the attach button, paste (⌘V) and drag-and-drop all land here -----
  const addPic = useCallback(
    async (file: Blob | null | undefined) => {
      if (!file) return;
      try {
        setPic(await toPic(file));
        setOpen(true);
        setTyping(true);
        void invoke('presence:focus', { focus: true });
        void invoke('chat:warm', 'learn').catch(() => {});
        window.setTimeout(() => inputRef.current?.focus(), 40);
      } catch (e) {
        flash(errorText(e));
      }
    },
    [flash],
  );
  const onPaste = (e: React.ClipboardEvent) => {
    const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'));
    if (f) (e.preventDefault(), void addPic(f));
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    void addPic([...e.dataTransfer.files].find((x) => x.type.startsWith('image/')) ?? e.dataTransfer.files[0]);
  };

  // ----- false wake: nothing was asked, so nothing is said; fold back unless something else is on screen -----
  dismissRef.current = () => {
    if (chat.busy || speaking || card || cam || typing || convoRef.current) return;
    setOpen(false);
    if (!settingsRef.current?.showOrb) void invoke('window:hide');
  };

  // ----- camera: "snap" / "take a picture" takes the photo, no "Hey Classmate" needed -----
  keywordRef.current = (kw: string) => {
    if (!cam) return;
    if (isSnapWord(kw)) document.dispatchEvent(new Event('cm-snap'));
    else if (CLOSE_CAMERA_WORDS.includes(kw)) closeCamera();
  };
  const camOpen = !!cam;
  useEffect(() => {
    if (!camOpen) return;
    keywordFallbackRef.current = false;
    void invoke('ears:command', { type: 'keywords', words: [...SNAP_WORDS, ...CLOSE_CAMERA_WORDS] });
    return () => void invoke('ears:command', { type: 'keywords', words: null });
  }, [camOpen]);
  // No keyword model on this computer: keep a normal listening turn open while the camera is up, so "snap" (heard
  // by Whisper, parsed as the capture intent) still works hands-free.
  useEffect(() => {
    if (!camOpen || wake === 'capturing' || speaking || (wake !== 'armed' && wake !== 'ready')) return;
    const t = window.setTimeout(() => keywordFallbackRef.current && ears('capture'), 600);
    return () => window.clearTimeout(t);
  }, [camOpen, wake, speaking]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastAnswer = [...chat.msgs].reverse().find((m) => m.role === 'assistant');
  const answerHasMore = !!lastAnswer && !lastAnswer.streaming && !lastAnswer.error && (() => {
    const r = extractRich(lastAnswer.text);
    return r.visuals.length > 0 || r.choices.length > 0 || !!r.timerMinutes || plainText(r.visible).length > 150;
  })();
  // Waiting for the first words: say what's happening, and if it's slow, say so (a blank wait reads as "broken").
  const waitingId = lastAnswer?.streaming && !lastAnswer.text ? lastAnswer.id : null;
  const waitingOnImage = !!waitingId && !!chat.msgs[chat.msgs.length - 2]?.image;
  const [slowId, setSlowId] = useState<string | null>(null);
  useEffect(() => {
    if (!waitingId) return;
    const t = window.setTimeout(() => setSlowId(waitingId), 6000);
    return () => window.clearTimeout(t);
  }, [waitingId]);
  const waitLine = waitingId === slowId ? 'Still on it, almost there…' : waitingOnImage ? 'Looking at your page…' : 'Thinking…';
  const caption = useMemo(() => {
    if (hint) return { text: hint, tone: 'hint' as const };
    if (capturing) return { text: '', tone: 'quiet' as const }; // the voice waves say it; never the half-heard words
    if (cam) return { text: cam.reason || (cam.auto ? 'Hold your page up. I’ll snap when it’s steady.' : 'Camera is on.'), tone: 'quiet' as const };
    if (activeRun && hands) return { text: `${activeRun.mode === 'auto' ? 'Auto' : 'Working'} · ${lastStep(activeRun)}`, tone: 'quiet' as const };
    if (toast) return { text: toast, tone: 'quiet' as const };
    if (waitingId) return { text: waitLine, tone: 'quiet' as const };
    if (resting && !speaking) return { text: 'Still here. Say “Hey Classmate” to keep going, or X to close.', tone: 'quiet' as const };
    if (lastAnswer) return { text: lastAnswer.error ? lastAnswer.text : plainText(extractRich(lastAnswer.text).visible).replace(/\s+/g, ' '), tone: lastAnswer.error ? ('error' as const) : ('live' as const) };
    if (wake === 'error' && wakeNote) return { text: wakeNote, tone: 'error' as const };
    return { text: wake === 'armed' ? 'Say “Hey Classmate” or click to type' : wake === 'ready' ? 'Click the mic to talk, or here to type' : 'Click here to type a question', tone: 'quiet' as const };
  }, [activeRun, cam, capturing, hands, hint, lastAnswer, resting, speaking, toast, waitingId, waitLine, wake, wakeNote]);

  if (!settings) return null;
  const expanded = open || capturing || chat.busy || speaking || !!card || !!cam || typing || runShown;
  const shortcut = mac ? '⌥⇧Space' : 'Alt+Shift+Space';
  // Top of the screen (the default): a tiny icon in the menu bar at rest; awake, the pill comes first and answers open below it.
  const atTop = settings.orbPlacement === 'top-center';
  const tip = (t: string | null) => () => setHint(t);
  // Folding starts this render, so the window never gets a frame at the small size while the pill is still out.
  if (expanded !== wasExpanded) {
    setWasExpanded(expanded);
    setLeaving(!expanded);
  }
  const stage = expanded || leaving || wasExpanded;
  stageRef.current = stage;
  const topInset = atTop ? Math.max(inset, 6) : 0;
  const motionFor = pillMotion(settings.orbPlacement, topInset, reducedMotion);
  const inner = contentMotion(reducedMotion);

  return (
    <div
      ref={rootRef}
      className={`inline-flex flex-col ${settings.orbPlacement === 'bottom-right' ? 'items-end' : 'items-center'} ${atTop && !stage ? 'p-0.5' : 'gap-2 p-1.5'}`}
      style={atTop && (stage || !mac) ? { paddingTop: topInset } : undefined}
      onMouseEnter={() => setHover(true)}
      onMouseMove={(e) => atTop && stage && pass(passesThrough(e.clientY, topInset, platform))}
      onMouseLeave={() => (setHover(false), setHint(null), pass(false))}
      onPaste={onPaste}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <AnimatePresence initial={false}>
        {expanded && (cam || card || (detail && lastAnswer)) && (
          <motion.div
            key="stack"
            initial={{ opacity: 0, y: atTop ? -8 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: atTop ? -6 : 6 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
            style={{ width: PILL_W }}
            className={`hub overflow-hidden rounded-[22px] text-ink ${atTop ? 'order-3' : ''}`}
          >
            {cam && (
              <CameraPanel
                key={cam.reqId ?? 'cam'}
                auto={cam.auto}
                onClose={closeCamera}
                onSnap={(img) => {
                  setCam(null);
                  if (cam.reqId) return void invoke('camera:result', { reqId: cam.reqId, base64: img.base64 });
                  ask(cam.question ?? SNAP_PROMPT, { image: img, mode: 'learn' });
                }}
              />
            )}
            {card && <CardView card={card} state={state} close={() => setCard(null)} setCard={setCard} reply={reply} ask={ask} runAgent={runAgent} cue={cue} writeNotes={writeNotes} />}
            {detail && lastAnswer && !card && !cam && (
              // The cap is half the SCREEN, not 52vh: this window is sized to its content, so vh is the window's own
              // height and the cap shrank with it (a drawing showed as a 150 px sliver you had to scroll inside).
              <div className="no-drag overflow-y-auto px-4 py-3 text-ink" style={{ maxHeight: Math.round((window.screen.availHeight || 800) * 0.56) }}>
                <Answer m={lastAnswer} tone="light" onToast={flash} onChoice={(c) => void handle(c, false)} />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false} onExitComplete={endFold}>
        {expanded && (
        <motion.div
          key="pill"
          initial={motionFor.initial}
          animate={motionFor.animate}
          exit={motionFor.exit}
          style={{ width: PILL_W, transformOrigin: atTop ? '50% 0%' : '50% 100%' }}
          className={`hub flex h-[52px] items-center rounded-full pl-2 pr-1.5 text-ink ${atTop ? 'order-1' : ''}`}
        >
          <motion.div className="flex w-full min-w-0 items-center gap-2" initial={inner.initial} animate={inner.animate} exit={inner.exit}>
          <Orb size={36} state={capturing ? 'listening' : chat.busy && !lastAnswer?.text ? 'thinking' : speaking ? 'speaking' : 'idle'} level={capturing ? 0 : level} armed={wake === 'armed'} onClick={startTyping} label="Type a question" onHover={tip(`Type a question · or say “Hey Classmate”`)} />
          <div className="min-w-0 flex-1">
            {capturing ? (
              <div className="no-drag px-1" title={transcribing ? 'Got it' : 'Listening'} aria-live="polite" aria-label={transcribing ? 'Got it' : 'Listening'}>
                <VoiceFlow level={level} settling={transcribing} height={36} />
              </div>
            ) : typing ? (
              <form
                className="no-drag flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handle(input, false);
                }}
              >
                {pic && (
                  <span className="relative shrink-0">
                    <img src={pic.url} alt="Your photo" className="h-8 w-8 rounded-md object-cover ring-1 ring-ink/15" />
                    <button type="button" aria-label="Remove photo" onClick={() => setPic(null)} className="absolute -right-1.5 -top-1.5 grid h-4 w-4 place-items-center rounded-full bg-black/80 text-white"><X size={9} /></button>
                  </span>
                )}
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onBlur={() => !input && !pic && setTyping(false)}
                  placeholder={pic ? 'What do you want to know? (Enter to send)' : 'Ask Classmate…'}
                  aria-label="Ask Classmate"
                  className="w-full bg-transparent text-[14px] text-ink placeholder:text-ink-faint focus:outline-none"
                />
              </form>
            ) : (
              <button
                className="no-drag block w-full text-left"
                onClick={() => (answerHasMore ? setDetail((d) => !d) : startTyping())}
                title={answerHasMore ? 'Show the whole answer' : 'Type a question'}
              >
                <Caption text={caption.text} tone={caption.tone} />
              </button>
            )}
          </div>
          <div className="no-drag flex shrink-0 items-center">
            {answerHasMore && !typing && <Icon label={detail ? 'Hide the answer' : 'Show the whole answer'} onHover={tip(detail ? 'Hide the full answer' : 'Show diagrams and the full answer')} onClick={() => setDetail((d) => !d)}>{detail ? <ChevronDown size={15} /> : <ChevronUp size={15} />}</Icon>}
            {(chat.busy || speaking) && <Icon label="Stop talking" onHover={tip('Stop · Esc')} onClick={() => (chat.cancel(), hush())}><Square size={12} /></Icon>}
            {!chat.busy && !speaking && (
              <>
                <Icon label="Talk" active={capturing} onHover={tip(capturing ? 'Listening · click to stop' : 'Talk to Classmate')} onClick={mic}><Mic size={15} /></Icon>
                <Icon label="Look at my paper" active={!!cam} onHover={tip('Camera · show Classmate your paper')} onClick={() => (cam ? closeCamera() : lookAtPaper(input.trim() || null, ''))}><Camera size={15} /></Icon>
                <Icon label="Add a photo" active={!!pic} onHover={tip('Photo · attach, paste or drop a picture')} onClick={() => fileRef.current?.click()}><ImagePlus size={15} /></Icon>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => (void addPic(e.target.files?.[0]), (e.target.value = ''))} />
                <Icon label="Look at my screen" onHover={tip('Screen · Classmate looks at what you’re working on')} onClick={() => void snapScreen(input.trim() || 'Look at my screen and help me with what I’m working on.')}><Monitor size={15} /></Icon>
              </>
            )}
            <Icon label="Close" onHover={tip('Fold away · Esc')} onClick={collapse}><X size={15} /></Icon>
          </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
      {!stage && (
        <motion.div className="flex items-center gap-2" initial={reducedMotion ? false : { opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}>
          {pomodoroOn && !atTop && <PomodoroChip state={state} />}
          {boot !== 'off' ? (
            <div className={`hub grid place-items-center rounded-full ${atTop ? 'h-5 px-1.5' : 'h-11 px-3'}`} aria-hidden>
              <WakeLogoRibbon phase={boot === 'open' ? 'listening' : 'dormant'} audioLevel={0.55} surfaceTone="obsidian" className={atTop ? 'h-4 w-[44px]' : 'h-8 w-[84px]'} />
            </div>
          ) : <Orb size={atTop ? 20 : 44} state="idle" armed={wake === 'armed'} level={0} onClick={startTyping} label={`Classmate · say “Hey Classmate” or press ${shortcut}`} />}
        </motion.div>
      )}

      {expanded && (pomodoroOn || activeRun) && (
        <div style={{ width: PILL_W }} className={`hub overflow-hidden rounded-[16px] text-ink ${atTop ? 'order-2' : ''}`}>
          <PomodoroStrip state={state} />
          {/* While Auto works the window lets clicks through to the work. Resting the pointer on this strip takes them
              back, so Pause and Stop work mid-run (moving the mouse no longer pauses Auto). */}
          {activeRun && <RunStrip run={activeRun} working={hands} />}
        </div>
      )}
    </div>
  );
}

const lastStep = (run: Run) => ([...run.steps].reverse().find((s) => s.kind !== 'action') ?? run.steps[run.steps.length - 1])?.text ?? run.task;

/** The Classmate mark in a small dark disc. A thin ring shows state; nothing moves unless you're talking to it. */
function Orb({ size, state, level, armed, onClick, label, onHover }: { size: number; state: 'idle' | 'listening' | 'thinking' | 'speaking'; level: number; armed: boolean; onClick: () => void; label: string; onHover?: () => void }) {
  const ring = state === 'listening' ? 'ring-[#E86A42]' : state === 'thinking' ? 'ring-[#E86A42]/50' : state === 'speaking' ? 'ring-ink/25' : 'ring-ink/10';
  return (
    <button
      onClick={onClick}
      onMouseEnter={onHover}
      title={label}
      aria-label={label}
      className={`no-drag relative grid shrink-0 place-items-center rounded-full bg-[#15171A] shadow-[0_6px_20px_-6px_rgba(0,0,0,0.6)] ring-1 transition-[box-shadow,transform] duration-150 hover:scale-[1.04] ${ring}`}
      style={{ width: size, height: size, boxShadow: state === 'listening' ? `0 0 0 ${2 + level * 7}px rgba(232,106,66,${0.18 + level * 0.25})` : undefined }}
    >
      <ClassmateMarkSeal progress={1} darkMode size={Math.round(size * 0.56)} />
      {armed && state === 'idle' && <span className="absolute bottom-[3px] right-[3px] h-2 w-2 rounded-full border border-[#15171A] bg-[#34D399]" title="Listening for “Hey Classmate”" />}
    </button>
  );
}

function Caption({ text, tone }: { text: string; tone: 'live' | 'quiet' | 'hint' | 'error' }) {
  // Long answers: show the end of what's being said, the way live captions do.
  const shown = text.length > 140 ? `…${text.slice(-138)}` : text;
  const color = tone === 'live' ? 'text-ink' : tone === 'error' ? 'text-danger' : tone === 'hint' ? 'text-ink-muted' : 'text-ink-faint';
  return <div className={`line-clamp-2 text-[13px] leading-[1.3] ${color}`}>{shown}</div>;
}

function Icon({ children, label, onClick, active, onHover }: { children: React.ReactNode; label: string; onClick: () => void; active?: boolean; onHover?: () => void }) {
  return (
    <button
      title={label}
      aria-label={label}
      onClick={onClick}
      onMouseEnter={onHover}
      className={`grid h-8 w-8 place-items-center rounded-full transition-colors ${active ? 'bg-[#D85934] text-white' : 'text-ink-muted hover:bg-ink/[0.06] hover:text-ink'}`}
    >
      {children}
    </button>
  );
}

function PomodoroChip({ state }: { state: State | null }) {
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
    <div className="hub flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] text-ink" title={ph.phase === 'work' ? 'Focus time left' : 'Break time left'}>
      <Clock3 size={12} className={ph.phase === 'work' ? 'text-[#E86A42]' : 'text-[#7fd1a8]'} />
      <span className="tabular-nums">{mmss(ph.remainingMs)}</span>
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
    <div className="no-drag flex items-center gap-2 px-4 py-2 text-[12.5px]">
      <Clock3 size={14} className={ph.phase === 'work' ? 'text-[#E86A42]' : 'text-[#7fd1a8]'} />
      <span className="font-medium">{ph.phase === 'work' ? (p.label ?? 'Focus') : 'Break'}</span>
      <span className="tabular-nums text-ink-muted">{mmss(ph.remainingMs)}</span>
      {p.rounds > 1 && <span className="text-ink-faint">round {ph.round} of {p.rounds}</span>}
      <div className="flex-1" />
      <button title="End the timer" onClick={() => void invoke('pomodoro:stop')} className="rounded-lg px-2 py-0.5 text-ink-muted hover:bg-ink/[0.06] hover:text-ink">End</button>
    </div>
  );
}

/** How long the pointer rests on the run strip before it takes clicks (while Auto works). Auto's own clicks move the
 *  pointer and click at once, so they never rest this long and can't press Stop by accident. */
const GRAB_DWELL_MS = 250;

function RunStrip({ run, working }: { run: Run; working: boolean }) {
  const dwell = useRef<number | null>(null);
  const grabbed = useRef(false);
  const release = () => {
    if (dwell.current) window.clearTimeout(dwell.current);
    dwell.current = null;
    if (grabbed.current) void invoke('presence:grab', { on: false }).catch(() => {});
    grabbed.current = false;
  };
  useEffect(() => release, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!working) release();
  }, [working]); // eslint-disable-line react-hooks/exhaustive-deps
  const enter = () => {
    if (!working || grabbed.current || dwell.current) return;
    dwell.current = window.setTimeout(() => {
      dwell.current = null;
      // Refused right after one of Auto's own pointer moves: the next real move over the strip tries again.
      void invoke<boolean>('presence:grab', { on: true }).then((ok) => void (grabbed.current = !!ok)).catch(() => {});
    }, GRAB_DWELL_MS);
  };
  return (
    <div onMouseEnter={enter} onMouseMove={enter} onMouseLeave={release} className="no-drag flex items-center gap-2 border-t border-line px-4 py-2 text-[12.5px] first:border-t-0">
      <span className={`h-2 w-2 shrink-0 rounded-full ${run.status === 'running' ? 'bg-[#E86A42]' : 'bg-ink-faint'}`} />
      <span className="shrink-0 font-medium">{run.mode === 'auto' ? 'Auto' : 'On screen'}</span>
      <span className="truncate text-ink-muted">{working ? 'Stop any time' : lastStep(run)}</span>
      <div className="flex-1" />
      {run.status === 'paused' ? (
        <button title="Let Classmate carry on" onClick={() => void invoke('agent:resume', run.id)} className="flex items-center gap-1 rounded-lg px-2 py-0.5 hover:bg-ink/[0.06]"><Play size={12} /> Resume</button>
      ) : (
        <button title="Pause Classmate’s hands" onClick={() => (release(), void invoke('agent:pause', run.id))} className="flex items-center gap-1 rounded-lg px-2 py-0.5 text-ink-muted hover:bg-ink/[0.06]"><Pause size={12} /> Pause</button>
      )}
      <button title="Stop this run" onClick={() => (release(), void invoke('agent:stop', run.id))} className="flex items-center gap-1 rounded-lg px-2 py-0.5 text-danger hover:bg-ink/[0.06]"><Square size={11} /> Stop</button>
    </div>
  );
}

/**
 * The camera. With `auto`, it snaps by itself once the page has been held still for a moment (small, bright enough,
 * not moving), so the student never has to reach for a button with paper in their hands.
 */
function CameraPanel({ auto, onClose, onSnap }: { auto: boolean; onClose: () => void; onSnap: (img: { base64: string; mediaType: 'image/jpeg' }) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [steady, setSteady] = useState(0); // 0..1, how close to the auto-snap
  const [flash, setFlash] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const snapped = useRef(false);
  const snapRef = useRef<() => void>(() => {});
  useEffect(() => {
    let stream: MediaStream | null = null;
    let dead = false;
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (dead) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        const v = video.current;
        if (v) {
          v.srcObject = s;
          // autoplay can be refused in a window that isn't focused; ask explicitly so frames start flowing.
          void v.play().catch(() => {});
        }
      })
      .catch((e: Error) =>
        setErr(
          e.name === 'NotAllowedError' || e.name === 'SecurityError'
            ? 'Camera access is off for Classmate. Turn it on in System Settings → Privacy & Security → Camera (or Classmate → Settings → Permissions).'
            : e.name === 'NotReadableError'
              ? 'Another app is using the camera. Close it (Zoom, FaceTime, Photo Booth…) and try again.'
              : 'No camera found.',
        ),
      );
    return () => {
      dead = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  const snap = useCallback(() => {
    const v = video.current;
    if (!v || snapped.current) return;
    if (!v.videoWidth || v.readyState < 2) {
      // Pressed before the first frame arrived: don't drop the press, take the photo the moment a frame is there.
      setWaiting(true);
      const go = () => snapRef.current();
      v.addEventListener('loadeddata', go, { once: true });
      v.addEventListener('playing', go, { once: true });
      void v.play().catch(() => {});
      return;
    }
    snapped.current = true;
    setWaiting(false);
    const scale = Math.min(1, 1568 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    setFlash(true);
    playCueSnap();
    window.setTimeout(() => onSnap({ base64: c.toDataURL('image/jpeg', 0.86).split(',')[1], mediaType: 'image/jpeg' }), 140);
  }, [onSnap]);
  snapRef.current = snap;
  useEffect(() => {
    const f = () => snap();
    document.addEventListener('cm-snap', f);
    return () => document.removeEventListener('cm-snap', f);
  }, [snap]);
  // Steadiness: compare tiny greyscale frames; ~1.2 s of little change (after a 1.5 s settle) and enough light → snap.
  useEffect(() => {
    if (!auto) return;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 36;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    let prev: Uint8ClampedArray | null = null;
    let still = 0;
    const started = Date.now();
    const t = window.setInterval(() => {
      const v = video.current;
      if (!v || !v.videoWidth || snapped.current) return;
      g.drawImage(v, 0, 0, 64, 36);
      const d = g.getImageData(0, 0, 64, 36).data;
      let diff = 0;
      let light = 0;
      for (let i = 0; i < d.length; i += 4) {
        const y = (d[i] + d[i + 1] + d[i + 2]) / 3;
        light += y;
        if (prev) diff += Math.abs(y - prev[i]);
      }
      const n = d.length / 4;
      prev = new Uint8ClampedArray(d.length);
      for (let i = 0; i < d.length; i += 4) prev[i] = (d[i] + d[i + 1] + d[i + 2]) / 3;
      // Webcams are noisy, so "still" allows a little shimmer; dim rooms still count as long as the page is visible.
      const calm = diff / n < 7 && light / n > 30;
      still = calm && Date.now() - started > 1500 ? still + 1 : 0;
      setSteady(Math.min(1, still / 6));
      if (still >= 6) snap();
    }, 200);
    return () => window.clearInterval(t);
  }, [auto, snap]);
  return (
    <div className="no-drag px-3 pb-3 pt-3">
      {err ? (
        <div className="px-1 text-[13px] text-danger">{err}</div>
      ) : (
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={video} autoPlay playsInline muted className="block aspect-video w-full object-cover" />
          {auto && <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10"><div className="h-full bg-[#E86A42] transition-[width] duration-200" style={{ width: `${steady * 100}%` }} /></div>}
          {flash && <div className="absolute inset-0 bg-white/80" />}
          {/* Optical lock-on corners (Classmate-Animations, camera lock): tighten as the page holds still. */}
          {auto && !flash && <LockCorners t={steady} />}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2">
        <button title="Take the photo now" onClick={snap} disabled={!!err} className="flex items-center gap-1.5 rounded-full bg-[#D85934] px-3 py-1.5 text-[12.5px] font-medium disabled:opacity-40">
          <Camera size={13} /> {waiting ? 'Starting camera…' : 'Snap'}
        </button>
        <span className="text-[11.5px] text-ink-faint">{auto ? 'Hold it still, or say “snap”' : 'or say “snap”'}</span>
        <div className="flex-1" />
        <button title="Close the camera" onClick={onClose} className="rounded-full px-3 py-1.5 text-[12.5px] text-ink-muted hover:bg-ink/[0.06]">Close</button>
      </div>
    </div>
  );
}


/** Short shutter cue; the hub's cue system plays the real preset (vision-lock) via the cue callback when available. */
let snapCue: (() => void) | null = null;
const playCueSnap = () => snapCue?.();

/** Four corner brackets that close in on the page as it holds still, like the camera lock in the brand animations. */
function LockCorners({ t }: { t: number }) {
  const inset = 18 - 12 * t;
  const c = t > 0.95 ? '#E86A42' : `rgba(255,255,255,${0.35 + 0.5 * t})`;
  const arm = 'absolute h-5 w-5 border-solid transition-all duration-200';
  return (
    <div className="pointer-events-none absolute inset-0">
      <span className={`${arm} border-l-2 border-t-2 rounded-tl-md`} style={{ left: `${inset}%`, top: `${inset}%`, borderColor: c }} />
      <span className={`${arm} border-r-2 border-t-2 rounded-tr-md`} style={{ right: `${inset}%`, top: `${inset}%`, borderColor: c }} />
      <span className={`${arm} border-l-2 border-b-2 rounded-bl-md`} style={{ left: `${inset}%`, bottom: `${inset}%`, borderColor: c }} />
      <span className={`${arm} border-r-2 border-b-2 rounded-br-md`} style={{ right: `${inset}%`, bottom: `${inset}%`, borderColor: c }} />
    </div>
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
  writeNotes: (runId: string, importance: number, said: string | null) => Promise<void>;
};

function CardView(p: CardProps) {
  const { card, close } = p;
  const wrap = (title: string, body: React.ReactNode, accent = false) => (
    <div className={`no-drag rise border-t border-line px-4 py-3 ${accent ? 'bg-ember/[0.08]' : ''}`}>
      <div className="mb-1 flex items-center gap-2">
        <div className="text-[13px] font-semibold">{title}</div>
        <div className="flex-1" />
        <button aria-label="Dismiss" onClick={close} className="text-ink-faint hover:text-ink"><X size={14} /></button>
      </div>
      {body}
    </div>
  );
  const row = 'mt-2 flex flex-wrap gap-2';
  const primary = 'rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-paper';
  const ghost = 'rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] text-ink hover:bg-ink/[0.04]';

  switch (card.type) {
    case 'reminder':
      return wrap(
        'Reminder',
        <>
          <div className="chime text-[15px]">{card.title}</div>
          <div className="text-[12.5px] text-ink-muted">Do it now, and check it off when you’re done.</div>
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
          <div className="mt-1 text-[12.5px] leading-snug text-ink-muted">I’ll use your screen while you’re away and ping you when it’s done. I stop and ask before anything is submitted, sent, bought or deleted. I keep going if you use the mouse; say “Hey Classmate, stop”, press Stop, or press Esc twice to stop me.</div>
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
    case 'login-request':
      return <LoginRequest {...p} card={card} />;
    case 'paused':
      return wrap(
        'Auto is paused',
        <>
          <div className="text-[13px] text-ink-muted">I’m not touching anything until you say keep going.</div>
          <div className={row}>
            <button className={primary} onClick={() => { void invoke('agent:resume', card.runId); close(); }}>Keep going</button>
            <button className={ghost} onClick={() => { void invoke('agent:stop', card.runId); close(); }}>Stop</button>
          </div>
        </>,
      );
    case 'done':
      return wrap('Done', <div className="text-[13.5px] text-ink">{card.text}</div>);
    case 'error':
      return wrap('Something went wrong', <div className="text-[13px] text-danger">{card.text}</div>);
    case 'pomodoro':
      return wrap(card.title, <div className="text-[13px] text-ink-muted">{card.body}</div>, true);
    case 'briefing-offer':
      return wrap(
        'Auto mode finished',
        <>
          <div className="text-[13.5px] text-ink">{card.text}</div>
          <div className="mt-2 text-[13px]">Add the main takeaways to your notes? How long?</div>
          <div className={`${row} flex-wrap`}>
            {NOTE_LENGTHS.map((l, i) => (
              <button key={l.label} title={l.hint} className={i === 0 ? primary : ghost} onClick={() => void p.writeNotes(card.runId, l.importance, null)}>
                {l.label}
              </button>
            ))}
            <button className={ghost} onClick={() => (void invoke('inbox:answer', { runId: card.runId, yes: false }), close())}>No thanks</button>
          </div>
        </>,
      );
    case 'briefing-depth':
      return <BriefingDepth {...p} card={card} />;
    case 'pomo-setup':
      return <PomoSetup {...p} card={card} />;
    case 'pomo-float':
      return <PomoFloat {...p} />;
    case 'save-link':
      return <SaveLink {...p} card={card} />;
  }
}

/** Auto mode needs a login for the site that's open. Typed here, in Classmate's own window: saved encrypted for that
 *  exact site and filled by the app. The AI never sees the username or password. */
function LoginRequest({ card, close, reply }: CardProps & { card: Extract<Card, { type: 'login-request' }> }) {
  const [f, setF] = useState({ label: card.site.replace(/^www\./, '').split('.')[0].replace(/^./, (c) => c.toUpperCase()), username: '', password: '' });
  const [err, setErr] = useState('');
  const field = 'w-full rounded-xl border border-line bg-surface px-3 py-1.5 text-[13.5px] focus:outline-none';
  return (
    <div className="no-drag rise border-t border-line bg-ember/[0.08] px-4 py-3">
      <div className="text-[13px] font-semibold">Sign in to {card.site}</div>
      <div className="mt-1 text-[12.5px] text-ink-muted">{card.reason} Only continue if {card.site} is really your school’s sign-in page. Classmate saves this for that site and types it in itself; the AI never sees it.</div>
      <form
        className="mt-2 space-y-1.5"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          try {
            await invoke('agent:login', { runId: card.runId, login: { label: f.label.trim() || card.site, origin: card.site, username: f.username, password: f.password } });
            close();
            reply(null, 'Saved. Signing you in.', false);
          } catch (x) {
            setErr(errorText(x));
          }
        }}
      >
        <input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Name it (e.g. School Google)" className={field} aria-label="Name for this login" />
        <input autoFocus value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="Username or email" autoComplete="off" className={field} aria-label="Username or email" />
        <input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="Password" autoComplete="off" className={field} aria-label="Password" />
        {err && <div className="text-[12px] text-danger">{err}</div>}
        <div className="flex gap-2 pt-1">
          <button disabled={!f.password} className="rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-paper disabled:opacity-50">Save and sign in</button>
          <button type="button" className="rounded-xl px-3 py-1.5 text-[13px] text-ink-muted hover:bg-ink/[0.06]" onClick={() => { void invoke('agent:login', { runId: card.runId, login: null }); close(); }}>I’ll sign in myself</button>
        </div>
      </form>
    </div>
  );
}

function AskCard({ card, close, reply }: CardProps & { card: Extract<Card, { type: 'ask' }> }) {
  const [a, setA] = useState('');
  const links = wantsLinks(card.question);
  return (
    <div className="no-drag rise border-t border-line bg-ember/[0.08] px-4 py-3">
      <div className="text-[13px] font-semibold">Classmate needs you</div>
      <div className="mt-1 text-[14px]">{card.question}</div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!a.trim()) return;
          void invoke('agent:answer', { runId: card.runId, answer: a.trim() });
          close();
          reply(a.trim(), links ? 'Got your links. Take a break, I’ll tell you when it’s done.' : 'Thanks, carrying on.', false);
        }}
      >
        <input autoFocus value={a} onChange={(e) => setA(e.target.value)} placeholder={links ? 'Paste here or in the note, then “okay”' : 'Your answer…'} className="flex-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-[13.5px] focus:outline-none" />
        <button className="rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-paper">Send</button>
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
    <div className="no-drag rise border-t border-line px-4 py-3">
      <div className="text-[13px] font-semibold">How important is this one?</div>
      <div className="mt-2 flex items-center gap-3">
        <span className="text-[11px] text-ink-faint">1</span>
        <input type="range" min={1} max={10} value={imp} onChange={(e) => setImp(Number(e.target.value))} className="flex-1 accent-[#D85934]" aria-label="Importance from 1 to 10" />
        <span className="text-[11px] text-ink-faint">10</span>
        <span className="w-6 text-right text-[15px] font-semibold tabular-nums text-ember">{imp}</span>
      </div>
      <div className="mt-1 text-[12.5px] text-ink-muted">{desc}</div>
      <div className="mt-2 flex gap-2">
        <button
          disabled={busy}
          className="rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-paper disabled:opacity-50"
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
  const pref = state?.settings.pomodoroFloat ?? 'ask';
  const [float, setFloat] = useState(pref !== 'background');
  const [always, setAlways] = useState(false);
  const chips = (vals: number[], v: number, set: (n: number) => void, unit: string) => (
    <div className="flex flex-wrap gap-1.5">
      {vals.map((n) => (
        <button key={n} onClick={() => set(n)} className={`rounded-full px-2.5 py-1 text-[12.5px] ${v === n ? 'bg-ink text-paper' : 'bg-ink/[0.05] text-ink-muted hover:bg-ink/[0.09]'}`}>
          {n}{unit}
        </button>
      ))}
    </div>
  );
  const isNormal = work === normal.work && rest === normal.rest && rounds === normal.rounds;
  return (
    <div className="no-drag rise space-y-2 border-t border-line px-4 py-3">
      <div className="text-[13px] font-semibold">Pomodoro{card.label ? ` · ${card.label}` : ''}</div>
      <div className="grid grid-cols-[70px_1fr] items-center gap-y-2 text-[12.5px] text-ink-muted">
        <span>Focus</span>{chips([15, 25, 30, 45, 50], work, setWork, 'm')}
        <span>Break</span>{chips([5, 10, 15], rest, setRest, 'm')}
        <span>Rounds</span>{chips([1, 2, 3, 4, 6], rounds, setRounds, '')}
        <span>Show</span>
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setFloat(true)} title="A tiny clock in the top-left corner, over every app" className={`rounded-full px-2.5 py-1 text-[12.5px] ${float ? 'bg-ink text-paper' : 'bg-ink/[0.05] text-ink-muted hover:bg-ink/[0.09]'}`}>Hover top-left</button>
          <button onClick={() => setFloat(false)} title="No clock on screen; Classmate chimes and speaks at each switch" className={`rounded-full px-2.5 py-1 text-[12.5px] ${!float ? 'bg-ink text-paper' : 'bg-ink/[0.05] text-ink-muted hover:bg-ink/[0.09]'}`}>In the background</button>
        </div>
      </div>
      {pref === 'ask' && (
        <label className="flex items-center gap-1.5 text-[12px] text-ink-muted">
          <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} className="accent-[#D85934]" /> Always do this, don’t ask again
        </label>
      )}
      <div className="flex items-center gap-3 pt-1">
        <button
          className="rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-paper"
          onClick={async () => {
            if (always) await invoke('settings:set', { pomodoroFloat: float ? 'float' : 'background' });
            const r = await invoke<string>('pomodoro:start', { work, rest, rounds, label: card.label, save, float });
            close();
            reply(null, r);
          }}
        >
          Start
        </button>
        {!isNormal && (
          <label className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
            <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} className="accent-[#D85934]" /> Make this my normal
          </label>
        )}
        {isNormal && <span className="text-[12px] text-ink-faint">Your normal</span>}
      </div>
    </div>
  );
}

function PomoFloat({ close }: CardProps) {
  const choose = async (float: boolean, always: boolean) => {
    await invoke('pomodoro:float', float);
    if (always) await invoke('settings:set', { pomodoroFloat: float ? 'float' : 'background' });
    close();
  };
  return (
    <div className="no-drag rise border-t border-line px-4 py-3">
      <div className="text-[13px] font-semibold">Keep the timer hovering on screen?</div>
      <div className="mt-0.5 text-[12.5px] text-ink-muted">A tiny clock in the top-left corner, over every app. Or it runs in the background and I’ll chime at each switch.</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className="rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-paper" onClick={() => void choose(true, false)}>Hover top-left</button>
        <button className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] text-ink hover:bg-ink/[0.04]" onClick={() => void choose(false, false)}>Background</button>
      </div>
      <div className="mt-2 flex gap-3 text-[11.5px] text-ink-faint">
        <button className="hover:text-ink" onClick={() => void choose(true, true)}>Always hover</button>
        <button className="hover:text-ink" onClick={() => void choose(false, true)}>Always background</button>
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
    <div className="no-drag rise border-t border-line px-4 py-3">
      <div className="text-[13px] font-semibold">Save this link</div>
      <div className="truncate text-[12px] text-ink-faint">{host}</div>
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
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Call it… (e.g. TED Talk link)" className="flex-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-[13.5px] focus:outline-none" />
        <button className="rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-paper">Save</button>
      </form>
    </div>
  );
}
