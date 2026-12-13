// The task list as a sidebar down the left edge of the screen, over whatever you're doing (windows.ts tasksWindow).
// "Hey Classmate, add read chapter 5 to my tasks" slides it in without taking the keyboard and points at the new
// task; "open my tasks" shows it. Grouped the way a student thinks: overdue, today, coming up, anytime.
// Type a task with a time ("bio reading at 9pm") and Classmate reminds you then.
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Bell, Check, Plus, Trash2, X } from 'lucide-react';
import { formatWhen } from '../../../../mobile/src/lib/plan/when.ts';
import { ClassmateMarkSeal } from '../brand/components/StepSettlementStage.tsx';
import type { Task } from '../../shared/types.ts';
import { invoke, on, useAppState } from '../lib/api.ts';
import { playCue } from '../lib/sound.ts';

type Group = { key: string; label: string; tasks: Task[]; tone?: 'ember' };

export function groupTasks(open: Task[], now: Date): Group[] {
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const overdue: Task[] = [];
  const today: Task[] = [];
  const later: Task[] = [];
  const anytime: Task[] = [];
  for (const t of open) {
    if (t.at === null) anytime.push(t);
    // A day-only task ("essay MON") is due all that day, so it's never overdue until the day is over.
    else if (t.at < (t.dayOnly ? endOfToday - 86_400_000 : now.getTime())) overdue.push(t);
    else if (t.at < endOfToday) today.push(t);
    else later.push(t);
  }
  const byTime = (a: Task, b: Task) => (a.at ?? 0) - (b.at ?? 0);
  return [
    { key: 'overdue', label: 'Overdue', tasks: overdue.sort(byTime), tone: 'ember' as const },
    { key: 'today', label: 'Today', tasks: today.sort(byTime) },
    { key: 'later', label: 'Coming up', tasks: later.sort(byTime) },
    { key: 'anytime', label: 'Anytime', tasks: anytime.sort((a, b) => b.createdAt - a.createdAt) },
  ].filter((g) => g.tasks.length);
}

export function TasksPanel() {
  const state = useAppState();
  const [text, setText] = useState('');
  const [dim, setDim] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  useEffect(() => void (document.body.className = 'clear'), []);
  useEffect(() => on('tasks:blur', () => setDim(true)), []);
  useEffect(
    () =>
      on('tasks:highlight', (taskId: string) => {
        setHighlight(taskId);
        window.setTimeout(() => setHighlight((h) => (h === taskId ? null : h)), 2600);
        window.setTimeout(() => document.getElementById(`task-${taskId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
      }),
    [],
  );
  useEffect(() => {
    const f = () => setDim(false);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && void invoke('window:hide');
    window.addEventListener('focus', f);
    window.addEventListener('keydown', k);
    return () => (window.removeEventListener('focus', f), window.removeEventListener('keydown', k));
  }, []);
  const now = new Date();
  const open = useMemo(() => state?.tasks.filter((t) => !t.done) ?? [], [state]);
  const groups = useMemo(() => groupTasks(open, now), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!state) return null;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const doneToday = state.tasks.filter((t) => t.done && (t.doneAt ?? 0) >= startOfToday);
  const dateLine = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div className={`h-full p-1 transition-opacity duration-200 ${dim ? 'opacity-[0.94]' : ''}`}>
      <div className="flex h-full flex-col overflow-hidden rounded-[22px] border border-black/[0.06] bg-surface/[0.97] shadow-[0_24px_60px_-20px_rgba(16,18,20,0.45),0_2px_6px_rgba(16,18,20,0.06)] backdrop-blur-xl">
        {/* Header: the Classmate mark, the day, how much is left */}
        <div className="drag flex items-center gap-3 px-5 pb-3 pt-5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-obsidian shadow-[0_4px_12px_-4px_rgba(0,0,0,0.5)]">
            <ClassmateMarkSeal progress={1} darkMode size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[20px] leading-tight text-ink">Tasks</div>
            <div className="truncate text-[12px] text-ink-faint">{dateLine}</div>
          </div>
          <button aria-label="Close tasks" title="Close · Esc" onClick={() => void invoke('window:hide')} className="no-drag grid h-8 w-8 place-items-center rounded-[10px] text-ink-faint transition hover:bg-ink/5 hover:text-ink">
            <X size={16} />
          </button>
        </div>

        <ProgressLine left={open.length} done={doneToday.length} />

        <form
          className="no-drag px-4 pb-2 pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            void invoke('tasks:add', text.trim());
            setText('');
          }}
        >
          <label className="flex items-center gap-2 rounded-[12px] border border-line bg-paper px-3 py-2.5 transition focus-within:border-ember/50 focus-within:ring-[3px] focus-within:ring-ember/10">
            <Plus size={15} className="shrink-0 text-ink-faint" />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task… “essay outline fri 4pm”" aria-label="Add a task" className="w-full bg-transparent text-[13.5px] text-ink placeholder:text-ink-faint focus:outline-none" />
          </label>
        </form>

        <div className="no-drag flex-1 overflow-y-auto px-3 pb-3">
          {groups.length === 0 && (
            <div className="mx-2 mt-6 rounded-2xl border border-dashed border-line px-5 py-8 text-center">
              <div className="text-[14px] font-medium text-ink">Nothing left.</div>
              <div className="mt-1 text-[12.5px] leading-relaxed text-ink-faint">Say “Hey Classmate, add read chapter 5 to my tasks” from any app.</div>
            </div>
          )}
          {groups.map((g) => (
            <section key={g.key} className="mt-3 first:mt-1">
              <div className={`flex items-center gap-2 px-2 pb-1 text-[12px] font-semibold ${g.tone === 'ember' ? 'text-ember' : 'text-ink-muted'}`}>
                {g.label}
                <span className="font-medium tabular-nums opacity-70">{g.tasks.length}</span>
              </div>
              <AnimatePresence initial={false}>
                {g.tasks.map((t) => (
                  <TaskRow key={t.id} task={t} now={now} lit={highlight === t.id} overdue={g.key === 'overdue'} onToggle={() => void invoke<boolean>('tasks:toggle', t.id).then((nowDone) => nowDone && playCue('seal', state.settings))} />
                ))}
              </AnimatePresence>
            </section>
          ))}

          {doneToday.length > 0 && (
            <section className="mt-4">
              <button onClick={() => setShowDone((s) => !s)} className="flex items-center gap-2 px-2 pb-1 text-[12px] font-semibold text-ink-muted hover:text-ink">
                Done today <span className="font-medium tabular-nums opacity-70">{doneToday.length}</span>
                <span className="font-normal normal-case tracking-normal">· {showDone ? 'hide' : 'show'}</span>
              </button>
              {showDone &&
                doneToday.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 rounded-[12px] px-2 py-1.5 text-[13px] text-ink-faint">
                    <button aria-label={`Uncheck ${t.title}`} onClick={() => void invoke('tasks:toggle', t.id)} className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-success text-white"><Check size={11} strokeWidth={3} /></button>
                    <span className="truncate line-through">{t.title}</span>
                    {t.classroomKey && t.doneBy !== 'classroom' && t.classroomState !== 'TURNED_IN' && t.classroomState !== 'RETURNED' && (
                      <button onClick={() => t.classroomLink && void invoke('open:external', t.classroomLink)} className="ml-auto shrink-0 text-[11px] font-medium text-[#1E8E3E] hover:underline" title="Checking it off here doesn’t hand it in. Turn it in on Classroom.">Turn in on Classroom</button>
                    )}
                  </div>
                ))}
            </section>
          )}
        </div>

        <div className="border-t border-line/70 px-5 py-2.5 text-[11.5px] text-ink-faint">Say “add … to my tasks” any time · Esc closes</div>
      </div>
    </div>
  );
}

function ProgressLine({ left, done }: { left: number; done: number }) {
  const total = left + done;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="px-5">
      <div className="flex items-baseline justify-between text-[12px]">
        <span className="text-ink-muted">{left ? `${left} to do` : 'All clear'}</span>
        {done > 0 && <span className="text-ink-faint">{done} done today</span>}
      </div>
      <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-ink/[0.06]">
        <motion.div className="h-full rounded-full bg-ember" initial={false} animate={{ width: `${pct}%` }} transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }} />
      </div>
    </div>
  );
}

function TaskRow({ task: t, now, lit, overdue, onToggle }: { task: Task; now: Date; lit: boolean; overdue: boolean; onToggle: () => void }) {
  return (
    <motion.div
      id={`task-${t.id}`}
      layout
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0, backgroundColor: lit ? 'rgba(216,89,52,0.10)' : 'rgba(0,0,0,0)' }}
      exit={{ opacity: 0, x: -16, transition: { duration: 0.18 } }}
      transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
      className="group flex items-start gap-3 rounded-[12px] px-2 py-2 hover:bg-paper"
    >
      <button aria-label={`Check off ${t.title}`} onClick={onToggle} className="mt-[1px] grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-[1.75px] border-ink-faint/60 transition hover:border-ember hover:bg-ember-soft">
        <Check size={10} strokeWidth={3} className="text-ember opacity-0 transition group-hover:opacity-60" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="break-words text-[13.5px] leading-snug text-ink">{t.title}</div>
        {t.at && (
          <div className={`mt-0.5 flex items-center gap-1 text-[11.5px] ${overdue ? 'text-ember' : 'text-ink-faint'}`}>
            <Bell size={11} /> {t.dayOnly ? `Due ${formatWhen(t.at, now).split(' ')[0]}` : formatWhen(t.at, now)}
            {t.calendarEventId && <span className="ml-1 rounded bg-ink/[0.05] px-1 text-[10px] font-medium text-ink-muted">Calendar</span>}
          </div>
        )}
      </div>
      <button aria-label={`Delete ${t.title}`} title="Delete" onClick={() => void invoke('tasks:remove', t.id)} className="mt-0.5 opacity-0 transition group-hover:opacity-100 text-ink-faint hover:text-danger"><Trash2 size={13} /></button>
    </motion.div>
  );
}
