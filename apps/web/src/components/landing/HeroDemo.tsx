'use client';
// The hero: Classmate's Ask tab running a scripted loop. A quick fact (fast tier), then a quiz card (ported
// from Visual.tsx) that visitors can tap themselves. Pauses offscreen; Reduce Motion shows the end state.
import { useEffect, useRef, useState } from 'react';
import { Bot, Phone, Thinking } from './Phone';
import { useReducedMotion } from './useReducedMotion';

const A_Q = 'define osmosis';
const A_ANS = 'Osmosis is water moving through a membrane, from the side with less dissolved stuff to the side with more, until both even out.';
const B_Q = 'Quiz me on the cell cycle';
const QUIZ = {
  q: 'Which phase copies the cell’s DNA?',
  options: ['Mitosis', 'S phase', 'G1 phase'],
  right: 1,
  why: 'S is for synthesis: the DNA is copied before the cell divides.',
};

// phase: [name, duration ms]
const SCRIPT: [string, number][] = [
  ['empty', 2200],
  ['typeA', 1300],
  ['thinkA', 900],
  ['streamA', 1900],
  ['readA', 2600],
  ['typeB', 1600],
  ['thinkB', 1500],
  ['quiz', 1400],
  ['answered', 4200],
];

export function HeroDemo() {
  const [i, setI] = useState(0);
  const [t, setT] = useState(0); // 0..1 progress through the current phase
  const [pick, setPick] = useState<number | null>(null); // a visitor's own tap on the quiz
  const [visible, setVisible] = useState(true);
  const still = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 });
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (still || !visible || pick !== null) return;
    const [, dur] = SCRIPT[i];
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      setT(p);
      if (p < 1) raf = requestAnimationFrame(tick);
      else {
        setT(0);
        setI((n) => (n + 1) % SCRIPT.length);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [i, visible, still, pick]);

  // A visitor tapped an answer: hold that result for a while, then let the loop carry on.
  useEffect(() => {
    if (pick === null) return;
    const id = setTimeout(() => {
      setPick(null);
      setI(0);
    }, 6000);
    return () => clearTimeout(id);
  }, [pick]);

  const idx = still ? SCRIPT.length - 1 : i;
  const phase = SCRIPT[idx][0];
  const at = (name: string) => SCRIPT.findIndex(([n]) => n === name);
  const past = (name: string) => idx > at(name);

  const typed = (s: string, name: string) => (phase === name ? s.slice(0, Math.ceil(s.length * t)) : '');
  const composerText = phase === 'typeA' ? typed(A_Q, 'typeA') : phase === 'typeB' ? typed(B_Q, 'typeB') : 'Ask anything, or “open my TED Talk”';
  const typing = phase === 'typeA' || phase === 'typeB';

  const words = A_ANS.split(' ');
  const answerA = phase === 'streamA' ? words.slice(0, Math.max(1, Math.ceil(words.length * t))).join(' ') : A_ANS;
  const showA = past('thinkA');
  const showB = past('typeB');
  const showQuiz = past('thinkB');
  const autoPick = phase === 'answered' || (still && pick === null) ? QUIZ.right : null;
  const chosen = pick ?? autoPick;

  return (
    <div ref={root}>
      <Phone tab="Ask" bodyEnd voiceOn={showA && !showB} composer={{ text: composerText, typing }} label="A looping demo of Classmate answering a quick question and running a tap-to-answer quiz">
        {phase === 'empty' && !still ? (
          <div className="pop" style={{ display: 'grid', gap: 10, marginBottom: 'auto', marginTop: 24 }}>
            <span className="m-eyebrow">Quick answers</span>
            <span className="m-title">What do you need?</span>
            <span className="m-body">Quick facts come back in a second or two. Bigger ideas come with a diagram or a quiz.</span>
            <div className="m-chips">
              <span className="m-chip">How does photosynthesis work?</span>
              <span className="m-chip">Quiz me on the cell cycle</span>
              <span className="m-chip">Pomodoro 25/5</span>
              <span className="m-chip">Remind me at 9 to submit</span>
            </div>
          </div>
        ) : (
          <>
            {!showB && past('typeA') && <div className="m-user pop">{A_Q}</div>}
            {phase === 'thinkA' && <Thinking text="Thinking" />}
            {showA && !showB && (
              <Bot listening={phase === 'readA'}>
                <span>
                  <b>{answerA.split(' ')[0]}</b> {answerA.split(' ').slice(1).join(' ')}
                </span>
              </Bot>
            )}
            {showB && <div className="m-user pop">{B_Q}</div>}
            {phase === 'thinkB' && <Thinking text="Working it out" />}
            {showQuiz && (
              <div className="pop" style={{ display: 'grid', gap: 8 }}>
                <Bot actions={chosen !== null}>
                  <span>Here’s one. Tap an answer.</span>
                  <div className="m-card" aria-hidden={false}>
                    <span style={{ fontWeight: 600, fontSize: 12.5 }}>{QUIZ.q}</span>
                    {QUIZ.options.map((o, n) => {
                      const state = chosen === null ? '' : n === QUIZ.right ? ' right' : n === chosen ? ' wrong' : ' dim';
                      return (
                        <button key={o} type="button" className={`m-opt${state}`} onClick={() => setPick(n)} disabled={chosen !== null} tabIndex={-1}>
                          <b>{'ABC'[n]}</b>
                          {o}
                        </button>
                      );
                    })}
                    {chosen !== null && <span className="m-why pop">{chosen === QUIZ.right ? `Right. ${QUIZ.why}` : `Not quite. ${QUIZ.why}`}</span>}
                  </div>
                </Bot>
              </div>
            )}
          </>
        )}
      </Phone>
    </div>
  );
}
