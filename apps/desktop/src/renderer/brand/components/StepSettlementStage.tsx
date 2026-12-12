// Ported verbatim from Chouksey-Arnav/Classmate-Animations@26a3425 src/components/StepSettlementStage.tsx. Edit there first, then re-copy.
import React from 'react';
import { ArrowRight } from 'lucide-react';
import {
  ASSEMBLED_CENTER_SWEEP,
  ASSEMBLED_DOT,
  ASSEMBLED_LEFT_CRADLE,
  ASSEMBLED_RIGHT_CORNER,
  ASSEMBLED_WAKE_ARC,
  SplinePath,
} from '../animation/logoGeometry';

export type SettlementDiagramKind =
  | 'chain-rule'
  | 'ramp-force'
  | 'complete-square';

export interface SettlementProblem {
  id: string;
  subject: string;
  title: string;
  promptQuestion: string;
  diagramKind: SettlementDiagramKind;
  priorStepMath: string;
  equationPrefix: string;
  studentEnteredTerm: string;
  completedEquation: string;
  retentionNote: string;
  attemptLabel: string;
}

export const SETTLEMENT_PROBLEMS: SettlementProblem[] = [
  {
    id: 'chain-rule',
    subject: 'Calculus II',
    title: 'Chain Rule Derivative',
    promptQuestion: 'Differentiate y = e^(x² + 3x)',
    diagramKind: 'chain-rule',
    priorStepMath: 'outer = e^(x² + 3x),   inner u = x² + 3x',
    equationPrefix: 'dy/dx = e^(x² + 3x) ',
    studentEnteredTerm: '· (2x + 3)',
    completedEquation: 'dy/dx = (2x + 3) · e^(x² + 3x)',
    retentionNote:
      'Inner derivative multiplied cleanly — chain rule pattern retained.',
    attemptLabel: 'Solved by you · 1st try',
  },
  {
    id: 'ramp-force',
    subject: 'Physics I',
    title: 'Inclined Plane Force',
    promptQuestion: 'Find parallel gravity component on a 30° ramp (m = 4 kg)',
    diagramKind: 'ramp-force',
    priorStepMath: 'Fg = 39.2 N,   θ = 30° between Fg and normal axis',
    equationPrefix: 'F_parallel = 39.2 N ',
    studentEnteredTerm: '· sin(30°) = 19.6 N',
    completedEquation: 'F_parallel = 39.2 · sin(30°) = 19.6 N',
    retentionNote:
      'Zero-degree limit check verified — sliding vector anchored to sin(θ).',
    attemptLabel: 'Solved by you · 1st try',
  },
  {
    id: 'complete-square',
    subject: 'Algebra II',
    title: 'Completing the Square',
    promptQuestion: 'Complete the square for x² + 6x + 2 = 0',
    diagramKind: 'complete-square',
    priorStepMath: 'x² + 3x + 3x = −2   (two 3·x side strips)',
    equationPrefix: 'x² + 6x ',
    studentEnteredTerm: '+ 9 = 7  →  (x + 3)² = 7',
    completedEquation: '(x + 3)² = 7',
    retentionNote:
      '3 × 3 corner tile added symmetrically — vertex form locked.',
    attemptLabel: 'Solved by you · 1st try',
  },
];

export const SETTLEMENT_DURATION_MS = 1950;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function easeOutBackSoft(t: number): number {
  const x = clamp01(t);
  const c1 = 1.15;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function splineToSvgD(s: SplinePath): string {
  const [s1, s2, s3] = s.segments;
  return [
    `M ${s.start.x.toFixed(2)} ${s.start.y.toFixed(2)}`,
    `C ${s1.c1.x.toFixed(2)} ${s1.c1.y.toFixed(2)}, ${s1.c2.x.toFixed(2)} ${s1.c2.y.toFixed(2)}, ${s1.end.x.toFixed(2)} ${s1.end.y.toFixed(2)}`,
    `C ${s2.c1.x.toFixed(2)} ${s2.c1.y.toFixed(2)}, ${s2.c2.x.toFixed(2)} ${s2.c2.y.toFixed(2)}, ${s2.end.x.toFixed(2)} ${s2.end.y.toFixed(2)}`,
    `C ${s3.c1.x.toFixed(2)} ${s3.c1.y.toFixed(2)}, ${s3.c2.x.toFixed(2)} ${s3.c2.y.toFixed(2)}, ${s3.end.x.toFixed(2)} ${s3.end.y.toFixed(2)}`,
  ].join(' ');
}

interface ClassmateMarkSealProps {
  /** 0..1 progress drawing the miniature 5-stroke Classmate signature seal */
  progress: number;
  darkMode?: boolean;
  size?: number;
}

/**
 * Exact 5-stroke Classmate mark drawn smoothly out of the Focus Dot
 * as the quiet, proud "Solved by you" settlement signature.
 */
export const ClassmateMarkSeal: React.FC<ClassmateMarkSealProps> = ({
  progress,
  darkMode = false,
  size = 34,
}) => {
  const p = clamp01(progress);
  const dotT = easeOutBackSoft(p / 0.34);
  const strokeT = easeOutExpo((p - 0.16) / 0.72);
  const ringT = clamp01((p - 0.28) / 0.68);

  const terracotta = darkMode ? '#E86A42' : '#D85A34';
  const emeraldInk = darkMode ? '#34D399' : '#059669';

  return (
    <svg
      width={size}
      height={size}
      viewBox="136 68 128 128"
      className="overflow-visible shrink-0"
      aria-hidden="true"
    >
      {/* Delicate single radial echo wave on completion */}
      {ringT > 0.02 && ringT < 0.99 && (
        <circle
          cx={200}
          cy={132}
          r={lerp(24, 72, easeOutExpo(ringT))}
          fill="none"
          stroke={terracotta}
          strokeWidth={2.2}
          opacity={(1 - ringT) * 0.45}
        />
      )}

      {/* Three protective ink/emerald strokes drawing crisply */}
      {[ASSEMBLED_LEFT_CRADLE, ASSEMBLED_CENTER_SWEEP, ASSEMBLED_RIGHT_CORNER].map(
        (spline, idx) => (
          <path
            key={idx}
            d={splineToSvgD(spline)}
            fill="none"
            stroke={emeraldInk}
            strokeWidth={10.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - strokeT}
            opacity={strokeT > 0.01 ? 1 : 0}
          />
        )
      )}

      {/* Wake Arc in signature terracotta */}
      <path
        d={splineToSvgD(ASSEMBLED_WAKE_ARC)}
        fill="none"
        stroke={terracotta}
        strokeWidth={10.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - strokeT}
        opacity={strokeT > 0.01 ? 1 : 0}
      />

      {/* Focus Dot anchor blooming first */}
      <circle
        cx={ASSEMBLED_DOT.x}
        cy={ASSEMBLED_DOT.y}
        r={6.2 * Math.max(0, dotT)}
        fill={terracotta}
        opacity={p > 0.01 ? 1 : 0}
      />
    </svg>
  );
};

interface StepSettlementStageProps {
  problem: SettlementProblem;
  timeMs: number;
  darkMode?: boolean;
  onNextProblem?: () => void;
}

/**
 * "Solved Myself" Step Settlement Stage (0..1950ms):
 * - 0..420ms: Student's answer seats into the paused slot & guardrail beam condenses into the Focus Dot
 * - 420..960ms: Razor-thin terracotta -> emerald optical trace sweeps under the complete equation
 * - 960..1460ms: Miniature 5-stroke Classmate Mark draws beside "Solved by you" + diagram locks home
 * - 1460..1950ms: Scaffolding settles quietly back, elevating the clean solved line & retention takeaway
 */
export const StepSettlementStage: React.FC<StepSettlementStageProps> = ({
  problem,
  timeMs,
  darkMode = false,
  onNextProblem,
}) => {
  const t = Math.max(0, Math.min(SETTLEMENT_DURATION_MS, timeMs));

  const inputSnapT = easeOutBackSoft(t / 380);
  const horizonCollapseT = easeOutExpo((t - 60) / 420);
  const traceT = easeOutExpo((t - 420) / 520);
  const sealT = clamp01((t - 920) / 540);
  const archiveT = easeOutExpo((t - 1420) / 480);

  const terracotta = darkMode ? '#E86A42' : '#D85A34';
  const ink = darkMode ? '#F3F4F6' : '#1E2226';
  const mutedInk = darkMode ? '#9CA3AF' : '#5B626B';
  const emerald = darkMode ? '#34D399' : '#059669';

  // Scaffolding softly recedes in Act 4 so the student's finished solution commands focus
  const scaffoldOpacity = lerp(0.92, 0.44, archiveT);
  const cardSurfaceMix = traceT;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left Column: Equation Settlement Card */}
      <div className="lg:col-span-7 flex flex-col justify-between gap-3.5">
        {/* Prior Scaffold Context (quietly steps back once settled) */}
        <div
          className="rounded-xl border border-black/[0.07] dark:border-white/[0.08] bg-[#FBFBF9] dark:bg-[#0D0F14] px-4 py-3 transition-opacity"
          style={{ opacity: scaffoldOpacity }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-tabular text-[11px] text-[#7A8088] dark:text-[#8E95A2]">
              Guided Setup · Steps 01–02
            </span>
            <span className="font-mono-tabular text-[11px] text-[#7A8088] dark:text-[#8E95A2]">
              Verified
            </span>
          </div>
          <p className="mt-1 font-mono-tabular text-xs sm:text-sm text-[#5B626B] dark:text-[#9CA3AF]">
            {problem.priorStepMath}
          </p>
        </div>

        {/* Guardrail Horizon Condensing into Focus Dot */}
        <div className="relative flex items-center justify-center py-1">
          <div
            className="h-[1.5px] rounded-full"
            style={{
              width: `${lerp(100, 0, horizonCollapseT)}%`,
              opacity: 1 - horizonCollapseT * 0.85,
              background: terracotta,
            }}
          />
          {horizonCollapseT > 0.15 && (
            <span
              className="absolute font-mono-tabular text-[11px] font-medium"
              style={{
                opacity: clamp01((horizonCollapseT - 0.35) * 1.6),
                color: traceT > 0.35 ? emerald : terracotta,
              }}
            >
              {traceT > 0.45 ? 'Verified · Step Completed' : 'Locking input…'}
            </span>
          )}
        </div>

        {/* Hero Settlement Card (Student's Earned Solution) */}
        <div
          className="relative rounded-xl border p-5 transition-shadow duration-300"
          style={{
            borderColor:
              traceT > 0.3
                ? darkMode
                  ? 'rgba(52, 211, 153, 0.38)'
                  : 'rgba(5, 150, 105, 0.32)'
                : darkMode
                ? 'rgba(255, 255, 255, 0.12)'
                : 'rgba(0, 0, 0, 0.1)',
            backgroundColor:
              cardSurfaceMix > 0.3
                ? darkMode
                  ? 'rgba(16, 32, 26, 0.45)'
                  : 'rgba(5, 150, 105, 0.04)'
                : darkMode
                ? '#141822'
                : '#FFFFFF',
            transform: `translateY(${lerp(4, 0, archiveT)}px)`,
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-2 flex-1">
              <div className="flex items-center gap-2 text-[11px] font-mono-tabular">
                <span
                  className="font-semibold"
                  style={{ color: traceT > 0.4 ? emerald : terracotta }}
                >
                  {archiveT > 0.2 ? problem.attemptLabel : 'Your Answer'}
                </span>
                <span aria-hidden="true" className="text-[#7A8088]">
                  ·
                </span>
                <span className="text-[#7A8088] dark:text-[#8E95A2]">
                  Step 03
                </span>
              </div>

              {/* Animated Student Input Seating into Equation + Optical Check Underline */}
              <div className="relative inline-block max-w-full pb-2">
                <p className="font-mono-tabular text-sm sm:text-base font-semibold text-[#1E2226] dark:text-white leading-snug">
                  {archiveT > 0.35 ? (
                    problem.completedEquation
                  ) : (
                    <>
                      <span className="text-[#5B626B] dark:text-[#9CA3AF]">
                        {problem.equationPrefix}
                      </span>
                      <span
                        className="inline-block"
                        style={{
                          color: traceT > 0.5 ? emerald : terracotta,
                          opacity: clamp01(inputSnapT * 1.15),
                          transform: `scale(${lerp(0.92, 1, inputSnapT)}) translateY(${lerp(6, 0, inputSnapT)}px)`,
                        }}
                      >
                        {problem.studentEnteredTerm}
                      </span>
                    </>
                  )}
                </p>

                {/* Optical Verification Trace drawing smoothly beneath the equation */}
                <div className="absolute left-0 right-0 bottom-0 h-[2.5px] rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${traceT * 100}%`,
                      background: `linear-gradient(90deg, ${terracotta}, ${emerald})`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Signature 5-Stroke Classmate Mark Seal */}
            <div className="pt-0.5 shrink-0">
              <ClassmateMarkSeal
                progress={sealT}
                darkMode={darkMode}
                size={38}
              />
            </div>
          </div>

          {/* Phase 4: Calm Retention Takeaway + Clean Next Action */}
          <div
            className="mt-4 pt-3.5 border-t border-black/[0.07] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3"
            style={{
              opacity: archiveT,
              transform: `translateY(${(1 - archiveT) * 6}px)`,
            }}
          >
            <p className="text-xs text-[#5B626B] dark:text-[#9CA3AF] leading-relaxed">
              {problem.retentionNote}
            </p>
            {onNextProblem && (
              <button
                type="button"
                onClick={onNextProblem}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C24822] dark:text-[#E86A42] hover:underline whitespace-nowrap"
              >
                <span>Next problem</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Geometric Lock Canvas (Visual Proof Settling Home) */}
      <div className="lg:col-span-5 rounded-xl border border-black/[0.08] dark:border-white/[0.09] bg-[#FBFBF9] dark:bg-[#0B0D12] p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#5B626B] dark:text-[#9CA3AF]">
            Unified Proof
          </span>
          <span
            className="font-mono-tabular text-[11px] font-medium"
            style={{ color: sealT > 0.25 ? emerald : terracotta }}
          >
            {sealT > 0.25 ? 'Settled' : 'Verifying'}
          </span>
        </div>

        <div className="my-auto py-3">
          <svg
            viewBox="0 0 320 215"
            className="w-full h-auto max-h-[225px] overflow-visible"
            aria-label={`${problem.title} solved diagram`}
          >
            {problem.diagramKind === 'chain-rule' && (
              <ChainRuleSettledDiagram
                snapT={inputSnapT}
                traceT={traceT}
                sealT={sealT}
                ink={ink}
                mutedInk={mutedInk}
                terracotta={terracotta}
                emerald={emerald}
              />
            )}

            {problem.diagramKind === 'ramp-force' && (
              <RampForceSettledDiagram
                snapT={inputSnapT}
                traceT={traceT}
                sealT={sealT}
                ink={ink}
                mutedInk={mutedInk}
                terracotta={terracotta}
                emerald={emerald}
              />
            )}

            {problem.diagramKind === 'complete-square' && (
              <CompleteSquareSettledDiagram
                snapT={inputSnapT}
                traceT={traceT}
                sealT={sealT}
                ink={ink}
                mutedInk={mutedInk}
                terracotta={terracotta}
                emerald={emerald}
              />
            )}
          </svg>
        </div>

        <p className="text-[11px] text-[#7A8088] dark:text-[#8E95A2] text-center">
          {problem.diagramKind === 'chain-rule' &&
            'Peeled inner factor glides home and locks beside the exponential shell.'}
          {problem.diagramKind === 'ramp-force' &&
            'Balanced 30° vector triangle locks exact sliding force at 19.6 N.'}
          {problem.diagramKind === 'complete-square' &&
            'Missing +9 corner tile locks into place to form a complete (x + 3)² square.'}
        </p>
      </div>
    </div>
  );
};

interface SettledDiagramProps {
  snapT: number;
  traceT: number;
  sealT: number;
  ink: string;
  mutedInk: string;
  terracotta: string;
  emerald: string;
}

const ChainRuleSettledDiagram: React.FC<SettledDiagramProps> = ({
  snapT,
  traceT,
  sealT,
  ink,
  mutedInk,
  terracotta,
  emerald,
}) => {
  // Inner derivative (2x + 3) glides from peeled right offset smoothly toward left & locks into unified product
  const mergeT = easeOutExpo(traceT);
  const innerX = lerp(228, 102, mergeT);
  const outerX = lerp(96, 206, mergeT);

  return (
    <g>
      {/* Unified closing bracket frame once settled */}
      <g opacity={sealT}>
        <path
          d="M 48 64 L 40 64 Q 34 64 34 70 L 34 142 Q 34 148 40 148 L 48 148"
          fill="none"
          stroke={emerald}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
        <path
          d="M 272 64 L 280 64 Q 286 64 286 70 L 286 142 Q 286 148 280 148 L 272 148"
          fill="none"
          stroke={emerald}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
      </g>

      {/* Inner derivative pill node */}
      <g
        transform={`translate(${innerX}, 106) scale(${lerp(0.9, 1, snapT)})`}
      >
        <rect
          x={-44}
          y={-22}
          width={88}
          height={44}
          rx={10}
          fill={traceT > 0.4 ? emerald : terracotta}
          fillOpacity={0.14}
          stroke={traceT > 0.4 ? emerald : terracotta}
          strokeWidth={1.8}
        />
        <text
          x={0}
          y={5}
          textAnchor="middle"
          fill={traceT > 0.4 ? emerald : terracotta}
          style={{ fontFamily: 'var(--font-mono)', fontSize: '12.5px', fontWeight: 600 }}
        >
          (2x + 3)
        </text>
      </g>

      {/* Multiplication Focus Dot between factors */}
      <circle
        cx={154}
        cy={106}
        r={lerp(2, 3.6, sealT)}
        fill={terracotta}
        opacity={mergeT}
      />

      {/* Outer exponential shell node */}
      <g transform={`translate(${outerX}, 106)`}>
        <rect
          x={-44}
          y={-22}
          width={88}
          height={44}
          rx={10}
          fill={ink}
          fillOpacity={0.05}
          stroke={ink}
          strokeOpacity={0.45}
          strokeWidth={1.6}
        />
        <text
          x={0}
          y={5}
          textAnchor="middle"
          fill={ink}
          style={{ fontFamily: 'var(--font-mono)', fontSize: '12.5px', fontWeight: 500 }}
        >
          e^(x²+3x)
        </text>
      </g>

      <text
        x={160}
        y={180}
        textAnchor="middle"
        fill={sealT > 0.3 ? emerald : mutedInk}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 500 }}
      >
        {sealT > 0.3 ? "y' = (2x + 3) · e^(x² + 3x)" : 'snapping chain factors…'}
      </text>
    </g>
  );
};

const RampForceSettledDiagram: React.FC<SettledDiagramProps> = ({
  snapT,
  traceT,
  sealT,
  ink,
  mutedInk,
  terracotta,
  emerald,
}) => {
  const angleDeg = 30;
  const rad = (angleDeg * Math.PI) / 180;
  const baseRightX = 272;
  const baseY = 172;
  const rampLen = 205;
  const topX = baseRightX - Math.cos(rad) * rampLen;
  const topY = baseY - Math.sin(rad) * rampLen;

  const blockX = lerp(topX, baseRightX, 0.44);
  const blockY = lerp(topY, baseY, 0.44);

  const gLen = 68;
  const fParLen = gLen * Math.sin(rad) * 1.45;
  const parEndX = blockX + Math.cos(rad) * fParLen;
  const parEndY = blockY + Math.sin(rad) * fParLen;
  const gravEndY = blockY - 10 + gLen;

  return (
    <g>
      <line
        x1={38}
        y1={baseY}
        x2={284}
        y2={baseY}
        stroke={ink}
        strokeOpacity={0.25}
        strokeWidth={1.5}
      />
      <polygon
        points={`${topX},${topY} ${baseRightX},${baseY} ${topX},${baseY}`}
        fill={ink}
        fillOpacity={0.04}
        stroke={ink}
        strokeOpacity={0.5}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <text
        x={baseRightX - 38}
        y={baseY - 10}
        textAnchor="end"
        fill={mutedInk}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '10.5px' }}
      >
        θ = 30°
      </text>

      {/* Block */}
      <g transform={`translate(${blockX}, ${blockY}) rotate(${angleDeg})`}>
        <rect
          x={-15}
          y={-22}
          width={30}
          height={22}
          rx={4}
          fill={emerald}
          fillOpacity={0.14 * traceT}
          stroke={traceT > 0.4 ? emerald : ink}
          strokeWidth={1.6}
        />
      </g>

      {/* Gravity straight down */}
      <line
        x1={blockX}
        y1={blockY - 10}
        x2={blockX}
        y2={gravEndY}
        stroke={ink}
        strokeOpacity={0.55}
        strokeWidth={1.7}
      />

      {/* Closing orthogonal vector projection line locking the force triangle */}
      <line
        x1={blockX}
        y1={gravEndY}
        x2={lerp(blockX, parEndX, traceT)}
        y2={lerp(gravEndY, parEndY - 10, traceT)}
        stroke={emerald}
        strokeWidth={1.3}
        strokeDasharray="3 3"
        opacity={traceT}
      />

      {/* Locked Parallel Force Arrow */}
      <line
        x1={blockX}
        y1={blockY - 10}
        x2={lerp(blockX, parEndX, snapT)}
        y2={lerp(blockY - 10, parEndY - 10, snapT)}
        stroke={traceT > 0.35 ? emerald : terracotta}
        strokeWidth={2.8}
        strokeLinecap="round"
      />
      <circle
        cx={parEndX}
        cy={parEndY - 10}
        r={3.8 * snapT}
        fill={traceT > 0.35 ? emerald : terracotta}
      />

      <text
        x={parEndX + 10}
        y={parEndY - 6}
        fill={sealT > 0.25 ? emerald : terracotta}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 600 }}
      >
        19.6 N
      </text>
    </g>
  );
};

const CompleteSquareSettledDiagram: React.FC<SettledDiagramProps> = ({
  snapT,
  traceT,
  sealT,
  ink,
  mutedInk,
  terracotta,
  emerald,
}) => {
  const originX = 86;
  const originY = 38;
  const xSize = 96;
  const stripW = 46;

  // Missing corner tile glides smoothly diagonally into the open notch
  const glide = easeOutExpo(snapT);
  const tileOffsetX = lerp(22, 0, glide);
  const tileOffsetY = lerp(22, 0, glide);

  return (
    <g>
      {/* x² square */}
      <rect
        x={originX}
        y={originY}
        width={xSize}
        height={xSize}
        rx={5}
        fill={ink}
        fillOpacity={0.07}
        stroke={ink}
        strokeOpacity={0.45}
        strokeWidth={1.6}
      />
      <text
        x={originX + xSize / 2}
        y={originY + xSize / 2 + 4}
        textAnchor="middle"
        fill={ink}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 600 }}
      >
        x²
      </text>

      {/* Right & Bottom 3x strips */}
      <rect
        x={originX + xSize + 4}
        y={originY}
        width={stripW}
        height={xSize}
        rx={5}
        fill={ink}
        fillOpacity={0.05}
        stroke={ink}
        strokeOpacity={0.35}
        strokeWidth={1.4}
      />
      <text
        x={originX + xSize + 4 + stripW / 2}
        y={originY + xSize / 2 + 4}
        textAnchor="middle"
        fill={mutedInk}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '11.5px' }}
      >
        3x
      </text>

      <rect
        x={originX}
        y={originY + xSize + 4}
        width={xSize}
        height={stripW}
        rx={5}
        fill={ink}
        fillOpacity={0.05}
        stroke={ink}
        strokeOpacity={0.35}
        strokeWidth={1.4}
      />
      <text
        x={originX + xSize / 2}
        y={originY + xSize + 4 + stripW / 2 + 4}
        textAnchor="middle"
        fill={mutedInk}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '11.5px' }}
      >
        3x
      </text>

      {/* +9 Corner Tile sliding into lock */}
      <g transform={`translate(${tileOffsetX}, ${tileOffsetY})`}>
        <rect
          x={originX + xSize + 4}
          y={originY + xSize + 4}
          width={stripW}
          height={stripW}
          rx={5}
          fill={traceT > 0.35 ? emerald : terracotta}
          fillOpacity={0.18}
          stroke={traceT > 0.35 ? emerald : terracotta}
          strokeWidth={1.8}
        />
        <text
          x={originX + xSize + 4 + stripW / 2}
          y={originY + xSize + 4 + stripW / 2 + 4}
          textAnchor="middle"
          fill={traceT > 0.35 ? emerald : terracotta}
          style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 600 }}
        >
          +9
        </text>
      </g>

      {/* Outer Unified Square Perimeter Lock */}
      <rect
        x={originX - 5}
        y={originY - 5}
        width={xSize + stripW + 14}
        height={xSize + stripW + 14}
        rx={8}
        fill="none"
        stroke={emerald}
        strokeWidth={1.8}
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - traceT}
        opacity={traceT}
      />

      {/* Unified (x + 3) side labels */}
      <text
        x={originX + (xSize + stripW + 4) / 2}
        y={originY - 12}
        textAnchor="middle"
        fill={sealT > 0.25 ? emerald : mutedInk}
        opacity={sealT}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 600 }}
      >
        x + 3
      </text>
      <text
        x={originX - 14}
        y={originY + (xSize + stripW + 4) / 2 + 4}
        textAnchor="end"
        fill={sealT > 0.25 ? emerald : mutedInk}
        opacity={sealT}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 600 }}
      >
        x + 3
      </text>
    </g>
  );
};
