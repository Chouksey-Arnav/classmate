// The tiny floating Pomodoro clock (top-left of the screen, over every app). Shown only when the student chose
// "Hover top-left". Focus time is ember, break time is green. Hover for Pause-free controls: hide or end.
import { useEffect, useState } from 'react';
import { EyeOff, Square } from 'lucide-react';
import { mmss, phaseAt } from '../../../../mobile/src/lib/plan/pomodoro.ts';
import { invoke, useAppState } from '../lib/api.ts';

export function TimerChip() {
  const state = useAppState();
  const [now, setNow] = useState(Date.now());
  const [hover, setHover] = useState(false);
  useEffect(() => void (document.body.className = 'clear'), []);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const p = state?.pomodoro;
  if (!p) return null;
  const ph = phaseAt(p, now);
  if (ph.phase === 'done') return null;
  const work = ph.phase === 'work';
  return (
    <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} className="glass flex h-[34px] w-fit items-center gap-1.5 rounded-full pl-2.5 pr-1.5 text-white" title={`${work ? p.label ?? 'Focus' : 'Break'} · round ${ph.round} of ${p.rounds}`}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${work ? 'bg-[#E86A42]' : 'bg-[#7fd1a8]'}`} />
      <span className="text-[13px] font-medium tabular-nums">{mmss(ph.remainingMs)}</span>
      {hover ? (
        <>
          <button aria-label="Hide the clock (timer keeps running)" title="Hide (keeps running)" onClick={() => void invoke('pomodoro:float', false)} className="grid h-6 w-6 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"><EyeOff size={12} /></button>
          <button aria-label="End the timer" title="End the timer" onClick={() => void invoke('pomodoro:stop')} className="grid h-6 w-6 place-items-center rounded-full text-[#ffb59e] hover:bg-white/10"><Square size={10} /></button>
        </>
      ) : (
        <span className="pr-1 text-[11px] text-white/45">{work ? 'focus' : 'break'}</span>
      )}
    </div>
  );
}
