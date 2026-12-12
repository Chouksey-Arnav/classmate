// Ported verbatim from Chouksey-Arnav/Classmate-Animations@26a3425 src/components/LaunchSequenceOverlay.tsx. Edit there first, then re-copy.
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
    timeMs < 180
      ? 0
      : timeMs < 500
      ? (timeMs - 180) / 320
      : timeMs < 1100
      ? 1
      : timeMs < 1450
      ? 1 - (timeMs - 1100) / 350
      : 0;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#FBFBF9] dark:bg-[#0B0C0F] text-[#1E2226] dark:text-[#F3F4F6] transition-all duration-350 ease-out ${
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
        className="absolute top-5 right-6 px-3 py-2 min-h-[40px] text-xs font-medium text-[#7A8088] dark:text-[#8E95A2] hover:text-[#1E2226] dark:hover:text-white transition-colors rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C24822]"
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
          className="h-5 -mt-6 text-xs font-medium tracking-tight text-[#7A8088] dark:text-[#8E95A2] select-none transition-opacity duration-150"
          style={{ opacity: whisperOpacity }}
        >
          Hey, Classmate
        </p>
      </div>
    </div>
  );
};
