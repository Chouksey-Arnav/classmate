// The light board: draws a laid-out Scene (mobile/src/lib/ai/scene.ts) for flowcharts, plots and geometry figures.
// It builds itself in the order a teacher would draw it: boxes, then the arrow leaving each box, then labels; axes,
// then each curve, then the marked points. Every number was computed by the app (diagram.ts); every word is a plain
// React text node, so nothing the model wrote becomes markup.
import { motion } from 'motion/react';
import { useMemo } from 'react';
import { BOARD, fillColor, textColor, textWidth, TONE_COLORS, TONES, type Prim, type Scene } from '../../../../mobile/src/lib/ai/scene.ts';

const ease = [0.2, 0.8, 0.2, 1] as const;

export function Board({ scene, label }: { scene: Scene; label: string }) {
  // Steps can be fractional (a label just after its box); turn them into an even beat over about 2.6 s.
  const delays = useMemo(() => {
    const steps = [...new Set(scene.prims.map((p) => p.step))].sort((a, b) => a - b);
    const beat = Math.min(0.16, 2.6 / Math.max(1, steps.length));
    return new Map(steps.map((s, i) => [s, 0.05 + i * beat]));
  }, [scene]);
  const ordered = useMemo(() => [...scene.prims].sort((a, b) => a.step - b.step), [scene]);
  const id = useMemo(() => `b${Math.random().toString(36).slice(2, 8)}`, []);
  return (
    <svg viewBox={`0 0 ${scene.w} ${scene.h}`} className="w-full" style={{ maxHeight: Math.min(460, Math.max(220, scene.h * 1.1)) }} role="img" aria-label={label}>
      <defs>
        {TONES.map((t) => (
          <marker key={t} id={`${id}-${t}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill={TONE_COLORS[t][0]} />
          </marker>
        ))}
      </defs>
      {ordered.map((p, i) => (
        <Piece key={i} p={p} delay={delays.get(p.step) ?? 0} marker={id} />
      ))}
    </svg>
  );
}

function Piece({ p, delay, marker }: { p: Prim; delay: number; marker: string }) {
  const draw = { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 }, transition: { delay, duration: 0.5, ease } };
  const pop = { initial: { opacity: 0, scale: 0.94 }, animate: { opacity: 1, scale: 1 }, transition: { delay, duration: 0.32, ease } };
  switch (p.p) {
    case 'rect':
      return <motion.rect x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r} fill={fillColor(p.tone, p.fill)} stroke={TONE_COLORS[p.tone][0]} strokeWidth={1.6} strokeDasharray={p.dashed ? '5 4' : undefined} style={{ transformOrigin: `${p.x + p.w / 2}px ${p.y + p.h / 2}px` }} {...pop} />;
    case 'ellipse':
      return <motion.ellipse cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} fill={fillColor(p.tone, p.fill)} stroke={TONE_COLORS[p.tone][0]} strokeWidth={1.6} {...draw} />;
    case 'poly':
      return <motion.path d={`M${p.pts.map((q) => `${q[0]} ${q[1]}`).join(' L')} Z`} fill={fillColor(p.tone, p.fill)} stroke={TONE_COLORS[p.tone][0]} strokeWidth={1.6} strokeLinejoin="round" {...draw} />;
    case 'path':
      return (
        <motion.path
          d={p.d}
          fill="none"
          stroke={p.faint ? BOARD.grid : TONE_COLORS[p.tone][0]}
          strokeWidth={p.width ?? 1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={p.dashed ? '5 4' : undefined}
          markerEnd={p.arrow ? `url(#${marker}-${p.tone})` : undefined}
          {...(p.dashed || p.faint ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { delay, duration: 0.4 } } : draw)}
        />
      );
    case 'dot':
      return <motion.circle cx={p.cx} cy={p.cy} r={p.r} fill={TONE_COLORS[p.tone][0]} style={{ transformOrigin: `${p.cx}px ${p.cy}px` }} initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay, type: 'spring', stiffness: 420, damping: 18 }} />;
    case 'text': {
      const lh = p.size * 1.25;
      const y0 = p.y - ((p.lines.length - 1) * lh) / 2;
      const anchor = p.anchor ?? 'middle';
      const w = Math.max(...p.lines.map((l) => textWidth(l, p.size))) + 8;
      const x0 = anchor === 'middle' ? p.x - w / 2 : anchor === 'end' ? p.x - w + 4 : p.x - 4;
      return (
        <motion.g initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.3 }}>
          {p.plate && <rect x={x0} y={y0 - lh / 2 - 1} width={w} height={p.lines.length * lh + 2} rx={4} fill={BOARD.paper} />}
          <text fontSize={p.size} fontWeight={p.weight ?? 500} fill={textColor(p.tone)} textAnchor={anchor} dominantBaseline="middle">
            {p.lines.map((l, i) => (
              <tspan key={i} x={p.x} y={y0 + i * lh}>{l}</tspan>
            ))}
          </text>
        </motion.g>
      );
    }
  }
}
