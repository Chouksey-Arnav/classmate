// Ported verbatim from Chouksey-Arnav/Classmate-Animations@af77c37 src/components/LaunchSequenceOverlay.tsx. Edit there first, then re-copy.
import React, { useEffect, useRef, useState } from 'react';
import { SIGNATURE_DURATION_MS } from '../animation/logoGeometry';
import { soundscape } from '../animation/soundscape';
import { LogoStageCanvas } from './LogoStageCanvas';

interface LaunchSequenceOverlayProps {
  darkMode: boolean;
  onEnterApp: () => void;
}

export const LaunchSequenceOverlay: React.FC<LaunchSequenceOverlayProps> = ({
  darkMode,
  onEnterApp,
}) => {
  const [timeMs, setTimeMs] = useState(0);
  const [exiting, setExiting] = useState(false);

  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number | null>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    soundscape.resetCues();
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setTimeMs(SIGNATURE_DURATION_MS);
      const timer = window.setTimeout(() => {
        setExiting(true);
        window.setTimeout(onEnterApp, 240);
      }, 350);
      return () => window.clearTimeout(timer);
    }

    const tick = (now: number) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = now;
      }
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;

      setTimeMs((prev) => {
        const next = Math.min(SIGNATURE_DURATION_MS, prev + delta);
        soundscape.tick(next, true, 'signature');

        if (next >= SIGNATURE_DURATION_MS && !finishedRef.current) {
          finishedRef.current = true;
          window.setTimeout(() => {
            setExiting(true);
            window.setTimeout(onEnterApp, 380);
          }, 340);
        }
        return next;
      });

      if (!finishedRef.current) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [onEnterApp]);

  const handleSkip = () => {
    if (exiting) return;
    finishedRef.current = true;
    setExiting(true);
    window.setTimeout(onEnterApp, 200);
  };

  const whisperOpacity =
    timeMs < 160
      ? 0
      : timeMs < 460
      ? (timeMs - 160) / 300
      : timeMs < 1150
      ? 0.82
      : timeMs < 1480
      ? ((1480 - timeMs) / 330) * 0.82
      : 0;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F9FAFB] dark:bg-[#090B10] text-[#0F172A] dark:text-[#F8FAFC] transition-all duration-350 ease-out ${
        exiting ? 'opacity-0 scale-[1.015] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Opening Classmate"
    >
      {/* Subtle corner skip */}
      <button
        type="button"
        onClick={handleSkip}
        className="absolute top-5 right-6 px-3 py-2 min-h-[40px] text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white transition-colors rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
      >
        Skip
      </button>

      {/* Jewel-like compact center stage */}
      <div className="w-full max-w-[260px] px-4 flex flex-col items-center">
        <LogoStageCanvas
          timeMs={timeMs}
          cut="signature"
          darkMode={darkMode}
          showWordmark={true}
        />

        {/* Whisper micro-cue during wake breath before wordmark arrives */}
        <p
          className="h-5 -mt-6 text-xs font-medium tracking-tight text-[#64748B] dark:text-[#94A3B8] select-none transition-opacity duration-150"
          style={{ opacity: whisperOpacity }}
        >
          Hey, Classmate
        </p>
      </div>
    </div>
  );
};
