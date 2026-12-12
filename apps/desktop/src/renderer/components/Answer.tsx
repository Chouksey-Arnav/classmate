// One reply: text and diagrams in the order Classmate wrote them, quick-reply choices, and the "remember"/"timer"
// tags turned into real actions (memories are saved by the app, never by the model directly).
import { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import { extractRich, segments, visibleWhileStreaming } from '../../../../mobile/src/lib/ai/rich.ts';
import type { Msg } from '../lib/useChat.ts';
import { invoke } from '../lib/api.ts';
import { Markdown } from './Markdown.tsx';
import { Visual } from './Visual.tsx';

export function Answer({ m, tone = 'light', onChoice, onToast }: { m: Msg; tone?: 'light' | 'dark'; onChoice?: (c: string) => void; onToast?: (t: string) => void }) {
  const rich = m.streaming ? null : extractRich(m.text);
  const saved = useRef(false);
  const [timerSet, setTimerSet] = useState(false);
  useEffect(() => {
    if (!rich || saved.current) return;
    saved.current = true;
    for (const fact of rich.memories) void invoke<string>('memory:add', fact);
  }, [rich]);

  if (m.error) return <div className={`text-[13.5px] ${tone === 'dark' ? 'text-[#ffb59e]' : 'text-danger'}`}>{m.text}</div>;
  if (m.streaming) {
    const v = visibleWhileStreaming(m.text);
    return v ? <Markdown text={v} className="text-[14px]" /> : <Dots tone={tone} />;
  }
  const r = rich!;
  return (
    <div className="space-y-1">
      {segments(r.visible).map((s, i) => ('text' in s ? <Markdown key={i} text={s.text} className="text-[14px]" /> : r.visuals[s.visual] ? <Visual key={i} v={r.visuals[s.visual]} tone={tone} onSaved={onToast} /> : null))}
      {r.choices.length > 0 && onChoice && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {r.choices.map((c) => (
            <button key={c} onClick={() => onChoice(c)} className={`rounded-full border px-3 py-1 text-[12.5px] ${tone === 'dark' ? 'border-white/15 hover:bg-white/10' : 'border-line hover:bg-ink/5'}`}>
              {c}
            </button>
          ))}
        </div>
      )}
      {r.timerMinutes && !timerSet && (
        <button
          onClick={() => {
            setTimerSet(true);
            void invoke<string>('pomodoro:start', { work: r.timerMinutes, rest: 0, rounds: 1, label: 'Timer' }).then((t) => onToast?.(t));
          }}
          className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-ember px-3 py-1 text-[12.5px] font-medium text-white"
        >
          <Timer size={13} /> Start a {r.timerMinutes}-minute timer
        </button>
      )}
    </div>
  );
}

export function Dots({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  return (
    <div className="flex h-5 items-center gap-1" aria-label="Thinking">
      {[0, 1, 2].map((i) => (
        <span key={i} className={`h-1.5 w-1.5 animate-pulse rounded-full ${tone === 'dark' ? 'bg-white/60' : 'bg-ink/40'}`} style={{ animationDelay: `${i * 160}ms` }} />
      ))}
    </div>
  );
}
