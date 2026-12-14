// Diagrams Classmate draws in answers: labelled drawings (Drawing.tsx), flowcharts, plots and geometry figures laid out by
// the app (Board.tsx + mobile/src/lib/ai/diagram.ts), flow/cycle, steps, timeline, table, mind map, bars, worked math and quizzes.
// All of them sit on Classmate's light board (warm white paper, sage ink), in the app window and in the dark pill alike.
// Each one builds itself in piece by piece (so a student can follow the order), can be pinned on top of any app, and
// saved to Notes. Shapes come from the phone app's validated Visual type (mobile/src/lib/ai/rich.ts).
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Check, ListPlus, NotebookPen, Pin, RotateCcw, X } from 'lucide-react';
import type { Visual as V } from '../../../../mobile/src/lib/ai/rich.ts';
import { stepsToBlocks } from '../../../../mobile/src/lib/ai/rich.ts';
import { invoke } from '../lib/api.ts';
import { Drawing } from './Drawing.tsx';
import { sketchLabels, sketchToSvg } from '../../../../mobile/src/lib/ai/sketch.ts';
import { diagramWords, layoutDiagram, layoutGeometry, layoutPlot } from '../../../../mobile/src/lib/ai/diagram.ts';
import { sceneToSvg, type Scene } from '../../../../mobile/src/lib/ai/scene.ts';
import { Board } from './Board.tsx';

/** The laid-out scene for the kinds the app positions itself; null for the others. */
export function sceneOf(v: V): Scene | null {
  if (v.type === 'diagram') return layoutDiagram(v);
  if (v.type === 'plot') return layoutPlot(v);
  if (v.type === 'geometry') return layoutGeometry(v);
  return null;
}

/** A still picture for Notes, for the kinds that are pictures. */
function imageOf(v: V): string | null {
  const svg = v.type === 'sketch' ? sketchToSvg(v) : (() => {
    const s = sceneOf(v);
    return s ? sceneToSvg(s) : null;
  })();
  return svg ? `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}` : null;
}

const rise = (i: number) => ({ initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.08 + i * 0.11, duration: 0.36, ease: [0.2, 0.8, 0.2, 1] as const } });

export function visualToMarkdown(v: V): string {
  const t = v.title ? `### ${v.title}\n\n` : '';
  switch (v.type) {
    case 'flow': return t + v.steps.map((s, i) => `${i + 1}. ${s}`).join('\n') + (v.cycle ? '\n\n(then back to step 1)' : '');
    case 'steps': return t + v.items.map((s, i) => `${i + 1}. ${s.text}${s.minutes ? ` (${s.minutes} min)` : ''}`).join('\n');
    case 'timeline': return t + v.events.map((e) => `- **${e.when}**: ${e.text}`).join('\n');
    case 'table': return t + `| ${v.columns.join(' | ')} |\n| ${v.columns.map(() => '---').join(' | ')} |\n` + v.rows.map((r) => `| ${r.join(' | ')} |`).join('\n');
    case 'mindmap': return t + `**${v.center}**\n\n` + v.branches.map((b) => `- ${b.text}${b.items?.length ? `: ${b.items.join('; ')}` : ''}`).join('\n');
    case 'bars': return t + v.bars.map((b) => `- ${b.label}: ${b.value}${v.unit ?? ''}`).join('\n');
    case 'math': return t + v.steps.map((s) => `- \`${s.eq}\`${s.note ? ` (${s.note})` : ''}`).join('\n');
    case 'sketch': return t + `Drawing, labelled:\n${sketchLabels(v).map((l) => `- ${l}`).join('\n')}`;
    case 'diagram': return t + v.links.map((l) => `- ${v.nodes.find((n) => n.id === l.from)?.text} → ${v.nodes.find((n) => n.id === l.to)?.text}${l.label ? ` (${l.label})` : ''}`).join('\n');
    case 'plot': return t + diagramWords(v).map((w) => `- ${w}`).join('\n');
    case 'geometry': return t + `Figure with points ${v.points.map((p) => p.id).join(', ')}${diagramWords(v).length ? `:\n${diagramWords(v).map((w) => `- ${w}`).join('\n')}` : ''}`;
    case 'quiz': return t + v.questions.map((q, i) => `${i + 1}. ${q.q}\n${q.options.map((o, j) => `   ${String.fromCharCode(65 + j)}. ${o}`).join('\n')}\n   → ${String.fromCharCode(65 + q.answer)}${q.explain ? `: ${q.explain}` : ''}`).join('\n\n');
  }
}

export function Visual({ v, tone = 'light', actions = true, onSaved }: { v: V; tone?: 'light' | 'dark'; actions?: boolean; onSaved?: (msg: string) => void }) {
  const [replay, setReplay] = useState(0);
  // Always the light board, even inside the dark pill: diagrams read like a page from a good notebook.
  void tone;
  const dark = false;
  const card = 'bg-board border-sage-soft text-ink shadow-[0_1px_2px_rgba(29,33,37,0.06)]';
  const blocks = v.type === 'steps' ? stepsToBlocks(v, Date.now() + 5 * 60_000) : [];
  return (
    <div className={`rounded-2xl border ${card} p-4 my-2`}>
      <div className="mb-3 flex items-center gap-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sage" />
        <div className={`text-[13px] font-semibold tracking-tight ${dark ? 'text-white/90' : 'text-ink'}`}>{v.title ?? label(v)}</div>
        <div className="flex-1" />
        {actions && (
          <div className="flex items-center gap-1 opacity-70 hover:opacity-100">
            <IconBtn title="Replay" dark={dark} onClick={() => setReplay((n) => n + 1)}><RotateCcw size={14} /></IconBtn>
            <IconBtn title="Pin on top of everything" dark={dark} onClick={() => void invoke('window:pin', JSON.stringify(v))}><Pin size={14} /></IconBtn>
            <IconBtn title="Save to Notes" dark={dark} onClick={() => void invoke('notes:add', { title: v.title ?? label(v), body: visualToMarkdown(v), ...(imageOf(v) ? { image: imageOf(v)! } : {}) }).then(() => onSaved?.('Saved to Notes.'))}><NotebookPen size={14} /></IconBtn>
            {blocks.length > 0 && (
              <IconBtn
                title="Add as focus blocks to Tasks"
                dark={dark}
                onClick={async () => {
                  for (const b of blocks) await invoke('tasks:add', `${b.title} at ${new Date(b.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
                  onSaved?.(`Added ${blocks.length} focus blocks to Tasks.`);
                }}
              >
                <ListPlus size={14} />
              </IconBtn>
            )}
          </div>
        )}
      </div>
      <div key={replay}><Body v={v} dark={dark} /></div>
    </div>
  );
}

function IconBtn({ children, title, onClick, dark }: { children: React.ReactNode; title: string; onClick: () => void; dark: boolean }) {
  return (
    <button title={title} aria-label={title} onClick={onClick} className={`grid h-7 w-7 place-items-center rounded-lg ${dark ? 'hover:bg-white/10' : 'hover:bg-ink/5'}`}>
      {children}
    </button>
  );
}

const label = (v: V) => ({ flow: v.type === 'flow' && v.cycle ? 'Cycle' : 'Flow', steps: 'Plan', timeline: 'Timeline', table: 'Compare', mindmap: 'Mind map', bars: 'Chart', math: 'Worked steps', quiz: 'Quick check', sketch: 'Drawing', diagram: 'Diagram', plot: 'Graph', geometry: 'Figure' })[v.type];

function Body({ v, dark }: { v: V; dark: boolean }) {
  const muted = dark ? 'text-white/60' : 'text-ink-muted';
  const chip = dark ? 'bg-white/[0.08] border-white/10' : 'bg-paper border-line';
  switch (v.type) {
    case 'flow':
      return v.cycle ? <Cycle steps={v.steps} dark={dark} /> : (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
          {v.steps.map((s, i) => (
            <motion.div key={i} {...rise(i)} className="flex items-center gap-1">
              <div className={`rounded-xl border ${chip} px-3 py-2 text-[13px] leading-snug max-w-[220px]`}>
                <span className="mr-1.5 font-semibold text-ember">{i + 1}</span>{s}
              </div>
              {i < v.steps.length - 1 && <Arrow dark={dark} delay={0.08 + i * 0.11 + 0.2} />}
            </motion.div>
          ))}
        </div>
      );
    case 'steps':
      return (
        <ol className="relative ml-3 border-l border-dashed border-ember/40 pl-5">
          {v.items.map((s, i) => (
            <motion.li key={i} {...rise(i)} className="relative mb-3 last:mb-0 text-[13.5px] leading-snug">
              <span className="absolute -left-[31px] top-0 grid h-5 w-5 place-items-center rounded-full bg-ember text-[11px] font-semibold text-white">{i + 1}</span>
              {s.text}
              {s.minutes ? <span className={`ml-2 rounded-md px-1.5 py-0.5 text-[11px] ${dark ? 'bg-white/10' : 'bg-ember-soft text-ember'}`}>{s.minutes} min</span> : null}
            </motion.li>
          ))}
        </ol>
      );
    case 'timeline':
      return (
        <div className="relative">
          <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.6 + v.events.length * 0.08 }} style={{ originX: 0 }} className="absolute left-0 right-0 top-[9px] h-[2px] bg-ember/40" />
          <div className="relative flex gap-3 overflow-x-auto pb-1">
            {v.events.map((e, i) => (
              <motion.div key={i} {...rise(i)} className="min-w-[120px] flex-1">
                <div className="mb-2 h-[18px] w-[18px] rounded-full border-[3px] border-ember bg-surface" />
                <div className="text-[12px] font-semibold text-ember">{e.when}</div>
                <div className={`text-[12.5px] leading-snug ${muted}`}>{e.text}</div>
              </motion.div>
            ))}
          </div>
        </div>
      );
    case 'table':
      return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead><tr>{v.columns.map((c, i) => <th key={i} className={`border-b-2 ${dark ? 'border-white/15' : 'border-line'} px-2 py-1.5 text-left font-semibold`}>{c}</th>)}</tr></thead>
            <tbody>
              {v.rows.map((r, i) => (
                <motion.tr key={i} {...rise(i)}>
                  {r.map((c, j) => <td key={j} className={`border-b ${dark ? 'border-white/10' : 'border-line/70'} px-2 py-1.5 align-top ${j === 0 ? 'font-medium' : ''}`}>{c}</td>)}
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'mindmap':
      return <MindMap center={v.center} branches={v.branches} dark={dark} />;
    case 'bars': {
      const max = Math.max(...v.bars.map((b) => Math.abs(b.value)), 1);
      return (
        <div className="space-y-2">
          {v.bars.map((b, i) => (
            <div key={i} className="grid grid-cols-[minmax(70px,30%)_1fr_auto] items-center gap-2 text-[12.5px]">
              <div className={`truncate ${muted}`} title={b.label}>{b.label}</div>
              <div className={`h-3 rounded-full ${dark ? 'bg-white/10' : 'bg-line/70'}`}>
                <motion.div initial={{ width: 0 }} animate={{ width: `${(Math.abs(b.value) / max) * 100}%` }} transition={{ delay: 0.1 + i * 0.09, duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} className="h-3 rounded-full bg-ember" />
              </div>
              <div className="tabular-nums font-medium">{b.value}{v.unit ?? ''}</div>
            </div>
          ))}
        </div>
      );
    }
    case 'math':
      return (
        <div className="space-y-1.5">
          {v.steps.map((s, i) => (
            <motion.div key={i} {...rise(i)} className="flex items-baseline gap-3">
              <span className="w-5 shrink-0 text-right text-[11px] font-semibold text-ember">{i + 1}</span>
              <code className="font-mono text-[14px]">{s.eq}</code>
              {s.note && <span className={`text-[12px] ${muted}`}>{s.note}</span>}
            </motion.div>
          ))}
        </div>
      );
    case 'quiz':
      return <Quiz questions={v.questions} dark={dark} />;
    case 'sketch':
      return <Drawing v={v} dark={dark} />;
    case 'diagram':
    case 'plot':
    case 'geometry':
      return <BoardOf v={v} />;
  }
}

function BoardOf({ v }: { v: V }) {
  const scene = useMemo(() => sceneOf(v), [v]);
  return scene ? <Board scene={scene} label={v.title ?? label(v)} /> : null;
}

function Arrow({ dark, delay }: { dark: boolean; delay: number }) {
  return (
    <svg width="22" height="12" viewBox="0 0 22 12" className={dark ? 'text-white/40' : 'text-ink-faint'}>
      <motion.path d="M1 6h17M14 1.5 19.5 6 14 10.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay, duration: 0.3 }} />
    </svg>
  );
}

function Cycle({ steps, dark }: { steps: string[]; dark: boolean }) {
  const n = steps.length;
  const W = 420, H = 300, cx = W / 2, cy = H / 2, R = 108;
  const pts = steps.map((_, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a), a };
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: 300 }}>
      <motion.circle cx={cx} cy={cy} r={R} fill="none" stroke="#D85934" strokeOpacity={0.35} strokeWidth={2} strokeDasharray="4 5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9 }} />
      {pts.map((p, i) => {
        const next = pts[(i + 1) % n];
        const mid = (p.a + (next.a < p.a ? next.a + Math.PI * 2 : next.a)) / 2;
        const ax = cx + R * Math.cos(mid), ay = cy + R * Math.sin(mid);
        const deg = (mid * 180) / Math.PI + 90;
        return <motion.path key={`a${i}`} d="M-5 -4 L1 0 L-5 4" transform={`translate(${ax} ${ay}) rotate(${deg})`} fill="none" stroke="#D85934" strokeWidth={2} strokeLinecap="round" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 + i * 0.12 }} />;
      })}
      {pts.map((p, i) => (
        <motion.g key={i} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.15 + i * 0.12, duration: 0.3 }} style={{ transformOrigin: `${p.x}px ${p.y}px` }}>
          <foreignObject x={p.x - 70} y={p.y - 24} width={140} height={48}>
            <div className={`flex h-full items-center justify-center rounded-xl border px-2 text-center text-[11.5px] leading-tight ${dark ? 'border-white/15 bg-[#1b1e21] text-white' : 'border-line bg-surface text-ink'}`}>
              <span><b className="mr-1 text-ember">{i + 1}</b>{steps[i]}</span>
            </div>
          </foreignObject>
        </motion.g>
      ))}
    </svg>
  );
}

function MindMap({ center, branches, dark }: { center: string; branches: { text: string; items?: string[] }[]; dark: boolean }) {
  const W = 560, H = 320, cx = W / 2, cy = H / 2;
  const nodes = useMemo(
    () => branches.map((b, i) => {
      const a = -Math.PI / 2 + (i / branches.length) * Math.PI * 2 + (branches.length % 2 ? 0 : Math.PI / branches.length);
      return { ...b, x: cx + Math.cos(a) * 190, y: cy + Math.sin(a) * 110 };
    }),
    [branches, cx, cy],
  );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: 340 }}>
      {nodes.map((b, i) => (
        <motion.path key={`l${i}`} d={`M${cx} ${cy} Q ${(cx + b.x) / 2} ${cy} ${b.x} ${b.y}`} fill="none" stroke="#D85934" strokeOpacity={0.45} strokeWidth={2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.2 + i * 0.1, duration: 0.45 }} />
      ))}
      <motion.g initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.35 }} style={{ transformOrigin: `${cx}px ${cy}px` }}>
        <foreignObject x={cx - 80} y={cy - 26} width={160} height={52}>
          <div className="flex h-full items-center justify-center rounded-2xl bg-ember px-3 text-center text-[13px] font-semibold leading-tight text-white">{center}</div>
        </foreignObject>
      </motion.g>
      {nodes.map((b, i) => (
        <motion.g key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 + i * 0.1 }}>
          <foreignObject x={b.x - 85} y={b.y - 30} width={170} height={60 + (b.items?.length ?? 0) * 0}>
            <div className={`flex h-full flex-col justify-center rounded-xl border px-2 py-1 text-center ${dark ? 'border-white/15 bg-[#1b1e21] text-white' : 'border-line bg-surface text-ink'}`}>
              <div className="text-[12px] font-semibold leading-tight">{b.text}</div>
              {b.items?.length ? <div className={`mt-0.5 line-clamp-2 text-[10.5px] leading-tight ${dark ? 'text-white/60' : 'text-ink-muted'}`}>{b.items.join(' · ')}</div> : null}
            </div>
          </foreignObject>
        </motion.g>
      ))}
    </svg>
  );
}

function Quiz({ questions, dark }: { questions: { q: string; options: string[]; answer: number; explain?: string }[]; dark: boolean }) {
  const [picked, setPicked] = useState<Record<number, number>>({});
  const right = Object.entries(picked).filter(([q, a]) => questions[Number(q)].answer === a).length;
  return (
    <div className="space-y-4">
      {questions.map((q, qi) => {
        const p = picked[qi];
        return (
          <motion.div key={qi} {...rise(qi)}>
            <div className="mb-2 text-[13.5px] font-medium">{qi + 1}. {q.q}</div>
            <div className="grid gap-1.5">
              {q.options.map((o, oi) => {
                const chosen = p === oi;
                const correct = p !== undefined && oi === q.answer;
                const wrong = chosen && oi !== q.answer;
                return (
                  <button
                    key={oi}
                    disabled={p !== undefined}
                    onClick={() => setPicked((s) => ({ ...s, [qi]: oi }))}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[13px] transition ${
                      correct ? 'border-success bg-success/10' : wrong ? 'border-danger/60 bg-danger/5' : dark ? 'border-white/10 hover:bg-white/5' : 'border-line hover:bg-ink/[0.03]'
                    }`}
                  >
                    <span className="w-4 font-semibold text-ember">{String.fromCharCode(65 + oi)}</span>
                    <span className="flex-1">{o}</span>
                    {correct && <Check size={14} className="text-success" />}
                    {wrong && <X size={14} className="text-danger" />}
                  </button>
                );
              })}
            </div>
            {p !== undefined && q.explain && <div className={`mt-1.5 text-[12.5px] ${dark ? 'text-white/70' : 'text-ink-muted'}`}>{p === q.answer ? 'Yes! ' : 'Close. '}{q.explain}</div>}
          </motion.div>
        );
      })}
      {Object.keys(picked).length === questions.length && (
        <div className="text-[13px] font-medium">{right === questions.length ? `All ${right} right. Nice work.` : `${right} of ${questions.length}. Want to go over the ones you missed?`}</div>
      )}
    </div>
  );
}
