// How long and how hard Classmate thinks, by job. PURE MODULE (unit-tested).
// Quick questions must feel instant; Auto mode can take its time because the student has walked away.

import type { DesktopMode } from './prompts.ts';

export type Effort = 'low' | 'medium' | 'high' | 'xhigh';
export type RunPolicy = { effort: Effort; maxTokens: number; maxSteps: number; screenshotLongEdge: number };

export const POLICY: Record<DesktopMode, RunPolicy> = {
  ask: { effort: 'low', maxTokens: 4000, maxSteps: 1, screenshotLongEdge: 1568 },
  learn: { effort: 'low', maxTokens: 8000, maxSteps: 1, screenshotLongEdge: 1568 },
  act: { effort: 'low', maxTokens: 8000, maxSteps: 25, screenshotLongEdge: 1366 },
  auto: { effort: 'high', maxTokens: 32000, maxSteps: 200, screenshotLongEdge: 1920 },
  briefing: { effort: 'medium', maxTokens: 6000, maxSteps: 1, screenshotLongEdge: 0 },
  // A quiz is worth a few seconds of real thought: accurate keys and distractors that test understanding.
  quiz: { effort: 'medium', maxTokens: 16000, maxSteps: 1, screenshotLongEdge: 0 },
};

/** Long edge of the API image limit for the computer toolset (2576 px, and <= 4784 visual tokens of 28x28). */
export function fitScreenshot(width: number, height: number, longEdge: number): { width: number; height: number; scale: number } {
  const MAX_TOKENS = 4784;
  let scale = Math.min(1, longEdge / Math.max(width, height));
  for (let i = 0; i < 40; i++) {
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    if (Math.ceil(w / 28) * Math.ceil(h / 28) <= MAX_TOKENS && Math.max(w, h) <= 2576) return { width: w, height: h, scale };
    scale *= 0.95;
  }
  return { width: Math.round(width * scale), height: Math.round(height * scale), scale };
}

/** Map a point Claude chose on the (scaled) screenshot back to real screen pixels. */
export const toScreen = (p: [number, number], scale: number): [number, number] => [Math.round(p[0] / scale), Math.round(p[1] / scale)];

/** Estimate for the student: "about 7 minutes". Rough, from steps so far and average step time. */
export function etaMinutes(stepsDone: number, avgStepMs: number, expectedSteps: number): number {
  const left = Math.max(1, expectedSteps - stepsDone);
  return Math.max(1, Math.round((left * avgStepMs) / 60_000));
}
