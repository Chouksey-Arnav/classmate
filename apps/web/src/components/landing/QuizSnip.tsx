'use client';
// The quiz card from Visual.tsx, live: visitors can answer it. Right or wrong shows at once, with the why.
import { useState } from 'react';

const Q = [
  { q: 'Which phase copies the cell’s DNA?', options: ['Mitosis', 'S phase', 'G1 phase'], right: 1, why: 'S is for synthesis: DNA is copied before the cell divides.' },
  { q: 'Where does mitosis split the chromosomes?', options: ['Anaphase', 'Prophase', 'Interphase'], right: 0, why: 'In anaphase the sister chromatids are pulled to opposite ends.' },
];

export function QuizSnip() {
  const [n, setN] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const item = Q[n % Q.length];

  const choose = (i: number) => {
    if (pick !== null) return;
    setPick(i);
    if (i === item.right) setScore((s) => s + 1);
  };
  const next = () => {
    setPick(null);
    setN((x) => x + 1);
  };

  return (
    <div className="snip">
      <div className="m-card" role="group" aria-label="Sample quiz: try it">
        <span className="m-card-title">Cell cycle · question {(n % Q.length) + 1} of {Q.length}</span>
        <span style={{ fontWeight: 600, fontSize: 13.5 }}>{item.q}</span>
        <div className="quiz-row">
        {item.options.map((o, i) => {
          const state = pick === null ? '' : i === item.right ? ' right' : i === pick ? ' wrong' : ' dim';
          return (
            <button key={o} type="button" className={`m-opt${state}`} onClick={() => choose(i)} aria-pressed={pick === i} disabled={pick !== null}>
              <b>{'ABC'[i]}</b>
              {o}
            </button>
          );
        })}
        </div>
        <div aria-live="polite">
          {pick === null ? (
            <span className="m-meta">Go on, tap one.</span>
          ) : (
            <div style={{ display: 'grid', gap: 8 }} className="pop">
              <span className="m-why">
                <b style={{ color: pick === item.right ? 'var(--success)' : 'var(--danger)' }}>{pick === item.right ? 'Right.' : 'Not quite.'}</b> {item.why}
              </span>
              <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ember)' }}>{score} right so far</span>
                <button type="button" className="m-chip choice" onClick={next}>
                  Next question →
                </button>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
