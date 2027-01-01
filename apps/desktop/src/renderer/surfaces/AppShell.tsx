// Classmate's home base: everything the hub creates lives here (notes and briefings, tasks, saved links, logins,
// Auto runs, the inbox) plus Settings. First launch plays the intro film once, then a short setup that remembers
// where you were, so macOS's "Quit & Reopen" after granting a permission brings you straight back to that step.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight, AudioLines, Bell, Bot, Brain, Mail, Pencil, CalendarDays, Camera, Check, ChevronRight, CircleAlert, Copy, Download, ExternalLink, Inbox as InboxIcon, KeyRound,
  Eye, EyeOff, GraduationCap, Link2, ListChecks, Lock, Mic, Monitor, Keyboard, MousePointer2, NotebookPen, Pin, Play, Plus, RefreshCw, RotateCw, Pause, Search, Settings as Cog, ShieldCheck, Sparkles, Square, Timer, Trash2, Volume2, X,
} from 'lucide-react';
import { mmss, phaseAt } from '../../../../mobile/src/lib/plan/pomodoro.ts';
import { quizScore } from '../../shared/quiz.ts';
import { ClassmateMarkSeal } from '../brand/components/StepSettlementStage.tsx';
import { formatWhen, parseWhen } from '../../../../mobile/src/lib/plan/when.ts';
import { LaunchSequenceOverlay } from '../brand/components/LaunchSequenceOverlay.tsx';
import { soundscape } from '../brand/animation/soundscape.ts';
import { FISH_KEYS_URL, FISH_VOICES_URL } from '../../../../mobile/src/lib/voice/fish.ts';
import type { InboxItem, Note, Run, State, Task } from '../../shared/types.ts';
import { NOTE_LENGTHS } from '../../shared/importance.ts';
import { shortcutLabel } from '../../shared/accelerator.ts';
import { ClassmateVoiceAsk, ClassmateVoicePage, ClassmateVoiceSettings, ShortcutSettings } from './ClassmateVoice.tsx';
import { shortcutHowTo } from '../../shared/accelerator.ts';
import { localDay } from '../../shared/account.ts';
import { errorText, invoke, on, useAppState, useDistribution, useNoHands } from '../lib/api.ts';
import { PICKABLE, presetsIn, preview } from '../lib/sound.ts';
import { configureVoice, currentSystemVoice, hush, listVoices, say } from '../lib/speech.ts';
import { IntroFilm } from '../components/IntroFilm.tsx';
import { FeatureFilm } from '../components/FeatureFilm.tsx';
import { memoryGroup, type MemoryGroup } from '../../shared/learn.ts';
import { GEMINI_DEFAULTS, GEMINI_JOBS } from '../../shared/geminiModels.ts';
import { Markdown } from '../components/Markdown.tsx';
import { Visual } from '../components/Visual.tsx';
import { groupTasks } from './TasksPanel.tsx';
import { Badge, Empty, Kbd, Label, PageHeader, Panel, Row, Section, Tip, Toggle, accent, ghost, iconBtn, input, primary } from '../components/ui.tsx';
import { extractRich, segments } from '../../../../mobile/src/lib/ai/rich.ts';
import { CLASSMATE_VOICE_PAUSED } from '../../shared/features.ts';
import { autoSetupMissing, passwordInSheet, SHEET_MAX, SHEET_MIN } from '../../shared/autoSetup.ts';

type Tab = 'home' | 'notes' | 'tasks' | 'voice' | 'memory' | 'auto' | 'links' | 'logins' | 'inbox' | 'settings' | 'pomodoro';
const NAV: { group: string; items: { id: Tab; label: string; icon: React.ReactNode; tip: string }[] }[] = [
  {
    group: '',
    items: [
      { id: 'home', label: 'Home', icon: <Sparkles size={15} />, tip: 'Today at a glance: what’s next, your calendar and recent notes' },
      { id: 'inbox', label: 'Notifications', icon: <Bell size={15} />, tip: 'What Classmate finished, and anything it needs from you' },
    ],
  },
  {
    group: 'Study',
    items: [
      { id: 'notes', label: 'Notes', icon: <NotebookPen size={15} />, tip: 'Briefings, camera snaps, sketches and saved diagrams' },
      { id: 'tasks', label: 'Tasks', icon: <ListChecks size={15} />, tip: 'Your to-dos. Give one a time and Classmate reminds you' },
      { id: 'memory', label: 'Memory', icon: <Brain size={15} />, tip: 'What Classmate knows about you. Edit or forget anything' },
      ...(CLASSMATE_VOICE_PAUSED ? [] : [{ id: 'voice' as Tab, label: 'Classmate Voice', icon: <AudioLines size={15} />, tip: 'Talk instead of type in any app, and copy what you said' }]),
    ],
  },
  {
    group: 'Automation',
    items: [
      { id: 'auto', label: 'Auto mode', icon: <Bot size={15} />, tip: 'Hand Classmate a job on your computer and walk away' },
      { id: 'links', label: 'Links', icon: <Link2 size={15} />, tip: 'Pages you saved. Say “open <name>” to jump back' },
      { id: 'logins', label: 'Logins', icon: <KeyRound size={15} />, tip: 'School logins Auto mode can fill in, encrypted on this computer' },
    ],
  },
];

const setSettings = (p: Partial<State['settings']>) => invoke('settings:set', p);
type Sec = (typeof SECTIONS)[number][0];
type Go = (t: Tab, sec?: Sec) => void;
const TABS: Tab[] = ['home', 'notes', 'tasks', 'voice', 'memory', 'auto', 'links', 'logins', 'inbox', 'settings', 'pomodoro'];
/** "Due Mon" for day-only tasks ("essay MON"), "Fri 3:00 PM" otherwise. */
const dueLabel = (t: Pick<Task, 'at' | 'dayOnly'>, now: Date) => {
  if (!t.at) return '';
  if (!t.dayOnly) return formatWhen(t.at, now);
  const day = formatWhen(t.at, now).split(' ')[0];
  return `Due ${/^(Today|Tomorrow|Yesterday)$/.test(day) ? day.toLowerCase() : day}`;
};
const overdue = (t: Pick<Task, 'at' | 'dayOnly'>) => !!t.at && (t.dayOnly ? new Date(t.at).setHours(23, 59, 59, 999) < Date.now() : t.at < Date.now());

export function AppShell() {
  const state = useAppState();
  const [tab, setTab] = useState<Tab>('home');
  const [sec, setSec] = useState<Sec>('general');
  const [noteId, setNoteId] = useState<string | null>(null);
  const [platform, setPlatform] = useState('darwin');
  const accountOn = useAccountConfig()?.configured;
  // The launch film plays every time the window opens (skippable, and off in Settings → General).
  const [launching, setLaunching] = useState(true);
  const [introFailed, setIntroFailed] = useState(false);
  const endLaunch = useCallback(() => setLaunching(false), []);
  useEffect(() => void (document.body.className = 'solid'), []);
  useEffect(() => void invoke<string>('platform').then(setPlatform), []);
  const go = useCallback<Go>((t, s) => {
    setTab(t);
    if (s) setSec(s);
  }, []);
  // "settings:voice" etc. deep-links from the pill (e.g. "voice isn't set up" → straight to the voice page).
  useEffect(() => on('app:tab', (raw: string) => {
    const [t, s] = String(raw).split(':') as [Tab, Sec | undefined];
    if (!TABS.includes(t)) return;
    // "notes:<id>": open that note (Auto's "paste your links here" note).
    if (t === 'notes' && s) return (setNoteId(s), go('notes'));
    go(t, s && SECTIONS.some(([id]) => id === s) ? s : undefined);
  }), [go]);
  useEffect(() => {
    if (state) configureVoice(state.settings);
  }, [state]);
  const noHands = useNoHands();
  const quiet = !!state && (!state.settings.sounds || state.settings.soundVolume === 0);
  useEffect(() => soundscape.setEnabled(!quiet), [quiet]);
  // A new briefing opens straight to it.
  const newestBriefing = state?.notes.find((n) => n.source === 'briefing')?.id;
  useEffect(() => {
    if (tab === 'notes' && newestBriefing && !noteId) setNoteId(newestBriefing);
  }, [tab, newestBriefing, noteId]);

  // The Pomodoro tab is temporary: it's there while a timer runs and closes itself when the timer ends.
  const pomoLive = !!state?.pomodoro && phaseAt(state.pomodoro, Date.now()).phase !== 'done';
  useEffect(() => {
    if (tab === 'pomodoro' && !pomoLive) setTab('home');
  }, [tab, pomoLive]);

  if (!state) return null;
  const s = state.settings;
  const mac = platform === 'darwin';
  const guest = !!accountOn && !state.account;
  // Shown once, before setup. If it couldn't play, it isn't marked seen: setup offers it again.
  if (!s.introSeen && !introFailed) return <IntroFilm onDone={(watched) => (setLaunching(false), watched ? void setSettings({ introSeen: true }) : setIntroFailed(true))} />;
  if (launching && s.launchAnimation !== false) return <LaunchSequenceOverlay darkMode={false} onEnterApp={endLaunch} />;
  if (!s.onboarded) return <Onboarding state={state} platform={platform} />;

  const unread = state.inbox.filter((i) => !i.read).length;
  const running = state.runs.some((r) => r.status === 'running' || r.status === 'waiting' || r.status === 'paused');
  const shortcut = mac ? '⌥ ⇧ Space' : 'Alt + Shift + Space';
  const openNote = (id: string) => (setNoteId(id), setTab('notes'));
  // Mac App Store copy: no Auto mode (shared/distribution.ts pointerKeyboard), so no Auto tab and no Logins (they only
  // exist for Auto to fill in). The one line about it is in Settings → Permissions → "Not in the App Store version".
  const nav = noHands ? NAV.map((g) => (g.group === 'Automation' ? { group: 'Saved', items: g.items.filter((t) => t.id === 'links') } : g)) : NAV;

  return (
    <div className="flex h-full bg-page text-ink">
      <nav className={`drag flex w-[224px] shrink-0 flex-col border-r border-line bg-card/60 px-3 pb-3 ${mac ? 'pt-12' : 'pt-4'}`}>
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <ClassmateMarkSeal progress={1} size={22} />
          <span className="font-display text-[20px] tracking-[-0.02em]">Classmate</span>
        </div>
        <div className="no-drag space-y-4">
          {pomoLive && (
            <button onClick={() => setTab('pomodoro')} className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-[7px] text-[13px] transition-colors ${tab === 'pomodoro' ? 'bg-ink/[0.065] font-medium text-ink' : 'text-ink-muted hover:bg-ink/[0.04] hover:text-ink'}`}>
              <Timer size={15} className="text-ember" />
              <span className="flex-1 text-left">Pomodoro</span>
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ember" />
            </button>
          )}
          {nav.map((g) => (
            <div key={g.group || 'top'}>
              {g.group && <div className="mb-1 px-2.5 text-[11.5px] font-medium text-ink-faint">{g.group}</div>}
              <div className="space-y-px">
                {g.items.map((t) => (
                  <Tip key={t.id} label={t.tip} side="right" className="w-full">
                    <button onClick={() => setTab(t.id)} className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-[7px] text-[13px] transition-colors ${tab === t.id ? 'bg-ink/[0.065] font-medium text-ink' : 'text-ink-muted hover:bg-ink/[0.04] hover:text-ink'}`}>
                      <span className={tab === t.id ? 'text-ember' : ''}>{t.icon}</span>
                      <span className="flex-1 truncate text-left">{t.label}</span>
                      {guest && LOCKED.includes(t.id) && <Lock size={11} className="text-ink-faint" />}
                      {!guest && t.id === 'inbox' && unread > 0 && <span className="min-w-[18px] rounded-full bg-ember px-1.5 text-center text-[10.5px] font-semibold leading-[18px] text-white">{unread}</span>}
                      {t.id === 'auto' && running && <span className="h-1.5 w-1.5 rounded-full bg-ember" />}
                      {t.id === 'auto' && !guest && !running && !noHands && !s.autoIntroSeen && tab !== 'auto' && <span className="rounded-full bg-ember-soft px-1.5 text-[10.5px] font-semibold leading-[17px] text-ember">New</span>}
                      {t.id === 'voice' && !guest && !s.voiceIntroSeen && tab !== 'voice' && <span className="rounded-full bg-ember-soft px-1.5 text-[10.5px] font-semibold leading-[17px] text-ember">New</span>}
                    </button>
                  </Tip>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="flex-1" />
        <div className="no-drag space-y-1.5">
          <UpdateChip />
          <StatusLine state={state} />
          <Tip label="Open the Classmate bar from any app" keys={shortcut} side="right" className="w-full">
            <button onClick={() => void invoke('presence:focus', { focus: true })} className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-[7px] text-left text-[13px] text-ink-muted transition hover:bg-ink/[0.04] hover:text-ink">
              <Mic size={15} className="shrink-0 text-ember" />
              <span className="flex-1 whitespace-nowrap">Hey Classmate</span>
              <span className="whitespace-nowrap text-[10.5px] text-ink-faint">{mac ? shortcut : 'Alt+Shift+Space'}</span>
            </button>
          </Tip>
          <button onClick={() => setTab('settings')} className={`flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-[7px] text-[13px] transition-colors ${tab === 'settings' ? 'bg-ink/[0.065] font-medium text-ink' : 'text-ink-muted hover:bg-ink/[0.04] hover:text-ink'}`}>
            <Cog size={15} className={tab === 'settings' ? 'text-ember' : ''} /> Settings
          </button>
        </div>
      </nav>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className={`drag sticky top-0 z-10 h-8 ${mac ? '' : 'hidden'}`} />
        <div className="mx-auto max-w-[880px] px-10 pb-12 pt-4">
          {guest && (tab === 'notes' || tab === 'tasks') && <GuestBar go={go} />}
          {guest && LOCKED.includes(tab) ? <GuestWall tab={tab} go={go} /> : <>
          {tab === 'home' && <Home state={state} go={go} openNote={openNote} mac={mac} />}
          {tab === 'notes' && <Notes state={state} noteId={noteId} setNoteId={setNoteId} />}
          {tab === 'tasks' && <Tasks state={state} />}
          {tab === 'voice' && <ClassmateVoicePage state={state} mac={mac} openSettings={() => go('settings', 'cvoice')} />}
          {tab === 'auto' && (noHands ? <NoAuto /> : <Auto state={state} openNote={openNote} mac={mac} />)}
          {tab === 'memory' && <MemoryPage state={state} go={go} />}
          {tab === 'links' && <Links state={state} />}
          {tab === 'logins' && !noHands && <Logins state={state} />}
          {tab === 'inbox' && <Inbox state={state} openNote={openNote} go={setTab} />}
          {tab === 'settings' && <Settings state={state} platform={platform} sec={sec} setSec={setSec} />}
          {tab === 'pomodoro' && <PomodoroPage state={state} close={() => setTab('home')} />}
          </>}
        </div>
      </main>
    </div>
  );
}

/** Sidebar footer: the update button. Always shows the version; turns into "Update" the moment one is downloaded. */
function UpdateChip() {
  const u = useUpdate();
  const [justChecked, setJustChecked] = useState(false);
  if (!u) return null;
  if (u.status === 'ready') {
    return (
      <Tip label={<>Restarts Classmate with the new version. Takes a few seconds.{u.notes ? <><br />What’s new: {u.notes}</> : null}</>} side="right" className="w-full">
        <button onClick={() => void invoke('update:install')} className="flex w-full items-center gap-2.5 rounded-[10px] bg-ember px-3 py-2.5 text-left text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition hover:brightness-105">
          <Download size={14} />
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-semibold">Update to {u.available}</div>
            <div className="text-[11px] text-white/80">Restart now · or it installs when you quit</div>
          </div>
        </button>
      </Tip>
    );
  }
  const busy = u.status === 'checking' || u.status === 'downloading';
  const text =
    u.status === 'downloading' ? `Downloading ${u.available}… ${Math.round((u.progress ?? 0) * 100)}%`
    : u.status === 'checking' ? 'Checking for updates…'
    : u.status === 'error' ? 'Couldn’t check for updates'
    : justChecked && u.status === 'current' ? 'Up to date'
    : `Classmate ${u.current}`;
  const tip =
    u.status === 'unsupported' ? (u.message ?? 'Updates aren’t available here.')
    : u.status === 'error' ? `${u.message ?? 'Network problem'}. Click to try again.`
    : 'Checks for updates automatically every 30 minutes and when you come back. Click to check now.';
  return (
    <Tip label={tip} side="right" className="w-full">
      <button
        disabled={busy || u.status === 'unsupported'}
        onClick={() => void invoke('update:check').then(() => (setJustChecked(true), setTimeout(() => setJustChecked(false), 4000)))}
        className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1 text-left text-[11.5px] text-ink-faint transition hover:text-ink disabled:hover:text-ink-faint"
      >
        {u.status === 'downloading' ? <Download size={11} className="text-ember" /> : <RotateCw size={11} className={u.status === 'checking' ? 'animate-spin' : ''} />}
        <span className={u.status === 'error' ? 'text-danger' : ''}>{text}</span>
      </button>
    </Tip>
  );
}

/** Sidebar footer: is Classmate listening, and with which voice. Hover explains; click fixes. */
function StatusLine({ state }: { state: State }) {
  const s = state.settings;
  const [fish, setFish] = useState(false);
  useEffect(() => void invoke<boolean>('secret:has', 'fish').then(setFish), [s.voice]);
  const fishOn = s.voice === 'fish' && fish;
  return (
    <div className="space-y-1 px-2.5 pb-1 text-[11.5px] text-ink-muted">
      <TimerLine state={state} />
      <Tip label={s.wakeWord ? 'Listening for “Hey Classmate” on this computer. Your voice stays here.' : 'Turn on “Hey Classmate” in Settings → Voice'} side="right">
        <span className="flex items-center gap-2"><span className={`h-1.5 w-1.5 rounded-full ${s.wakeWord ? 'bg-success' : 'bg-ink-faint/50'}`} />{s.wakeWord ? 'Listening for “Hey Classmate”' : 'Wake word off'}</span>
      </Tip>
      <Tip label={fishOn ? 'Speaking with Fish Audio’s natural voice' : 'Using this computer’s voice. Add a free Fish Audio key in Settings → Voice for a much more natural one.'} side="right">
        <span className="flex items-center gap-2"><AudioLines size={11} className={fishOn ? 'text-ember' : ''} />{fishOn ? 'Fish Audio voice' : 'Computer voice'}</span>
      </Tip>
    </div>
  );
}

/** The temporary Pomodoro tab: one big clock for the running timer or study session, with pause and end. */
function PomodoroPage({ state, close }: { state: State; close: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, []);
  const p = state.pomodoro;
  if (!p) return null;
  const ph = phaseAt(p, now);
  if (ph.phase === 'done') return null;
  const work = ph.phase === 'work';
  const len = (work ? p.work : p.rest) * 60_000;
  const left = Math.max(0, Math.min(1, ph.remainingMs / len));
  const paused = !!p.pausedAt;
  const R = 118;
  const C = 2 * Math.PI * R;
  const single = p.rounds === 1;
  return (
    <div className="flex min-h-[calc(100vh-120px)] flex-col items-center justify-center pb-10">
      <div className="mb-1 text-[12.5px] font-medium text-ink-faint">{single ? 'Timer' : `Round ${ph.round} of ${p.rounds}`}</div>
      <h1 className="font-display mb-8 text-[30px] tracking-[-0.01em]">{work ? p.label ?? (single ? 'Timer' : 'Focus') : 'Break'}</h1>
      <div className="relative grid place-items-center">
        <svg width={280} height={280} viewBox="0 0 280 280" className="-rotate-90" aria-hidden="true">
          <circle cx={140} cy={140} r={R} fill="none" stroke="currentColor" strokeWidth={8} className="text-ink/[0.07]" />
          <circle cx={140} cy={140} r={R} fill="none" stroke="currentColor" strokeWidth={8} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - left)} className={`${work ? 'text-ember' : 'text-success'} transition-[stroke-dashoffset] duration-300`} />
        </svg>
        <div className="absolute text-center">
          <div className={`text-[54px] font-semibold tabular-nums tracking-[-0.02em] ${paused ? 'text-ink-faint' : 'text-ink'}`} role="timer" aria-live="off">{mmss(ph.remainingMs)}</div>
          <div className="text-[12.5px] text-ink-muted">{paused ? 'Paused' : work ? 'Stay on it' : 'Stand up, water, no phone'}</div>
        </div>
      </div>
      <div className="mt-9 flex items-center gap-2">
        <button className={primary} onClick={() => void invoke('pomodoro:pause', !paused)}>{paused ? <><Play size={13} />Resume</> : <><Pause size={13} />Pause</>}</button>
        <button className={ghost} onClick={() => void invoke('pomodoro:float', !p.float)}>{p.float ? <><EyeOff size={13} />Hide the corner clock</> : <><Eye size={13} />Clock over every app</>}</button>
        <button className={ghost} onClick={() => void invoke('pomodoro:stop')}><Square size={11} />End</button>
      </div>
      <button onClick={close} className="mt-5 flex items-center gap-1 text-[12px] text-ink-faint hover:text-ink"><X size={12} />Back to Home (the timer keeps running)</button>
    </div>
  );
}

/** A running timer or Pomodoro, live, always in the sidebar (it also counts down in the menu bar). */
function TimerLine({ state }: { state: State }) {
  const [now, setNow] = useState(Date.now());
  const p = state.pomodoro;
  useEffect(() => {
    if (!p) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [p]);
  if (!p) return null;
  const ph = phaseAt(p, now);
  if (ph.phase === 'done') return null;
  return (
    <div className="mb-1.5 flex items-center gap-2 rounded-[10px] border border-line bg-surface px-2.5 py-1.5 text-[12px] text-ink">
      <Timer size={12} className={ph.phase === 'work' ? 'text-ember' : 'text-success'} />
      <span className="flex-1 truncate">{ph.phase === 'work' ? p.label ?? 'Focus' : 'Break'} <b className="font-semibold tabular-nums">{mmss(ph.remainingMs)}</b></span>
      <Tip label={p.float ? 'Hide the clock on screen (keeps running)' : 'Show a tiny clock top-left, over every app'} side="right"><button aria-label="Show or hide the clock on screen" onClick={() => void invoke('pomodoro:float', !p.float)} className="text-ink-faint hover:text-ink">{p.float ? <EyeOff size={12} /> : <Eye size={12} />}</button></Tip>
      <Tip label="End the timer" side="right"><button aria-label="End the timer" onClick={() => void invoke('pomodoro:stop')} className="text-ink-faint hover:text-danger"><Square size={11} /></button></Tip>
    </div>
  );
}

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
};

type CalEvent = { id: string; title: string; start: number; end: number; allDay: boolean; link?: string };
function useCalendar(state: State) {
  const [events, setEvents] = useState<CalEvent[]>([]);
  const connected = !!state.settings.calendarAccount;
  useEffect(() => {
    if (!connected) return setEvents([]);
    void invoke<CalEvent[]>('calendar:events', { days: 7 }).then(setEvents).catch(() => {});
  }, [connected]);
  return { connected, events };
}

// ---------- Home ----------
type Missing = ('control' | 'microphone' | 'camera' | 'accessibility' | 'screen')[];
/** Which permissions are still off, refreshed while the window is open (they're flipped in System Settings). */
function useMissing() {
  const [m, setM] = useState<Missing>([]);
  const refresh = useCallback(() => void invoke<Missing>('permissions:missing').then(setM).catch(() => {}), []);
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 3000);
    window.addEventListener('focus', refresh);
    return () => (window.clearInterval(t), window.removeEventListener('focus', refresh));
  }, [refresh]);
  return { missing: m, refresh };
}

function PermissionBanner({ go }: { go: Go }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const { missing, refresh } = useMissing();
  const [busy, setBusy] = useState(false);
  if (missing.length === 0) return null;
  const names = missing.map((k) => (k === 'control' ? 'mouse and keyboard control' : PERM_TEXT[k].label.toLowerCase()));
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  const settingsOnes = missing.filter((k): k is 'screen' | 'accessibility' => k === 'screen' || k === 'accessibility');
  return (
    <div className="mb-5 flex items-center gap-4 rounded-2xl border border-line bg-surface px-5 py-4 shadow-[0_1px_2px_rgba(16,18,20,0.04)]">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-ember-soft text-ember"><ShieldCheck size={17} /></div>
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-semibold">Classmate needs {missing.length === 1 ? 'one permission' : `${missing.length} permissions`} to help fully</div>
        <div className="mt-0.5 text-[12.5px] leading-relaxed text-ink-muted">Turn on {list}. {noHands ? 'They’re only used when you ask.' : 'They’re only used when you ask, or while Auto mode runs.'} What you say, type and see stays between this computer and the AI you picked. Nothing is sold.</div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <div className="flex gap-2">
          <button className={ghost} onClick={() => go('settings', 'permissions')}>Details</button>
          <button className={accent} disabled={busy} onClick={async () => { setBusy(true); try { await invoke('permissions:requestAll'); } finally { setBusy(false); refresh(); } }}>{busy ? 'Asking…' : 'Turn on all'}</button>
        </div>
        {settingsOnes.length > 0 && <SwitchedOnFix kinds={settingsOnes} />}
      </div>
    </div>
  );
}

/**
 * "It's on in System Settings but Classmate still asks." Two real causes, in order: macOS applies Screen Recording
 * only after the app restarts, and a switch flipped for an older build stays tied to that build's signature
 * (permissions.ts resetPermission). First offer the restart; if it's still off right after one, offer the reset.
 */
function SwitchedOnFix({ kinds }: { kinds: ('screen' | 'accessibility')[] }) {
  const KEY = 'classmate:permRestartAt';
  const restarted = Date.now() - Number(localStorage.getItem(KEY) ?? 0) < 15 * 60_000;
  const [msg, setMsg] = useState('');
  const restart = () => {
    localStorage.setItem(KEY, String(Date.now()));
    void invoke('app:relaunch');
  };
  const fix = async () => {
    localStorage.removeItem(KEY);
    let ok = true;
    for (const k of kinds) ok = (await invoke<boolean>('permissions:reset', k).catch(() => false)) && ok;
    setMsg(ok ? 'Cleared. Switch Classmate on again in System Settings, then restart.' : 'Couldn’t clear it here. In System Settings, select Classmate, press “−”, then turn it on again.');
  };
  if (msg) return <div className="max-w-[260px] text-right text-[11.5px] leading-snug text-ink-muted">{msg}</div>;
  return restarted ? (
    <button className="text-[12px] text-ember hover:underline" onClick={() => void fix()}>Still off after restarting? Fix it</button>
  ) : (
    <button className="text-[12px] text-ink-muted hover:text-ink" onClick={restart}>Already switched on? Restart Classmate</button>
  );
}

/** One line to capture anything: "essay MON" becomes a task due Monday, "note: …" (or the Note switch) a note. */
function QuickCapture({ openNote }: { openNote: (id: string) => void }) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<'task' | 'note'>('task');
  const [msg, setMsg] = useState('');
  const asNote = kind === 'note' || /^\s*note\s*[:\-]/i.test(text);
  const preview = !asNote && text.trim() ? parseWhen(text, new Date()) : null;
  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    if (asNote) {
      const body = t.replace(/^\s*note\s*[:\-]\s*/i, '');
      const title = body.split(/[.!?\n]/)[0].slice(0, 60).trim() || 'Note';
      const id = await invoke<string>('notes:add', { title, body, source: 'you' });
      setMsg('Saved to Notes.');
      setText('');
      if (kind === 'note') openNote(id);
    } else {
      setMsg((await invoke<{ say: string }>('tasks:add', t)).say);
      setText('');
    }
    window.setTimeout(() => setMsg(''), 4000);
  };
  return (
    <div className="mb-6">
      <form className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-2 pl-4 shadow-[0_1px_0_rgba(16,18,20,0.03),0_8px_24px_-16px_rgba(16,18,20,0.18)] transition focus-within:border-ember/50" onSubmit={(e) => (e.preventDefault(), void submit())}>
        {asNote ? <NotebookPen size={15} className="shrink-0 text-ink-faint" /> : <ListChecks size={15} className="shrink-0 text-ink-faint" />}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === 'task' ? 'Add a task: “bio essay MON”, “read ch 4 fri 7pm”' : 'Write a quick note'} className="min-w-0 flex-1 bg-transparent py-2 text-[15px] placeholder:text-ink-faint focus:outline-none" aria-label="Quick capture" />
        {preview?.at && <span className="shrink-0 rounded-full bg-ember-soft px-2.5 py-1 text-[11.5px] font-medium text-ember"><Bell size={10} className="-mt-px mr-1 inline" />{dueLabel(preview, new Date())}</span>}
        <div className="flex shrink-0 rounded-[10px] bg-paper p-0.5 text-[12px]">
          {(['task', 'note'] as const).map((k) => <button type="button" key={k} onClick={() => setKind(k)} className={`rounded-[8px] px-2.5 py-1 capitalize transition ${kind === k ? 'bg-surface font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-ink-muted hover:text-ink'}`}>{k}</button>)}
        </div>
        <button className={primary} disabled={!text.trim()}><Plus size={14} />Add</button>
      </form>
      <div className="mt-2 h-4 px-4 text-[12px] text-ink-faint">{msg || (kind === 'task' && !text ? 'Put a day or time anywhere (MON, tmrw, fri 3pm, in 20 min) and Classmate reminds you.' : '')}</div>
    </div>
  );
}

/** "Auto mode finished. Add the main takeaways to your notes?" Answered here, in Notifications, or in the pill. */
function NotesAsk({ item, openNote }: { item: InboxItem; openNote: (id: string) => void }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const answer = async (importance: number | null) => {
    setErr('');
    setBusy(importance ?? 0);
    try {
      const noteId = await invoke<string | null>('inbox:answer', { itemId: item.id, yes: importance !== null, importance: importance ?? undefined });
      if (noteId) openNote(noteId);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="mt-2">
      <div className="text-[13px] text-ink">Add the main takeaways to your notes? You’ll keep what it learned without redoing the work.</div>
      <div className="mt-2 flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
        {NOTE_LENGTHS.map((l, i) => (
          <Tip key={l.label} label={l.hint}>
            <button className={i === 0 ? accent : ghost} disabled={busy !== null} onClick={() => void answer(l.importance)}>{busy === l.importance ? 'Writing…' : l.label}</button>
          </Tip>
        ))}
        <button className={ghost} disabled={busy !== null} onClick={() => void answer(null)}>No thanks</button>
      </div>
      {err && <div className="mt-1.5 text-[12px] text-ember">{err}</div>}
    </div>
  );
}

/** What Classmate is waiting on the student for, shown at the top of Home until answered (newest 3). */
function Asks({ state, openNote, go }: { state: State; openNote: (id: string) => void; go: Go }) {
  const asks = state.inbox.filter((i) => i.ask && !i.answered).slice(0, 3);
  if (!asks.length) return null;
  return (
    <div className="mb-5 space-y-2">
      {asks.map((i) => (
        <div key={i.id} className="rounded-2xl border border-ember/30 bg-surface px-5 py-4 shadow-[0_1px_2px_rgba(16,18,20,0.04)]">
          <div className="flex items-baseline gap-2">
            <span className="text-[13.5px] font-semibold">{i.title}</span>
            <span className="text-[11.5px] text-ink-faint">{ago(i.at)}</span>
            <button className="ml-auto text-[12px] text-ink-muted hover:text-ink" onClick={() => go('auto')}>See what it did</button>
          </div>
          <div className="mt-0.5 line-clamp-2 text-[12.5px] text-ink-muted">{i.body}</div>
          <NotesAsk item={i} openNote={openNote} />
        </div>
      ))}
    </div>
  );
}

function Home({ state, go, openNote, mac }: { state: State; go: Go; openNote: (id: string) => void; mac: boolean }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const hour = new Date().getHours();
  const hello = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const upcoming = state.tasks.filter((t) => !t.done).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)).slice(0, 6);
  const run = state.runs[0];
  const now = new Date();
  const cal = useCalendar(state);
  const [fish, setFish] = useState(true);
  useEffect(() => void invoke<boolean>('secret:has', 'fish').then(setFish), []);
  const s = state.settings;
  const setup = [
    !fish && { key: 'voice', sec: 'voice' as Sec, icon: <AudioLines size={14} />, title: 'Natural voice', body: 'Fish Audio is free and sounds human. Takes two minutes.', cta: 'Get your free key' },
    !s.wakeWord && { key: 'wake', sec: 'voice' as Sec, icon: <Mic size={14} />, title: '“Hey Classmate”', body: 'Talk to it from any app, hands-free.', cta: 'Turn on' },
    !cal.connected && { key: 'cal', sec: 'integrations' as Sec, icon: <CalendarDays size={14} />, title: 'Google Calendar', body: 'So it knows what’s due and can add study blocks.', cta: 'Connect' },
  ].filter(Boolean) as { key: string; sec: Sec; icon: React.ReactNode; title: string; body: string; cta: string }[];
  const dateLine = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  const link = 'text-[12px] text-ink-muted transition hover:text-ink';
  const quizzes = state.quizzes.filter((q) => q.status === 'ready').slice(0, 4);
  // Granola-style: one calm column, plain rows split by hairlines, no card grid. Empty sections say what to do.
  return (
    <div className="mx-auto max-w-[680px]">
      <div className="text-[12.5px] text-ink-faint">{dateLine}</div>
      <h1 className="mt-1 font-display text-[34px] leading-tight tracking-[-0.015em]">{hello}{s.name ? `, ${s.name}` : ''}.</h1>
      <p className="mb-6 mt-1.5 text-[13.5px] text-ink-muted">{s.wakeWord ? <>Say “Hey Classmate” from any app, or press <Kbd>{shortcutLabel(s.summonShortcut, mac)}</Kbd>.</> : <>Press <Kbd>{shortcutLabel(s.summonShortcut, mac)}</Kbd> from any app. Turn on “Hey Classmate” below to talk to it hands-free.</>}{s.classmateVoice === 'on' && !CLASSMATE_VOICE_PAUSED && <> Dictate anywhere: {shortcutHowTo(s.voiceShortcut, mac).replace(/^\w/, (c) => c.toLowerCase())}.</>}</p>
      <UpdateBanner />
      {s.classmateVoice === 'unasked' && !CLASSMATE_VOICE_PAUSED && <ClassmateVoiceAsk seen={s.voiceIntroSeen} />}
      {s.classmateVoice === 'off' && !CLASSMATE_VOICE_PAUSED && (
        <button onClick={() => go('voice')} className="mb-6 flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left transition hover:border-ember/40">
          <AudioLines size={16} className="shrink-0 text-ember" />
          <span className="flex-1 text-[13px] text-ink-muted"><b className="font-medium text-ink">Typing it all by hand?</b> Classmate Voice types what you say in any app, about 3× faster. Free, and it stays on your computer.</span>
          <ChevronRight size={15} className="text-ink-faint" />
        </button>
      )}
      <PermissionBanner go={go} />
      <Asks state={state} openNote={openNote} go={go} />
      <QuickCapture openNote={openNote} />
      {setup.length > 0 && (
        <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-ink/[0.03] px-4 py-2.5 text-[12.5px]">
          <span className="text-ink-muted">Finish setting up</span>
          {setup.map((x) => (
            <button key={x.key} onClick={() => go('settings', x.sec)} className="flex items-center gap-1.5 font-medium text-ink transition hover:text-ember">
              <span className="text-ember">{x.icon}</span>
              {x.title}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-8">
        <Section title="Up next" action={<button className={link} onClick={() => go('tasks')}>All tasks</button>}>
          {upcoming.length === 0 ? <div className="py-3 text-[13px] text-ink-faint">Nothing due. Type one above, or say “add read chapter 5 to my tasks”.</div> : upcoming.map((t) => (
            <div key={t.id} className="group flex items-center gap-3 py-2.5 text-[14px]">
              <Tip label="Check it off"><button aria-label={`Check off ${t.title}`} onClick={() => void invoke('tasks:toggle', t.id)} className="h-[17px] w-[17px] rounded-full border-[1.5px] border-ink-faint/70 transition hover:border-ember hover:bg-ember-soft" /></Tip>
              <span className="flex-1 truncate">{t.title}</span>
              {t.at && <span className={`text-[12px] tabular-nums ${overdue(t) ? 'text-ember' : 'text-ink-faint'}`}>{dueLabel(t, now)}</span>}
            </div>
          ))}
        </Section>
        <Section title="This week" action={cal.connected ? <span className="text-[12px] text-ink-faint">{state.settings.calendarAccount}</span> : <button className="text-[12px] text-ember hover:underline" onClick={() => go('settings', 'integrations')}>Connect Google Calendar</button>}>
          {!cal.connected ? <div className="py-3 text-[13px] text-ink-faint">Your classes, tests and study blocks show up here once your calendar is connected.</div> : cal.events.length === 0 ? <div className="py-3 text-[13px] text-ink-faint">Nothing on your calendar this week.</div> : cal.events.slice(0, 6).map((e) => (
            <div key={e.id} className="flex items-center gap-3 py-2.5 text-[14px]">
              <span className="h-4 w-[3px] rounded-full bg-[#4C8DF6]" />
              <span className="flex-1 truncate">{e.title}</span>
              <span className="text-[12px] tabular-nums text-ink-faint">{e.allDay ? new Date(e.start).toLocaleDateString([], { weekday: 'short' }) : formatWhen(e.start, now)}</span>
            </div>
          ))}
        </Section>
        <Section title="Notes" action={<button className={link} onClick={() => go('notes')}>All notes</button>}>
          {state.notes.length === 0 ? <div className="py-3 text-[13px] text-ink-faint">{noHands ? 'Say “make a note…” and it lands here.' : 'Say “make a note…” and it lands here, along with the notes Classmate writes after Auto mode.'}</div> : state.notes.slice(0, 5).map((n) => (
            <button key={n.id} onClick={() => openNote(n.id)} className="flex w-full items-center gap-3 py-2.5 text-left text-[14px] transition hover:text-ember">
              <NotebookPen size={14} className={`shrink-0 ${n.source !== 'you' ? 'text-ember' : 'text-ink-faint'}`} />
              <span className="flex-1 truncate">{n.title}</span>
              <span className="text-[12px] text-ink-faint">{ago(n.updatedAt)}</span>
            </button>
          ))}
        </Section>
        {quizzes.length > 0 && (
          <Section title="Quizzes">
            {quizzes.map((q) => {
              const sc = quizScore(q);
              return (
                <button key={q.id} onClick={() => void invoke('quiz:open', q.id)} className="flex w-full items-center gap-3 py-2.5 text-left text-[14px] transition hover:text-ember">
                  <GraduationCap size={14} className="shrink-0 text-ember" />
                  <span className="flex-1 truncate">{q.title}</span>
                  <span className="text-[12px] tabular-nums text-ink-faint">{sc.answered === sc.total ? `${sc.right} of ${sc.total} right` : `${sc.answered} of ${sc.total} answered`}</span>
                </button>
              );
            })}
          </Section>
        )}
        {run && (
          <Section title="Auto mode" action={<button className={link} onClick={() => go('auto')}>All runs</button>}>
            <button onClick={() => go('auto')} className="flex w-full items-start gap-3 py-2.5 text-left">
              <StatusBadge status={run.status} />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-1 text-[14px]">{run.task}</span>
                {run.summary && <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-ink-muted">{run.summary}</span>}
              </span>
              <span className="text-[12px] text-ink-faint">{ago(run.startedAt)}</span>
            </button>
          </Section>
        )}
      </div>
      <div className="mt-10 text-[12px] text-ink-faint">To stop anything Classmate is doing on screen, press <Kbd>{mac ? '⌥ ⇧ Esc' : 'Ctrl + Alt + Esc'}</Kbd>, press Esc twice, or say “Hey Classmate, stop”.</div>
    </div>
  );
}

function StatusBadge({ status }: { status: Run['status'] }) {
  const map: Record<Run['status'], [string, 'neutral' | 'ember' | 'success' | 'warn']> = { running: ['Running', 'ember'], waiting: ['Needs you', 'warn'], paused: ['Paused', 'neutral'], done: ['Done', 'success'], stopped: ['Stopped', 'neutral'], error: ['Problem', 'warn'] };
  const [label, tone] = map[status];
  return <Badge tone={tone}>{label}</Badge>;
}

// ---------- Notes ----------
function Notes({ state, noteId, setNoteId }: { state: State; noteId: string | null; setNoteId: (id: string | null) => void }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const [q, setQ] = useState('');
  const list = state.notes
    .filter((n) => !q || `${n.title}\n${n.body}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt);
  const note = state.notes.find((n) => n.id === noteId) ?? null;
  return (
    <>
      <PageHeader
        title="Notes"
        sub={noHands ? 'Yours, plus the ones Classmate writes from camera snaps and when you say “make a note…”.' : 'Yours, plus the ones Classmate writes: after Auto mode, from camera snaps, and when you say “make a note…”.'}
        actions={<Tip label="Write a new note"><button className={primary} onClick={async () => setNoteId(await invoke<string>('notes:add', { title: 'New note', body: '' }))}><Plus size={14} />New note</button></Tip>}
      />
      <div className="grid grid-cols-[270px_1fr] gap-5">
        <div className="space-y-1.5">
          <div className="relative mb-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" className={`${input} pl-8`} />
          </div>
          {list.length === 0 && <div className="px-1 py-4 text-[13px] text-ink-faint">{q ? 'No matches.' : 'No notes yet.'}</div>}
          {list.map((n) => (
            <button key={n.id} onClick={() => setNoteId(n.id)} className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${n.id === noteId ? 'border-ember/40 bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.04)]' : 'border-transparent hover:bg-surface'}`}>
              <div className="flex items-center gap-1.5">
                {n.pinned && <Pin size={11} className="shrink-0 fill-ember text-ember" />}
                <span className="flex-1 truncate text-[13.5px] font-medium">{n.title}</span>
                {n.importance && <Badge tone="ember">{n.importance}/10</Badge>}
              </div>
              <div className="flex items-center gap-1 truncate text-[11.5px] text-ink-faint">{n.source !== 'you' && <Sparkles size={10} className="text-ember" />}{SOURCE_LABEL[n.source]}{ago(n.updatedAt)}</div>
            </button>
          ))}
        </div>
        {note ? <NoteEditor key={note.id} note={note} onDelete={() => setNoteId(null)} /> : <Empty icon={<NotebookPen size={18} />} title="Pick a note">Or say “Hey Classmate, save this diagram” when it draws one.</Empty>}
      </div>
    </>
  );
}

const SOURCE_LABEL: Record<Note['source'], string> = { you: '', briefing: 'By Classmate · briefing · ', classmate: 'By Classmate · ', sketch: 'Sketch · ', camera: 'Camera · ' };
function NoteEditor({ note, onDelete }: { note: Note; onDelete: () => void }) {
  const fresh = note.source === 'you' && !note.body && note.title === 'New note';
  const [title, setTitle] = useState(fresh ? '' : note.title);
  const [body, setBody] = useState(note.body);
  const [editing, setEditing] = useState(note.source === 'you' && !note.body);
  // A brand-new note left completely blank is thrown away when you move on, so “New note” never leaves litter.
  const blank = useRef(true);
  blank.current = fresh && !title.trim() && !body.trim();
  useEffect(() => () => void (blank.current && invoke('notes:remove', note.id)), [note.id]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      const t = title.trim() || (body.split('\n')[0].replace(/^#+\s*/, '').slice(0, 60).trim() || 'New note');
      if (t !== note.title || body !== note.body) void invoke('notes:update', { noteId: note.id, title: t, body });
    }, 400);
    return () => window.clearTimeout(t);
  }, [title, body, note]);
  return (
    <Panel className="min-h-[440px]">
      <div className="flex items-center gap-2">
        <input autoFocus={fresh} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" onKeyDown={(e) => e.key === 'Enter' && setEditing(true)} className="flex-1 bg-transparent text-[20px] font-semibold tracking-[-0.01em] placeholder:text-ink-faint/60 focus:outline-none" aria-label="Note title" />
        <Tip label={note.pinned ? 'Unpin' : 'Pin to the top'}><button aria-label={note.pinned ? 'Unpin note' : 'Pin note'} className={iconBtn} onClick={() => void invoke('notes:pin', { noteId: note.id, pinned: !note.pinned })}><Pin size={14} className={note.pinned ? 'fill-ember text-ember' : ''} /></button></Tip>
        <Tip label={editing ? 'Show the formatted note' : 'Edit the text (Markdown works)'}><button className={ghost} onClick={() => setEditing((x) => !x)}>{editing ? 'Done' : 'Edit'}</button></Tip>
        <Tip label="Delete this note"><button aria-label="Delete note" className={iconBtn} onClick={() => void invoke('notes:remove', note.id).then(onDelete)}><Trash2 size={14} /></button></Tip>
      </div>
      <div className="mb-5 mt-0.5 text-[12px] text-ink-faint">{SOURCE_LABEL[note.source]}{new Date(note.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}{note.importance ? ` · importance ${note.importance}/10` : ''}</div>
      {note.image && <img src={note.image} alt="" className="mb-4 max-h-[420px] w-full rounded-xl border border-line object-contain" />}
      {editing ? (
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={18} className={`${input} text-[14px] leading-relaxed`} placeholder="Write anything. Start a line with - for a list, # for a heading." />
      ) : body ? (
        <NoteBody text={body} />
      ) : (
        !note.image && <div className="text-[13px] text-ink-faint">Empty note.</div>
      )}
    </Panel>
  );
}

/** Notes can hold diagrams (from briefings or saved answers): draw them, and hide any other tags. */
function NoteBody({ text }: { text: string }) {
  const r = extractRich(text);
  return (
    <div className="selectable space-y-1">
      {segments(r.visible).map((s, i) => ('text' in s ? <Markdown key={i} text={s.text} className="text-[14px]" /> : r.visuals[s.visual] ? <Visual key={i} v={r.visuals[s.visual]} /> : null))}
    </div>
  );
}

// ---------- Tasks ----------
function Tasks({ state }: { state: State }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const calOn = !!state.settings.calendarAccount;
  const toCalendar = async () => {
    setBusy(true);
    try {
      setMsg(await invoke<string>('tasks:pushToday'));
    } catch (e) {
      setMsg(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const syncNow = async () => {
    setBusy(true);
    const r = await invoke<{ changed: number; error: string }>('tasks:sync').catch((e) => ({ changed: 0, error: errorText(e) }));
    setMsg(r.error ? `Couldn’t sync with Google Calendar: ${r.error}` : r.changed ? `Updated ${r.changed} task${r.changed === 1 ? '' : 's'} from Google Calendar.` : 'In sync with Google Calendar.');
    setBusy(false);
  };
  const days = Math.min(7, Math.max(1, state.settings.doneDays || 1));
  const now = new Date();
  const open = state.tasks.filter((t) => !t.done).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  // Done list: today by default, up to the last 7 days. Old tasks without doneAt fall back to createdAt.
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1)).getTime();
  const done = state.tasks.filter((t) => t.done && (t.doneAt ?? t.createdAt) >= since).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const preview = text.trim() ? parseWhen(text, now) : null;
  return (
    <>
      <PageHeader title="Tasks" sub="Type a day or time anywhere: “bio essay MON”, “read ch 4 fri 7pm”, “call mom in 20 min”. Classmate reminds you." actions={
        <div className="flex gap-2">
          {calOn && <Tip label="Put today’s tasks on Google Calendar. Ones with no time go on as all-day."><button type="button" disabled={busy} className={ghost} onClick={() => void toCalendar()}><CalendarDays size={14} className="text-[#4C8DF6]" />Add today to Calendar</button></Tip>}
          {calOn && state.settings.calendarTasks && <Tip label="Pull changes from Google Calendar now (it also checks every 2 minutes)"><button type="button" aria-label="Sync with Google Calendar" disabled={busy} className={iconBtn} onClick={() => void syncNow()}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /></button></Tip>}
          <Tip label="Your tasks down the left side of the screen, over any app" keys="⌥ ⇧ T"><button type="button" className={ghost} onClick={() => void invoke('window:open', 'tasks')}>Show in sidebar</button></Tip>
        </div>
      } />
      <form
        className="mb-2 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          const r = await invoke<{ say: string }>('tasks:add', text.trim());
          setMsg(r.say);
          setText('');
        }}
      >
        <div className="relative flex-1">
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Finish lab report THU 4pm" className={`${input} pr-36`} />
          {preview?.at && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-ember-soft px-2.5 py-0.5 text-[11.5px] font-medium text-ember"><Bell size={10} className="-mt-px mr-1 inline" />{dueLabel(preview, now)}</span>}
        </div>
        <button className={primary}><Plus size={14} />Add</button>
      </form>
      <div className="mb-4 h-4 text-[12.5px] text-ink-muted">{msg || (preview?.at ? `Will be saved as “${preview.title || text.trim()}”` : '')}</div>
      {open.length === 0 ? <Empty icon={<ListChecks size={18} />} title="All clear">Nothing open. Add one above or just say it.</Empty> : (
        <div className="space-y-7">
          {groupTasks(open, now).map((g) => (
            <Section key={g.key} title={<span className={g.tone === 'ember' ? 'text-ember' : ''}>{g.label}<span className="ml-2 font-normal text-ink-faint">{g.tasks.length}</span></span>}>
              {g.tasks.map((t) => (
              <div key={t.id} className="group flex items-center gap-3 py-2.5">
                <Tip label="Check it off"><button aria-label={`Check off ${t.title}`} onClick={() => void invoke('tasks:toggle', t.id)} className="h-[18px] w-[18px] rounded-full border-[1.5px] border-ink-faint/70 transition hover:border-ember hover:bg-ember-soft" /></Tip>
                <div className="flex-1">
                  <div className="text-[14px]">{t.title}</div>
                  {t.at && <div className={`flex items-center gap-1 text-[12px] ${overdue(t) ? 'text-ember' : 'text-ink-faint'}`}><Bell size={11} />{dueLabel(t, now)}{t.dayOnly && <span className="text-ink-faint"> · reminder at 8 AM</span>}{t.repeat && <span className="text-ink-faint"> · {t.repeat === 'daily' ? 'every day' : t.repeat === 'weekdays' ? 'school days' : 'every week'}</span>}{t.calendarEventId && <span className="ml-1 inline-flex items-center gap-0.5 text-[#4C8DF6]" title="On your Google Calendar. Check it off in either place."><CalendarDays size={11} />Calendar</span>}</div>}
                </div>
                {t.classroomLink ? (
                  <Tip label="Open it on Google Classroom"><button onClick={() => void invoke('open:external', t.classroomLink)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-[#1E8E3E] hover:bg-[#1E8E3E]/10"><GraduationCap size={12} />Classroom</button></Tip>
                ) : t.source !== 'you' && <Badge>{t.source === 'auto' ? 'from Auto' : 'from Classmate'}</Badge>}
                <Tip label="Delete"><button aria-label="Delete task" onClick={() => void invoke('tasks:remove', t.id)} className={`${iconBtn} opacity-0 group-hover:opacity-100`}><Trash2 size={14} /></button></Tip>
              </div>
              ))}
            </Section>
          ))}
        </div>
      )}
      {calOn && state.settings.calendarTasks && <div className="mt-2 text-[12px] text-ink-faint">Tasks with a day or time go on your Google Calendar. Checked off in Classmate, they get a ✓ there. Done in Calendar? Put ✓ at the start of the event’s name and it’s checked off here.</div>}
      <div className="mt-7">
        <div className="mb-2 flex items-center gap-2">
          <div className="flex-1 text-[13px] font-semibold text-ink">Done {days === 1 ? 'today' : `in the last ${days} days`}{done.length > 0 && <span className="ml-2 font-normal text-ink-faint">{done.length}</span>}</div>
          <select aria-label="How many days of done tasks to show" className="rounded-[8px] border border-line bg-surface px-2 py-1 text-[12px] text-ink-muted" value={days} onChange={(e) => void setSettings({ doneDays: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{d === 1 ? 'Today' : `Last ${d} days`}</option>)}
          </select>
        </div>
        {done.length === 0 ? <div className="py-1 text-[13px] text-ink-faint">Nothing checked off {days === 1 ? 'yet today' : 'in that time'}.</div> : done.map((t) => (
          <div key={t.id} className="flex items-center gap-3 py-1 text-[13.5px] text-ink-faint">
            <Tip label="Mark as not done"><button aria-label={`Uncheck ${t.title}`} onClick={() => void invoke('tasks:toggle', t.id)} className="grid h-[18px] w-[18px] place-items-center rounded-full bg-success text-white"><Check size={11} /></button></Tip>
            <span className="flex-1 line-through">{t.title}</span>
            {days > 1 && t.doneAt && <span className="text-[11.5px]">{new Date(t.doneAt).toLocaleDateString([], { weekday: 'short' })}</span>}
          </div>
        ))}
      </div>
    </>
  );
}

// ---------- Auto ----------
/** Mac App Store copy: Auto mode isn't there (shared/distribution.ts pointerKeyboard). One plain line, no film, no
 *  setup, nothing that looks like it might start. */
function NoAuto() {
  const why = useDistribution()?.capabilities.pointerKeyboard?.reason;
  return (
    <>
      <PageHeader title="Auto mode" />
      <p className="max-w-[560px] text-[14px] leading-relaxed text-ink-muted">{why ?? 'Auto mode isn’t in this version of Classmate.'}</p>
    </>
  );
}

function Auto({ state, openNote, mac }: { state: State; openNote: (id: string) => void; mac: boolean }) {
  const [task, setTask] = useState('');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(state.runs[0]?.id ?? null);
  const [editing, setEditing] = useState(false);
  const [replay, setReplay] = useState(false);
  const { missing, refresh } = useMissing();
  const gaps = autoSetupMissing(state.autoProfile, state.credentials.length);
  // The first visit to this tab (setup or not) plays the intro film once; after that it's one click away.
  const film = !state.settings.autoIntroSeen || replay ? <AutoIntroFilm firstTime={!state.settings.autoIntroSeen} onClose={() => setReplay(false)} /> : null;
  // Nothing runs until Auto has your sign-ins and your sheet (main checks this too, for jobs started from the pill).
  if (gaps.length || editing) return <>{film}<AutoSetup state={state} again={!gaps.length} onDone={() => setEditing(false)} /></>;
  // Auto can't take the mouse and keyboard without the student's OK (and, on a Mac, Accessibility + Screen Recording).
  const handsOff = missing.filter((k) => k === 'control' || k === 'accessibility' || k === 'screen');
  return (
    <>
      {film}
      <PageHeader title="Auto mode" sub="Hand Classmate a job and walk away. It moves the cursor, types, searches and opens pages like you would, stops before anything is submitted, sent, bought or deleted, and keeps going while you use the mouse until you say “Hey Classmate, stop”, press Stop or press Esc twice." actions={<>{!film && <button className={ghost} onClick={() => setReplay(true)}><Play size={13} />Watch the intro</button>}<button className={ghost} onClick={() => setEditing(true)}><NotebookPen size={13} />Your sheet and sign-ins</button></>} />
      <div className="mb-5 grid grid-cols-4 gap-2 text-[12px] text-ink-muted">
        {[
          [<MousePointer2 key="m" size={14} />, 'Moves your cursor', 'Clicks, scrolls and drags on your screen. Needs Accessibility permission on a Mac.'],
          [<Search key="s" size={14} />, 'Searches and opens links', 'Opens Google or YouTube searches and pages directly, and can save links for you.'],
          [<Camera key="c" size={14} />, 'Takes pictures', 'Asks you to hold up your paper and photographs it when it needs what’s on it.'],
          [<ShieldCheck key="sh" size={14} />, 'Asks before anything final', 'Never submits, sends, buys or deletes on its own.'],
        ].map(([icon, t, tip]) => (
          <Tip key={t as string} label={tip as string} className="w-full"><div className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5"><span className="text-ember">{icon}</span>{t}</div></Tip>
        ))}
      </div>
      {handsOff.length > 0 && <HandsGate missing={handsOff} refresh={refresh} />}
      <form
        className="mb-7 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          if (!task.trim()) return;
          // Still asks: main shows its own Allow / Don't allow, and refuses the run on a no.
          try {
            await invoke('agent:start', { mode: 'auto', task: task.trim() });
            setTask('');
          } catch (x) {
            setErr(errorText(x));
          }
        }}
      >
        <input value={task} onChange={(e) => setTask(e.target.value)} placeholder="e.g. Find the bio worksheet in Google Classroom, open it, and make me a study guide in Notes" className={input} />
        <Tip label={handsOff.length ? 'Allow Classmate to use your mouse and keyboard first' : `Starts now. Stop any time with ${mac ? '⌥⇧Esc' : 'Ctrl+Alt+Esc'}`}><button className={accent} disabled={handsOff.length > 0}><Play size={13} />Start</button></Tip>
      </form>
      {err && <div className="mb-4 flex items-center gap-2 text-[13px] text-danger"><CircleAlert size={14} />{err}</div>}
      {state.runs.length === 0 && <Empty icon={<Bot size={18} />} title="No runs yet">Classmate also offers Auto mode by itself when you ask for something that’s a multi-step job, and waits for your yes.</Empty>}
      <div className="space-y-3">
        {state.runs.map((r) => (
          <RunCard key={r.id} run={r} open={open === r.id} toggle={() => setOpen(open === r.id ? null : r.id)} openNote={openNote} />
        ))}
      </div>
    </>
  );
}

/** Auto mode is locked until Classmate may use the mouse and keyboard. One button: it's the student's yes (and on a
 *  Mac, macOS's own Accessibility / Screen Recording questions follow). */
function HandsGate({ missing, refresh }: { missing: Missing; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const needsOk = missing.includes('control');
  const os = missing.filter((k) => k !== 'control').map((k) => PERM_TEXT[k].label);
  const allow = async () => {
    setBusy(true);
    try {
      for (const k of missing) await invoke('permissions:request', k).catch(() => {});
    } finally {
      setBusy(false);
      refresh();
    }
  };
  return (
    <div className="mb-5 flex items-center gap-4 rounded-2xl border border-ember/40 bg-ember-soft px-5 py-4">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-surface text-ember"><Lock size={16} /></div>
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-semibold">Auto mode is off until you allow it</div>
        <div className="mt-0.5 text-[12.5px] leading-relaxed text-ink-muted">
          {needsOk ? 'Classmate needs your OK to move the cursor, click, switch tabs and type for you. It only does that while a job you asked for is running, and stops when you say “Hey Classmate, stop”, press Stop or press Esc twice.' : 'You said yes.'}
          {os.length > 0 && ` macOS also needs ${os.join(' and ')}: switch Classmate on in System Settings when it opens.`}
        </div>
      </div>
      <button className={accent} disabled={busy} onClick={() => void allow()}>{busy ? 'Asking…' : needsOk ? 'Allow' : 'Turn on'}</button>
    </div>
  );
}

type WakeTiming = { key1: number; shown: number | null; speechEnd: number | null; transcribed: number | null; outcome: string; at: number };
const secs = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)} s`);
/** The last "Hey Classmate", stage by stage, so a slow wake can be pinned on the step that was slow. */
function WakeTimingLine() {
  const [t, setT] = useState<WakeTiming | null>(null);
  useEffect(() => {
    const read = () => void invoke<WakeTiming | null>('voice:timing').then(setT).catch(() => {});
    read();
    const i = window.setInterval(read, 3000);
    return () => window.clearInterval(i);
  }, []);
  if (!t) return <div className="mb-2 text-[12px] text-ink-faint">Say “Hey Classmate” once and how long each step took shows here.</div>;
  return (
    <div className="mb-2 text-[12px] tabular-nums text-ink-faint">
      Last “Hey Classmate” ({ago(t.at)}): heard it {secs(t.key1)} · on screen {secs(t.shown)} · you stopped talking {secs(t.speechEnd)} · understood {secs(t.transcribed)} · {t.outcome}
    </div>
  );
}

/** Auto mode's intro film (public/auto-mode-intro.webm, 39 s; rendered frame by frame from Classmate-Animations autoModeVideo.ts @ 8697e7f). Plays by
 * itself the first time the tab opens; closing it or watching to the end marks it seen. */
function AutoIntroFilm({ firstTime, onClose }: { firstTime: boolean; onClose: () => void }) {
  const seen = () => void setSettings({ autoIntroSeen: true });
  return (
    <div className="relative mb-6 overflow-hidden rounded-2xl border border-line shadow-[0_18px_40px_-28px_rgba(16,18,20,0.45)]">
      <FeatureFilm name="auto-mode-intro" alt="Auto mode: tell it your tone once, it reads the assignment, drafts every answer in your voice, saves the takeaways to Notes, and hands it back for you to turn in." seconds={39} onEnded={firstTime ? seen : undefined} />
      <button aria-label="Close the intro" onClick={() => (firstTime && seen(), onClose())} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-ink-muted shadow-sm hover:text-ink"><X size={14} /></button>
    </div>
  );
}

function RunCard({ run, open, toggle, openNote }: { run: Run; open: boolean; toggle: () => void; openNote: (id: string) => void }) {
  const [imp, setImp] = useState(5);
  const [busy, setBusy] = useState(false);
  const live = run.status === 'running' || run.status === 'waiting' || run.status === 'paused';
  return (
    <section className="rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(16,18,20,0.04)]">
      <button onClick={toggle} className="flex w-full items-center gap-3 px-5 py-3.5 text-left">
        <ChevronRight size={15} className={`text-ink-faint transition ${open ? 'rotate-90' : ''}`} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium">{run.task}</div>
          <div className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-faint"><StatusBadge status={run.status} />{run.mode === 'auto' ? 'Auto' : 'On screen'} · {ago(run.startedAt)}</div>
        </div>
        {live && (
          <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
            {run.status === 'paused' ? <Tip label="Let it carry on"><button className={ghost} onClick={() => void invoke('agent:resume', run.id)}><Play size={13} />Resume</button></Tip> : <Tip label="Stop touching the screen for now"><button className={ghost} onClick={() => void invoke('agent:pause', run.id)}>Pause</button></Tip>}
            <Tip label="End this run"><button className={ghost} onClick={() => void invoke('agent:stop', run.id)}><Square size={12} />Stop</button></Tip>
          </div>
        )}
      </button>
      {open && (
        <div className="border-t border-line px-5 py-4">
          {run.question && <div className="mb-3 rounded-xl bg-ember-soft px-3 py-2 text-[13px]">Waiting on you: {run.question} (answer in the Classmate bar)</div>}
          {run.summary && <div className="mb-3 text-[13.5px]">{run.summary}</div>}
          <div className="selectable max-h-[300px] space-y-1 overflow-y-auto rounded-xl bg-paper p-3 font-mono text-[12px]">
            {run.steps.map((s, i) => (
              <div key={i} className={s.kind === 'error' || s.kind === 'blocked' ? 'text-danger' : s.kind === 'say' || s.kind === 'done' ? 'text-ink' : 'text-ink-muted'}>
                <span className="mr-2 text-ink-faint">{new Date(s.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span>
                {s.text}
              </div>
            ))}
          </div>
          {run.status === 'done' && run.mode === 'auto' && (
            <div className="mt-4 flex items-center gap-3">
              {run.briefingNoteId ? (
                <button className={ghost} onClick={() => openNote(run.briefingNoteId!)}>Open briefing</button>
              ) : (
                <>
                  <Tip label="Higher means a fuller study sheet: key points, flashcards, practice"><span className="text-[13px] text-ink-muted">Briefing depth</span></Tip>
                  <input type="range" min={1} max={10} value={imp} onChange={(e) => setImp(Number(e.target.value))} className="accent-[#D85934]" aria-label="Importance" />
                  <span className="w-8 text-[13px] font-semibold text-ember">{imp}/10</span>
                  <button disabled={busy} className={primary} onClick={async () => { setBusy(true); try { openNote(await invoke<string>('briefing:write', { runId: run.id, importance: imp })); } finally { setBusy(false); } }}>{busy ? 'Writing…' : 'Write briefing'}</button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ---------- Links ----------
/** Links → paste everything: one big box, Classmate sorts it (names, school sites, teachers it can see). */
function PasteLinks() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await invoke<{ links: number; facts: number; summary: string }>('links:paste', text);
      setMsg({ ok: true, text: `${r.summary.charAt(0).toUpperCase()}${r.summary.slice(1)}.` });
      setText('');
    } catch (x) {
      setMsg({ ok: false, text: errorText(x) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Paste all your links" sub="Classes, Google Classroom, Canvas, assignment docs, your textbook: paste them all at once, in any order, with any notes around them. Classmate names each one, marks your school sites, and remembers teachers it sees (“AP Bio, Ms. Rao: https://…”)." className="mb-5">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder={'AP Bio, Ms. Rao: https://classroom.google.com/c/…\nHistory essay doc https://docs.google.com/document/d/…\nhttps://myschool.instructure.com'} className={`${input} resize-y font-mono text-[12.5px] leading-relaxed`} />
      <div className="mt-2.5 flex items-center gap-3">
        <button className={primary} disabled={busy || !text.trim()} onClick={() => void save()}>{busy ? 'Sorting…' : 'Sort and save'}</button>
        {msg && <span className={`text-[13px] ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</span>}
      </div>
    </Panel>
  );
}

/** Your school and teachers, kept in Memory so answers and Auto mode know them. Filled from what's remembered. */
function SchoolInfo({ state }: { state: State }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const mem = state.memories.map((m) => m.text);
  const pick = (re: RegExp) => mem.map((t) => re.exec(t)?.[1]).find(Boolean) ?? '';
  const known = mem.map((t) => /^(.+?) teacher: (.+)$/.exec(t)).filter((m): m is RegExpExecArray => !!m && m[1] !== 'A').map((m) => ({ name: m[1], teacher: m[2] }));
  const [school, setSchool] = useState(() => pick(/^School: (.+)$/));
  const [grade, setGrade] = useState(() => pick(/^Grade: (.+)$/));
  const [classes, setClasses] = useState(() => (known.length ? known : [{ name: '', teacher: '' }]).slice(0, 12));
  const [saved, setSaved] = useState('');
  const set = (i: number, k: 'name' | 'teacher', v: string) => setClasses((c) => c.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <Panel title="Your school" sub={`So Classmate${noHands ? '' : ' and Auto mode'} know${noHands ? 's' : ''} whose class is whose without asking every time. Classmate also learns these as you talk.`} className="mb-5">
      <div className="grid grid-cols-[2fr_1fr] gap-2">
        <input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="School (e.g. Lincoln High)" className={input} />
        <input value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="Grade (e.g. 11th)" className={input} />
      </div>
      <Label><span className="mt-3 block">Classes and teachers</span></Label>
      <div className="space-y-2">
        {classes.map((c, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
            <input value={c.name} onChange={(e) => set(i, 'name', e.target.value)} placeholder="Class (e.g. AP Bio)" className={input} />
            <input value={c.teacher} onChange={(e) => set(i, 'teacher', e.target.value)} placeholder="Teacher (e.g. Ms. Rao)" className={input} />
            <button aria-label="Remove class" className={iconBtn} onClick={() => setClasses((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [{ name: '', teacher: '' }]))}><X size={14} /></button>
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        {classes.length < 12 && <button className={ghost} onClick={() => setClasses((x) => [...x, { name: '', teacher: '' }])}><Plus size={14} />Add a class</button>}
        <button className={primary} onClick={async () => {
          const n = await invoke<number>('school:save', { school, grade, classes: classes.filter((c) => c.name.trim()) });
          setSaved(n ? 'Saved. Classmate will remember.' : 'Nothing to save yet.');
          setTimeout(() => setSaved(''), 3000);
        }}>Save</button>
        {saved && <span className="text-[13px] text-ink-muted">{saved}</span>}
      </div>
    </Panel>
  );
}

// ---------- Routines: one phrase → opens + a focus block, replayed by Classmate with no AI (shared/assist.ts) ----------
function Routines({ state }: { state: State }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const [name, setName] = useState('');
  const [steps, setSteps] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const list = state.routines ?? [];
  return (
    <Section title="Routines" className="mb-6">
      <div className="mb-2 mt-2 text-[12.5px] text-ink-muted">Say a routine’s name and Classmate opens everything at once, with no AI and no waiting.{noHands ? '' : ' Auto mode can save them for you too.'}</div>
      {list.map((r) => (
        <div key={r.id} className="group flex items-center gap-2 border-b border-line/60 py-2 text-[13.5px]">
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{r.name}</div>
            <div className="truncate text-[12px] text-ink-muted">{r.steps.map((x) => ('open' in x ? `Open ${x.open}` : `Focus ${x.focus} min`)).join(' · ')}</div>
          </div>
          <button className={`${ghost} !px-2.5 !py-1.5 text-[12px]`} onClick={() => void invoke('routines:run', r.id).catch((x) => setErr(errorText(x)))}><Play size={12} />Run</button>
          <Tip label="Delete"><button aria-label="Delete routine" onClick={() => void invoke('routines:remove', r.id)} className={`${iconBtn} opacity-0 group-hover:opacity-100 focus:opacity-100`}><Trash2 size={13} /></button></Tip>
        </div>
      ))}
      <form
        className="mt-3 grid grid-cols-[1fr_2fr_auto] items-start gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          setMsg('');
          try {
            setMsg(await invoke<string>('routines:save', { name, steps: steps.split(/\n|;/).map((x) => x.trim()).filter(Boolean) }));
            setName('');
            setSteps('');
          } catch (x) {
            setErr(errorText(x));
          }
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. homework time" className={input} />
        <textarea value={steps} onChange={(e) => setSteps(e.target.value)} rows={3} placeholder={'One step per line:\nopen Canvas\nopen Google Docs\nfocus 25'} className={`${input} resize-none`} />
        <button className={primary} disabled={!name.trim() || !steps.trim()}>Save</button>
      </form>
      {err && <div className="mt-2 text-[12.5px] text-danger">{err}</div>}
      {msg && <div className="mt-2 text-[12.5px] text-ink-muted">{msg}</div>}
    </Section>
  );
}

function Links({ state }: { state: State }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [school, setSchool] = useState(false);
  const [err, setErr] = useState('');
  return (
    <>
      <PageHeader title="Links" sub={noHands ? 'Paste your school links once. Say “open <name>” any time to jump back.' : 'Paste your school links once and Auto mode goes straight to them. Say “open <name>” any time to jump back.'} />
      <PasteLinks />
      <SchoolInfo state={state} />
      <Routines state={state} />
      <Label>Add one link</Label>
      <form
        className="mb-5 grid grid-cols-[1fr_2fr_auto_auto] gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          try {
            await invoke('links:add', { name: name.trim(), url: url.trim(), school });
            setName('');
            setUrl('');
            setSchool(false);
          } catch (x) {
            setErr(errorText(x));
          }
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (e.g. Bio textbook)" className={input} required />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Full link, e.g. https://myschool.instructure.com" className={input} required />
        <Tip label={noHands ? 'One of your school sites.' : 'One of your school sites. Auto mode gets the full link.'}><button type="button" aria-pressed={school} onClick={() => setSchool(!school)} className={`${ghost} ${school ? '!border-ember/50 !bg-ember-soft !text-ember' : ''}`}><GraduationCap size={14} />School</button></Tip>
        <button className={primary}>Save</button>
      </form>
      {err && <div className="mb-3 text-[13px] text-danger">{err}</div>}
      {state.links.length === 0 ? <Empty icon={<Link2 size={18} />} title="No saved links yet" /> : (
        <Panel className="p-2">
          {state.links.map((l) => (
            <div key={l.id} className="group flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-paper">
              <div className="grid h-8 w-8 place-items-center rounded-[9px] bg-ember-soft text-ember">{l.school ? <GraduationCap size={14} /> : <Link2 size={14} />}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[14px] font-medium">{l.name}{l.school && <Badge tone="ember">School</Badge>}</div>
                <div className="truncate text-[12px] text-ink-faint">{l.url}</div>
              </div>
              <Tip label={l.school ? 'Not a school site' : noHands ? 'Mark as a school site' : 'Mark as a school site (Auto mode goes straight here)'}><button aria-label={l.school ? `Unmark ${l.name} as school` : `Mark ${l.name} as school`} className={`${iconBtn} ${l.school ? 'text-ember' : 'opacity-0 group-hover:opacity-100'}`} onClick={() => void invoke('links:school', { linkId: l.id, school: !l.school })}><GraduationCap size={14} /></button></Tip>
              <Tip label="Open in your browser"><button aria-label={`Open ${l.name}`} className={iconBtn} onClick={() => void invoke('open:url', l.url)}><ExternalLink size={14} /></button></Tip>
              <Tip label="Delete"><button aria-label={`Delete ${l.name}`} className={`${iconBtn} opacity-0 group-hover:opacity-100`} onClick={() => void invoke('links:remove', l.id)}><Trash2 size={14} /></button></Tip>
            </div>
          ))}
        </Panel>
      )}
    </>
  );
}

// ---------- Logins ----------
/** Add one login to the vault (Logins tab and Auto mode's setup). The password goes to the keychain, never the AI. */
function LoginForm({ preset, onSaved, onCancel }: { preset?: { label: string; origin: string }; onSaved: () => void; onCancel?: () => void }) {
  const [f, setF] = useState({ label: preset?.label ?? '', origin: preset?.origin ?? '', username: '', password: '', allowInAuto: true });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (preset) setF((x) => ({ ...x, label: preset.label, origin: preset.origin }));
  }, [preset]);
  return (
    <form
      className="grid grid-cols-2 gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setErr('');
        setBusy(true);
        try {
          await invoke('vault:add', f);
          setF({ label: '', origin: '', username: '', password: '', allowInAuto: true });
          onSaved();
        } catch (x) {
          setErr(errorText(x));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div><Label>Name</Label><input className={input} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="School Canvas" required /></div>
      <div><Label>Site</Label><input className={input} value={f.origin} onChange={(e) => setF({ ...f, origin: e.target.value })} placeholder="canvas.myschool.org" required /></div>
      <div><Label>Username or email</Label><input className={input} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="off" /></div>
      <div><Label>Password</Label><input className={input} type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" required /></div>
      <label className="col-span-2 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={f.allowInAuto} onChange={(e) => setF({ ...f, allowInAuto: e.target.checked })} className="accent-[#D85934]" /> Auto mode may use this login without asking me first</label>
      {err && <div className="col-span-2 text-[13px] text-danger">{err}</div>}
      <div className="col-span-2 flex gap-2"><button className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save login'}</button>{onCancel && <button type="button" className={ghost} onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

// Sign-ins most students have. The site is what's in the address bar on the sign-in page; a saved login fills there
// and on its subdomains only (shared/vault.ts). Canvas and PowerSchool live on each district's own address.
const SIGN_IN_PRESETS: { label: string; origin: string }[] = [
  { label: 'School Google account', origin: 'accounts.google.com' },
  { label: 'School Microsoft account', origin: 'login.microsoftonline.com' },
  { label: 'NCEdCloud', origin: 'ncedcloud.org' },
  { label: 'ClassLink', origin: 'launchpad.classlink.com' },
  { label: 'Clever', origin: 'clever.com' },
  { label: 'Canvas', origin: '' },
  { label: 'PowerSchool', origin: '' },
];

const SHEET_EXAMPLE = `I'm in 10th grade at Green Hope High. I like short, plain writing.

AP Bio, Ms. Rao: https://classroom.google.com/c/…
English 10, Mr. Diaz: https://myschool.instructure.com/courses/…
Math textbook: https://www.savvasrealize.com/…
PowerSchool (grades): https://myschool.powerschool.com/public

Bio lab reports go in the shared Drive folder: https://drive.google.com/drive/folders/…`;

/** Auto mode's one-time setup: every sign-in, then one blank sheet with every link, teacher and a bit about you. */
function AutoSetup({ state, again, onDone }: { state: State; again: boolean; onDone: () => void }) {
  const [sheet, setSheet] = useState(state.autoProfile?.sheet ?? '');
  const [preset, setPreset] = useState<{ label: string; origin: string } | undefined>();
  const [adding, setAdding] = useState(state.credentials.length === 0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const logins = state.credentials.length;
  const secret = passwordInSheet(sheet);
  const short = sheet.trim().length < SHEET_MIN;
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await invoke<{ summary: string; ready: boolean }>('auto:setup', sheet);
      if (r.ready) return onDone();
      setMsg({ ok: true, text: `Sheet saved${r.summary ? `: ${r.summary}` : ''}. Now add at least one sign-in above.` });
    } catch (x) {
      setMsg({ ok: false, text: errorText(x) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeader title={again ? 'Your Auto mode sheet' : 'Set up Auto mode'} sub={again ? 'Change anything here. Auto mode reads the newest version on its next job.' : 'Give it everything once: your sign-ins, every link, your teachers and a bit about you. Then it can do jobs for you. You only do this once.'} actions={again && <button className={ghost} onClick={onDone}>Done</button>} />

      <Panel className="mb-5" title={<span className="flex items-center gap-2">1. Your sign-ins{logins > 0 && <Badge tone="success"><Check size={10} />{logins} saved</Badge>}</span>} sub="Every site Auto needs to get into: your school Google or Microsoft account, Canvas, PowerSchool, NCEdCloud or ClassLink, the textbook. Add as many as you have.">
        {logins > 0 && (
          <div className="mb-3">
            {state.credentials.map((c) => (
              <Row key={c.id} title={c.label} desc={`${c.origin}${c.username ? ` · ${c.username}` : ''}`}>
                <button aria-label={`Delete ${c.label}`} className={iconBtn} onClick={() => void invoke('vault:remove', c.id)}><Trash2 size={13} /></button>
              </Row>
            ))}
          </div>
        )}
        {adding ? (
          <>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {SIGN_IN_PRESETS.map((p) => (
                <button key={p.label} type="button" onClick={() => setPreset({ ...p })} className={`rounded-full border px-2.5 py-1 text-[12px] transition ${preset?.label === p.label ? 'border-ember/50 bg-ember-soft text-ember' : 'border-line text-ink-muted hover:text-ink'}`}>{p.label}</button>
              ))}
            </div>
            <LoginForm preset={preset} onSaved={() => (setPreset(undefined), setAdding(false))} onCancel={logins > 0 ? () => setAdding(false) : undefined} />
          </>
        ) : (
          <button className={ghost} onClick={() => setAdding(true)}><Plus size={14} />Add another sign-in</button>
        )}
        <div className="mt-3 flex gap-2.5 text-[12px] leading-relaxed text-ink-faint">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-success" />
          <span>Passwords are encrypted with your computer’s keychain and never shown to the AI. Classmate types them itself, only on the site you saved. If your school sign-in jumps to another page (like NCEdCloud or ClassLink), save that one too. A code sent to your phone still needs you.</span>
        </div>
      </Panel>

      <Panel title={<span className="flex items-center gap-2">2. Your sheet{!short && !secret && state.autoProfile && <Badge tone="success"><Check size={10} />Saved</Badge>}</span>} sub="Start from a blank page. Paste every link (classes, Google Classroom, Canvas, assignment docs, textbook), name your teachers, and tell it a bit about yourself. Any order, any mess.">
        <textarea value={sheet} onChange={(e) => setSheet(e.target.value.slice(0, SHEET_MAX))} rows={14} placeholder={SHEET_EXAMPLE} className={`${input} resize-y font-mono text-[12.5px] leading-relaxed`} aria-label="Your Auto mode sheet" />
        <div className="mt-1.5 flex items-center justify-between text-[11.5px] text-ink-faint">
          <span>{secret ? <span className="text-danger">That looks like a password (“{secret}”). Take it out and add it in Sign-ins: the AI reads this page.</span> : 'No passwords here. Stays on this computer; Auto mode sends it to your AI with each job so it knows your classes.'}</span>
          <span>{sheet.length.toLocaleString()} / {SHEET_MAX.toLocaleString()}</span>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <button className={accent} disabled={busy || short || !!secret} onClick={() => void save()}>{busy ? 'Saving…' : again ? 'Save' : 'Save and turn on Auto mode'}</button>
          {logins === 0 && <span className="text-[12.5px] text-ink-muted">Add at least one sign-in above too.</span>}
        </div>
        {msg && <p className={`mt-2 text-[13px] ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</p>}
      </Panel>
    </>
  );
}

function Logins({ state }: { state: State }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader title="Logins" sub="So Auto mode can sign in to school sites for you." actions={!adding && <button className={primary} onClick={() => setAdding(true)}><Plus size={14} />Add a login</button>} />
      <div className="mb-5 flex gap-3 rounded-2xl border border-line bg-[#F7F7F3] p-4">
        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-success" />
        <div className="space-y-1 text-[12.5px] leading-relaxed text-ink-muted">
          <div className="font-medium text-ink">How Classmate keeps these safe</div>
          <div>Passwords are encrypted with your computer’s own keychain and never leave it. The AI never sees them: it can only ask to “use the Canvas login”, and Classmate types it itself, only on the exact site you saved (https only). On any other site it refuses, with no “fill anyway” button, because that button is what fake login pages count on.</div>
          <div className="text-ink-faint">Use this for school accounts. Don’t save banking or your main email password here.</div>
        </div>
      </div>
      {adding && (
        <Panel className="mb-5" title="New login">
          <LoginForm onSaved={() => setAdding(false)} onCancel={() => setAdding(false)} />
        </Panel>
      )}
      {state.credentials.length === 0 ? <Empty icon={<KeyRound size={18} />} title="No logins saved" /> : (
        <Panel className="p-2">
          {state.credentials.map((c) => (
            <div key={c.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-paper">
              <Lock size={15} className="text-ink-muted" />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium">{c.label}</div>
                <div className="text-[12px] text-ink-faint">{c.origin}{c.username ? ` · ${c.username}` : ''}</div>
              </div>
              <Tip label="When on, Auto mode signs in without asking you first"><label className="flex items-center gap-2 text-[12px] text-ink-muted">Auto may use <Toggle on={c.allowInAuto} label={`Auto may use ${c.label}`} set={(v) => void invoke('vault:update', { credId: c.id, allowInAuto: v })} /></label></Tip>
              <Tip label="Copy the username"><button aria-label="Copy username" className={iconBtn} onClick={() => void invoke('vault:copyUsername', c.id)}><Copy size={13} /></button></Tip>
              <Tip label="Delete this login"><button aria-label={`Delete ${c.label}`} className={iconBtn} onClick={() => void invoke('vault:remove', c.id)}><Trash2 size={13} /></button></Tip>
            </div>
          ))}
        </Panel>
      )}
    </>
  );
}

// ---------- Inbox ----------
function Inbox({ state, openNote, go }: { state: State; openNote: (id: string) => void; go: (t: Tab) => void }) {
  useEffect(() => {
    const t = window.setTimeout(() => void invoke('inbox:read'), 1200);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <>
      <PageHeader title="Notifications" sub="What Classmate did, and what it needs from you." actions={state.inbox.length > 0 && <button className={ghost} onClick={() => void invoke('inbox:clear')}>Clear all</button>} />
      {state.inbox.length === 0 ? <Empty icon={<Bell size={18} />} title="All caught up" /> : (
        <div className="space-y-2">
          {state.inbox.map((i) => (
            <div
              key={i.id}
              role="button"
              tabIndex={0}
              onClick={() => (i.kind === 'briefing' && i.ref ? openNote(i.ref) : i.kind === 'auto-done' || i.kind === 'needs-you' ? go('auto') : i.kind === 'reminder' ? go('tasks') : undefined)}
              className={`flex w-full gap-3 rounded-2xl border bg-surface px-4 py-3 text-left transition hover:shadow-[0_1px_3px_rgba(0,0,0,0.06)] ${i.read ? 'border-line' : 'border-ember/40'}`}
            >
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.read ? 'bg-transparent' : 'bg-ember'}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2"><span className="text-[14px] font-medium">{i.title}</span><span className="text-[11.5px] text-ink-faint">{ago(i.at)}</span></div>
                <div className="line-clamp-3 text-[13px] text-ink-muted">{i.body}</div>
                {i.ask === 'notes' && !i.answered && <NotesAsk item={i} openNote={openNote} />}
                {i.ask === 'notes' && i.answered && <div className="mt-1 text-[12px] text-ink-faint">{i.answered === 'yes' ? 'Takeaways saved to Notes.' : 'No notes for this one.'}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ---------- Settings ----------
type Perms = Record<'control' | 'microphone' | 'camera' | 'screen' | 'accessibility' | 'browsers', string>;
const SECTIONS = [
  ['account', 'Account'],
  ['general', 'General'],
  ['voice', 'Voice'],
  ['cvoice', 'Classmate Voice'],
  ['ai', 'AI'],
  ['shortcuts', 'Shortcuts'],
  ['integrations', 'Integrations'],
  ['sounds', 'Sounds'],
  ['permissions', 'Permissions'],
] as const;
type UpdateInfo = { status: 'unsupported' | 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'error'; current: string; available?: string; notes?: string; progress?: number; message?: string; checkedAt?: number };
function useUpdate() {
  const [u, setU] = useState<UpdateInfo | null>(null);
  useEffect(() => {
    void invoke<UpdateInfo>('update:get').then(setU);
    return on('update:state', (x: UpdateInfo) => setU(x));
  }, []);
  return u;
}

function UpdateBanner() {
  const u = useUpdate();
  if (u?.status !== 'ready') return null;
  return (
    <div className="mb-5 flex items-center gap-3 rounded-2xl border border-ember/30 bg-ember-soft px-4 py-3">
      <Download size={16} className="text-ember" />
      <div className="flex-1 text-[13px]"><b className="font-semibold">Classmate {u.available} is ready.</b> <span className="text-ink-muted">{u.notes ? `${u.notes.replace(/[.!?]?$/, '.')} ` : ''}It installs next time you quit, or restart now. Takes a few seconds.</span></div>
      <button className={primary} onClick={() => void invoke('update:install')}>Restart to update</button>
    </div>
  );
}

function UpdatesPanel() {
  const u = useUpdate();
  if (!u) return null;
  const line = {
    unsupported: u.message ?? 'Automatic updates aren’t available here.',
    idle: u.message ? 'Couldn’t check last time. It tries again every few hours.' : 'Checks every few hours, downloads in the background, and installs when you quit.',
    checking: 'Checking…',
    current: 'You’re on the latest version.',
    downloading: `Downloading ${u.available}… ${Math.round((u.progress ?? 0) * 100)}%`,
    ready: `Version ${u.available} is downloaded. It installs next time you quit Classmate.`,
    error: `Couldn’t update: ${u.message ?? 'unknown error'}.`,
  }[u.status];
  return (
    <Panel className="mt-4" title={<span className="flex items-center gap-2">Updates <Badge>v{u.current}</Badge>{u.status === 'ready' && <Badge tone="ember">Update ready</Badge>}</span>}>
      <Row title={line} desc={u.checkedAt ? `Last checked ${new Date(u.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : undefined}>
        {u.status === 'ready' ? (
          <button className={primary} onClick={() => void invoke('update:install')}>Restart to update</button>
        ) : u.status !== 'unsupported' ? (
          <Tip label="Look for a newer version now"><button className={ghost} disabled={u.status === 'checking' || u.status === 'downloading'} onClick={() => void invoke('update:check')}><RotateCw size={13} />Check now</button></Tip>
        ) : null}
      </Row>
    </Panel>
  );
}

function Settings({ state, platform, sec, setSec }: { state: State; platform: string; sec: Sec; setSec: (s: Sec) => void }) {
  const s = state.settings;
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode, so its settings aren't shown
  return (
    <>
      <PageHeader title="Settings" />
      <div className="mb-6 flex gap-1 border-b border-line">
        {SECTIONS.filter(([id]) => !(id === 'cvoice' && CLASSMATE_VOICE_PAUSED)).map(([id, label]) => (
          <button key={id} onClick={() => setSec(id)} className={`-mb-px border-b-2 px-3 pb-2.5 text-[13px] transition ${sec === id ? 'border-ember font-medium text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}>{label}</button>
        ))}
      </div>
      {sec === 'general' && (
        <Panel>
          <Row title="Your name" desc="What Classmate calls you, now and then."><Debounced value={s.name} onSave={(v) => setSettings({ name: v })} placeholder="First name" className="w-56" /></Row>
          <Row title="Open when I log in" desc="Starts quietly as the small icon in the corner, ready for “Hey Classmate”."><Toggle on={s.openAtLogin} set={(v) => void setSettings({ openAtLogin: v })} label="Open at login" /></Row>
          <Row title="Always-on icon" desc="The small Classmate icon stays on screen over every app, even full-screen ones. Click it to talk or type."><Toggle on={s.showOrb} set={(v) => void setSettings({ showOrb: v })} label="Always-on icon" /></Row>
          <Row title="Where it sits">
            <select className={`${input} w-56`} value={s.orbPlacement} onChange={(e) => void setSettings({ orbPlacement: e.target.value as State['settings']['orbPlacement'] })}>
              <option value="top-center">Top middle, under the notch or menu bar</option>
              <option value="bottom-center">Bottom middle, above the Dock</option>
              <option value="bottom-right">Bottom-right corner</option>
            </select>
          </Row>
          <Row title="Play the launch animation" desc="Each time the Classmate window opens. Click anywhere to skip it."><Toggle on={s.launchAnimation} set={(v) => void setSettings({ launchAnimation: v })} label="Launch animation" /></Row>
          <Row title="Look when it needs to" desc="Opens the camera by itself when you mention your paper or worksheet, and looks at your screen when you mention it. It snaps the photo when the page is steady."><Toggle on={s.autoLook} set={(v) => void setSettings({ autoLook: v })} label="Look when needed" /></Row>
          {!noHands && <>
          <Row title="Suggest Auto mode" desc="When you ask for a multi-step job, Classmate offers to do it on Auto. It always asks first and never starts by itself."><Toggle on={s.suggestAuto} set={(v) => void setSettings({ suggestAuto: v })} label="Suggest Auto" /></Row>
          <Row title="What Auto mode does with homework" desc="Set it up: it finds the assignment, opens the doc, adds headings and an outline, and you write it. Either way it never submits, sends or takes a live quiz or test. This choice stays on this computer.">
            <select className={`${input} w-60`} value={s.autoScope} onChange={(e) => void setSettings({ autoScope: e.target.value as State['settings']['autoScope'] })}>
              <option value="prep">Set it up, I write it</option>
              <option value="finish">Finish it for me</option>
            </select>
          </Row>
          <Row title="Classmate writes notes" desc="After Auto mode finishes, Classmate saves a note of what it did and what you should check. It can also save notes when you ask.">
            <Toggle on={s.autoNotes} set={(v) => void setSettings({ autoNotes: v })} label="Classmate writes notes" />
          </Row>
          {!s.autoNotes && (
            <Row title="After Auto mode finishes">
              <select className={`${input} w-60`} value={s.briefingDefault} onChange={(e) => void setSettings({ briefingDefault: e.target.value as State['settings']['briefingDefault'] })}>
                <option value="ask">Ask if I want a briefing</option>
                <option value="always">Always write one for me</option>
                <option value="never">Just tell me it’s done</option>
              </select>
            </Row>
          )}
          </>}
          <Row title="Pomodoro clock" desc="The tiny timer in the top-left corner while a Pomodoro runs.">
            <select className={`${input} w-60`} value={s.pomodoroFloat} onChange={(e) => void setSettings({ pomodoroFloat: e.target.value as State['settings']['pomodoroFloat'] })}>
              <option value="ask">Ask me each time</option>
              <option value="float">Always show it</option>
              <option value="background">Run in the background</option>
            </select>
          </Row>
          <Row title="Shortcuts" desc={<>Open Classmate with <Kbd>{shortcutLabel(s.summonShortcut, platform === 'darwin')}</Kbd>. Change it, and the others, in Shortcuts.</>}>
            <button className={ghost} onClick={() => setSec('shortcuts')}>Change</button>
          </Row>
          <Row title="How you write" desc="Classmate matches this in notes and briefings."><Debounced area value={s.writingStyle} onSave={(v) => setSettings({ writingStyle: v })} placeholder="e.g. short sentences, casual" className="w-72" /></Row>
        </Panel>
      )}
      {sec === 'general' && <UpdatesPanel />}
      {sec === 'account' && <AccountSettings state={state} />}
      {sec === 'voice' && <VoiceSettings state={state} />}
      {sec === 'cvoice' && !CLASSMATE_VOICE_PAUSED && <ClassmateVoiceSettings state={state} mac={platform === 'darwin'} />}
      {sec === 'shortcuts' && <ShortcutSettings state={state} mac={platform === 'darwin'} />}
      {sec === 'ai' && <AiSettings state={state} />}
      {sec === 'integrations' && <CalendarSettings state={state} />}
      {sec === 'sounds' && <SoundSettings state={state} />}
      {sec === 'permissions' && <PermissionSettings platform={platform} />}
    </>
  );
}

function Debounced({ value, onSave, placeholder, area, className = '' }: { value: string; onSave: (v: string) => unknown; placeholder?: string; area?: boolean; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (v === value) return;
    const t = window.setTimeout(() => void onSave(v), 500);
    return () => window.clearTimeout(t);
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return area ? <textarea rows={2} className={`${input} ${className}`} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} /> : <input className={`${input} ${className}`} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />;
}

function KeyField({ name, placeholder, has, onSaved, validateNote }: { name: 'anthropic' | 'gemini' | 'fish'; placeholder: string; has: boolean; onSaved: () => void; validateNote?: string }) {
  const [key, setKey] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (value: string | null) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await invoke<{ ok: boolean; reason?: string; weak?: boolean }>('secret:set', { name, value });
      setMsg(r.ok ? { ok: true, text: value ? `Saved and checked.${r.weak ? ' This computer has no keyring, so it’s only lightly scrambled on disk.' : ''}` : 'Removed.' } : { ok: false, text: r.reason ?? 'That key didn’t work.' });
      if (r.ok) setKey('');
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div className="flex gap-2">
        <input className={input} type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={has ? '••••••••••••  saved, encrypted' : placeholder} autoComplete="off" />
        <button className={primary} disabled={!key.trim() || busy} onClick={() => void save(key.trim())}>{busy ? 'Checking…' : 'Save'}</button>
        {has && <button className={ghost} onClick={() => void save(null)}>Remove</button>}
      </div>
      {msg ? <div className={`mt-1.5 text-[12px] ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</div> : validateNote && <div className="mt-1.5 text-[12px] text-ink-faint">{validateNote}</div>}
    </div>
  );
}

function AiSettings({ state }: { state: State }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const s = state.settings;
  const [has, setHas] = useState({ anthropic: false, gemini: false });
  const refresh = useCallback(async () => setHas({ anthropic: await invoke<boolean>('secret:has', 'anthropic'), gemini: await invoke<boolean>('secret:has', 'gemini') }), []);
  useEffect(() => void refresh(), [refresh]);
  const options = [
    ['gemini', 'Gemini', 'Your Google key · Gemini 3.5 Flash-Lite for fast answers, Flash for hard ones · 18+', 'Default'],
    ['claude', 'Claude', 'Your Anthropic key · optional', ''],
    ['classmate', 'Classmate account', s.backendUrl ? 'Questions only, through Classmate’s server' : 'Not available in this build yet', ''],
  ] as const;
  return (
    <div className="space-y-4">
      <Panel title="Which AI answers" sub="With your own key you pay the AI company directly, and questions go straight from this computer to them.">
        <div className="grid grid-cols-3 gap-2">
          {options.map(([id, label, sub, badge]) => (
            <button key={id} onClick={() => void setSettings({ provider: id })} className={`rounded-xl border px-3.5 py-3 text-left transition ${s.provider === id ? 'border-ember bg-ember-soft/40 shadow-[0_0_0_3px_rgba(216,89,52,0.08)]' : 'border-line hover:bg-paper'}`}>
              <div className="flex items-center gap-2 text-[13.5px] font-medium">{label}{badge && <Badge tone="ember">{badge}</Badge>}</div>
              <div className="mt-0.5 text-[11.5px] leading-snug text-ink-muted">{sub}</div>
            </button>
          ))}
        </div>
      </Panel>
      <UsageToday state={state} />
      {s.provider === 'claude' && (
        <Panel title={<span className="flex items-center gap-2">Anthropic API key {has.anthropic && <Badge tone="success"><Check size={10} />Saved</Badge>}</span>} sub="Get one at console.anthropic.com → API keys. Stored encrypted on this computer.">
          <KeyField name="anthropic" placeholder="sk-ant-…" has={has.anthropic} onSaved={() => void refresh()} />
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div><Label>Model for Learn, Auto and on-screen help</Label><Debounced value={s.model} onSave={(v) => setSettings({ model: v.trim() || 'claude-opus-5-5' })} /></div>
            <div><Label>Model for quick questions</Label><Debounced value={s.quickModel} onSave={(v) => setSettings({ quickModel: v.trim() || 'claude-opus-5-5' })} /></div>
          </div>
          <label className="mt-4 flex items-start gap-2.5 text-[13px]">
            <input type="checkbox" checked={s.fastReplies} onChange={(e) => void setSettings({ fastReplies: e.target.checked })} className="mt-0.5 accent-[#D85934]" />
            <span>Faster answers<span className="block text-[11.5px] leading-snug text-ink-muted">Quick questions and Learn use Claude’s fast mode: replies come about twice as fast and cost about twice as much on your Anthropic bill. Works with Claude Opus 5.5.</span></span>
          </label>
        </Panel>
      )}
      {s.provider === 'gemini' && (
        <Panel title={<span className="flex items-center gap-2">Gemini API key {has.gemini && <Badge tone="success"><Check size={10} />Saved</Badge>}</span>} sub="Get one at aistudio.google.com/apikey. One key works with every Gemini model. Stored encrypted on this computer.">
          <label className="mb-3 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={s.gemini18} onChange={(e) => void setSettings({ gemini18: e.target.checked })} className="accent-[#D85934]" /> I’m 18 or older (Google doesn’t allow the Gemini API for under-18s)</label>
          {s.gemini18 && <KeyField name="gemini" placeholder="Gemini API key" has={has.gemini} onSaved={() => void refresh()} />}
        </Panel>
      )}
      {has.gemini && s.gemini18 && (s.provider === 'gemini' || s.autoProvider === 'gemini') && <GeminiModels state={state} />}
      {!noHands && (
      <Panel title="Who runs Auto mode" sub="Auto mode works on your screen: it opens links, reads articles, types, and sets up your assignments (or finishes them, if you pick that in Settings → General). Gemini runs it with just your Gemini key (18+). Claude is optional; pick it only if you also have an Anthropic key. Either way it stops and asks you before it submits, sends, buys or deletes anything.">
        <div className="grid grid-cols-2 gap-2">
          {([['gemini', 'Gemini (recommended)', has.gemini && s.gemini18 ? 'Your Gemini key. Nothing else needed.' : 'Needs only a Gemini key (18+)'], ['claude', 'Claude', has.anthropic ? 'Your Anthropic key' : 'Needs an Anthropic key. Without one, Auto uses Gemini.']] as const).map(([id, label, sub]) => (
            <button key={id} onClick={() => void setSettings({ autoProvider: id })} className={`rounded-xl border px-3.5 py-3 text-left transition ${s.autoProvider === id ? 'border-ember bg-ember-soft/40 shadow-[0_0_0_3px_rgba(216,89,52,0.08)]' : 'border-line hover:bg-paper'}`}>
              <div className="text-[13.5px] font-medium">{label}</div>
              <div className="mt-0.5 text-[11.5px] leading-snug text-ink-muted">{sub}</div>
            </button>
          ))}
        </div>
        {(s.autoProvider === 'gemini' || !has.anthropic) && s.provider !== 'gemini' && !has.gemini && (
          <div className="mt-3 border-t border-line pt-3">
            <label className="mb-3 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={s.gemini18} onChange={(e) => void setSettings({ gemini18: e.target.checked })} className="accent-[#D85934]" /> I’m 18 or older (Google doesn’t allow the Gemini API for under-18s)</label>
            {s.gemini18 && <KeyField name="gemini" placeholder="Gemini API key" has={has.gemini} onSaved={() => void refresh()} />}
          </div>
        )}
      </Panel>
      )}
      {s.provider === 'classmate' && (
        <Panel title="Classmate server"><Debounced value={s.backendUrl} onSave={(v) => setSettings({ backendUrl: v.trim() })} /></Panel>
      )}
    </div>
  );
}

/** What today's answers cost, by how hard they were (shared/effort.ts grades each one before it's sent). */
function UsageToday({ state }: { state: State }) {
  const u = state.usage;
  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const live = u && u.day === key ? u : null;
  const k = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n.toLocaleString());
  return (
    <Panel title="How Classmate spends your credits" sub="Each question is sorted before it’s sent. Quick ones (facts, definitions, small maths) get the fast model, a short prompt and almost no thinking, so they come back in a second or two. Only hard ones (step-by-step, essays, long pasted text) use the stronger model.">
      {live ? (
        <div className="text-[13px] text-ink">
          Today: <b className="font-medium">{live.answers}</b> {live.answers === 1 ? 'answer' : 'answers'}, {live.byGrade.light} quick, {live.byGrade.standard} normal, {live.byGrade.heavy} hard · about {k(live.tokens)} tokens
          <div className="mt-1 text-[12px] text-ink-muted">{Object.entries(live.byModel).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([m, t]) => `${m}: ${k(t)}`).join(' · ')}</div>
        </div>
      ) : <div className="text-[13px] text-ink-faint">Nothing asked yet today.</div>}
    </Panel>
  );
}

/** Which Gemini model does which job. The list comes from Google for this key, so only models it can use are offered. */
function GeminiModels({ state }: { state: State }) {
  const picks = state.settings.geminiModels;
  const [list, setList] = useState<{ models: { id: string; name: string }[]; resting: { model: string; until: number; kind: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (refresh = false) => {
    setBusy(true);
    try {
      setList(await invoke('gemini:models', refresh));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => void load(), [load]);
  const resting = new Map((list?.resting ?? []).map((r) => [r.model, r]));
  const at = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <Panel
      title="Gemini models"
      sub="Pick a model for each job. Light models answer fastest and their free allowance lasts longest; stronger ones think better. If a model hits its limit, Classmate uses your next one until it resets."
      action={<button className={ghost} disabled={busy} onClick={() => void load(true)}>{busy ? 'Loading…' : 'Refresh list'}</button>}
    >
      {list && !list.models.length && <div className="mb-2 text-[12px] text-ink-muted">Couldn’t load your model list from Google right now. Your picks still work.</div>}
      {GEMINI_JOBS.map(({ job, label, desc }) => {
        const options = list?.models.some((m) => m.id === picks[job]) ? list.models : [{ id: picks[job], name: picks[job] }, ...(list?.models ?? [])];
        const r = resting.get(picks[job]);
        return (
          <Row key={job} title={label} desc={r ? `${desc} Resting until ${at(r.until)}: using your next model meanwhile.` : desc}>
            <select className={input.replace("w-full", "w-[260px]")} value={picks[job]} onChange={(e) => void setSettings({ geminiModels: { ...picks, [job]: e.target.value } })} aria-label={`Model for ${label}`}>
              {options.map((m) => <option key={m.id} value={m.id}>{m.name === m.id ? m.id : `${m.name} · ${m.id}`}</option>)}
            </select>
          </Row>
        );
      })}
      <div className="mt-2 text-right"><button className="text-[12px] text-ink-faint hover:text-ink" onClick={() => void setSettings({ geminiModels: { ...GEMINI_DEFAULTS } })}>Use the recommended models</button></div>
    </Panel>
  );
}

function VoiceSettings({ state }: { state: State }) {
  const s = state.settings;
  const [ready, setReady] = useState<boolean | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [hasFish, setHasFish] = useState(false);
  const [voices, setVoices] = useState(listVoices());
  const [asr, setAsr] = useState<boolean | null>(null);
  const [asrPct, setAsrPct] = useState<number | null>(null);
  const [asrErr, setAsrErr] = useState('');
  const refreshFish = useCallback(() => void invoke<boolean>('secret:has', 'fish').then(setHasFish), []);
  useEffect(() => void invoke<{ ready: boolean }>('wake:status').then((r) => setReady(r.ready)), []);
  const [asrInfo, setAsrInfo] = useState<{ upgrade: boolean; mb: number }>({ upgrade: false, mb: 250 });
  useEffect(() => void invoke<{ ready: boolean; upgrade: boolean; mb: number }>('voice:status').then((r) => (setAsr(r.ready), setAsrInfo({ upgrade: r.upgrade, mb: r.mb }))), [asrPct === 100]);
  useEffect(() => on('wake:progress', (p: number) => setPct(p)), []);
  useEffect(() => on('voice:progress', (p: number) => setAsrPct(p)), []);
  const enableAsr = async (v: boolean) => {
    setAsrErr('');
    if (v && !asr) {
      try {
        setAsrPct(0);
        await invoke('voice:download');
        setAsr(true);
      } catch (e) {
        setAsrErr(errorText(e));
        setAsrPct(null);
        return;
      }
    }
    await setSettings({ accurateVoice: v });
  };
  useEffect(refreshFish, [refreshFish]);
  useEffect(() => {
    const t = window.setTimeout(() => setVoices(listVoices()), 300); // voices load asynchronously in Chromium
    return () => window.clearTimeout(t);
  }, []);
  const enableWake = async (v: boolean) => {
    setErr('');
    if (v && !ready) {
      try {
        setPct(0);
        await invoke('wake:download');
        setReady(true);
      } catch (e) {
        setErr(errorText(e));
        setPct(null);
        return;
      }
    }
    await setSettings({ wakeWord: v });
  };
  const test = (text = `Hi${s.name ? ` ${s.name}` : ''}, I’m Classmate. Ask me anything, any time.`) => {
    hush();
    say(text);
  };
  return (
    <div className="space-y-4">
      <Panel>
        <Row title="“Hey Classmate”" desc="Listens only for the full phrase “Hey Classmate”: saying “classmate” on its own never wakes it. A small speech model runs on this computer (one-time ~40 MB download); your voice never leaves it for this.">
          <Toggle on={s.wakeWord && !!ready} set={(v) => void enableWake(v)} label="Hey Classmate" />
        </Row>
        {pct !== null && !ready && <div className="mb-2 h-1.5 w-64 overflow-hidden rounded-full bg-line"><div className="h-full bg-ember transition-all" style={{ width: `${pct}%` }} /></div>}
        {s.wakeWord && ready && <WakeTimingLine />}
        {err && <div className="mb-2 text-[12.5px] text-danger">{err}</div>}
        <Row title={<span className="flex items-center gap-2">Accurate hearing <Badge tone="ember">Recommended</Badge></span>} desc="Understands full questions, names and science words much better, waits while you pause to think, and works in noisy rooms. Runs on this computer (one-time ~{asrInfo.mb} MB download); your voice never leaves it.">
          <Toggle on={s.accurateVoice && !!asr} set={(v) => void enableAsr(v)} label="Accurate hearing" />
        </Row>
        {asrPct !== null && !asr && <div className="mb-2 flex items-center gap-2"><div className="h-1.5 w-64 overflow-hidden rounded-full bg-line"><div className="h-full bg-ember transition-all" style={{ width: `${asrPct}%` }} /></div><span className="text-[11.5px] tabular-nums text-ink-faint">{Math.round(asrPct)}%</span></div>}
        {asrErr && <div className="mb-2 text-[12.5px] text-danger">{asrErr}</div>}
        {asr && asrInfo.upgrade && s.accurateVoice && (
          <div className="mb-2 flex items-center gap-3 rounded-xl bg-ink/[0.03] px-3.5 py-2.5 text-[12.5px] text-ink-muted">
            <span className="flex-1">Sharper hearing is available: it gets about half as many words wrong. Classmate fetches it in the background, or now ({asrInfo.mb} MB).</span>
            {asrPct !== null && asrPct < 100 ? <span className="tabular-nums">{Math.round(asrPct)}%</span> : <button className={ghost} onClick={async () => { setAsrErr(''); setAsrPct(0); try { await invoke('voice:download'); } catch (e) { setAsrErr(errorText(e)); } setAsrPct(100); }}>Get it now</button>}
          </div>
        )}
        <Row title="Keep listening after an answer" desc="When you ask out loud, Classmate stays open and the mic comes back on for your next question, no “Hey Classmate” needed. Press X, press Esc twice or say “bye” to end it. After about a minute and a half of quiet the mic rests and the wake word takes over.">
          <Toggle on={s.keepListening !== false} set={(v) => void setSettings({ keepListening: v })} label="Keep listening after an answer" />
        </Row>
        <Row title="Speak typed answers too" desc="When you talk to Classmate it always answers out loud. This makes typed questions spoken as well.">
          <Toggle on={s.speakReplies} set={(v) => void setSettings({ speakReplies: v })} label="Speak answers" />
        </Row>
        <Row title="Speaking speed">
          <input type="range" min={0.85} max={1.25} step={0.05} value={s.speechRate} onChange={(e) => void setSettings({ speechRate: Number(e.target.value) })} className="w-40 accent-[#D85934]" aria-label="Speaking speed" />
          <span className="w-10 text-right text-[12px] tabular-nums text-ink-muted">{s.speechRate.toFixed(2)}×</span>
        </Row>
      </Panel>

      <Panel title={<span className="flex items-center gap-2">Fish Audio voice <Badge tone="ember">Recommended</Badge>{hasFish && s.voice === 'fish' && <Badge tone="success"><Check size={10} />In use</Badge>}</span>} sub="A natural, human-sounding voice instead of the robotic computer one. Free to start, no card needed. Under 18? Fish asks for a parent’s OK.">
        {!hasFish && (
          <ol className="mb-4 space-y-2.5">
            {[
              [<>Open Fish Audio’s <b className="font-medium">API keys</b> page and sign in (Google sign-in works).</>, <button key="b" className={accent} onClick={() => void invoke('open:external', FISH_KEYS_URL)}><ExternalLink size={13} />Open API keys page</button>],
              [<>Click <b className="font-medium">Create new key</b> (any name, like “Classmate”), then click the copy icon next to it.</>, null],
              [<>Paste it below and press <b className="font-medium">Save</b>. Classmate checks it with Fish before saving.</>, null],
            ].map(([text, btn], i) => (
              <li key={i} className="flex items-center gap-3 text-[13px]">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ember-soft text-[11px] font-semibold text-ember">{i + 1}</span>
                <span className="flex-1 text-ink-muted">{text}</span>
                {btn}
              </li>
            ))}
          </ol>
        )}
        <KeyField name="fish" placeholder="Paste your Fish Audio API key" has={hasFish} onSaved={() => (refreshFish(), void setSettings({ voice: 'fish' }))} validateNote="Encrypted on this computer." />
        {hasFish && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
            <button className={ghost} onClick={() => void invoke('open:external', FISH_VOICES_URL)}><ExternalLink size={13} />Browse voices</button>
          </div>
        )}
        {hasFish && (
          <div className="mt-4 grid grid-cols-[1fr_auto] items-end gap-2">
            <div><Label>Voice (paste a fish.audio voice link, or leave empty for Classmate’s voice)</Label><Debounced value={s.fishVoice} onSave={(v) => setSettings({ fishVoice: v.trim() })} placeholder="https://fish.audio/m/…" /></div>
            <div className="flex gap-2">
              {s.voice !== 'fish' && <button className={primary} onClick={() => void setSettings({ voice: 'fish' })}>Use Fish</button>}
              <button className={ghost} onClick={() => test()}><Play size={13} />Test</button>
            </div>
          </div>
        )}
      </Panel>

      <Panel title={<span className="flex items-center gap-2">Computer voice {(!hasFish || s.voice === 'system') && <Badge>{hasFish ? 'In use' : 'In use until Fish is set up'}</Badge>}</span>} sub="The fallback when there’s no Fish key or Fish is unreachable. Classmate picks the most natural voice installed and skips the novelty ones.">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Label>Voice</Label>
            <select className={input} value={s.systemVoice} onChange={(e) => void setSettings({ systemVoice: e.target.value })}>
              <option value="">Best available{currentSystemVoice() && !s.systemVoice ? ` (${currentSystemVoice()})` : ''}</option>
              {voices.map((v) => <option key={v.name} value={v.name}>{v.name} · {v.lang}{v.quality === 'great' ? ' · natural' : ''}</option>)}
            </select>
          </div>
          {hasFish && s.voice === 'fish' && <button className={ghost} onClick={() => void setSettings({ voice: 'system' })}>Use instead</button>}
          <button className={ghost} onClick={() => { configureVoice({ ...s, voice: 'system' }); test(); window.setTimeout(() => configureVoice(s), 50); }}><Play size={13} />Test</button>
        </div>
        {voices.every((v) => v.quality !== 'great') && (
          <div className="mt-3 rounded-xl bg-paper px-3 py-2.5 text-[12px] leading-relaxed text-ink-muted">
            For a better built-in voice: {navigator.platform.startsWith('Mac') ? 'System Settings → Accessibility → Spoken Content → System voice → Manage Voices, and download “Ava (Premium)” or “Zoe (Premium)”.' : 'Settings → Time & language → Speech → Add voices, and add a “Natural” English voice.'} Then restart Classmate.
          </div>
        )}
      </Panel>
    </div>
  );
}

function CalendarSettings({ state }: { state: State }) {
  const s = state.settings;
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean; account: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [client, setClient] = useState({ id: s.googleClientId, secret: '' });
  const refresh = useCallback(() => void invoke<typeof status>('calendar:status').then(setStatus), []);
  useEffect(refresh, [refresh, s.calendarAccount, s.googleClientId]);
  if (!status) return null;
  return (
    <div className="space-y-4">
      <Panel title={<span className="flex items-center gap-2"><CalendarDays size={15} className="text-[#4C8DF6]" />Google Calendar {status.connected && <Badge tone="success"><Check size={10} />Connected</Badge>}</span>} sub="Classmate reads your next 7 days so it can plan around classes and tests, and adds study blocks when you ask. For Calendar it only gets your calendar events; Classroom (below) is a separate choice.">
        {status.connected ? (
          <>
            <Row title={status.account} desc="Say “what’s on my calendar this week?” or “put a chem study block on my calendar tomorrow at 4”.">
              <button className={ghost} onClick={async () => { await invoke('calendar:disconnect'); refresh(); }}>Disconnect</button>
            </Row>
            <Row title="Put my tasks on the calendar" desc="Tasks with a day or time show up in Google Calendar and stay in step both ways: check one off here and it gets a ✓ there; move, rename or ✓ it there and it changes here.">
              <Toggle on={s.calendarTasks !== false} set={(v) => void setSettings({ calendarTasks: v })} label="Put my tasks on the calendar" />
            </Row>
          </>
        ) : (
          <div className="flex items-center gap-3">
            <button className={primary} disabled={!status.configured || busy} onClick={async () => {
              setBusy(true);
              setMsg('Finish signing in in your browser…');
              try {
                setMsg(`Connected as ${await invoke<string>('calendar:connect')}.`);
              } catch (e) {
                setMsg(errorText(e));
              } finally {
                setBusy(false);
                refresh();
              }
            }}>{busy ? 'Waiting for Google…' : 'Connect Google Calendar'}</button>
            {msg && <span className="text-[12.5px] text-ink-muted">{msg}</span>}
          </div>
        )}
      </Panel>
      <ClassroomPanel state={state} configured={status.configured} onChange={refresh} />
      <GmailPanel state={state} configured={status.configured} onChange={refresh} />
      {!status.configured && (
        <Panel title="One-time setup: your own Google sign-in" sub="This copy of Classmate doesn’t have a built-in Google sign-in yet, so you make a free one in Google Cloud. About 5 minutes, no card needed. Use the same Google account as your calendar.">
          <ol className="space-y-3">
            {GCAL_STEPS.map(([title, detail, url], i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#4C8DF6]/12 text-[11px] font-semibold text-[#2F6FDB]">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium">{title}</div>
                  <div className="mt-0.5 text-[12.5px] leading-relaxed text-ink-muted">{detail}</div>
                </div>
                {url && <button className={`${ghost} shrink-0 !px-2.5 !py-1.5 text-[12px]`} onClick={() => void invoke('open:external', url)}><ExternalLink size={12} />Open</button>}
              </li>
            ))}
          </ol>
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">
            <div><Label>Client ID</Label><input className={input} value={client.id} onChange={(e) => setClient({ ...client, id: e.target.value })} placeholder="…apps.googleusercontent.com" /></div>
            <div><Label>Client secret</Label><input className={input} type="password" value={client.secret} onChange={(e) => setClient({ ...client, secret: e.target.value })} placeholder="GOCSPX-…" /></div>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button className={primary} disabled={!/\.apps\.googleusercontent\.com$/.test(client.id.trim())} onClick={async () => { await invoke('calendar:client', { clientId: client.id.trim(), clientSecret: client.secret.trim() || null }); refresh(); }}>Save, then connect above</button>
            <span className="text-[12px] text-ink-faint">Signing in, Google may say “Google hasn’t verified this app”. It’s your own app: click <b className="font-medium">Continue</b>.</span>
          </div>
          <div className="mt-3 rounded-xl bg-paper px-3.5 py-2.5 text-[12px] leading-relaxed text-ink-muted">While your Google app is in “Testing”, Google signs you out after 7 days; Classmate tells you when to click Connect again. To stop that, open the Audience page and click <b className="font-medium">Publish app</b>.</div>
        </Panel>
      )}
    </div>
  );
}

function ClassroomPanel({ state, configured, onChange }: { state: State; configured: boolean; onChange: () => void }) {
  const s = state.settings;
  const on = s.googleScopes?.includes('classroom.coursework.me.readonly') && !!s.calendarAccount;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const school = state.school;
  const run = async (channel: 'classroom:connect' | 'classroom:sync') => {
    setBusy(true);
    setMsg(channel === 'classroom:connect' ? 'Finish signing in in your browser…' : 'Syncing…');
    try {
      setMsg(await invoke<string>(channel));
    } catch (e) {
      setMsg(errorText(e));
    } finally {
      setBusy(false);
      onChange();
    }
  };
  return (
    <Panel
      title={<span className="flex items-center gap-2"><GraduationCap size={15} className="text-[#1E8E3E]" />Google Classroom {on && <Badge tone="success"><Check size={10} />Connected</Badge>}</span>}
      sub="Classmate learns your classes, your teachers and the unit each class is on, and puts every open assignment in Tasks with its due date. Turn something in on Classroom and it’s checked off here. Read-only: Google doesn’t let outside apps turn work in, so checking a task off here never hands anything in."
    >
      {on ? (
        <>
          <Row title="Keep my classes in sync" desc={school ? `Last synced ${new Date(school.syncedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}. Every 30 minutes while Classmate is open.` : 'Every 30 minutes while Classmate is open.'}>
            <div className="flex items-center gap-2">
              <button className={ghost} disabled={busy} onClick={() => void run('classroom:sync')}>{busy ? 'Syncing…' : 'Sync now'}</button>
              <Toggle on={s.classroomSync !== false} set={(v) => void setSettings({ classroomSync: v })} label="Keep my classes in sync" />
            </div>
          </Row>
          {school?.courses.length ? (
            <div className="mt-1 divide-y divide-line border-t border-line">
              {school.courses.map((c) => {
                const open = school.works.filter((w) => w.courseId === c.id && w.state !== 'TURNED_IN' && w.state !== 'RETURNED' && (w.due === null || w.due > Date.now() - 86_400_000)).length;
                return (
                  <div key={c.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium">{c.name}</div>
                      <div className="truncate text-[12px] text-ink-muted">{[c.teachers.join(', '), c.unit ? `Unit: ${c.unit}` : '', open ? `${open} open` : ''].filter(Boolean).join(' · ')}</div>
                    </div>
                    <button className={`${ghost} shrink-0 !px-2.5 !py-1.5 text-[12px]`} onClick={() => void invoke('open:external', c.link)}><ExternalLink size={12} />Open</button>
                  </div>
                );
              })}
            </div>
          ) : null}
          {school?.error && <div className="mt-2 text-[12.5px] text-danger">{school.error}</div>}
        </>
      ) : (
        <div className="flex items-center gap-3">
          <button className={primary} disabled={!configured || busy} onClick={() => void run('classroom:connect')}>{busy ? 'Waiting for Google…' : 'Connect Google Classroom'}</button>
          <span className="text-[12.5px] text-ink-muted">{msg || 'Use your school Google account. Some schools block outside apps from Classroom; if yours does, ask IT to allow Classmate.'}</span>
        </div>
      )}
      {on && msg && <div className="mt-2 text-[12.5px] text-ink-muted">{msg}</div>}
    </Panel>
  );
}

// ---------- Memory: what Classmate knows about the student (main/memory.ts) ----------
const MEMORY_GROUPS: [MemoryGroup, string][] = [['school', 'School and classes'], ['teachers', 'Teachers'], ['coming', 'Coming up'], ['you', 'About you']];
const MEMORY_FROM: Record<NonNullable<State['memories'][number]['source']>, string> = {
  you: 'You added this', chat: 'From a chat', auto: 'Auto mode learned this', gmail: 'From your email', classroom: 'From Google Classroom', school: 'From your school info',
};

function MemoryPage({ state, go }: { state: State; go: Go }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const [add, setAdd] = useState('');
  const [err, setErr] = useState('');
  const [find, setFind] = useState('');
  const [sure, setSure] = useState(false);
  const shown = state.memories.filter((m) => !find.trim() || m.text.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <>
      <PageHeader title="Memory" sub={`What Classmate knows about you. It uses these in answers${noHands ? '' : ' and in Auto mode'}. Kept on this computer only, never on our server.`} />
      <form
        className="mb-4 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          try {
            const said = await invoke<string>('memory:add', add);
            if (/password|empty/i.test(said)) setErr(said);
            else setAdd('');
          } catch (x) {
            setErr(errorText(x));
          }
        }}
      >
        <input value={add} onChange={(e) => setAdd(e.target.value)} placeholder="Add a fact, e.g. Bio teacher: Ms. Ortiz" className={`${input} flex-1`} />
        <button className={primary} disabled={!add.trim()}><Plus size={14} />Add</button>
      </form>
      {err && <div className="-mt-2 mb-3 text-[12.5px] text-danger">{err}</div>}
      <Row title="Learn from what you tell it" desc="When you say something like “my bio teacher is Ms. Ortiz”, it’s kept here. No extra AI use.">
        <Toggle on={state.settings.learnFromChats !== false} set={(v) => void setSettings({ learnFromChats: v })} label="Learn from what you tell it" />
      </Row>
      <Row title="Learn from school email" desc={state.settings.gmailSync ? 'On. Assignments go to Tasks, teachers come here.' : 'Read-only. Assignments go to Tasks, teachers come here.'}>
        <button className={ghost} onClick={() => go('settings', 'integrations')}>{state.settings.gmailSync ? 'Manage' : 'Connect Gmail'}</button>
      </Row>
      {state.memories.length > 6 && (
        <div className="relative mt-4"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search what it knows" className={`${input} w-full pl-8`} /></div>
      )}
      {state.memories.length === 0 ? (
        <Empty icon={<Brain size={18} />} title="Nothing yet">Add a fact above, or just tell Classmate about your classes and teachers.</Empty>
      ) : (
        MEMORY_GROUPS.map(([g, label]) => {
          const rows = shown.filter((m) => memoryGroup(m.text) === g);
          if (!rows.length) return null;
          return (
            <Section key={g} title={label} className="mt-6">
              {rows.map((m) => <MemoryRow key={m.id} m={m} />)}
            </Section>
          );
        })
      )}
      {state.memories.length > 0 && (
        <div className="mt-6 flex items-center gap-3">
          <button className={`${ghost} text-danger`} onClick={() => (sure ? void invoke('memory:forgetAll').then(() => setSure(false)) : setSure(true))}><Trash2 size={13} />{sure ? 'Yes, forget everything' : 'Forget everything'}</button>
          {sure && <button className={ghost} onClick={() => setSure(false)}>Keep it</button>}
        </div>
      )}
    </>
  );
}

function MemoryRow({ m }: { m: State['memories'][number] }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const save = async () => {
    try {
      await invoke('memory:edit', { memoryId: m.id, text: edit ?? '' });
      setEdit(null);
      setErr('');
    } catch (x) {
      setErr(errorText(x));
    }
  };
  return (
    <div className="group flex items-center gap-2 border-b border-line/60 py-2 text-[13.5px] last:border-0">
      {edit === null ? (
        <div className="min-w-0 flex-1">
          <div className="truncate">{m.text}</div>
          <div className="text-[11.5px] text-ink-faint">{m.source ? MEMORY_FROM[m.source] : 'Saved earlier'} · {new Date(m.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}</div>
        </div>
      ) : (
        <div className="min-w-0 flex-1">
          <input autoFocus value={edit} onChange={(e) => setEdit(e.target.value)} onKeyDown={(e) => (e.key === 'Enter' ? void save() : e.key === 'Escape' ? setEdit(null) : undefined)} className={`${input} w-full`} />
          {err && <div className="mt-1 text-[12px] text-danger">{err}</div>}
        </div>
      )}
      {edit === null ? (
        <>
          <Tip label="Edit"><button aria-label="Edit" onClick={() => setEdit(m.text)} className={`${iconBtn} opacity-0 group-hover:opacity-100 focus:opacity-100`}><Pencil size={13} /></button></Tip>
          <Tip label="Forget this"><button aria-label="Forget" onClick={() => void invoke('memory:remove', m.id)} className={`${iconBtn} opacity-0 group-hover:opacity-100 focus:opacity-100`}><Trash2 size={13} /></button></Tip>
        </>
      ) : (
        <>
          <button className={primary} onClick={() => void save()}>Save</button>
          <button className={ghost} onClick={() => setEdit(null)}>Cancel</button>
        </>
      )}
    </div>
  );
}

function GmailPanel({ state, configured, onChange }: { state: State; configured: boolean; onChange: () => void }) {
  const s = state.settings;
  const granted = s.googleScopes?.includes('gmail.readonly') && !!s.calendarAccount;
  const on = granted && s.gmailSync;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async (channel: 'gmail:connect' | 'gmail:sync' | 'gmail:off') => {
    setBusy(true);
    setMsg(channel === 'gmail:connect' ? 'Finish signing in in your browser…' : channel === 'gmail:sync' ? 'Reading new email…' : '');
    try {
      const said = await invoke<string | void>(channel);
      setMsg(typeof said === 'string' ? said : channel === 'gmail:off' ? 'Stopped. To remove Classmate’s access fully, go to myaccount.google.com/permissions.' : '');
    } catch (e) {
      setMsg(errorText(e));
    } finally {
      setBusy(false);
      onChange();
    }
  };
  const g = state.gmail;
  return (
    <Panel
      title={<span className="flex items-center gap-2"><Mail size={15} className="text-[#D93025]" />Gmail {on && <Badge tone="success"><Check size={10} />Reading</Badge>}</span>}
      sub="Classmate reads the subject, sender and preview of your school email from the last two weeks, adds assignments to Tasks with their due dates, and keeps your teachers’ names in Memory. Read-only: it can’t send, delete or change email, and it never opens the full message. The reading happens on this computer; your email itself never goes to the AI or to our server. What it adds works like anything you add: tasks sync to your other devices, and Memory is used in answers."
    >
      {on ? (
        <>
          <Row title="Keep reading my school email" desc={g?.syncedAt ? `Last read ${new Date(g.syncedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}. Every 30 minutes while Classmate is open.` : 'Every 30 minutes while Classmate is open.'}>
            <div className="flex items-center gap-2">
              <button className={ghost} disabled={busy} onClick={() => void run('gmail:sync')}>{busy ? 'Reading…' : 'Check now'}</button>
              <button className={ghost} disabled={busy} onClick={() => void run('gmail:off')}>Stop</button>
            </div>
          </Row>
          {g?.error && <div className="mt-2 text-[12.5px] text-danger">{g.error}</div>}
          {msg && <div className="mt-2 text-[12.5px] text-ink-muted">{msg}</div>}
        </>
      ) : (
        <div className="flex items-center gap-3">
          <button className={primary} disabled={!configured || busy} onClick={() => void run('gmail:connect')}>{busy ? 'Waiting for Google…' : granted ? 'Turn on' : 'Connect Gmail'}</button>
          <span className="text-[12.5px] text-ink-muted">{msg || 'Google will say Classmate can “read your email”. That’s the read-only permission; it never sends or deletes anything.'}</span>
        </div>
      )}
    </Panel>
  );
}

const GCAL_STEPS: [string, string, string | null][] = [
  ['Create a project', 'Name it “Classmate” and click Create. Wait for the bell notification to say it’s done.', 'https://console.cloud.google.com/projectcreate'],
  ['Turn on the Google Calendar API', 'Make sure your new project is picked at the top, then click Enable.', 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com'],
  ['Turn on the Google Classroom API (for Classroom)', 'Same project, click Enable. Skip this if you only want Calendar.', 'https://console.cloud.google.com/apis/library/classroom.googleapis.com'],
  ['Turn on the Gmail API (for Gmail)', 'Same project, click Enable. Skip this if you don’t want Classmate to read school email.', 'https://console.cloud.google.com/apis/library/gmail.googleapis.com'],
  ['Set up the sign-in screen', 'Click Get started. App name: Classmate. Support email: yours. Audience: External. Contact email: yours. Agree and click Create.', 'https://console.cloud.google.com/auth/branding'],
  ['Add yourself as a test user', 'Under Test users click Add users, type your Google email, and Save.', 'https://console.cloud.google.com/auth/audience'],
  ['Create the sign-in client', 'Application type: Desktop app. Name: Classmate. Click Create, then copy the Client ID and Client secret it shows.', 'https://console.cloud.google.com/auth/clients/create'],
  ['Paste both below', 'Then click Save and Connect Google Calendar above.', null],
];

function SoundSettings({ state }: { state: State }) {
  const s = state.settings;
  return (
    <Panel title={<span className="flex items-center gap-2">Sounds</span>} sub="Kept to a minimum: Classmate only makes a sound when it heard you, needs you, finished something, or couldn’t do something." action={<div className="flex items-center gap-3"><Volume2 size={15} className="text-ink-muted" /><input type="range" min={0} max={1} step={0.05} value={s.soundVolume} onChange={(e) => void setSettings({ soundVolume: Number(e.target.value) })} className="w-28 accent-[#D85934]" aria-label="Volume" /><Toggle on={s.sounds} set={(v) => void setSettings({ sounds: v })} label="Sounds" /></div>}>
      {PICKABLE.map((p) => {
        const current = s.soundPicks[p.category] ?? p.fallback;
        return (
          <Row key={p.category} title={p.label} desc={p.role}>
            <div className="flex gap-1.5">
              {presetsIn(p.category).map((preset) => (
                <Tip key={preset.id} label={preset.description}>
                  <button
                    onClick={() => {
                      void setSettings({ soundPicks: { ...s.soundPicks, [p.category]: preset.id } });
                      preview(preset, s.soundVolume);
                    }}
                    className={`rounded-[9px] border px-2.5 py-1.5 text-[12px] transition ${current === preset.id ? 'border-ember bg-ember-soft/50 text-ink' : 'border-line text-ink-muted hover:bg-paper'}`}
                  >
                    {preset.name}
                  </button>
                </Tip>
              ))}
            </div>
          </Row>
        );
      })}
    </Panel>
  );
}

const PERM_TEXT: Record<keyof Perms, { label: string; why: string; icon: React.ReactNode }> = {
  control: { label: 'Use your mouse and keyboard', why: 'So Auto mode can move the cursor, click, switch tabs and type for you. Only when you ask it to do something on your screen. Auto mode stays off without it.', icon: <Keyboard size={15} /> },
  microphone: { label: 'Microphone', why: 'To hear “Hey Classmate” and your questions.', icon: <Mic size={15} /> },
  camera: { label: 'Camera', why: 'To look at your paper when you mention it or show it.', icon: <Camera size={15} /> },
  screen: { label: 'Screen & System Audio Recording', why: 'To see your screen when you ask, and during Auto mode. Classmate never records your computer’s audio.', icon: <Monitor size={15} /> },
  accessibility: { label: 'Accessibility', why: 'To click links and buttons, move the cursor and type for you, on Auto and off it. Without it macOS quietly ignores every click.', icon: <MousePointer2 size={15} /> },
  browsers: { label: 'Read the page address', why: 'So Auto mode can check it’s really your school’s site before it signs you in. macOS asks once for each browser that’s open.', icon: <Link2 size={15} /> },
};
/** Which rows this computer has: reading the browser's address needs its own switch only on macOS, and the Mac App
 *  Store copy can't have it at all ('restricted': listed under "Not in the App Store version" instead). */
const permKeys = (mac: boolean, p?: Perms | null) => (Object.keys(PERM_TEXT) as (keyof Perms)[]).filter((k) => (mac || k !== 'browsers') && p?.[k] !== 'restricted');
function PermissionSettings({ platform }: { platform: string }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const [p, setP] = useState<Perms | null>(null);
  const dist = useDistribution();
  const storeLimits = dist?.channel === 'mas' ? Object.values(dist.capabilities).flatMap((c) => (c.state === 'unavailable' && c.userFacing && c.reason ? [c.reason] : [])) : [];
  const pageTest = dist?.capabilities.pageAccessibility?.state !== 'unavailable';
  const [asked, setAsked] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const [fix, setFix] = useState<Partial<Record<keyof Perms, 'busy' | 'done' | 'manual'>>>({});
  const [restart, setRestart] = useState(false);
  const [test, setTest] = useState<{ busy?: boolean; ok?: boolean; line?: string; fix?: 'accessibility' | 'accessibility-stale' }>({});
  const runTest = async () => {
    setTest({ busy: true });
    const r = await invoke<{ ok: boolean; line: string; fix?: 'accessibility' | 'accessibility-stale' }>('permissions:testPage').catch((e) => ({ ok: false, line: String((e as Error).message || e) }));
    setTest(r);
  };
  const refresh = useCallback(() => {
    void invoke<Perms>('permissions:status').then(setP);
    void invoke<boolean>('permissions:screenRestart').then(setRestart).catch(() => {});
  }, []);
  // "On in System Settings, off here": macOS kept a switch from an older Classmate build. Clear it and ask again.
  const repair = async (k: keyof Perms) => {
    setFix((f) => ({ ...f, [k]: 'busy' }));
    setAsked((a) => new Set(a).add(k));
    const ok = await invoke<boolean>('permissions:reset', k).catch(() => false);
    setFix((f) => ({ ...f, [k]: ok ? 'done' : 'manual' }));
    refresh();
  };
  useEffect(() => {
    refresh();
    // System Settings is another app: poll while this page is open so a switch flipped there shows up here.
    const t = window.setInterval(refresh, 1500);
    window.addEventListener('focus', refresh);
    return () => (window.clearInterval(t), window.removeEventListener('focus', refresh));
  }, [refresh]);
  if (!p) return null;
  const mac = platform === 'darwin';
  // Switched on in System Settings, but macOS only tells Classmate after a restart (or it was just asked and still off).
  const needsRestart = mac && (restart || (asked.has('screen') && p.screen !== 'granted'));
  return (
    <Panel
      title="Permissions"
      sub={mac ? 'macOS asks once for each. Screen recording and Accessibility are switched on in System Settings → Privacy & Security; Classmate opens the right pages for you.' : platform === 'win32' ? 'Windows asks for the microphone and camera in Settings → Privacy.' : 'Nothing to grant on this system.'}
      action={permKeys(mac, p).some((k) => p[k] !== 'granted' && p[k] !== 'unknown') ? <button className={accent} disabled={all} onClick={async () => { setAll(true); setAsked(new Set(Object.keys(PERM_TEXT))); try { await invoke('permissions:requestAll'); } finally { setAll(false); refresh(); } }}>{all ? 'Asking…' : 'Turn on all'}</button> : <Badge tone="success"><Check size={10} />All on</Badge>}
    >
      <div className="mb-3 flex items-start gap-2.5 rounded-xl bg-paper px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-muted">
        <Lock size={14} className="mt-0.5 shrink-0 text-ink" />
        <div><b className="font-medium text-ink">We don’t see any of your information.</b> Classmate only looks when you ask{noHands ? '' : ' (or while Auto mode is doing a job you started)'}. “Hey Classmate” is heard on this computer and nothing is recorded in the background. Your questions go straight from this computer to the AI you picked. Nothing is sold or used for ads.</div>
      </div>
      {mac && !noHands && (() => {
        // Everything Classmate's mouse and keyboard need, in one place: what's left, in the order to switch it on.
        // Clicking and typing need your OK and Accessibility; Auto mode also needs Screen Recording to see; reading the
        // page address (Chrome, Safari…) is only for automatic sign-ins.
        const need = (['control', 'accessibility', 'screen', 'browsers'] as const).filter((k) => p[k] !== 'granted' && p[k] !== 'restricted' && !(k === 'browsers' && p[k] === 'unknown'));
        return (
          <div className={`mb-3 flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[12.5px] leading-relaxed ${need.some((k) => k !== 'browsers') ? 'bg-ember-soft text-ink' : 'bg-paper text-ink-muted'}`}>
            <MousePointer2 size={14} className="mt-0.5 shrink-0 text-ink" />
            <div>
              <b className="font-medium text-ink">Mouse and keyboard.</b>{' '}
              {need.length === 0
                ? 'All set: Classmate can click, type, scroll and drag in your apps when you ask. Test it below anytime.'
                : <>Still to switch on: {need.map((k) => PERM_TEXT[k].label).join(', ')}. Click <b>Turn on</b> on each row below; Classmate opens the right page in System Settings and this list updates by itself.{need.length === 1 && need[0] === 'browsers' ? ' Clicking and typing already work; this one is only for automatic sign-ins.' : ''}</>}
            </div>
          </div>
        );
      })()}
      {storeLimits.length > 0 && (
        <div className="mb-3 rounded-xl border border-line px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-muted">
          <b className="font-medium text-ink">Not in the App Store version.</b> Apple’s rules for App Store apps keep these off:
          <ul className="mt-1.5 list-disc space-y-1 pl-4">{storeLimits.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      )}
      {permKeys(mac, p).map((k) => (
        <Row key={k} title={<span className="flex items-center gap-2"><span className="text-ink-muted">{PERM_TEXT[k].icon}</span>{PERM_TEXT[k].label}</span>} desc={k === 'browsers' && p[k] === 'unknown' ? 'Open your browser (Chrome, Safari, Edge…), then click Check, and allow Classmate when macOS asks.' : k === 'screen' && noHands ? 'To see your screen when you ask. Classmate never records your computer’s audio.' : PERM_TEXT[k].why}>
          {k === 'control' && p[k] === 'granted' ? <span className="flex items-center gap-2"><Badge tone="success"><Check size={10} />On</Badge><button className="text-[12px] text-ink-muted hover:text-ink" onClick={() => void invoke('permissions:revokeControl').then(refresh)}>Turn off</button></span> : p[k] === 'granted' ? <Badge tone="success"><Check size={10} />On</Badge> : <button className={ghost} onClick={() => (setAsked((a) => new Set(a).add(k)), void invoke('permissions:request', k).then(refresh))}>{k === 'browsers' && p[k] === 'unknown' ? 'Check' : 'Turn on'}</button>}
        </Row>
      ))}
      {mac && (['screen', 'accessibility'] as const).filter((k) => p[k] !== 'granted' && p[k] !== 'restricted').map((k) => ( // App Store copy: Accessibility doesn't exist there, so nothing to repair
        <div key={`fix-${k}`} className="mt-2 flex items-start gap-3 rounded-xl border border-line px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-muted">
          <CircleAlert size={14} className="mt-0.5 shrink-0 text-ember" />
          <div className="flex-1">
            {fix[k] === 'done' ? (
              <><b className="font-medium text-ink">Done: macOS forgot the old switch.</b> In the System Settings window that just opened, switch Classmate on again{k === 'screen' ? ', then click Quit & Reopen when macOS asks' : ''}.</>
            ) : fix[k] === 'manual' ? (
              <><b className="font-medium text-ink">Couldn’t reset it automatically.</b> In System Settings → Privacy &amp; Security → {k === 'screen' ? 'Screen & System Audio Recording' : 'Accessibility'}, click Classmate, click the <b>−</b> button below the list, then click <b>Turn on</b> here.</>
            ) : (
              <><b className="font-medium text-ink">{PERM_TEXT[k].label} already on in System Settings but still off here{k === 'screen' ? ', even after restarting Classmate' : ''}?</b> macOS is holding a switch from an older version of Classmate. Fix it clears that and asks again.</>
            )}
          </div>
          {fix[k] !== 'done' && fix[k] !== 'manual' && <button className={ghost} disabled={fix[k] === 'busy'} onClick={() => void repair(k)}>{fix[k] === 'busy' ? 'Fixing…' : 'Fix it'}</button>}
        </div>
      ))}
      {mac && pageTest && (
        <div className="mt-2 flex items-start gap-3 rounded-xl border border-line px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-muted">
          <MousePointer2 size={14} className={`mt-0.5 shrink-0 ${test.ok === false ? 'text-ember' : 'text-ink'}`} />
          <div className="flex-1">
            <b className="font-medium text-ink">Test the mouse and keyboard.</b>{' '}
            {test.line ?? 'Click Test: Classmate nudges the pointer a few points to check macOS lets its clicks and typing through, then reads the page in Chrome or Safari (if one is open) the way it does before a click, and tells you if anything is in the way.'}
          </div>
          <span className="flex shrink-0 items-center gap-2">
            {test.fix === 'accessibility-stale' && <button className={ghost} disabled={fix.accessibility === 'busy'} onClick={() => void repair('accessibility')}>{fix.accessibility === 'busy' ? 'Fixing…' : 'Fix it'}</button>}
            {test.fix === 'accessibility' && <button className={ghost} onClick={() => (setAsked((a) => new Set(a).add('accessibility')), void invoke('permissions:request', 'accessibility').then(refresh))}>Turn on</button>}
            <button className={ghost} disabled={test.busy} onClick={() => void runTest()}>{test.busy ? 'Testing…' : test.line ? 'Test again' : 'Test'}</button>
          </span>
        </div>
      )}
      {mac && (
        <div className={`mt-4 flex items-start gap-3 rounded-xl px-3.5 py-3 text-[12.5px] leading-relaxed ${needsRestart ? 'bg-ember-soft text-ink' : 'bg-paper text-ink-muted'}`}>
          <RotateCw size={14} className="mt-0.5 shrink-0" />
          <div className="flex-1">
            {restart ? <><b className="font-medium">Screen recording is on.</b> macOS only lets Classmate use it after a restart. Restart once and you’re set; your setup is kept.</> : <>After you switch on Screen &amp; System Audio Recording, macOS may say Classmate has to <b>Quit &amp; Reopen</b>. That’s normal: click it, and Classmate opens right back here with your setup kept. {needsRestart && 'Switched it on but it still says off? Restart Classmate once.'}</>}
          </div>
          {needsRestart && <button className={primary} onClick={() => void invoke('app:relaunch')}>Restart Classmate</button>}
        </div>
      )}
    </Panel>
  );
}

// ---------- Classmate account ----------
// Sign in and sign up are one flow: email → 6-digit code → (new email only) age range + agree → done.
// What the server keeps is spelled out on the page, and it has to stay literally true (supabase/functions/api/rules.ts).
type Device = { id: string; platform: string; appVersion: string | null; createdAt: string; lastUsedAt: string; current: boolean };
const GRADE_LABEL: Record<string, string> = { '6': '6th grade', '7': '7th grade', '8': '8th grade', '9': '9th grade (freshman)', '10': '10th grade (sophomore)', '11': '11th grade (junior)', '12': '12th grade (senior)', college: 'College', other: 'Something else' };
const PLATFORM_LABEL: Record<string, string> = { mac: 'Mac', windows: 'Windows PC', linux: 'Linux', web: 'Web browser' };

// ---------- guests: Notes and Tasks only; everything else asks for a free account ----------
const LOCKED: Tab[] = ['home', 'inbox', 'voice', 'auto', 'links', 'logins'];
const WALL: Partial<Record<Tab, { title: string; line: string }>> = {
  home: { title: 'Make your free account to start', line: 'Right now you’re a guest: Notes and Tasks work, and that’s it. Your account turns on the rest.' },
  inbox: { title: 'Notifications need an account', line: 'What Classmate finished, and anything it needs from you, shows up here once you’re signed in.' },
  voice: { title: 'Classmate Voice needs an account', line: 'Talk instead of type in any app, about 3× faster. It still runs on your computer; the account just turns it on.' },
  auto: { title: 'Auto mode needs an account', line: 'Hand Classmate an assignment and walk away: it finds the work, opens the doc and does the busywork.' },
  links: { title: 'Links need an account', line: 'Paste all your school links once and open any of them by name.' },
  logins: { title: 'Logins need an account', line: 'Save your school sign-ins (encrypted on this computer) so Auto mode can get into Classroom and Canvas.' },
};
const UNLOCKS = [
  ['Ask Classmate anything', 'Say “Hey Classmate” or use the shortcut from any app.'],
  ['Auto mode', 'Hand off an assignment and walk away.'],
  ['Classmate Voice', 'Talk instead of type, anywhere.'],
  ['Your iPhone and the web', 'Tasks and your timer stay the same everywhere you sign in.'],
  ['Quizzes, links, logins, notifications', 'All of it, free.'],
] as const;

function GuestWall({ tab, go }: { tab: Tab; go: Go }) {
  const cfg = useAccountConfig();
  const noHands = useNoHands();
  const unlocks = noHands ? UNLOCKS.filter(([t]) => t !== 'Auto mode').map(([t, d]) => (t.includes('logins') ? (['Quizzes, links, notifications', d] as const) : ([t, d] as const))) : UNLOCKS;
  const w = WALL[tab] ?? WALL.home!;
  return (
    <>
      <PageHeader title={w.title} sub={w.line} />
      <div className="mb-5 grid gap-x-6 gap-y-2.5 rounded-2xl border border-line bg-surface px-5 py-4 sm:grid-cols-2">
        {unlocks.map(([t, d]) => (
          <div key={t} className="flex items-start gap-2.5"><Check size={14} className="mt-0.5 shrink-0 text-ember" /><div className="text-[13px] leading-snug"><b className="font-medium text-ink">{t}.</b> <span className="text-ink-muted">{d}</span></div></div>
        ))}
      </div>
      {cfg && <SignIn site={cfg.site} />}
      <p className="mt-4 text-[12.5px] text-ink-faint">
        Not now? <button className="font-medium text-ink underline decoration-line underline-offset-2" onClick={() => go('notes')}>Keep using Notes</button> and <button className="font-medium text-ink underline decoration-line underline-offset-2" onClick={() => go('tasks')}>Tasks</button> as a guest. Under 13? Accounts are 13+, so Notes and Tasks are what you get for now.
      </p>
    </>
  );
}

/** The one-line reminder on the pages a guest can use. */
function GuestBar({ go }: { go: Go }) {
  const noHands = useNoHands();
  return (
    <button onClick={() => go('home')} className="mb-5 flex w-full items-center gap-3 rounded-xl border border-ember/25 bg-ember-soft/40 px-4 py-2.5 text-left transition hover:border-ember/50">
      <Lock size={14} className="shrink-0 text-ember" />
      <span className="flex-1 text-[13px] text-ink-muted"><b className="font-medium text-ink">You’re using Classmate as a guest.</b> Make a free account to ask Classmate, use {noHands ? '' : 'Auto mode, '}Classmate Voice and sync to your iPhone.</span>
      <span className="text-[12.5px] font-medium text-ember">Make my account</span>
    </button>
  );
}

function useAccountConfig() {
  const [c, setC] = useState<{ configured: boolean; site: string } | null>(null);
  useEffect(() => void invoke<{ configured: boolean; site: string }>('account:configured').then(setC), []);
  return c;
}

function SignIn({ site }: { site: string }) {
  const [step, setStep] = useState<'email' | 'code' | 'about'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [ticket, setTicket] = useState('');
  const [age, setAge] = useState<'' | 'under13' | '13-17' | '18+'>('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    try {
      await fn();
    } catch (e) {
      setMsg(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const send = () => run(async () => {
    await invoke('account:start', { email });
    setStep('code');
    setCode('');
  });
  const check = (c = code) => run(async () => {
    const r = await invoke<{ done?: true; ticket?: string }>('account:verify', { email, code: c });
    if (r.ticket) {
      setTicket(r.ticket);
      setStep('about');
    }
  });
  const create = () => run(async () => {
    await invoke('account:signup', { email, ticket, ageBand: age, agree });
  });
  const link = (path: string, label: string) => (site ? <button type="button" className="font-medium text-ink underline decoration-line underline-offset-2" onClick={() => void invoke('open:external', `${site}${path}`)}>{label}</button> : <b className="font-medium text-ink">{label}</b>);
  return (
    <Panel title={step === 'about' ? 'One last thing' : 'Sign in or make an account'} sub={step === 'email' ? 'We email you a 6-digit code. No password to remember.' : step === 'code' ? <>We sent a code to <b className="font-medium text-ink">{email.trim()}</b>. It works for 10 minutes.</> : 'This email is new to Classmate, so this makes your account.'}>
      {step === 'email' && (
        <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), void send())}>
          <input autoFocus type="email" autoComplete="email" className={`${input} flex-1`} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
          <button className={accent} disabled={busy || !email.trim()}>{busy ? 'Sending…' : 'Email me a code'}</button>
        </form>
      )}
      {step === 'code' && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => (e.preventDefault(), void check())}>
          <input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={7} className={`${input} w-40 text-center font-mono text-[18px] tracking-[0.3em]`} value={code}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(v);
              if (v.length === 6 && !busy) void check(v); // pasting the code signs you straight in
            }} placeholder="000000" />
          <button className={accent} disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
          <button type="button" className={ghost} disabled={busy} onClick={() => void send()}>Send a new code</button>
          <button type="button" className="px-2 text-[12.5px] text-ink-faint hover:text-ink" onClick={() => (setStep('email'), setMsg(''))}>Use a different email</button>
        </form>
      )}
      {step === 'about' && (
        <div className="space-y-4">
          <div>
            <Label>How old are you?</Label>
            <div className="flex flex-wrap gap-2">
              {([['under13', 'Under 13'], ['13-17', '13 to 17'], ['18+', '18 or older']] as const).map(([v, l]) => (
                <button key={v} type="button" onClick={() => setAge(v)} className={`rounded-[9px] border px-3.5 py-2 text-[13px] ${age === v ? 'border-ember bg-ember-soft font-medium text-ink' : 'border-line text-ink-muted hover:text-ink'}`}>{l}</button>
              ))}
            </div>
            {age === 'under13' && <div className="mt-2 text-[12.5px] leading-relaxed text-ink-muted">Classmate accounts are for students 13 and older. You can still use Notes and Tasks on this computer without one: continue as a guest.</div>}
          </div>
          <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-ink-muted">
            <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I agree to the {link('/terms', 'Terms')} and the {link('/privacy', 'Privacy Policy')}.{age === '13-17' && ' If you’re under 18, check them with a parent or guardian.'}</span>
          </label>
          <button className={accent} disabled={busy || !agree || (age !== '13-17' && age !== '18+')} onClick={() => void create()}>{busy ? 'Making your account…' : 'Make my account'}</button>
        </div>
      )}
      {msg && <div className="mt-3 flex items-start gap-2 text-[12.5px] text-ember"><CircleAlert size={13} className="mt-0.5 shrink-0" />{msg}</div>}
    </Panel>
  );
}

function AccountSettings({ state, onboarding }: { state: State; onboarding?: boolean }) {
  const cfg = useAccountConfig();
  const a = state.account;
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [msg, setMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const loadDevices = useCallback(() => void invoke<Device[]>('account:devices').then(setDevices).catch(() => setDevices(null)), []);
  useEffect(() => {
    if (!a) return;
    void invoke('account:refresh').catch(() => {});
    loadDevices();
  }, [a?.id, loadDevices]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn: () => Promise<unknown>, done?: string) => {
    setMsg('');
    try {
      await fn();
      if (done) setMsg(done);
    } catch (e) {
      setMsg(errorText(e));
    }
  };
  if (!cfg) return null;
  if (!cfg.configured) return <Panel title="Classmate account"><div className="text-[13px] leading-relaxed text-ink-muted">Accounts aren’t switched on in this version of Classmate yet. Everything works without one.</div></Panel>;
  const stored = (
    <Panel className="mt-4" title="What your account keeps" sub="Only what’s needed to sign you in and keep your tasks, timer and setup the same on every device.">
      <div className="space-y-2 text-[12.5px] leading-relaxed text-ink-muted">
        <p><b className="font-medium text-ink">On our server:</b> your age range (13–17 or 18+), when you agreed to the Terms, your grade and daily focus goal if you set them, your Classmate switches (sounds, voice speed, Pomodoro lengths, Classmate Voice on or off, and the like), minutes of finished Pomodoro focus per day, how many answers Classmate gave you each day (counts only), which kinds of device are signed in (Mac, Windows, iPhone, web) with the app version, and a sign-in log (codes sent, sign-ins and sign-outs, with the device kind and time; never your email or IP).</p>
        <p><b className="font-medium text-ink">Your tasks and timer:</b> each task’s title, due time and whether it’s done, and the timer you’re running, so they’re the same on your Mac, iPhone and the web. Delete a task and its words leave our server at once.</p>
        <p><b className="font-medium text-ink">Not your email address.</b> We keep a scrambled fingerprint of it that can’t be turned back into the address. The mailbox that sends our codes (Gmail, for now) sees the address only to deliver the code.</p>
        <p><b className="font-medium text-ink">Only on this computer:</b> your name, notes, memories, school, classes, teachers, saved logins, API keys, your email, and everything you ask or show Classmate.</p>
      </div>
    </Panel>
  );
  if (!a) return (<><SignIn site={cfg.site} />{!onboarding && stored}</>);
  const week = a.focus.filter((f) => f.day >= localDay(Date.now() - 6 * 86_400_000)).reduce((n, f) => n + f.minutes, 0);
  return (
    <>
      <Panel title="Classmate account" action={<button className={ghost} onClick={() => void act(() => invoke('account:signout'))}>Sign out</button>}>
        <Row title={<span className="flex items-center gap-2">{a.email}<Badge tone="success"><Check size={10} />Signed in</Badge></span>} desc={`Age ${a.ageBand === '18+' ? '18 or older' : '13 to 17'}. Your tasks, timer, settings and focus time are the same everywhere you sign in.`} />
        <Row title="Grade" desc="Helps Classmate pitch explanations at your level.">
          <select className={`${input} w-60`} value={a.grade ?? ''} onChange={(e) => void act(() => invoke('account:profile', { grade: e.target.value || null }))}>
            <option value="">Not set</option>
            {Object.entries(GRADE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Row>
        <Row title="Daily focus goal" desc={`Finished Pomodoro time in the last 7 days: ${week >= 60 ? `${Math.floor(week / 60)} h ${week % 60} min` : `${week} min`}.`}>
          <select className={`${input} w-60`} value={a.focusGoalMin ?? ''} onChange={(e) => void act(() => invoke('account:profile', { focusGoalMin: e.target.value ? Number(e.target.value) : null }))}>
            <option value="">No goal</option>
            {[30, 50, 75, 100, 125, 150, 200, 250].map((m) => <option key={m} value={m}>{m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}` : `${m} min`} a day</option>)}
          </select>
        </Row>
      </Panel>
      <Panel className="mt-4" title="Signed in on" sub="Sign out a computer or browser you don’t use any more.">
        {!devices ? <div className="text-[13px] text-ink-faint">Loading…</div> : devices.map((d) => (
          <Row key={d.id} title={<span className="flex items-center gap-2">{PLATFORM_LABEL[d.platform] ?? d.platform}{d.current && <Badge>This one</Badge>}</span>} desc={`${d.appVersion ? `Classmate ${d.appVersion}. ` : ''}Last used ${new Date(d.lastUsedAt).toLocaleDateString()}.`}>
            {!d.current && <button className={ghost} onClick={() => void act(async () => (await invoke('account:revoke', d.id), loadDevices()))}>Sign out</button>}
          </Row>
        ))}
      </Panel>
      {stored}
      <Panel className="mt-4" title="Your data">
        <Row title="Download what we keep" desc="A file with everything your account holds on our server."><button className={ghost} onClick={() => void act(() => invoke('account:export'))}><Download size={13} />Download</button></Row>
        <Row title="Delete my account" desc="Removes everything above from our server right away. Your notes, tasks and settings on this computer stay.">
          {confirmDelete ? (
            <span className="flex gap-2">
              <button className={ghost} onClick={() => setConfirmDelete(false)}>Keep it</button>
              <button className="rounded-[9px] bg-ember px-3 py-1.5 text-[13px] font-medium text-white" onClick={() => void act(() => invoke('account:delete'), 'Your account is deleted.')}>Delete for good</button>
            </span>
          ) : <button className={ghost} onClick={() => setConfirmDelete(true)}><Trash2 size={13} />Delete account</button>}
        </Row>
      </Panel>
      {msg && <div className="mt-3 text-[12.5px] text-ink-muted">{msg}</div>}
    </>
  );
}

// ---------- first run ----------
// The step lives in settings (not component state), so quitting mid-setup — macOS's "Quit & Reopen" after
// granting Screen Recording, a crash, a restart — resumes at the same step instead of starting over.
const STEPS = ['name', 'account', 'ai', 'voice', 'permissions', 'calendar', 'ready'] as const;
const STEP_TITLE: Record<(typeof STEPS)[number], string> = { account: 'Account', name: 'You', ai: 'AI', voice: 'Voice', permissions: 'Permissions', calendar: 'Calendar', ready: 'Ready' };
function Onboarding({ state, platform }: { state: State; platform: string }) {
  const noHands = useNoHands(); // Mac App Store copy: no Auto mode to mention
  const s = state.settings;
  const step = Math.min(Math.max(0, s.onboardingStep), STEPS.length - 1);
  const [name, setName] = useState(s.name);
  const cur = STEPS[step];
  const go = (n: number) => void setSettings({ onboardingStep: n });
  const next = () => (step < STEPS.length - 1 ? go(step + 1) : void setSettings({ onboarded: true, onboardingStep: 0 }));
  const mac = platform === 'darwin';
  const [film, setFilm] = useState(false);
  return (
    <div className="flex h-full bg-paper">
      {film && <IntroFilm onDone={(watched) => (setFilm(false), watched && !s.introSeen && void setSettings({ introSeen: true }))} />}
      <aside className={`drag flex w-[260px] shrink-0 flex-col border-r border-line bg-[#F5F5F2] px-6 pb-6 ${mac ? 'pt-14' : 'pt-8'}`}>
        <div className="mb-10 flex items-center gap-2.5"><ClassmateMarkSeal progress={1} size={24} /><span className="text-[15px] font-semibold">Classmate</span></div>
        <ol className="space-y-1">
          {STEPS.map((k, i) => (
            <li key={k}>
              <button onClick={() => i < step && go(i)} disabled={i > step} className={`no-drag flex w-full items-center gap-3 rounded-[9px] px-2 py-2 text-left text-[13px] ${i === step ? 'font-medium text-ink' : i < step ? 'text-ink-muted hover:bg-ink/[0.04]' : 'text-ink-faint'}`}>
                <span className={`grid h-5 w-5 place-items-center rounded-full text-[10.5px] font-semibold ${i < step ? 'bg-success text-white' : i === step ? 'bg-ember text-white' : 'border border-line bg-surface text-ink-faint'}`}>{i < step ? <Check size={11} /> : i + 1}</span>
                {STEP_TITLE[k]}
              </button>
            </li>
          ))}
        </ol>
        <div className="flex-1" />
        <button onClick={() => setFilm(true)} className="no-drag mb-4 flex items-center gap-2 rounded-[9px] px-2 py-2 text-left text-[13px] text-ink-muted hover:bg-ink/[0.04] hover:text-ink"><Play size={13} className="text-ember" />Watch the intro</button>
        <div className="text-[11.5px] leading-relaxed text-ink-faint">Your progress is saved. If macOS asks Classmate to quit and reopen, you’ll come straight back to this step.</div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full max-w-[640px] flex-col justify-center px-10 py-12">
          <div className="mb-2 text-[12px] font-medium text-ember">Step {step + 1} of {STEPS.length}</div>
          {cur === 'name' && (
            <>
              <PageHeader title="Hi, I’m Classmate." sub="I live in the corner of your screen. Say “Hey Classmate” from any app and I answer out loud, look at your paper or screen when I need to, and can take over multi-step jobs while you’re away." />
              <Label>What should I call you?</Label>
              <input autoFocus className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="First name" onKeyDown={(e) => e.key === 'Enter' && name.trim() && (void setSettings({ name: name.trim() }), next())} />
            </>
          )}
          {cur === 'account' && (<><PageHeader title="Make your free Classmate account" sub={`It’s what turns Classmate on: asking it anything, ${noHands ? '' : 'Auto mode, '}Classmate Voice, and your tasks and timer on your iPhone and the web. Your notes and questions stay on this computer either way.`} /><AccountSettings state={state} onboarding /></>)}
          {cur === 'ai' && (<><PageHeader title="Choose your AI" sub={noHands ? 'A free Gemini key runs everything. Claude is optional.' : 'A free Gemini key runs everything, Auto mode included. Claude is optional.'} /><AiSettings state={state} /></>)}
          {cur === 'voice' && (<><PageHeader title="Give Classmate a voice" sub="Fish Audio sounds like a person and is free. Skip it and Classmate uses the best voice on this computer." /><VoiceSettings state={state} /></>)}
          {cur === 'permissions' && (<><PageHeader title="Let Classmate see and help" sub="Each one is only used for what it says. You can change them any time." /><PermissionSettings platform={platform} /></>)}
          {cur === 'calendar' && (<><PageHeader title="Connect your calendar" sub="Optional. Classmate plans around your classes and tests, and adds study blocks when you ask." /><CalendarSettings state={state} /></>)}
          {cur === 'ready' && (
            <>
              <PageHeader title="You’re set." sub={<>Classmate now lives at the bottom of your screen, over every app. Say <b className="font-medium text-ink">“Hey Classmate”</b> or press <Kbd>{shortcutLabel(s.summonShortcut, mac)}</Kbd> from any app.</>} />
              {s.classmateVoice === 'unasked' && !CLASSMATE_VOICE_PAUSED && <div className="mb-4"><ClassmateVoiceAsk compact seen={s.voiceIntroSeen} /></div>}
              <Panel>
                <Row title="Open when I log in" desc="Starts quietly as the corner icon, ready when you are."><Toggle on={s.openAtLogin} set={(v) => void setSettings({ openAtLogin: v })} label="Open at login" /></Row>
                <Row title="Always-on icon" desc="The small Classmate icon at the bottom of your screen. Click it any time to talk or type."><Toggle on={s.showOrb} set={(v) => void setSettings({ showOrb: v })} label="Always-on icon" /></Row>
              </Panel>
            </>
          )}
          <div className="mt-8 flex items-center gap-2">
            {step > 0 && <button className={ghost} onClick={() => go(step - 1)}>Back</button>}
            {(cur !== 'account' || state.account) && <button className={accent} onClick={() => { if (cur === 'name' && name.trim()) void setSettings({ name: name.trim() }); next(); }}>{cur === 'ready' ? 'Start using Classmate' : 'Continue'}<ArrowRight size={14} /></button>}
            {cur === 'account' && !state.account && <button className="px-3 text-[13px] text-ink-faint hover:text-ink" onClick={next}>Continue as a guest (Notes and Tasks only)</button>}
            {cur !== 'name' && cur !== 'ready' && cur !== 'account' && <button className="px-3 text-[13px] text-ink-faint hover:text-ink" onClick={next}>Skip for now</button>}
          </div>
        </div>
      </main>
    </div>
  );
}
