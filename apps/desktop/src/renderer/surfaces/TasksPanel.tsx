// "Open my tasks": a minimal checklist in the top-right corner, over whatever you're doing. Type a task with a time
// ("bio reading at 9pm") and Classmate reminds you then.
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Bell, Check, Trash2, X } from 'lucide-react';
import { formatWhen } from '../../../../mobile/src/lib/plan/when.ts';
import { invoke, on, useAppState } from '../lib/api.ts';
import { playCue } from '../lib/sound.ts';

export function TasksPanel() {
  const state = useAppState();
  const [text, setText] = useState('');
  const [dim, setDim] = useState(false);
  const [showDone, setShowDone] = useState(false);
  useEffect(() => void (document.body.className = 'clear'), []);
  useEffect(() => on('tasks:blur', () => setDim(true)), []);
  useEffect(() => {
    const f = () => setDim(false);
    const k = (e: KeyboardEvent) => e.key === 'Escape' && void invoke('window:hide');
    window.addEventListener('focus', f);
    window.addEventListener('keydown', k);
    return () => (window.removeEventListener('focus', f), window.removeEventListener('keydown', k));
  }, []);
  if (!state) return null;
  const open = state.tasks.filter((t) => !t.done).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || b.createdAt - a.createdAt);
  const done = state.tasks.filter((t) => t.done).slice(0, 20);
  const now = new Date();
  return (
    <div className={`h-full p-2 transition-opacity ${dim ? 'opacity-90' : ''}`}>
      <div className="flex max-h-full flex-col overflow-hidden rounded-[20px] border border-line bg-surface/95 shadow-[0_14px_40px_-12px_rgba(29,33,37,0.35)] backdrop-blur-xl">
        <div className="drag flex items-center px-4 pb-1 pt-3">
          <div className="text-[15px] font-semibold tracking-tight">Tasks</div>
          <span className="ml-2 text-[12px] text-ink-faint">{open.length || ''}</span>
          <div className="flex-1" />
          <button aria-label="Close tasks" onClick={() => void invoke('window:hide')} className="no-drag grid h-7 w-7 place-items-center rounded-lg text-ink-faint hover:bg-ink/5 hover:text-ink"><X size={15} /></button>
        </div>
        <form
          className="no-drag px-3 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            void invoke('tasks:add', text.trim());
            setText('');
          }}
        >
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task… (try “essay outline at 9pm”)" className="w-full rounded-xl bg-paper px-3 py-2 text-[13.5px] placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-ember/30" />
        </form>
        <div className="no-drag flex-1 overflow-y-auto px-2 pb-2">
          {open.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-ink-faint">Nothing left. Nice.</div>}
          <AnimatePresence initial={false}>
            {open.map((t) => (
              <motion.div key={t.id} layout initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24 }} className="group flex items-start gap-2.5 rounded-xl px-2 py-1.5 hover:bg-paper">
                <button
                  aria-label={`Check off ${t.title}`}
                  onClick={() => void invoke('tasks:toggle', t.id).then((nowDone) => nowDone && playCue('seal', state.settings))}
                  className="mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 border-ink-faint/70 hover:border-ember"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] leading-snug">{t.title}</div>
                  {t.at && (
                    <div className={`mt-0.5 flex items-center gap-1 text-[11.5px] ${t.at < Date.now() ? 'text-ember' : 'text-ink-faint'}`}>
                      <Bell size={11} /> {formatWhen(t.at, now)}
                    </div>
                  )}
                </div>
                <button aria-label="Delete" onClick={() => void invoke('tasks:remove', t.id)} className="mt-0.5 hidden text-ink-faint hover:text-danger group-hover:block"><Trash2 size={13} /></button>
              </motion.div>
            ))}
          </AnimatePresence>
          {done.length > 0 && (
            <button onClick={() => setShowDone((s) => !s)} className="mt-1 px-2 text-[12px] text-ink-faint hover:text-ink">
              {showDone ? 'Hide' : 'Show'} done ({done.length})
            </button>
          )}
          {showDone &&
            done.map((t) => (
              <div key={t.id} className="flex items-center gap-2.5 px-2 py-1 text-[13px] text-ink-faint">
                <button aria-label={`Uncheck ${t.title}`} onClick={() => void invoke('tasks:toggle', t.id)} className="grid h-[18px] w-[18px] place-items-center rounded-full bg-success text-white"><Check size={11} /></button>
                <span className="line-through">{t.title}</span>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
