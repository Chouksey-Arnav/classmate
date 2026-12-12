// Ported verbatim from Chouksey-Arnav/Classmate-Animations@26a3425 src/components/WakeLogoRibbon.tsx. Edit there first, then re-copy.
import React, { useEffect, useRef, useState } from 'react';
import {
  ASSEMBLED_CENTER_SWEEP,
  ASSEMBLED_DOT,
  ASSEMBLED_LEFT_CRADLE,
  ASSEMBLED_RIGHT_CORNER,
  ASSEMBLED_WAKE_ARC,
  splineToSvgD,
} from '../animation/logoGeometry';

export type WakePhase = 'dormant' | 'waking' | 'listening' | 'guiding';

interface WakeLogoRibbonProps {
  phase: WakePhase;
  cameraLinked?: boolean;
  audioLevel?: number; // 0..1
  spectrumBins?: number[]; // optional 25-band spectrum 0..1
  slowMo?: boolean;
  surfaceTone?: 'obsidian' | 'light';
  className?: string;
}

const BAR_COUNT = 25;

function easeInOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Continuous, optical logo-to-voice dissolve:
 * - At t=0: crisp 5-stroke Classmate mark
 * - Across t=0..1 (440ms): strokes separate gently, stretch horizontally into soft
 *   luminous mist, and cross-dissolve directly into a feathered 25-band acoustic
 *   spectrum + delicate silk harmonic trace.
 */
export const WakeLogoRibbon: React.FC<WakeLogoRibbonProps> = ({
  phase,
  cameraLinked = false,
  audioLevel = 0.5,
  spectrumBins,
  slowMo = false,
  surfaceTone = 'obsidian',
  className = '',
}) => {
  const [dissolveT, setDissolveT] = useState(0); // 0 = pure logo, 1 = pure voice field
  const [bars, setBars] = useState<number[]>(() =>
    Array.from({ length: BAR_COUNT }, () => 0.12)
  );
  const [waveTick, setWaveTick] = useState(0);

  const dissolveRef = useRef(0);
  const targetDissolveRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const timeRef = useRef(0);

  useEffect(() => {
    targetDissolveRef.current = phase === 'listening' ? 1 : 0;
  }, [phase]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      const target = phase === 'listening' ? 1 : 0;
      dissolveRef.current = target;
      setDissolveT(target);
      return;
    }

    let last = performance.now();
    const loop = (now: number) => {
      const rawDt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const dt = slowMo ? rawDt * 0.45 : rawDt;
      timeRef.current += dt;

      // Smooth linear-to-eased dissolve ramp (~440ms forward, ~320ms reverse)
      const target = targetDissolveRef.current;
      const curr = dissolveRef.current;
      if (Math.abs(target - curr) > 0.002) {
        const speed = target > curr ? 1 / 0.44 : 1 / 0.3;
        const next =
          target > curr
            ? Math.min(1, curr + dt * speed)
            : Math.max(0, curr - dt * speed);
        dissolveRef.current = next;
        setDissolveT(easeInOutCubic(next));
      } else if (curr !== target) {
        dissolveRef.current = target;
        setDissolveT(target);
      }

      if (phase === 'listening' || dissolveRef.current > 0.02) {
        const t = timeRef.current;
        setWaveTick(t);
        setBars((prev) =>
          prev.map((b, i) => {
            const center = (BAR_COUNT - 1) / 2;
            const dist = Math.abs(i - center) / center;
            const bell = Math.exp(-dist * dist * 2.4);

            let barTarget: number;
            if (spectrumBins && spectrumBins.length === BAR_COUNT) {
              barTarget = Math.max(
                0.1,
                Math.min(1, spectrumBins[i] * (0.4 + 0.8 * bell))
              );
            } else {
              const w1 = Math.sin(t * 9.2 - i * 0.45) * 0.5 + 0.5;
              const w2 = Math.cos(t * 5.4 + i * 0.78) * 0.5 + 0.5;
              const energy = 0.28 + audioLevel * 0.72;
              barTarget =
                0.1 + bell * energy * (0.3 + 0.7 * (w1 * 0.6 + w2 * 0.4));
            }
            return b + (barTarget - b) * Math.min(1, rawDt * 18);
          })
        );
      }

      // Stop RAF cleanly once fully settled in dormant or guiding
      const settled =
        Math.abs(targetDissolveRef.current - dissolveRef.current) < 0.002 &&
        phase !== 'listening' &&
        phase !== 'waking';

      if (!settled) {
        rafRef.current = requestAnimationFrame(loop);
      } else {
        rafRef.current = null;
      }
    };

    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(loop);
    }

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [phase, audioLevel, spectrumBins, slowMo]);

  const isObsidian = surfaceTone === 'obsidian';
  const ink = isObsidian ? '#F4F5F7' : '#1E2226';
  const terracotta = isObsidian ? '#E86A42' : '#D85A34';

  // Optical dissolve parameters derived continuously from dissolveT [0..1]
  const logoOpacity = Math.max(0, 1 - dissolveT * 1.18);
  const logoBlur = dissolveT * 6.5;
  const logoScaleX = 1 + dissolveT * 0.78;
  const logoScaleY = 1 - dissolveT * 0.42;
  const inkSpread = dissolveT * 18;

  const voiceOpacity = Math.max(0, Math.min(1, (dissolveT - 0.14) / 0.78));
  const voiceScaleX = 0.52 + 0.48 * dissolveT;
  const voiceBlur = (1 - dissolveT) * 4.5;

  // Ambient center glow bridges the Focus Dot directly into the spectrum core
  const coreGlowOpacity =
    phase === 'waking'
      ? 0.35
      : Math.sin(dissolveT * Math.PI) * 0.45 + voiceOpacity * (0.18 + audioLevel * 0.22);

  // Delicate silk harmonic trace across the 25-bar spectrum
  const silkPoints = Array.from({ length: 17 }, (_, idx) => {
    const u = idx / 16; // 0..1
    const x = 6 + u * 124;
    const dist = Math.abs(u - 0.5) * 2;
    const env = Math.exp(-dist * dist * 2.5);
    const amp = (4 + audioLevel * 9) * env * voiceOpacity;
    const y =
      18 +
      Math.sin(waveTick * 9.2 - idx * 0.65) * amp * 0.75 +
      Math.cos(waveTick * 5.8 + idx * 0.4) * amp * 0.35;
    return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');

  return (
    <div
      className={`relative flex items-center justify-center overflow-visible ${className}`}
    >
      {/* Subtle radial terracotta energy bloom bridging logo -> voice */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-8 rounded-full"
        style={{
          background: `radial-gradient(ellipse at center, ${terracotta}55 0%, transparent 72%)`,
          opacity: coreGlowOpacity,
          filter: 'blur(6px)',
        }}
      />

      {/* Layer 1: Exact 5-Stroke Classmate Logo dissolving horizontally into light */}
      <svg
        viewBox="122 54 156 152"
        aria-hidden="true"
        className="w-7 h-7 shrink-0 overflow-visible"
        style={{
          opacity: logoOpacity,
          transform: `scale(${logoScaleX}, ${logoScaleY})`,
          filter: logoBlur > 0.1 ? `blur(${logoBlur.toFixed(2)}px)` : 'none',
        }}
      >
        <g
          style={{
            transform: `translate(${
              cameraLinked && dissolveT < 0.2 ? -7 : -inkSpread
            }px, ${cameraLinked && dissolveT < 0.2 ? 6 : 0}px)`,
          }}
        >
          <path
            d={splineToSvgD(ASSEMBLED_LEFT_CRADLE)}
            fill="none"
            stroke={ink}
            strokeWidth={12}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        <path
          d={splineToSvgD(ASSEMBLED_CENTER_SWEEP)}
          fill="none"
          stroke={ink}
          strokeWidth={12}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            transform: `translateY(${dissolveT * 6}px)`,
          }}
        />

        <g
          style={{
            transform: `translate(${
              cameraLinked && dissolveT < 0.2 ? 7 : inkSpread
            }px, ${cameraLinked && dissolveT < 0.2 ? -6 : 0}px)`,
          }}
        >
          <path
            d={splineToSvgD(ASSEMBLED_RIGHT_CORNER)}
            fill="none"
            stroke={ink}
            strokeWidth={12}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        <path
          d={splineToSvgD(ASSEMBLED_WAKE_ARC)}
          fill="none"
          stroke={terracotta}
          strokeWidth={12}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <circle
          cx={ASSEMBLED_DOT.x}
          cy={ASSEMBLED_DOT.y}
          r={6.5 + dissolveT * 2.5}
          fill={terracotta}
        />
      </svg>

      {/* Layer 2: Precision 25-Band Acoustic Spectrum + Silk Harmonic Trace */}
      <div
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center pointer-events-none"
        style={{
          opacity: voiceOpacity,
          transform: `scaleX(${voiceScaleX})`,
          filter: voiceBlur > 0.1 ? `blur(${voiceBlur.toFixed(2)}px)` : 'none',
        }}
      >
        {/* 25 ultra-fine feathered vertical bars */}
        <div className="flex items-center justify-center gap-[2.5px]">
          {bars.map((val, idx) => {
            const center = (BAR_COUNT - 1) / 2;
            const dist = Math.abs(idx - center) / center; // 0..1
            const feather = Math.max(0.18, 1 - Math.pow(dist, 1.55));
            const isCore = dist < 0.26;
            const isMid = dist < 0.56;
            return (
              <span
                key={idx}
                className="w-[1.75px] rounded-full"
                style={{
                  height: `${Math.round(3 + val * 21)}px`,
                  backgroundColor: isCore
                    ? terracotta
                    : isMid
                    ? ink
                    : isObsidian
                    ? 'rgba(244, 245, 247, 0.5)'
                    : 'rgba(30, 34, 38, 0.45)',
                  opacity: feather * (isCore ? 1 : 0.8),
                }}
              />
            );
          })}
        </div>

        {/* Delicate luminous harmonic trace woven across the bars */}
        <svg
          viewBox="0 0 136 36"
          className="absolute inset-0 w-full h-full overflow-visible"
        >
          <path
            d={silkPoints}
            fill="none"
            stroke={terracotta}
            strokeWidth={1.15}
            strokeLinecap="round"
            opacity={0.72}
          />
        </svg>
      </div>
    </div>
  );
};
