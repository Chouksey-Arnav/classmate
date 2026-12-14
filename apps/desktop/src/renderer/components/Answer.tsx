// One reply: text and diagrams in the order Classmate wrote them, quick-reply choices, and the "remember"/"timer"
// tags turned into real actions (memories are saved by the app, never by the model directly).
import { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';
import { extractRich, segments, streamingRich } from '../../../../mobile/src/lib/ai/rich.ts';
import type { Msg } from '../lib/useChat.ts';
import { invoke } from '../lib/api.ts';
import { Markdown } from './Markdown.tsx';
import { splitLead } from '../../shared/lead.ts';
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
  // While it streams and once it's done, the reply is drawn by the same tree with the same keys: a finished picture
  // shows as soon as its tag closes and is never remounted (no replay, no jump) when the answer ends.
  const live = m.streaming ? streamingRich(m.text) : null;
  const r = live ?? { ...rich!, pending: false };
  if (live && !live.visible && !live.pending && !live.visuals.length) return <Dots tone={tone} />;
  return (
    <div className="space-y-1">
      {segments(r.visible).map((s, i) => ('text' in s ? i === 0 ? <Opening key={i} text={s.text} /> : <Markdown key={i} text={s.text} className="text-[14px]" /> : r.visuals[s.visual] ? <Visual key={`v${s.visual}`} v={r.visuals[s.visual]} tone={tone} onSaved={onToast} /> : null))}
      {r.pending && <DrawingPlaceholder />}
      {!m.streaming && r.choices.length > 0 && onChoice && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {r.choices.map((c) => (
            <button key={c} onClick={() => onChoice(c)} className={`rounded-full border px-3 py-1 text-[12.5px] ${tone === 'dark' ? 'border-white/15 hover:bg-white/10' : 'border-line hover:bg-ink/5'}`}>
              {c}
            </button>
          ))}
        </div>
      )}
      {!m.streaming && r.timerMinutes && !timerSet && (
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

/** The reply's first text: its answer line a touch heavier (shared/lead.ts), then the rest as usual. Same size and
 *  spacing as the rest, so the line never moves when the reply finishes. */
function Opening({ text }: { text: string }) {
  const { lead, rest } = splitLead(text);
  if (!lead) return <Markdown text={text} className="text-[14px]" />;
  return (
    <>
      <Markdown text={lead} className="text-[14px] font-medium" />
      {rest && <Markdown text={rest} className="text-[14px]" />}
    </>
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

/** Holds the place of a picture that's still being written, on the same light board and at about its size, so the
 *  text around it doesn't jump when the picture arrives. */
export function DrawingPlaceholder() {
  return (
    <div className="my-2 rounded-2xl border border-sage-soft bg-board p-4" aria-label="Drawing">
      <div className="mb-3 flex items-center gap-2">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sage" />
        <span className="text-[13px] font-semibold tracking-tight text-ink-muted">Drawing…</span>
      </div>
      <div className="h-[200px] animate-pulse rounded-xl bg-sage-soft/50" />
    </div>
  );
}
