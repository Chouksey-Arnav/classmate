// A drawing Classmate makes on its own for visual topics (a plant for photosynthesis, a cell, the heart, a circuit).
// It draws itself stroke by stroke, outlines first and labels last, like a teacher sketching on a whiteboard.
// The shapes come from mobile/src/lib/ai/sketch.ts (validated data, never model-written SVG).
import { motion } from 'motion/react';
import { pathOf, SKETCH_H, SKETCH_PALETTE as PALETTE, SKETCH_W, type Sketch, type SketchShape } from '../../../../mobile/src/lib/ai/sketch.ts';

const ease = [0.2, 0.8, 0.2, 1] as const;

export function Drawing({ v, dark }: { v: Sketch; dark: boolean }) {
  // Pictures first, then words, so the eye sees the thing before it reads about it.
  const order = [...v.shapes.filter((s) => s.kind !== 'label' && s.kind !== 'text'), ...v.shapes.filter((s) => s.kind === 'label' || s.kind === 'text')];
  const step = Math.min(0.12, 2.4 / Math.max(1, order.length));
  return (
    <svg viewBox={`0 0 ${SKETCH_W} ${SKETCH_H}`} className="w-full" style={{ maxHeight: 320 }} role="img" aria-label={v.title ?? 'Drawing'}>
      <defs>
        <marker id="cm-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="context-stroke" />
        </marker>
      </defs>
      {order.map((s, i) => (
        <Shape key={i} s={s} delay={0.05 + i * step} dark={dark} />
      ))}
    </svg>
  );
}

function Shape({ s, delay, dark }: { s: SketchShape; delay: number; dark: boolean }) {
  const [stroke, soft] = PALETTE[s.color];
  const ink = s.color === 'ink' && dark ? '#F2EFEA' : stroke;
  const draw = { initial: { pathLength: 0, opacity: 0 }, animate: { pathLength: 1, opacity: 1 }, transition: { delay, duration: 0.5, ease } };
  const fillIn = (fill: boolean) => (fill ? { fill: soft, fillOpacity: dark ? 0.85 : 1 } : { fill: 'none' });
  const common = { stroke: ink, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (s.kind) {
    case 'circle':
      return <motion.circle cx={s.x} cy={s.y} r={s.r} {...common} {...fillIn(s.fill)} {...draw} />;
    case 'ellipse':
      return <motion.ellipse cx={s.x} cy={s.y} rx={s.rx} ry={s.ry} {...common} {...fillIn(s.fill)} {...draw} />;
    case 'rect':
      return <motion.rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.round} {...common} {...fillIn(s.fill)} {...draw} />;
    case 'line':
    case 'arrow':
    case 'curve':
    case 'shape':
      return (
        <motion.path
          d={pathOf(s.points, s.kind)}
          {...common}
          {...fillIn(s.fill)}
          strokeDasharray={s.dashed ? '5 5' : undefined}
          markerEnd={s.kind === 'arrow' ? 'url(#cm-arrow)' : undefined}
          {...(s.dashed ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { delay, duration: 0.4 } } : draw)}
        />
      );
    case 'text':
      return (
        <motion.text x={s.x} y={s.y} fontSize={s.size} fontWeight={600} fill={ink} textAnchor="middle" dominantBaseline="middle" initial={{ opacity: 0, y: s.y + 4 }} animate={{ opacity: 1, y: s.y }} transition={{ delay, duration: 0.35 }}>
          {s.text}
        </motion.text>
      );
    case 'label': {
      const right = s.to ? s.to[0] >= s.x : true;
      return (
        <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay, duration: 0.35 }}>
          {s.to && <motion.path d={`M${s.x + (right ? 4 : -4)} ${s.y} L${s.to[0]} ${s.to[1]}`} stroke={dark ? 'rgba(255,255,255,0.5)' : 'rgba(43,43,43,0.45)'} strokeWidth={1.2} fill="none" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay, duration: 0.35 }} />}
          {s.to && <circle cx={s.to[0]} cy={s.to[1]} r={2.2} fill={dark ? '#fff' : '#2B2B2B'} />}
          <text x={s.x} y={s.y} fontSize={11.5} fontWeight={600} fill={s.color === 'ink' ? (dark ? '#F2EFEA' : '#2B2B2B') : stroke} textAnchor={right ? 'end' : 'start'} dominantBaseline="middle" paintOrder="stroke" stroke={dark ? '#1b1e21' : '#ffffff'} strokeWidth={3}>
            {s.text}
          </text>
        </motion.g>
      );
    }
  }
}
