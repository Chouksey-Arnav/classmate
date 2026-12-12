// Classmate's home base: everything the hub creates lives here (notes and briefings, tasks, saved links, logins,
// Auto runs, the inbox) plus Settings. First launch plays the Classmate launch sequence, then a short setup.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, Bot, Check, ChevronRight, Copy, ExternalLink, Inbox as InboxIcon, KeyRound, Link2, ListChecks, Lock, NotebookPen, Play, Plus, Settings as Cog, ShieldCheck, Sparkles, Square, Trash2, Volume2 } from 'lucide-react';
import { LaunchSequenceOverlay } from '../brand/components/LaunchSequenceOverlay.tsx';
import { ClassmateMarkSeal } from '../brand/components/StepSettlementStage.tsx';
import { SOUND_PRESETS } from '../brand/animation/differentSoundsEngine.ts';
import { formatWhen } from '../../../../mobile/src/lib/plan/when.ts';
import type { Note, Run, State } from '../../shared/types.ts';
import { errorText, invoke, on, useAppState } from '../lib/api.ts';
import { PICKABLE, presetsIn, preview } from '../lib/sound.ts';
import { Markdown } from '../components/Markdown.tsx';
import { Visual } from '../components/Visual.tsx';
import { extractRich, segments } from '../../../../mobile/src/lib/ai/rich.ts';

type Tab = 'home' | 'notes' | 'tasks' | 'links' | 'logins' | 'auto' | 'inbox' | 'settings';
const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'home', label: 'Home', icon: <Sparkles size={16} /> },
  { id: 'notes', label: 'Notes', icon: <NotebookPen size={16} /> },
  { id: 'tasks', label: 'Tasks', icon: <ListChecks size={16} /> },
  { id: 'auto', label: 'Auto', icon: <Bot size={16} /> },
  { id: 'links', label: 'Links', icon: <Link2 size={16} /> },
  { id: 'logins', label: 'Logins', icon: <KeyRound size={16} /> },
  { id: 'inbox', label: 'Inbox', icon: <InboxIcon size={16} /> },
  { id: 'settings', label: 'Settings', icon: <Cog size={16} /> },
];

export function AppShell() {
  const state = useAppState();
  const [tab, setTab] = useState<Tab>('home');
  const [noteId, setNoteId] = useState<string | null>(null);
  const [intro, setIntro] = useState(false);
  const [platform, setPlatform] = useState('darwin');
  useEffect(() => void (document.body.className = 'solid'), []);
  useEffect(() => void invoke<string>('platform').then(setPlatform), []);
  useEffect(() => on('app:tab', (t: Tab) => TABS.some((x) => x.id === t) && setTab(t)), []);
  useEffect(() => {
    if (state && !state.settings.onboarded && !sessionStorage.getItem('cm.introShown')) {
      sessionStorage.setItem('cm.introShown', '1');
      setIntro(true);
    }
  }, [state]);
  // A new briefing opens straight to it.
  const newestBriefing = state?.notes.find((n) => n.source === 'briefing')?.id;
  useEffect(() => {
    if (tab === 'notes' && newestBriefing && !noteId) setNoteId(newestBriefing);
  }, [tab, newestBriefing, noteId]);

  if (!state) return null;
  const unread = state.inbox.filter((i) => !i.read).length;
  const running = state.runs.some((r) => r.status === 'running' || r.status === 'waiting' || r.status === 'paused');
  const mac = platform === 'darwin';

  return (
    <div className="flex h-full bg-paper text-ink">
      {intro && <LaunchSequenceOverlay darkMode={false} onEnterApp={() => setIntro(false)} />}
      <nav className={`drag flex w-[210px] shrink-0 flex-col border-r border-line bg-[#F4F4F0] px-3 pb-3 ${mac ? 'pt-11' : 'pt-4'}`}>
        <div className="mb-5 flex items-center gap-2 px-2">
          <ClassmateMarkSeal progress={1} size={24} />
          <span className="text-[16px] font-semibold tracking-tight">Classmate</span>
        </div>
        <div className={`no-drag space-y-0.5 ${state.settings.onboarded ? '' : 'pointer-events-none opacity-40'}`}>
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13.5px] ${tab === t.id ? 'bg-surface font-medium shadow-sm' : 'text-ink-muted hover:bg-ink/[0.04]'}`}>
              {t.icon}
              <span className="flex-1 text-left">{t.label}</span>
              {t.id === 'inbox' && unread > 0 && <span className="rounded-full bg-ember px-1.5 text-[11px] font-semibold text-white">{unread}</span>}
              {t.id === 'auto' && running && <span className="h-2 w-2 animate-pulse rounded-full bg-ember" />}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <button onClick={() => void invoke('presence:focus', { focus: true })} className="no-drag rounded-xl border border-line bg-surface px-3 py-2.5 text-left text-[12.5px] text-ink-muted hover:border-ember/40">
          <div className="font-medium text-ink">Hey Classmate</div>
          <div>{mac ? '⌥ ⇧ Space' : 'Alt + Shift + Space'} from anywhere</div>
        </button>
      </nav>
      <main className="min-w-0 flex-1 overflow-y-auto">
        {!state.settings.onboarded && !intro ? (
          <Onboarding state={state} platform={platform} />
        ) : (
          <div className="mx-auto max-w-[860px] px-8 py-8">
            {tab === 'home' && <Home state={state} go={setTab} openNote={(id) => (setNoteId(id), setTab('notes'))} mac={mac} />}
            {tab === 'notes' && <Notes state={state} noteId={noteId} setNoteId={setNoteId} />}
            {tab === 'tasks' && <Tasks state={state} />}
            {tab === 'auto' && <Auto state={state} openNote={(id) => (setNoteId(id), setTab('notes'))} />}
            {tab === 'links' && <Links state={state} />}
            {tab === 'logins' && <Logins state={state} />}
            {tab === 'inbox' && <Inbox state={state} openNote={(id) => (setNoteId(id), setTab('notes'))} go={setTab} />}
            {tab === 'settings' && <Settings state={state} platform={platform} />}
          </div>
        )}
      </main>
    </div>
  );
}

// ---------- small pieces ----------
const H = ({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) => (
  <div className="mb-6">
    <h1 className="text-[24px] font-semibold tracking-tight">{children}</h1>
    {sub && <p className="mt-1 text-[13.5px] text-ink-muted">{sub}</p>}
  </div>
);
const Card = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => <div className={`rounded-2xl border border-line bg-surface p-5 ${className}`}>{children}</div>;
const Label = ({ children }: { children: React.ReactNode }) => <div className="mb-1 text-[12px] font-medium text-ink-muted">{children}</div>;
const input = 'w-full rounded-xl border border-line bg-paper px-3 py-2 text-[13.5px] focus:border-ember/50 focus:outline-none focus:ring-2 focus:ring-ember/15';
const primary = 'rounded-xl bg-ink px-3.5 py-2 text-[13px] font-medium text-white hover:bg-ink/90 disabled:opacity-40';
const ghost = 'rounded-xl border border-line px-3 py-2 text-[13px] hover:bg-ink/[0.03] disabled:opacity-40';
const Empty = ({ children }: { children: React.ReactNode }) => <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center text-[13.5px] text-ink-faint">{children}</div>;
function Toggle({ on: value, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={value} aria-label={label} onClick={() => set(!value)} className={`relative h-6 w-10 shrink-0 rounded-full transition ${value ? 'bg-ember' : 'bg-line'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${value ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  );
}
const setSettings = (p: Partial<State['settings']>) => invoke('settings:set', p);
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`;
  return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
};

// ---------- Home ----------
function Home({ state, go, openNote, mac }: { state: State; go: (t: Tab) => void; openNote: (id: string) => void; mac: boolean }) {
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const upcoming = state.tasks.filter((t) => !t.done).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)).slice(0, 5);
  const run = state.runs[0];
  const now = new Date();
  return (
    <>
      <H sub="Say “Hey Classmate”, or press the shortcut, from any app.">{hello}{state.settings.name ? `, ${state.settings.name}` : ''}.</H>
      <div className="grid grid-cols-2 gap-4">
        <Card>
          <div className="mb-3 flex items-center"><div className="font-semibold">Up next</div><div className="flex-1" /><button className="text-[12.5px] text-ink-muted hover:text-ink" onClick={() => go('tasks')}>All tasks</button></div>
          {upcoming.length === 0 ? <div className="text-[13px] text-ink-faint">No tasks. Add one, or say “remind me to… at 9pm”.</div> : upcoming.map((t) => (
            <div key={t.id} className="flex items-center gap-2 py-1 text-[13.5px]">
              <button aria-label={`Check off ${t.title}`} onClick={() => void invoke('tasks:toggle', t.id)} className="h-4 w-4 rounded-full border-2 border-ink-faint/60 hover:border-ember" />
              <span className="flex-1 truncate">{t.title}</span>
              {t.at && <span className="text-[11.5px] text-ink-faint">{formatWhen(t.at, now)}</span>}
            </div>
          ))}
        </Card>
        <Card>
          <div className="mb-3 flex items-center"><div className="font-semibold">Recent notes</div><div className="flex-1" /><button className="text-[12.5px] text-ink-muted hover:text-ink" onClick={() => go('notes')}>All notes</button></div>
          {state.notes.length === 0 ? <div className="text-[13px] text-ink-faint">Briefings from Auto mode, sketches and saved diagrams land here.</div> : state.notes.slice(0, 5).map((n) => (
            <button key={n.id} onClick={() => openNote(n.id)} className="flex w-full items-center gap-2 py-1 text-left text-[13.5px] hover:text-ember">
              <span className="flex-1 truncate">{n.title}</span>
              <span className="text-[11.5px] text-ink-faint">{ago(n.updatedAt)}</span>
            </button>
          ))}
        </Card>
        {run && (
          <Card className="col-span-2">
            <div className="flex items-center gap-2">
              <Bot size={16} className="text-ember" />
              <div className="font-semibold">Last Auto run</div>
              <span className="text-[12px] text-ink-faint">{run.status}</span>
              <div className="flex-1" />
              <button className="text-[12.5px] text-ink-muted hover:text-ink" onClick={() => go('auto')}>Details</button>
            </div>
            <div className="mt-1 text-[13.5px]">{run.task}</div>
            {run.summary && <div className="mt-1 text-[13px] text-ink-muted">{run.summary}</div>}
          </Card>
        )}
        <Card className="col-span-2">
          <div className="mb-2 font-semibold">Try saying</div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[13px] text-ink-muted">
            {['“Hey Classmate, open my tasks”', '“I’m working through math on paper”', '“Save this link as TED Talk link”', '“Open Perplexity”', '“Pomodoro timer”', '“Remind me to study bio at 9pm”', '“Look at my screen, I’m stuck”', '“Take care of organising my Drive while I shower”'].map((s) => <div key={s}>{s}</div>)}
          </div>
          <div className="mt-3 text-[12px] text-ink-faint">Stop anything Classmate is doing on screen with {mac ? '⌥ ⇧ Esc' : 'Ctrl + Alt + Esc'}.</div>
        </Card>
      </div>
    </>
  );
}

// ---------- Notes ----------
function Notes({ state, noteId, setNoteId }: { state: State; noteId: string | null; setNoteId: (id: string | null) => void }) {
  const [q, setQ] = useState('');
  const list = state.notes.filter((n) => !q || `${n.title}\n${n.body}`.toLowerCase().includes(q.toLowerCase()));
  const note = state.notes.find((n) => n.id === noteId) ?? null;
  return (
    <>
      <H sub="Briefings, sketches, camera snaps and diagrams you saved.">Notes</H>
      <div className="grid grid-cols-[260px_1fr] gap-4">
        <div className="space-y-2">
          <div className="flex gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" className={input} />
            <button aria-label="New note" title="New note" className={ghost} onClick={async () => setNoteId(await invoke<string>('notes:add', { title: 'Untitled', body: '' }))}><Plus size={15} /></button>
          </div>
          {list.length === 0 && <div className="px-1 py-4 text-[13px] text-ink-faint">{q ? 'No matches.' : 'No notes yet.'}</div>}
          {list.map((n) => (
            <button key={n.id} onClick={() => setNoteId(n.id)} className={`w-full rounded-xl border px-3 py-2 text-left ${n.id === noteId ? 'border-ember/40 bg-surface' : 'border-transparent hover:bg-surface'}`}>
              <div className="flex items-center gap-1.5">
                <span className="flex-1 truncate text-[13.5px] font-medium">{n.title}</span>
                {n.importance && <span className="rounded-md bg-ember-soft px-1.5 text-[10.5px] font-semibold text-ember">{n.importance}/10</span>}
              </div>
              <div className="truncate text-[12px] text-ink-faint">{n.source === 'briefing' ? 'Briefing · ' : n.source === 'sketch' ? 'Sketch · ' : ''}{ago(n.updatedAt)}</div>
            </button>
          ))}
        </div>
        {note ? <NoteEditor key={note.id} note={note} onDelete={() => setNoteId(null)} /> : <Empty>Pick a note.</Empty>}
      </div>
    </>
  );
}

function NoteEditor({ note, onDelete }: { note: Note; onDelete: () => void }) {
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [editing, setEditing] = useState(note.source === 'you' && !note.body);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (title !== note.title || body !== note.body) void invoke('notes:update', { noteId: note.id, title, body });
    }, 400);
    return () => window.clearTimeout(t);
  }, [title, body, note]);
  return (
    <Card className="min-h-[420px]">
      <div className="flex items-center gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="flex-1 bg-transparent text-[19px] font-semibold tracking-tight focus:outline-none" aria-label="Note title" />
        <button className={ghost} onClick={() => setEditing((x) => !x)}>{editing ? 'Done' : 'Edit'}</button>
        <button aria-label="Delete note" className={ghost} onClick={() => void invoke('notes:remove', note.id).then(onDelete)}><Trash2 size={14} /></button>
      </div>
      <div className="mb-4 mt-0.5 text-[12px] text-ink-faint">{new Date(note.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}{note.importance ? ` · importance ${note.importance}/10` : ''}</div>
      {note.image && <img src={note.image} alt="" className="mb-4 max-h-[420px] w-full rounded-xl border border-line object-contain" />}
      {editing ? (
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={18} className={`${input} font-mono text-[13px] leading-relaxed`} placeholder="Write anything. Markdown works." />
      ) : body ? (
        <NoteBody text={body} />
      ) : (
        !note.image && <div className="text-[13px] text-ink-faint">Empty note.</div>
      )}
    </Card>
  );
}

/** Notes can hold diagrams (from briefings or saved answers): draw them, and hide any other tags. */
function NoteBody({ text }: { text: string }) {
  const r = extractRich(text);
  return (
    <div className="space-y-1">
      {segments(r.visible).map((s, i) => ('text' in s ? <Markdown key={i} text={s.text} className="text-[14px]" /> : r.visuals[s.visual] ? <Visual key={i} v={r.visuals[s.visual]} /> : null))}
    </div>
  );
}

// ---------- Tasks ----------
function Tasks({ state }: { state: State }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const open = state.tasks.filter((t) => !t.done).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const done = state.tasks.filter((t) => t.done);
  const now = new Date();
  return (
    <>
      <H sub="Add a time and Classmate chimes then. The little list also opens top-right: say “open my tasks”.">Tasks</H>
      <form
        className="mb-4 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          const r = await invoke<{ say: string }>('tasks:add', text.trim());
          setMsg(r.say);
          setText('');
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Finish lab report tomorrow at 4pm" className={input} />
        <button className={primary}>Add</button>
        <button type="button" className={ghost} onClick={() => void invoke('window:open', 'tasks')}>Open mini list</button>
      </form>
      {msg && <div className="mb-3 text-[13px] text-ink-muted">{msg}</div>}
      <Card>
        {open.length === 0 && <div className="text-[13px] text-ink-faint">All clear.</div>}
        {open.map((t) => (
          <div key={t.id} className="group flex items-center gap-3 border-b border-line/60 py-2 last:border-0">
            <button aria-label={`Check off ${t.title}`} onClick={() => void invoke('tasks:toggle', t.id)} className="h-[18px] w-[18px] rounded-full border-2 border-ink-faint/60 hover:border-ember" />
            <div className="flex-1">
              <div className="text-[14px]">{t.title}</div>
              {t.at && <div className={`flex items-center gap-1 text-[12px] ${t.at < Date.now() ? 'text-ember' : 'text-ink-faint'}`}><Bell size={11} />{formatWhen(t.at, now)}</div>}
            </div>
            {t.source !== 'you' && <span className="text-[11px] text-ink-faint">{t.source === 'auto' ? 'from Auto' : 'from Classmate'}</span>}
            <button aria-label="Delete task" onClick={() => void invoke('tasks:remove', t.id)} className="opacity-0 group-hover:opacity-100"><Trash2 size={14} className="text-ink-faint hover:text-danger" /></button>
          </div>
        ))}
      </Card>
      {done.length > 0 && (
        <div className="mt-6">
          <div className="mb-2 text-[13px] font-medium text-ink-muted">Done</div>
          {done.slice(0, 30).map((t) => (
            <div key={t.id} className="flex items-center gap-3 py-1 text-[13.5px] text-ink-faint">
              <button aria-label={`Uncheck ${t.title}`} onClick={() => void invoke('tasks:toggle', t.id)} className="grid h-[18px] w-[18px] place-items-center rounded-full bg-success text-white"><Check size={11} /></button>
              <span className="line-through">{t.title}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ---------- Auto ----------
function Auto({ state, openNote }: { state: State; openNote: (id: string) => void }) {
  const [task, setTask] = useState('');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(state.runs[0]?.id ?? null);
  return (
    <>
      <H sub="Hand Classmate a task and walk away. It uses your screen like you would, stops before anything is submitted, sent, bought or deleted, and pauses the moment you touch the mouse.">Auto mode</H>
      <form
        className="mb-6 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          if (!task.trim()) return;
          try {
            await invoke('agent:start', { mode: 'auto', task: task.trim() });
            setTask('');
          } catch (x) {
            setErr(errorText(x));
          }
        }}
      >
        <input value={task} onChange={(e) => setTask(e.target.value)} placeholder="e.g. Find the bio worksheet in Google Classroom, open it, and make me a study guide in Notes" className={input} />
        <button className={primary}>Start</button>
      </form>
      {err && <div className="mb-4 text-[13px] text-danger">{err}</div>}
      {state.runs.length === 0 && <Empty>No runs yet.</Empty>}
      <div className="space-y-3">
        {state.runs.map((r) => (
          <RunCard key={r.id} run={r} open={open === r.id} toggle={() => setOpen(open === r.id ? null : r.id)} openNote={openNote} />
        ))}
      </div>
    </>
  );
}

function RunCard({ run, open, toggle, openNote }: { run: Run; open: boolean; toggle: () => void; openNote: (id: string) => void }) {
  const [imp, setImp] = useState(5);
  const [busy, setBusy] = useState(false);
  const live = run.status === 'running' || run.status === 'waiting' || run.status === 'paused';
  const color = { running: 'text-ember', waiting: 'text-ember', paused: 'text-ink-muted', done: 'text-success', stopped: 'text-ink-faint', error: 'text-danger' }[run.status];
  return (
    <Card className="p-0">
      <button onClick={toggle} className="flex w-full items-center gap-3 px-5 py-3.5 text-left">
        <ChevronRight size={15} className={`text-ink-faint transition ${open ? 'rotate-90' : ''}`} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium">{run.task}</div>
          <div className="text-[12px] text-ink-faint">{run.mode === 'auto' ? 'Auto' : 'On screen'} · {ago(run.startedAt)} · <span className={color}>{run.status}</span></div>
        </div>
        {live && (
          <div className="flex gap-1.5" onClick={(e) => e.stopPropagation()}>
            {run.status === 'paused' ? <button className={ghost} onClick={() => void invoke('agent:resume', run.id)}><Play size={13} className="mr-1 inline" />Resume</button> : <button className={ghost} onClick={() => void invoke('agent:pause', run.id)}>Pause</button>}
            <button className={ghost} onClick={() => void invoke('agent:stop', run.id)}><Square size={12} className="mr-1 inline" />Stop</button>
          </div>
        )}
      </button>
      {open && (
        <div className="border-t border-line px-5 py-4">
          {run.question && <div className="mb-3 rounded-xl bg-ember-soft px-3 py-2 text-[13px]">Waiting on you: {run.question} (answer in the Classmate bar)</div>}
          {run.summary && <div className="mb-3 text-[13.5px]">{run.summary}</div>}
          <div className="max-h-[300px] space-y-1 overflow-y-auto font-mono text-[12px]">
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
                  <span className="text-[13px] text-ink-muted">Briefing importance</span>
                  <input type="range" min={1} max={10} value={imp} onChange={(e) => setImp(Number(e.target.value))} className="accent-[#D85934]" aria-label="Importance" />
                  <span className="w-8 text-[13px] font-semibold text-ember">{imp}/10</span>
                  <button disabled={busy} className={primary} onClick={async () => { setBusy(true); try { openNote(await invoke<string>('briefing:write', { runId: run.id, importance: imp })); } finally { setBusy(false); } }}>{busy ? 'Writing…' : 'Write briefing'}</button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// ---------- Links ----------
function Links({ state }: { state: State }) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  return (
    <>
      <H sub="Say “Hey Classmate, save this link as TED Talk link” on any page, then “open TED Talk link” any time.">Saved links</H>
      <form
        className="mb-5 grid grid-cols-[1fr_2fr_auto] gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          try {
            await invoke('links:add', { name: name.trim(), url: url.trim() });
            setName('');
            setUrl('');
          } catch (x) {
            setErr(errorText(x));
          }
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (e.g. Bio textbook)" className={input} required />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={input} required />
        <button className={primary}>Save</button>
      </form>
      {err && <div className="mb-3 text-[13px] text-danger">{err}</div>}
      {state.links.length === 0 ? <Empty>No saved links yet.</Empty> : (
        <Card className="p-2">
          {state.links.map((l) => (
            <div key={l.id} className="group flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-paper">
              <Link2 size={15} className="text-ember" />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium">{l.name}</div>
                <div className="truncate text-[12px] text-ink-faint">{l.url}</div>
              </div>
              <button aria-label={`Open ${l.name}`} className={ghost} onClick={() => void invoke('open:url', l.url)}><ExternalLink size={14} /></button>
              <button aria-label={`Delete ${l.name}`} className="opacity-0 group-hover:opacity-100" onClick={() => void invoke('links:remove', l.id)}><Trash2 size={14} className="text-ink-faint hover:text-danger" /></button>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

// ---------- Logins ----------
function Logins({ state }: { state: State }) {
  const [f, setF] = useState({ label: '', origin: '', username: '', password: '', allowInAuto: true });
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  return (
    <>
      <H sub="So Auto mode can sign in to school sites for you.">Logins</H>
      <Card className="mb-5 bg-[#F7F7F3]">
        <div className="flex gap-3">
          <ShieldCheck size={20} className="mt-0.5 shrink-0 text-success" />
          <div className="space-y-1 text-[13px] text-ink-muted">
            <div className="font-medium text-ink">How Classmate keeps these safe</div>
            <div>Passwords are encrypted with your computer’s own keychain and never leave this computer. The AI never sees them: it can only ask to “use the Canvas login”, and Classmate types it in itself, only on the exact site you saved (https only). On any other site it refuses, with no “fill anyway” button, because that button is what fake login pages count on.</div>
            <div className="text-ink-faint">Use this for school accounts. Don’t save banking or your main email password here.</div>
          </div>
        </div>
      </Card>
      {!adding ? (
        <button className={`${primary} mb-5`} onClick={() => setAdding(true)}><Plus size={14} className="mr-1 inline" />Add a login</button>
      ) : (
        <Card className="mb-5">
          <form
            className="grid grid-cols-2 gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setErr('');
              try {
                await invoke('vault:add', f);
                setF({ label: '', origin: '', username: '', password: '', allowInAuto: true });
                setAdding(false);
              } catch (x) {
                setErr(errorText(x));
              }
            }}
          >
            <div><Label>Name</Label><input className={input} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="School Canvas" required /></div>
            <div><Label>Site</Label><input className={input} value={f.origin} onChange={(e) => setF({ ...f, origin: e.target.value })} placeholder="canvas.myschool.org" required /></div>
            <div><Label>Username or email</Label><input className={input} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="off" /></div>
            <div><Label>Password</Label><input className={input} type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" required /></div>
            <label className="col-span-2 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={f.allowInAuto} onChange={(e) => setF({ ...f, allowInAuto: e.target.checked })} className="accent-[#D85934]" /> Auto mode may use this login without asking me first</label>
            {err && <div className="col-span-2 text-[13px] text-danger">{err}</div>}
            <div className="col-span-2 flex gap-2"><button className={primary}>Save login</button><button type="button" className={ghost} onClick={() => setAdding(false)}>Cancel</button></div>
          </form>
        </Card>
      )}
      {state.credentials.length === 0 ? <Empty>No logins saved.</Empty> : (
        <Card className="p-2">
          {state.credentials.map((c) => (
            <div key={c.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-paper">
              <Lock size={15} className="text-ink-muted" />
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium">{c.label}</div>
                <div className="text-[12px] text-ink-faint">{c.origin}{c.username ? ` · ${c.username}` : ''}</div>
              </div>
              <label className="flex items-center gap-2 text-[12px] text-ink-muted">Auto may use <Toggle on={c.allowInAuto} label={`Auto may use ${c.label}`} set={(v) => void invoke('vault:update', { credId: c.id, allowInAuto: v })} /></label>
              <button aria-label="Copy username" title="Copy username" className={ghost} onClick={() => void invoke('vault:copyUsername', c.id)}><Copy size={13} /></button>
              <button aria-label={`Delete ${c.label}`} className={ghost} onClick={() => void invoke('vault:remove', c.id)}><Trash2 size={13} /></button>
            </div>
          ))}
        </Card>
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
      <H sub="What Classmate did and needs from you.">Inbox</H>
      {state.inbox.length > 0 && <button className={`${ghost} mb-4`} onClick={() => void invoke('inbox:clear')}>Clear all</button>}
      {state.inbox.length === 0 ? <Empty>All caught up.</Empty> : (
        <div className="space-y-2">
          {state.inbox.map((i) => (
            <button
              key={i.id}
              onClick={() => (i.kind === 'briefing' && i.ref ? openNote(i.ref) : i.kind === 'auto-done' || i.kind === 'needs-you' ? go('auto') : i.kind === 'reminder' ? go('tasks') : undefined)}
              className={`flex w-full gap-3 rounded-2xl border bg-surface px-4 py-3 text-left ${i.read ? 'border-line' : 'border-ember/40'}`}
            >
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.read ? 'bg-transparent' : 'bg-ember'}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2"><span className="text-[14px] font-medium">{i.title}</span><span className="text-[11.5px] text-ink-faint">{ago(i.at)}</span></div>
                <div className="line-clamp-3 text-[13px] text-ink-muted">{i.body}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

// ---------- Settings ----------
type Perms = Record<'microphone' | 'camera' | 'screen' | 'accessibility', string>;
function Settings({ state, platform }: { state: State; platform: string }) {
  const s = state.settings;
  return (
    <>
      <H>Settings</H>
      <div className="space-y-5">
        <Card>
          <div className="mb-3 font-semibold">You</div>
          <div className="grid grid-cols-2 gap-4">
            <div><Label>What should Classmate call you?</Label><Debounced value={s.name} onSave={(v) => setSettings({ name: v })} placeholder="First name" /></div>
            <div><Label>After Auto mode finishes</Label>
              <select className={input} value={s.briefingDefault} onChange={(e) => void setSettings({ briefingDefault: e.target.value as State['settings']['briefingDefault'] })}>
                <option value="ask">Ask if I want a briefing</option>
                <option value="always">Always write one for me</option>
                <option value="never">Just tell me it’s done</option>
              </select>
            </div>
            <div className="col-span-2"><Label>How you write (Classmate matches this in notes and briefings)</Label><Debounced area value={s.writingStyle} onSave={(v) => setSettings({ writingStyle: v })} placeholder="e.g. short sentences, casual, I say “basically” a lot" /></div>
          </div>
        </Card>
        <AiSettings state={state} />
        <VoiceSettings state={state} platform={platform} />
        <SoundSettings state={state} />
        <PermissionSettings platform={platform} />
        <Card>
          <div className="mb-3 font-semibold">What Classmate remembers</div>
          {state.memories.length === 0 ? <div className="text-[13px] text-ink-faint">Nothing yet. Say “remember that my bio teacher is Ms. Ortiz”.</div> : state.memories.map((m) => (
            <div key={m.id} className="group flex items-center gap-2 py-1 text-[13.5px]">
              <span className="flex-1">{m.text}</span>
              <button aria-label="Forget" onClick={() => void invoke('memory:remove', m.id)} className="opacity-0 group-hover:opacity-100"><Trash2 size={13} className="text-ink-faint hover:text-danger" /></button>
            </div>
          ))}
        </Card>
      </div>
    </>
  );
}

function Debounced({ value, onSave, placeholder, area }: { value: string; onSave: (v: string) => unknown; placeholder?: string; area?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (v === value) return;
    const t = window.setTimeout(() => void onSave(v), 500);
    return () => window.clearTimeout(t);
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return area ? <textarea rows={2} className={input} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} /> : <input className={input} value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />;
}

function AiSettings({ state }: { state: State }) {
  const s = state.settings;
  const [has, setHas] = useState<{ anthropic: boolean; gemini: boolean }>({ anthropic: false, gemini: false });
  const [key, setKey] = useState('');
  const [gkey, setGkey] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => setHas({ anthropic: await invoke<boolean>('secret:has', 'anthropic'), gemini: await invoke<boolean>('secret:has', 'gemini') }), []);
  useEffect(() => void refresh(), [refresh]);
  const saveKey = async (name: 'anthropic' | 'gemini', value: string | null) => {
    setBusy(true);
    setMsg('');
    try {
      const r = await invoke<{ ok: boolean; reason?: string; weak?: boolean }>('secret:set', { name, value });
      setMsg(r.ok ? (value ? `Key saved and checked. ✓${r.weak ? ' Note: this computer has no keyring, so the key is only lightly scrambled on disk.' : ''}` : 'Key removed.') : r.reason ?? 'That key didn’t work.');
      if (r.ok) (setKey(''), setGkey(''));
      await refresh();
    } catch (e) {
      setMsg(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="mb-1 font-semibold">AI</div>
      <div className="mb-4 text-[13px] text-ink-muted">Use your own key: you pay the AI company directly for what you use, and your questions go straight from this computer to them.</div>
      <div className="mb-4 grid grid-cols-3 gap-2">
        {(
          [
            ['claude', 'Claude (your key)', 'Needed for Auto mode and on-screen help'],
            ['classmate', 'Classmate account', s.backendUrl ? 'Questions only, through Classmate’s server' : 'Not available in this test build'],
            ['gemini', 'Gemini (your key)', 'Questions only · 18+ (Google’s terms)'],
          ] as const
        ).map(([id, label, sub]) => (
          <button key={id} onClick={() => void setSettings({ provider: id })} className={`rounded-xl border px-3 py-2.5 text-left ${s.provider === id ? 'border-ember bg-ember-soft/50' : 'border-line hover:bg-paper'}`}>
            <div className="text-[13.5px] font-medium">{label}</div>
            <div className="text-[11.5px] text-ink-muted">{sub}</div>
          </button>
        ))}
      </div>
      {s.provider === 'claude' && (
        <div className="space-y-2">
          <Label>Anthropic API key {has.anthropic && <span className="text-success">· saved</span>}</Label>
          <div className="flex gap-2">
            <input className={input} type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={has.anthropic ? '••••••••••••  (saved, encrypted)' : 'sk-ant-…'} autoComplete="off" />
            <button className={primary} disabled={!key.trim() || busy} onClick={() => void saveKey('anthropic', key.trim())}>{busy ? 'Checking…' : 'Save'}</button>
            {has.anthropic && <button className={ghost} onClick={() => void saveKey('anthropic', null)}>Remove</button>}
          </div>
          <div className="text-[12px] text-ink-faint">Get one at console.anthropic.com → API keys. It’s stored encrypted with your computer’s keychain.</div>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div><Label>Model for Learn, Auto and on-screen help</Label><Debounced value={s.model} onSave={(v) => setSettings({ model: v.trim() || 'claude-opus-5-5' })} /></div>
            <div><Label>Model for quick questions</Label><Debounced value={s.quickModel} onSave={(v) => setSettings({ quickModel: v.trim() || 'claude-opus-5-5' })} /></div>
          </div>
        </div>
      )}
      {s.provider === 'gemini' && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={s.gemini18} onChange={(e) => void setSettings({ gemini18: e.target.checked })} className="accent-[#D85934]" /> I’m 18 or older (Google doesn’t allow the Gemini API for under-18s)</label>
          <div className="flex gap-2">
            <input className={input} type="password" value={gkey} onChange={(e) => setGkey(e.target.value)} placeholder={has.gemini ? '•••••••• (saved)' : 'Gemini API key'} />
            <button className={primary} disabled={!gkey.trim() || busy || !s.gemini18} onClick={() => void saveKey('gemini', gkey.trim())}>Save</button>
          </div>
        </div>
      )}
      {s.provider === 'classmate' && (
        <div><Label>Classmate server</Label><Debounced value={s.backendUrl} onSave={(v) => setSettings({ backendUrl: v.trim() })} /></div>
      )}
      {msg && <div className="mt-2 text-[13px] text-ink-muted">{msg}</div>}
    </Card>
  );
}

function VoiceSettings({ state, platform }: { state: State; platform: string }) {
  const s = state.settings;
  const [ready, setReady] = useState<boolean | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => void invoke<{ ready: boolean }>('wake:status').then((r) => setReady(r.ready)), []);
  useEffect(() => on('wake:progress', (p: number) => setPct(p)), []);
  const enable = async (v: boolean) => {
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
  return (
    <Card>
      <div className="mb-3 font-semibold">Voice</div>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <div className="text-[14px] font-medium">“Hey Classmate”</div>
            <div className="text-[12.5px] text-ink-muted">Listens for its name using a small speech model that runs on this computer (a one-time ~40 MB download). Your voice never leaves the computer for this.</div>
            {pct !== null && !ready && <div className="mt-2 h-1.5 w-64 overflow-hidden rounded-full bg-line"><div className="h-full bg-ember transition-all" style={{ width: `${pct}%` }} /></div>}
            {err && <div className="mt-1 text-[12.5px] text-danger">{err}</div>}
          </div>
          <Toggle on={s.wakeWord && !!ready} set={(v) => void enable(v)} label="Hey Classmate" />
        </div>
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <div className="text-[14px] font-medium">Speak answers out loud</div>
            <div className="text-[12.5px] text-ink-muted">When you talk to Classmate it always answers out loud; this makes typed questions spoken too.</div>
          </div>
          <Toggle on={s.speakReplies} set={(v) => void setSettings({ speakReplies: v })} label="Speak answers" />
        </div>
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <div className="text-[14px] font-medium">Shortcut</div>
            <div className="text-[12.5px] text-ink-muted">Opens the Classmate bar from any app.</div>
          </div>
          <select className={`${input} w-56`} value={s.summonShortcut} onChange={(e) => void setSettings({ summonShortcut: e.target.value })}>
            {['Alt+Shift+Space', 'CommandOrControl+Shift+Space', 'Alt+Space', 'CommandOrControl+Shift+K'].map((k) => <option key={k} value={k}>{platform === 'darwin' ? k.replace('CommandOrControl', '⌘').replace('Alt', '⌥').replace('Shift', '⇧').replace(/\+/g, ' ') : k.replace('CommandOrControl', 'Ctrl')}</option>)}
          </select>
        </div>
      </div>
    </Card>
  );
}

function SoundSettings({ state }: { state: State }) {
  const s = state.settings;
  const [showAll, setShowAll] = useState(false);
  return (
    <Card>
      <div className="mb-3 flex items-center gap-3">
        <div className="flex-1 font-semibold">Sounds</div>
        <Volume2 size={15} className="text-ink-muted" />
        <input type="range" min={0} max={1} step={0.05} value={s.soundVolume} onChange={(e) => void setSettings({ soundVolume: Number(e.target.value) })} className="w-32 accent-[#D85934]" aria-label="Volume" />
        <Toggle on={s.sounds} set={(v) => void setSettings({ sounds: v })} label="Sounds" />
      </div>
      <div className="space-y-4">
        {PICKABLE.map((p) => {
          const current = s.soundPicks[p.category] ?? p.fallback;
          return (
            <div key={p.category}>
              <div className="text-[13.5px] font-medium">{p.label}</div>
              <div className="mb-1.5 text-[12px] text-ink-faint">{p.role}</div>
              <div className="flex flex-wrap gap-2">
                {presetsIn(p.category).map((preset) => (
                  <button
                    key={preset.id}
                    onClick={() => {
                      void setSettings({ soundPicks: { ...s.soundPicks, [p.category]: preset.id } });
                      preview(preset, s.soundVolume);
                    }}
                    className={`rounded-xl border px-3 py-1.5 text-left text-[12.5px] ${current === preset.id ? 'border-ember bg-ember-soft/50' : 'border-line hover:bg-paper'}`}
                    title={preset.description}
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        <button className="text-[12.5px] text-ink-muted hover:text-ink" onClick={() => setShowAll((x) => !x)}>{showAll ? 'Hide' : 'Hear'} the whole library ({SOUND_PRESETS.length} sounds)</button>
        {showAll && (
          <div className="grid grid-cols-2 gap-2">
            {SOUND_PRESETS.map((p) => (
              <button key={p.id} onClick={() => preview(p, s.soundVolume)} className="flex items-start gap-2 rounded-xl border border-line px-3 py-2 text-left hover:bg-paper">
                <Play size={13} className="mt-0.5 shrink-0 text-ember" />
                <div><div className="text-[12.5px] font-medium">{p.categoryLabel} · {p.name}</div><div className="text-[11.5px] text-ink-faint">{p.whenUsed}</div></div>
              </button>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

const PERM_TEXT: Record<keyof Perms, { label: string; why: string }> = {
  microphone: { label: 'Microphone', why: 'To hear “Hey Classmate” and your questions.' },
  camera: { label: 'Camera', why: 'Only when you ask it to look at your paper.' },
  screen: { label: 'Screen recording', why: 'To see your screen when you ask, and during Auto mode.' },
  accessibility: { label: 'Accessibility', why: 'To move the cursor, click and type for you (Auto mode and on-screen help).' },
};
function PermissionSettings({ platform }: { platform: string }) {
  const [p, setP] = useState<Perms | null>(null);
  const refresh = useCallback(() => void invoke<Perms>('permissions:status').then(setP), []);
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);
  if (!p) return null;
  return (
    <Card>
      <div className="mb-1 font-semibold">Permissions</div>
      <div className="mb-3 text-[12.5px] text-ink-muted">{platform === 'darwin' ? 'macOS asks once for each. Screen recording and Accessibility are switched on in System Settings → Privacy & Security; Classmate opens the right page.' : platform === 'win32' ? 'Windows asks for the microphone and camera in Settings → Privacy.' : 'Nothing to grant on this system.'}</div>
      {(Object.keys(PERM_TEXT) as (keyof Perms)[]).map((k) => (
        <div key={k} className="flex items-center gap-3 border-b border-line/60 py-2.5 last:border-0">
          <div className="flex-1">
            <div className="text-[13.5px] font-medium">{PERM_TEXT[k].label}</div>
            <div className="text-[12px] text-ink-faint">{PERM_TEXT[k].why}</div>
          </div>
          {p[k] === 'granted' ? <span className="flex items-center gap-1 text-[12.5px] text-success"><Check size={13} /> On</span> : <button className={ghost} onClick={() => void invoke('permissions:request', k).then(refresh)}>Turn on</button>}
        </div>
      ))}
    </Card>
  );
}

// ---------- first run ----------
function Onboarding({ state, platform }: { state: State; platform: string }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(state.settings.name);
  const steps = useMemo(() => ['name', 'ai', 'voice', 'permissions'] as const, []);
  const cur = steps[step];
  const next = () => (step < steps.length - 1 ? setStep(step + 1) : void setSettings({ onboarded: true }));
  return (
    <div className="mx-auto flex min-h-full max-w-[620px] flex-col justify-center px-8 py-10">
      <div className="mb-6 flex items-center gap-2 text-[12px] text-ink-faint">{steps.map((_, i) => <span key={i} className={`h-1.5 w-8 rounded-full ${i <= step ? 'bg-ember' : 'bg-line'}`} />)}</div>
      {cur === 'name' && (
        <>
          <H sub="Classmate lives in the corner of your screen. Ask it anything, show it your paper, or hand it a task and walk away.">Hi, I’m Classmate.</H>
          <Label>What should I call you?</Label>
          <input autoFocus className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="First name" onKeyDown={(e) => e.key === 'Enter' && name.trim() && (void setSettings({ name: name.trim() }), next())} />
        </>
      )}
      {cur === 'ai' && <AiSettings state={state} />}
      {cur === 'voice' && <VoiceSettings state={state} platform={platform} />}
      {cur === 'permissions' && <PermissionSettings platform={platform} />}
      <div className="mt-6 flex gap-2">
        {step > 0 && <button className={ghost} onClick={() => setStep(step - 1)}>Back</button>}
        <button className={primary} onClick={() => { if (cur === 'name' && name.trim()) void setSettings({ name: name.trim() }); next(); }}>{step === steps.length - 1 ? 'Start using Classmate' : 'Continue'}</button>
        {cur !== 'name' && <button className="px-3 text-[13px] text-ink-faint hover:text-ink" onClick={next}>Skip for now</button>}
      </div>
    </div>
  );
}

