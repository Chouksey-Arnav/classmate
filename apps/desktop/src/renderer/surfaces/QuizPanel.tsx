// The quiz panel (top-left, over every app). One scrollable quiz Classmate built, like an artifact you answer in place.
// Click a choice (or press A-D / 1-4) for the next unanswered question: it locks, shows right or wrong and why, and
// moves on. The A/B/C/D key was balanced in the main process (shared/quiz.ts); this page only shows it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, NotebookPen, RotateCcw, Sparkles, X } from 'lucide-react';
import { LETTERS, quizScore, type Quiz } from '../../shared/quiz.ts';
import { errorText, invoke, useAppState } from '../lib/api.ts';

const HINTS = ['Writing questions at your level…', 'Making the wrong answers tempting…', 'Checking every answer key…', 'Mixing up A, B, C and D…'];

export function QuizPanel({ quizId: first }: { quizId: string }) {
  const state = useAppState();
  // A new quiz reuses this window with a new #quiz=<id>. That's a same-page hash change, not a reload: follow it.
  const [quizId, setQuizId] = useState(first);
  useEffect(() => {
    const f = () => location.hash.startsWith('#quiz=') && setQuizId(decodeURIComponent(location.hash.slice(6)));
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const quiz = state?.quizzes.find((q) => q.id === quizId) ?? null;
  useEffect(() => void (document.body.className = 'clear'), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && void invoke('quiz:close');
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  return (
    <div className="h-full p-2">
      <div className="flex h-full flex-col overflow-hidden rounded-[20px] border border-black/[0.07] bg-paper shadow-[0_18px_50px_-18px_rgba(0,0,0,0.45),0_2px_6px_-2px_rgba(0,0,0,0.12)]">
        {!state ? null : !quiz ? <Gone /> : quiz.status === 'generating' ? <Building quiz={quiz} /> : quiz.status === 'error' ? <Failed quiz={quiz} /> : <Ready key={quiz.id} quiz={quiz} />}
      </div>
    </div>
  );
}

function Header({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="drag flex items-start gap-2 border-b border-line/80 px-4 pb-3 pt-3.5">
      <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-[9px] bg-ember-soft text-ember"><Sparkles size={14} /></div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-semibold leading-tight">{title}</div>
        {sub && <div className="mt-0.5 truncate text-[11.5px] text-ink-faint">{sub}</div>}
      </div>
      {right}
      <button aria-label="Close the quiz" title="Close (Esc). Reopen it from the Classmate menu." onClick={() => void invoke('quiz:close')} className="no-drag grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-faint hover:bg-black/[0.05] hover:text-ink"><X size={15} /></button>
    </div>
  );
}

function Building({ quiz }: { quiz: Quiz }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setI((x) => (x + 1) % HINTS.length), 1600);
    return () => window.clearInterval(t);
  }, []);
  return (
    <>
      <Header title={quiz.topic} sub={quiz.level || 'Quiz'} />
      <div className="flex-1 overflow-hidden px-4 py-4" aria-busy="true" aria-live="polite">
        <div className="mb-4 flex items-center gap-2 text-[12.5px] text-ink-muted">
          <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ember/50" /><span className="relative inline-flex h-2 w-2 rounded-full bg-ember" /></span>
          <span key={i} className="rise">{HINTS[i]}</span>
        </div>
        {[0, 1, 2].map((k) => (
          <div key={k} className="mb-3 rounded-2xl border border-line bg-surface p-3.5" style={{ opacity: 1 - k * 0.25 }}>
            <div className="mb-3 h-3 w-4/5 animate-pulse rounded bg-black/[0.06]" />
            <div className="mb-3 h-3 w-1/2 animate-pulse rounded bg-black/[0.06]" />
            {[0, 1, 2, 3].map((c) => <div key={c} className="mb-1.5 h-8 animate-pulse rounded-xl bg-black/[0.035]" />)}
          </div>
        ))}
      </div>
    </>
  );
}

function Failed({ quiz }: { quiz: Quiz }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <>
      <Header title={quiz.topic} sub="Quiz" />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-[14px] font-medium">That quiz didn’t come together.</div>
        <div className="text-[12.5px] leading-relaxed text-ink-muted">{err || quiz.error}</div>
        <button disabled={busy} onClick={async () => { setBusy(true); try { await invoke('quiz:retry', quiz.id); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } }} className="mt-1 flex items-center gap-1.5 rounded-xl bg-ember px-3.5 py-2 text-[13px] font-medium text-white disabled:opacity-50"><RotateCcw size={13} />Try again</button>
      </div>
    </>
  );
}

function Gone() {
  return (
    <>
      <Header title="Quiz" />
      <div className="grid flex-1 place-items-center px-6 text-center text-[13px] text-ink-muted">This quiz isn’t here any more. Ask Classmate for a new one.</div>
    </>
  );
}

function Ready({ quiz }: { quiz: Quiz }) {
  const score = quizScore(quiz);
  const done = score.answered === score.total;
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);
  const [note, setNote] = useState('');
  const next = useMemo(() => quiz.picks.findIndex((p) => p === null), [quiz.picks]);

  const pick = async (index: number, choice: number) => {
    if (quiz.picks[index] !== null) return;
    await invoke('quiz:answer', { quizId: quiz.id, index, choice });
    // Bring the next unanswered question into view once they've read the explanation.
    window.setTimeout(() => {
      const after = quiz.picks.findIndex((p, i) => p === null && i !== index);
      (after === -1 ? endRef.current : refs.current[after])?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 650);
  };

  // A-D or 1-4 answer the first unanswered question.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (next < 0 || e.metaKey || e.ctrlKey || e.altKey) return;
      const c = 'abcd'.indexOf(e.key.toLowerCase()) >= 0 ? 'abcd'.indexOf(e.key.toLowerCase()) : '1234'.indexOf(e.key);
      if (c >= 0) void pick(next, c);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  return (
    <>
      <Header
        title={quiz.title}
        sub={`${quiz.level ? `${quiz.level} · ` : ''}${score.total} questions`}
        right={<div className="no-drag mt-0.5 rounded-full bg-black/[0.05] px-2.5 py-1 text-[11.5px] font-medium tabular-nums text-ink-muted" title="Right so far">{score.right}/{score.answered || 0}</div>}
      />
      <div className="h-[3px] w-full bg-black/[0.04]"><div className="h-full bg-ember transition-[width] duration-500" style={{ width: `${(score.answered / score.total) * 100}%` }} /></div>
      <div className="selectable flex-1 overflow-y-auto px-3.5 pb-4 pt-3.5">
        {quiz.questions.map((q, i) => {
          const p = quiz.picks[i];
          const answered = p !== null && p !== undefined;
          return (
            <div key={i} ref={(el) => void (refs.current[i] = el)} className={`mb-3 rounded-2xl border bg-surface p-3.5 transition-colors ${i === next ? 'border-ember/40 shadow-[0_0_0_3px_rgba(216,89,52,0.08)]' : 'border-line'}`}>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-faint">Question {i + 1} of {score.total}</div>
              <div className="mb-3 whitespace-pre-wrap text-[14px] font-medium leading-snug">{q.q}</div>
              <div className="space-y-1.5" role="radiogroup" aria-label={`Question ${i + 1}`}>
                {q.choices.map((c, k) => {
                  const right = k === q.answer;
                  const chosen = p === k;
                  const tone = !answered
                    ? 'border-line bg-paper hover:border-ember/50 hover:bg-ember-soft/40'
                    : right
                      ? 'border-success/50 bg-success/[0.08]'
                      : chosen
                        ? 'border-danger/45 bg-danger/[0.06]'
                        : 'border-line bg-paper opacity-55';
                  return (
                    <button key={k} role="radio" aria-checked={chosen} disabled={answered} onClick={() => void pick(i, k)} className={`flex w-full items-start gap-2.5 rounded-xl border px-2.5 py-2 text-left text-[13px] leading-snug transition ${tone}`}>
                      <span className={`mt-px grid h-[20px] w-[20px] shrink-0 place-items-center rounded-full text-[11px] font-semibold ${answered && right ? 'bg-success text-white' : answered && chosen ? 'bg-danger text-white' : 'bg-black/[0.06] text-ink-muted'}`}>
                        {answered && right ? <Check size={11} /> : answered && chosen ? <X size={11} /> : LETTERS[k]}
                      </span>
                      <span className="flex-1">{c}</span>
                    </button>
                  );
                })}
              </div>
              {answered && (
                <div className={`rise mt-2.5 rounded-xl px-3 py-2 text-[12.5px] leading-relaxed ${p === q.answer ? 'bg-success/[0.07] text-[#235f45]' : 'bg-ember-soft/70 text-ink'}`}>
                  <b className="font-semibold">{p === q.answer ? 'Right.' : `Answer: ${LETTERS[q.answer]}.`}</b> {q.explain}
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef}>
          {done && (
            <div className="rise rounded-2xl border border-line bg-surface p-4 text-center">
              <div className="text-[26px] font-semibold tabular-nums">{score.right}/{score.total}</div>
              <div className="mb-3 text-[12.5px] text-ink-muted">{verdict(score.right / score.total)}</div>
              <div className="flex flex-wrap justify-center gap-2">
                <button onClick={async () => setNote(await invoke<string>('quiz:save', quiz.id).catch(errorText))} className="flex items-center gap-1.5 rounded-xl bg-ember px-3 py-1.5 text-[12.5px] font-medium text-white"><NotebookPen size={13} />Save review to Notes</button>
                <button onClick={() => (void invoke('quiz:reset', quiz.id), refs.current[0]?.scrollIntoView({ behavior: 'smooth' }), setNote(''))} className="flex items-center gap-1.5 rounded-xl bg-black/[0.05] px-3 py-1.5 text-[12.5px] text-ink hover:bg-black/[0.08]"><RotateCcw size={13} />Retake</button>
              </div>
              {note && <div className="mt-2 text-[12px] text-ink-muted">{note}</div>}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const verdict = (r: number) =>
  r >= 0.9 ? 'You know this. Ask for a harder one if you want a real test.' : r >= 0.7 ? 'Solid. Look over the ones you missed.' : r >= 0.5 ? 'Getting there. Review the misses, then retake it.' : 'This one needs another pass. Save the review and go over it.';
