// Ported verbatim from Chouksey-Arnav/Classmate-Animations@af77c37 src/components/LogoStageCanvas.tsx. Edit there first, then re-copy.
import React, { useEffect, useRef, useState } from 'react';
import {
  AnimationCut,
  evaluateSignatureBoot,
  evaluateTimeline,
  splineToSvgD,
  StrokeId,
} from '../animation/logoGeometry';
import { renderStoryCutFrame } from '../animation/storyCut';

interface LogoStageCanvasProps {
  timeMs: number;
  cut?: AnimationCut;
  darkMode?: boolean;
  highlightedStroke?: StrokeId | null;
  onSelectStroke?: (id: StrokeId) => void;
  showWordmark?: boolean;
  className?: string;
}

const StoryCanvasPreview: React.FC<{
  timeMs: number;
  darkMode: boolean;
  className: string;
}> = ({ timeMs, darkMode, className }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 780, height: 439 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(3, window.devicePixelRatio || 2);
    const targetW = Math.max(1, Math.round(size.width * dpr));
    const targetH = Math.max(1, Math.round(size.height * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderStoryCutFrame(ctx, targetW, targetH, timeMs, darkMode);
  }, [timeMs, darkMode, size.width, size.height]);

  return (
    <div
      ref={containerRef}
      className={`w-full aspect-video rounded-xl overflow-hidden select-none ${className}`}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        role="img"
        aria-label="Classmate 16:9 story cut film preview"
      />
    </div>
  );
};

export const LogoStageCanvas: React.FC<LogoStageCanvasProps> = ({
  timeMs,
  cut = 'signature',
  darkMode = false,
  highlightedStroke = null,
  onSelectStroke,
  showWordmark = true,
  className = '',
}) => {
  if (cut === 'story' && showWordmark && !onSelectStroke && !highlightedStroke) {
    return (
      <StoryCanvasPreview
        timeMs={timeMs}
        darkMode={darkMode}
        className={className}
      />
    );
  }

  const frame =
    cut === 'signature'
      ? evaluateSignatureBoot(timeMs)
      : evaluateTimeline(timeMs);

  const inkColor = darkMode ? '#F3F4F6' : '#1E2226';
  const terracottaColor = darkMode ? '#E86A42' : '#D85A34';
  const subtleColor = darkMode ? '#9CA3AF' : '#64748B';
  const stepInactiveColor = darkMode
    ? 'rgba(255,255,255,0.14)'
    : 'rgba(30,34,38,0.14)';

  const getOpacity = (id: StrokeId, baseOpacity: number) => {
    if (!highlightedStroke) return baseOpacity;
    return highlightedStroke === id ? 1 : Math.min(baseOpacity, 0.16);
  };

  const clickableClass = onSelectStroke
    ? 'cursor-pointer transition-opacity duration-200'
    : '';

  const leftCradleOpacity = getOpacity('leftCradle', frame.leftCradleOpacity);
  const centerSweepOpacity = getOpacity('centerSweep', frame.centerSweepOpacity);
  const rightCornerOpacity = getOpacity('rightCorner', frame.rightCornerOpacity);
  const wakeArcOpacity = getOpacity('wakeArc', frame.wakeArcOpacity);
  const dotOpacity = getOpacity('focusDot', frame.dotOpacity);

  return (
    <svg
      viewBox="0 0 400 260"
      className={`w-full h-auto select-none overflow-visible ${className}`}
      role="img"
      aria-label="Classmate animated logo"
    >
      <g
        transform={`translate(200, ${130 + frame.logoOffsetY}) scale(${frame.stageScale}) translate(-200, -130)`}
      >
        {frame.voiceRippleOpacity > 0.01 && !highlightedStroke && (
          <g opacity={frame.voiceRippleOpacity}>
            <circle
              cx={frame.dotPos.x}
              cy={frame.dotPos.y}
              r={
                cut === 'signature'
                  ? 8 + frame.voiceRippleProgress * 56
                  : 10 + frame.voiceRippleProgress * 30
              }
              fill="none"
              stroke={terracottaColor}
              strokeWidth={cut === 'signature' ? 1.85 : 1.25}
              opacity={(1 - frame.voiceRippleProgress) * 0.78}
            />
            {cut === 'signature' && frame.voiceRippleProgress > 0.08 && (
              <circle
                cx={frame.dotPos.x}
                cy={frame.dotPos.y}
                r={6 + Math.max(0, frame.voiceRippleProgress - 0.08) * 38}
                fill="none"
                stroke={terracottaColor}
                strokeWidth={1.1}
                opacity={(1 - frame.voiceRippleProgress) * 0.46}
              />
            )}
            {cut === 'story' && (
              <circle
                cx={frame.dotPos.x}
                cy={frame.dotPos.y}
                r={10 + ((frame.voiceRippleProgress + 0.5) % 1) * 30}
                fill="none"
                stroke={terracottaColor}
                strokeWidth={1}
                opacity={(1 - ((frame.voiceRippleProgress + 0.5) % 1)) * 0.45}
              />
            )}
          </g>
        )}

        {frame.visionOverlayOpacity > 0.01 && !highlightedStroke && (
          <g opacity={frame.visionOverlayOpacity}>
            <path
              d="M 154 146 L 204 102 L 246 146 Z"
              fill="none"
              stroke={subtleColor}
              strokeWidth={1.2}
              strokeDasharray="3.5 3.5"
              opacity={0.45}
            />
            <path
              d="M 196 109 L 204 116 L 211 109"
              fill="none"
              stroke={subtleColor}
              strokeWidth={1.1}
              opacity={0.4}
            />
            <line
              x1={122}
              y1={82 + frame.visionScanProgress * 92}
              x2={278}
              y2={82 + frame.visionScanProgress * 92}
              stroke={terracottaColor}
              strokeWidth={0.9}
              opacity={Math.sin(frame.visionScanProgress * Math.PI) * 0.35}
            />
            <circle
              cx={frame.dotPos.x}
              cy={frame.dotPos.y}
              r={16}
              fill="none"
              stroke={terracottaColor}
              strokeWidth={1.25}
              opacity={0.55}
            />
          </g>
        )}

        {frame.guardrailStepsOpacity > 0.01 && !highlightedStroke && (
          <g opacity={frame.guardrailStepsOpacity}>
            {[
              { x1: 158, x2: 184, y: 150, idx: 1 },
              { x1: 188, x2: 214, y: 122, idx: 2 },
              { x1: 218, x2: 244, y: 96, idx: 3 },
            ].map((step) => {
              const active = frame.guardrailStepIndex >= step.idx;
              return (
                <line
                  key={step.idx}
                  x1={step.x1}
                  y1={step.y}
                  x2={step.x2}
                  y2={step.y}
                  stroke={active ? terracottaColor : stepInactiveColor}
                  strokeWidth={active ? 1.8 : 1.3}
                  strokeLinecap="round"
                  opacity={active ? 0.8 : 0.9}
                />
              );
            })}
          </g>
        )}

        {leftCradleOpacity > 0.005 && (
          <path
            d={splineToSvgD(frame.leftCradle)}
            fill="none"
            stroke={inkColor}
            strokeWidth={frame.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={leftCradleOpacity}
            className={clickableClass}
            onClick={() => onSelectStroke?.('leftCradle')}
          />
        )}

        {centerSweepOpacity > 0.005 && (
          <path
            d={splineToSvgD(frame.centerSweep)}
            fill="none"
            stroke={inkColor}
            strokeWidth={frame.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={centerSweepOpacity}
            className={clickableClass}
            onClick={() => onSelectStroke?.('centerSweep')}
          />
        )}

        {rightCornerOpacity > 0.005 && (
          <path
            d={splineToSvgD(frame.rightCorner)}
            fill="none"
            stroke={inkColor}
            strokeWidth={frame.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={rightCornerOpacity}
            className={clickableClass}
            onClick={() => onSelectStroke?.('rightCorner')}
          />
        )}

        {wakeArcOpacity > 0.005 && (
          <path
            d={splineToSvgD(frame.wakeArc)}
            fill="none"
            stroke={terracottaColor}
            strokeWidth={frame.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={wakeArcOpacity}
            className={clickableClass}
            onClick={() => onSelectStroke?.('wakeArc')}
          />
        )}

        {dotOpacity > 0.005 && frame.dotRadius > 0.05 && (
          <circle
            cx={frame.dotPos.x}
            cy={frame.dotPos.y}
            r={frame.dotRadius}
            fill={terracottaColor}
            opacity={dotOpacity}
            className={clickableClass}
            onClick={() => onSelectStroke?.('focusDot')}
          />
        )}

        {frame.finalPulseProgress > 0 &&
          frame.finalPulseProgress < 1 &&
          !highlightedStroke && (
            <circle
              cx={200}
              cy={130}
              r={58 + frame.finalPulseProgress * 46}
              fill="none"
              stroke={terracottaColor}
              strokeWidth={1.35}
              opacity={Math.pow(1 - frame.finalPulseProgress, 1.5) * 0.48}
            />
          )}

        {showWordmark && frame.wordmarkOpacity > 0.01 && (
          <text
            x={200}
            y={224}
            textAnchor="middle"
            fill={inkColor}
            opacity={frame.wordmarkOpacity}
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '23px',
              fontWeight: 600,
              letterSpacing: '-0.025em',
            }}
          >
            Classmate
          </text>
        )}
      </g>
    </svg>
  );
};
