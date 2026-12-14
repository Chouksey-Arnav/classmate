// Ported verbatim from Chouksey-Arnav/Classmate-Animations@af77c37 src/animation/logoGeometry.ts. Edit there first, then re-copy.
export interface Point {
  x: number;
  y: number;
}

export interface CubicSegment {
  c1: Point;
  c2: Point;
  end: Point;
}

export interface SplinePath {
  start: Point;
  segments: [CubicSegment, CubicSegment, CubicSegment];
}

export type StrokeId =
  | 'wakeArc'
  | 'focusDot'
  | 'leftCradle'
  | 'centerSweep'
  | 'rightCorner';

export type AnimationCut = 'signature' | 'story';

export interface StrokeMetadata {
  id: StrokeId;
  name: string;
  role: string;
  colorType: 'terracotta' | 'ink';
  meaning: string;
  actIndex: number;
  actTimestampMs: number;
}

export interface ActChapter {
  index: number;
  id: string;
  label: string;
  title: string;
  subtitle: string;
  startMs: number;
  endMs: number;
  peakMs: number;
}

export const SIGNATURE_DURATION_MS = 2800;
export const STORY_DURATION_MS = 18000;
export const TOTAL_DURATION_MS = STORY_DURATION_MS;

export const ACT_CHAPTERS: ActChapter[] = [
  {
    index: 0,
    id: 'wake',
    label: '01 · Voice Wake',
    title: '“Hey, Classmate.”',
    subtitle: 'Shows up quietly the moment you speak—without breaking your flow.',
    startMs: 800,
    endMs: 3450,
    peakMs: 2150,
  },
  {
    index: 1,
    id: 'vision',
    label: '02 · Camera Vision',
    title: 'It sees your page with you.',
    subtitle: 'Frame handwritten notes, diagrams, or worksheets in real time.',
    startMs: 3450,
    endMs: 6250,
    peakMs: 4850,
  },
  {
    index: 2,
    id: 'guardrails',
    label: '03 · Student Guardrails',
    title: 'Guided steps, never shortcuts.',
    subtitle: 'Designed with boundaries that strengthen how you actually learn.',
    startMs: 6250,
    endMs: 9050,
    peakMs: 7650,
  },
  {
    index: 3,
    id: 'unified',
    label: '04 · Classmate',
    title: 'Ready with you.',
    subtitle: 'Voice, vision, and guardrails in one calm study space.',
    startMs: 9050,
    endMs: STORY_DURATION_MS,
    peakMs: 10800,
  },
];

export const STROKE_ANATOMY: StrokeMetadata[] = [
  {
    id: 'wakeArc',
    name: 'The Wake Arc',
    role: 'Voice Trigger',
    colorType: 'terracotta',
    meaning:
      'The upper terracotta curve lifts as a responsive soundwave the moment a student says “Hey, Classmate.”',
    actIndex: 0,
    actTimestampMs: 2150,
  },
  {
    id: 'focusDot',
    name: 'The Focus Core',
    role: 'Student Intent',
    colorType: 'terracotta',
    meaning:
      'The warm terracotta focal dot anchors the question—locking focus onto your page and guiding step-by-step insight.',
    actIndex: 1,
    actTimestampMs: 4850,
  },
  {
    id: 'leftCradle',
    name: 'Left Guardrail',
    role: 'Academic Integrity',
    colorType: 'ink',
    meaning:
      'Forms the lower-left viewfinder corner and structural boundary so Classmate guides learning instead of skipping ahead.',
    actIndex: 2,
    actTimestampMs: 7650,
  },
  {
    id: 'centerSweep',
    name: 'The Guided Path',
    role: 'Notebook Curve',
    colorType: 'ink',
    meaning:
      'Sweeps underneath like an open page, transforming into the problem horizon and foundation step.',
    actIndex: 2,
    actTimestampMs: 7650,
  },
  {
    id: 'rightCorner',
    name: 'Camera Frame',
    role: 'Visual Context',
    colorType: 'ink',
    meaning:
      'Frames handwritten math, sketches, and textbook lines cleanly alongside the student.',
    actIndex: 1,
    actTimestampMs: 4850,
  },
];

// Normalized 100x100 logo coordinates mapped onto a 400x260 stage
const SCALE = 1.4;
const OX = 130;
const OY = 60;

function pt(x: number, y: number): Point {
  return { x: OX + x * SCALE, y: OY + y * SCALE };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function splitCubic(
  p0: Point,
  c1: Point,
  c2: Point,
  p3: Point,
  t: number
): [Point, Point, Point, Point, Point, Point, Point] {
  const p01 = lerpPoint(p0, c1, t);
  const p12 = lerpPoint(c1, c2, t);
  const p23 = lerpPoint(c2, p3, t);
  const p012 = lerpPoint(p01, p12, t);
  const p123 = lerpPoint(p12, p23, t);
  const p0123 = lerpPoint(p012, p123, t);
  return [p0, p01, p012, p0123, p123, p23, p3];
}

function subdivideCubicTo3(p0: Point, c1: Point, c2: Point, p3: Point): SplinePath {
  const [, a1, a2, mid1, r1, r2, end] = splitCubic(p0, c1, c2, p3, 1 / 3);
  const [, b1, b2, mid2, c1b, c2b, finalEnd] = splitCubic(mid1, r1, r2, end, 0.5);
  return {
    start: p0,
    segments: [
      { c1: a1, c2: a2, end: mid1 },
      { c1: b1, c2: b2, end: mid2 },
      { c1: c1b, c2: c2b, end: finalEnd },
    ],
  };
}

// ---------------------------------------------------------------------------
// EXACT ASSEMBLED LOGO KEYFRAME (matching Classmate_Logo_0c41cdd2.jpeg)
// ---------------------------------------------------------------------------
export const ASSEMBLED_WAKE_ARC = subdivideCubicTo3(
  pt(14, 15.5),
  pt(32, 13),
  pt(55, 24),
  pt(60.5, 56.5)
);

export const ASSEMBLED_LEFT_CRADLE: SplinePath = {
  start: pt(14.5, 44),
  segments: [
    { c1: pt(14.5, 49.3), c2: pt(14.5, 54.6), end: pt(14.5, 60) },
    { c1: pt(14.5, 66.8), c2: pt(17.5, 72), end: pt(22, 74.8) },
    { c1: pt(24.8, 76.5), c2: pt(27.8, 77), end: pt(30.5, 77) },
  ],
};

export const ASSEMBLED_CENTER_SWEEP = subdivideCubicTo3(
  pt(33.5, 41.5),
  pt(35, 72),
  pt(56, 91),
  pt(84.5, 86.5)
);

export const ASSEMBLED_RIGHT_CORNER: SplinePath = {
  start: pt(68, 22.5),
  segments: [
    { c1: pt(72.5, 22.5), c2: pt(76.5, 22.8), end: pt(79.5, 25) },
    { c1: pt(83, 27.6), c2: pt(85, 32.5), end: pt(85, 39.5) },
    { c1: pt(85, 44.5), c2: pt(85, 49.8), end: pt(85, 55) },
  ],
};

export const ASSEMBLED_DOT: Point = pt(71.5, 69.5);
const BASE_STROKE_WIDTH = 10.8;
const BASE_DOT_RADIUS = 6.15;

// ---------------------------------------------------------------------------
// ACT I KEYFRAME: VOICE WAKE
// ---------------------------------------------------------------------------
function makeVoiceWaveSpline(phase: number, amplitude: number): SplinePath {
  const x0 = 136;
  const x3 = 294;
  const w = (x3 - x0) / 3;
  const cy = 130;
  const a1 = Math.sin(phase) * amplitude;
  const a2 = Math.sin(phase + Math.PI * 0.85) * amplitude * 1.15;
  const a3 = Math.sin(phase + Math.PI * 1.7) * amplitude * 0.72;

  return {
    start: { x: x0, y: cy },
    segments: [
      {
        c1: { x: x0 + w * 0.35, y: cy - a1 },
        c2: { x: x0 + w * 0.65, y: cy + a1 },
        end: { x: x0 + w, y: cy },
      },
      {
        c1: { x: x0 + w * 1.35, y: cy - a2 },
        c2: { x: x0 + w * 1.65, y: cy + a2 },
        end: { x: x0 + w * 2, y: cy },
      },
      {
        c1: { x: x0 + w * 2.35, y: cy - a3 },
        c2: { x: x0 + w * 2.65, y: cy + a3 },
        end: { x: x3, y: cy },
      },
    ],
  };
}

const WAKE_LEFT_CRADLE: SplinePath = {
  start: { x: 88, y: 112 },
  segments: [
    { c1: { x: 88, y: 120 }, c2: { x: 88, y: 128 }, end: { x: 88, y: 136 } },
    { c1: { x: 88, y: 146 }, c2: { x: 93, y: 154 }, end: { x: 100, y: 158 } },
    { c1: { x: 104, y: 160 }, c2: { x: 109, y: 161 }, end: { x: 114, y: 161 } },
  ],
};

const WAKE_CENTER_SWEEP = subdivideCubicTo3(
  { x: 142, y: 186 },
  { x: 178, y: 202 },
  { x: 230, y: 202 },
  { x: 266, y: 186 }
);

const WAKE_RIGHT_CORNER: SplinePath = {
  start: { x: 286, y: 74 },
  segments: [
    { c1: { x: 294, y: 74 }, c2: { x: 302, y: 75 }, end: { x: 307, y: 79 } },
    { c1: { x: 312, y: 83 }, c2: { x: 314, y: 90 }, end: { x: 314, y: 100 } },
    { c1: { x: 314, y: 108 }, c2: { x: 314, y: 116 }, end: { x: 314, y: 124 } },
  ],
};

const WAKE_DOT: Point = { x: 106, y: 130 };

// ---------------------------------------------------------------------------
// ACT II KEYFRAME: CAMERA VISION
// ---------------------------------------------------------------------------
const VISION_WAKE_ARC: SplinePath = {
  start: { x: 106, y: 98 },
  segments: [
    { c1: { x: 106, y: 88 }, c2: { x: 106, y: 80 }, end: { x: 106, y: 74 } },
    { c1: { x: 106, y: 66 }, c2: { x: 110, y: 62 }, end: { x: 118, y: 62 } },
    { c1: { x: 124, y: 62 }, c2: { x: 132, y: 62 }, end: { x: 140, y: 62 } },
  ],
};

const VISION_LEFT_CRADLE: SplinePath = {
  start: { x: 106, y: 162 },
  segments: [
    { c1: { x: 106, y: 170 }, c2: { x: 106, y: 178 }, end: { x: 106, y: 186 } },
    { c1: { x: 106, y: 194 }, c2: { x: 110, y: 198 }, end: { x: 118, y: 198 } },
    { c1: { x: 124, y: 198 }, c2: { x: 132, y: 198 }, end: { x: 140, y: 198 } },
  ],
};

const VISION_RIGHT_CORNER: SplinePath = {
  start: { x: 260, y: 62 },
  segments: [
    { c1: { x: 268, y: 62 }, c2: { x: 276, y: 62 }, end: { x: 282, y: 62 } },
    { c1: { x: 290, y: 62 }, c2: { x: 294, y: 66 }, end: { x: 294, y: 74 } },
    { c1: { x: 294, y: 80 }, c2: { x: 294, y: 88 }, end: { x: 294, y: 98 } },
  ],
};

const VISION_CENTER_SWEEP = subdivideCubicTo3(
  { x: 146, y: 158 },
  { x: 178, y: 150 },
  { x: 222, y: 150 },
  { x: 254, y: 158 }
);

const VISION_DOT: Point = { x: 204, y: 120 };

// ---------------------------------------------------------------------------
// ACT III KEYFRAME: STUDENT GUARDRAILS
// ---------------------------------------------------------------------------
const GUARD_LEFT_CRADLE: SplinePath = {
  start: { x: 124, y: 72 },
  segments: [
    { c1: { x: 124, y: 92 }, c2: { x: 124, y: 112 }, end: { x: 124, y: 130 } },
    { c1: { x: 124, y: 148 }, c2: { x: 124, y: 162 }, end: { x: 124, y: 174 } },
    { c1: { x: 124, y: 180 }, c2: { x: 124, y: 184 }, end: { x: 124, y: 188 } },
  ],
};

const GUARD_RIGHT_CORNER: SplinePath = {
  start: { x: 276, y: 72 },
  segments: [
    { c1: { x: 276, y: 92 }, c2: { x: 276, y: 112 }, end: { x: 276, y: 130 } },
    { c1: { x: 276, y: 148 }, c2: { x: 276, y: 162 }, end: { x: 276, y: 174 } },
    { c1: { x: 276, y: 180 }, c2: { x: 276, y: 184 }, end: { x: 276, y: 188 } },
  ],
};

const GUARD_CENTER_SWEEP = subdivideCubicTo3(
  { x: 154, y: 168 },
  { x: 182, y: 168 },
  { x: 218, y: 168 },
  { x: 246, y: 168 }
);

const GUARD_WAKE_ARC = subdivideCubicTo3(
  { x: 154, y: 134 },
  { x: 180, y: 110 },
  { x: 220, y: 110 },
  { x: 246, y: 134 }
);

// ---------------------------------------------------------------------------
// EASING & INTERPOLATION UTILITIES
// ---------------------------------------------------------------------------
function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutQuart(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 4);
}

function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function easeOutBackSoft(t: number): number {
  const x = clamp01(t);
  const c1 = 1.08;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function lerpSpline(a: SplinePath, b: SplinePath, t: number): SplinePath {
  return {
    start: lerpPoint(a.start, b.start, t),
    segments: [
      {
        c1: lerpPoint(a.segments[0].c1, b.segments[0].c1, t),
        c2: lerpPoint(a.segments[0].c2, b.segments[0].c2, t),
        end: lerpPoint(a.segments[0].end, b.segments[0].end, t),
      },
      {
        c1: lerpPoint(a.segments[1].c1, b.segments[1].c1, t),
        c2: lerpPoint(a.segments[1].c2, b.segments[1].c2, t),
        end: lerpPoint(a.segments[1].end, b.segments[1].end, t),
      },
      {
        c1: lerpPoint(a.segments[2].c1, b.segments[2].c1, t),
        c2: lerpPoint(a.segments[2].c2, b.segments[2].c2, t),
        end: lerpPoint(a.segments[2].end, b.segments[2].end, t),
      },
    ],
  };
}

function offsetSpline(s: SplinePath, dx: number, dy: number): SplinePath {
  return {
    start: { x: s.start.x + dx, y: s.start.y + dy },
    segments: [
      {
        c1: { x: s.segments[0].c1.x + dx, y: s.segments[0].c1.y + dy },
        c2: { x: s.segments[0].c2.x + dx, y: s.segments[0].c2.y + dy },
        end: { x: s.segments[0].end.x + dx, y: s.segments[0].end.y + dy },
      },
      {
        c1: { x: s.segments[1].c1.x + dx, y: s.segments[1].c1.y + dy },
        c2: { x: s.segments[1].c2.x + dx, y: s.segments[1].c2.y + dy },
        end: { x: s.segments[1].end.x + dx, y: s.segments[1].end.y + dy },
      },
      {
        c1: { x: s.segments[2].c1.x + dx, y: s.segments[2].c1.y + dy },
        c2: { x: s.segments[2].c2.x + dx, y: s.segments[2].c2.y + dy },
        end: { x: s.segments[2].end.x + dx, y: s.segments[2].end.y + dy },
      },
    ],
  };
}

export function splineToSvgD(s: SplinePath): string {
  const f = (n: number) => n.toFixed(2);
  return (
    `M ${f(s.start.x)} ${f(s.start.y)} ` +
    s.segments
      .map(
        (seg) =>
          `C ${f(seg.c1.x)} ${f(seg.c1.y)}, ${f(seg.c2.x)} ${f(seg.c2.y)}, ${f(
            seg.end.x
          )} ${f(seg.end.y)}`
      )
      .join(' ')
  );
}

function trimSpline(s: SplinePath, progress: number): SplinePath {
  const clamped = clamp01(progress);
  if (clamped <= 0) {
    const collapsed = { c1: s.start, c2: s.start, end: s.start };
    return { start: s.start, segments: [collapsed, collapsed, collapsed] };
  }
  if (clamped >= 1) return s;

  const scaled = clamped * 3;
  const activeIdx = Math.min(2, Math.floor(scaled));
  const localT = clamp01(scaled - activeIdx);
  const segStart = activeIdx === 0 ? s.start : s.segments[activeIdx - 1].end;
  const activeSeg = s.segments[activeIdx];
  const [, c1, c2, end] = splitCubic(
    segStart,
    activeSeg.c1,
    activeSeg.c2,
    activeSeg.end,
    localT
  );
  const collapsedAtEnd: CubicSegment = { c1: end, c2: end, end };

  return {
    start: s.start,
    segments: [
      activeIdx === 0 ? { c1, c2, end } : s.segments[0],
      activeIdx === 0
        ? collapsedAtEnd
        : activeIdx === 1
        ? { c1, c2, end }
        : s.segments[1],
      activeIdx < 2 ? collapsedAtEnd : { c1, c2, end },
    ],
  };
}

export interface EvaluatedFrame {
  timeMs: number;
  progress: number;
  activeChapterIndex: number;
  wakeArc: SplinePath;
  leftCradle: SplinePath;
  centerSweep: SplinePath;
  rightCorner: SplinePath;
  dotPos: Point;
  dotRadius: number;
  strokeWidth: number;
  inkOpacity: number;
  terracottaOpacity: number;
  wakeArcOpacity: number;
  leftCradleOpacity: number;
  centerSweepOpacity: number;
  rightCornerOpacity: number;
  dotOpacity: number;
  stageScale: number;
  logoOffsetY: number;
  voiceRippleProgress: number;
  voiceRippleOpacity: number;
  visionOverlayOpacity: number;
  visionScanProgress: number;
  guardrailStepsOpacity: number;
  guardrailStepIndex: number;
  wordmarkOpacity: number;
  finalPulseProgress: number;
}

/**
 * 2.8s Sequential Piece-by-Piece Signature Boot Animation:
 * 1. Orange line (`wakeArc`) fades & sweeps in first (0-560ms)
 * 2. Bottom black line (`centerSweep`) fades & sweeps in second (380-940ms)
 * 3. Lower-left black line above bottom (`leftCradle`) enters third (760-1260ms)
 * 4. Top-right black line (`rightCorner`) enters fourth (1100-1580ms)
 * 5. Terracotta dot (`focusDot`) lands with full radiating impact that expands out & fades out (1520-2800ms)
 */
export function evaluateSignatureBoot(timeMs: number): EvaluatedFrame {
  const tMs = Math.max(0, Math.min(SIGNATURE_DURATION_MS, timeMs));
  const progress = tMs / SIGNATURE_DURATION_MS;

  // 1. Orange wake arc (0ms -> 560ms)
  const pWake = clamp01(tMs / 560);
  const dWake = easeOutQuart(pWake);
  const wakeArcOpacity = tMs <= 0 ? 0 : easeOutQuart(clamp01(pWake / 0.55));
  const wakeArc = offsetSpline(
    trimSpline(ASSEMBLED_WAKE_ARC, Math.max(0.01, dWake)),
    0,
    lerp(-5, 0, dWake)
  );

  // 2. Bottom black sweep (380ms -> 940ms)
  const pSweep = clamp01((tMs - 380) / 560);
  const dSweep = easeOutQuart(pSweep);
  const centerSweepOpacity =
    tMs <= 380 ? 0 : easeOutQuart(clamp01(pSweep / 0.55));
  const centerSweep = offsetSpline(
    trimSpline(ASSEMBLED_CENTER_SWEEP, Math.max(0.01, dSweep)),
    0,
    lerp(6, 0, dSweep)
  );

  // 3. Lower-left cradle above bottom sweep (760ms -> 1260ms)
  const pLeft = clamp01((tMs - 760) / 500);
  const dLeft = easeOutQuart(pLeft);
  const leftCradleOpacity =
    tMs <= 760 ? 0 : easeOutQuart(clamp01(pLeft / 0.55));
  const leftCradle = offsetSpline(
    trimSpline(ASSEMBLED_LEFT_CRADLE, Math.max(0.01, dLeft)),
    lerp(-5, 0, dLeft),
    0
  );

  // 4. Top-right corner line (1100ms -> 1580ms)
  const pRight = clamp01((tMs - 1100) / 480);
  const dRight = easeOutQuart(pRight);
  const rightCornerOpacity =
    tMs <= 1100 ? 0 : easeOutQuart(clamp01(pRight / 0.55));
  const rightCorner = offsetSpline(
    trimSpline(ASSEMBLED_RIGHT_CORNER, Math.max(0.01, dRight)),
    lerp(5, 0, dRight),
    lerp(-3, 0, dRight)
  );

  // 5. Focus dot lands & radiates full impact wave outward before fading out (1520ms -> 2800ms)
  const pDot = clamp01((tMs - 1520) / 260);
  const dotOpacity = tMs <= 1520 ? 0 : easeOutQuart(clamp01(pDot / 0.42));
  const dotPop = easeOutBackSoft(pDot);
  const dotImpactPulse =
    tMs >= 1520 && tMs < 1860
      ? Math.sin(clamp01((tMs - 1520) / 340) * Math.PI) * 0.22
      : 0;
  const dotRadius = BASE_DOT_RADIUS * (dotPop + dotImpactPulse);

  // Radiating dot ripple & whole-mark outer halo that expands out and fades out
  const rip = clamp01((tMs - 1560) / 940);
  const voiceRippleProgress = easeOutQuart(rip);
  const voiceRippleOpacity =
    rip <= 0 || rip >= 1
      ? 0
      : Math.min(1, rip / 0.1) * Math.pow(1 - rip, 1.7) * 0.92;

  const haloT = clamp01((tMs - 1580) / 980);
  const finalPulseProgress =
    haloT > 0 && haloT < 1 ? easeOutQuart(haloT) : 0;

  // Tactile shockwave recoil on the assembled mark right at dot impact
  const recoilT = clamp01((tMs - 1560) / 420);
  const impactScale =
    tMs >= 1560 && tMs < 1980
      ? 1 + 0.032 * Math.sin(recoilT * Math.PI) * (1 - recoilT * 0.4)
      : 1;

  // Clean wordmark settle beneath once impact blooms
  const settleT = clamp01((tMs - 1940) / 680);
  const settle = easeOutQuart(settleT);
  const logoOffsetY = lerp(0, -10, settle);
  const wordmarkOpacity = settle;
  const stageScale = impactScale * lerp(1, 0.98, settle);

  const inkOpacity = Math.max(
    centerSweepOpacity,
    leftCradleOpacity,
    rightCornerOpacity
  );
  const terracottaOpacity = Math.max(wakeArcOpacity, dotOpacity);

  return {
    timeMs: tMs,
    progress,
    activeChapterIndex: tMs < 1520 ? 0 : 3,
    wakeArc,
    leftCradle,
    centerSweep,
    rightCorner,
    dotPos: ASSEMBLED_DOT,
    dotRadius,
    strokeWidth: BASE_STROKE_WIDTH,
    inkOpacity,
    terracottaOpacity,
    wakeArcOpacity,
    leftCradleOpacity,
    centerSweepOpacity,
    rightCornerOpacity,
    dotOpacity,
    stageScale,
    logoOffsetY,
    voiceRippleProgress,
    voiceRippleOpacity,
    visionOverlayOpacity: 0,
    visionScanProgress: 0,
    guardrailStepsOpacity: 0,
    guardrailStepIndex: 0,
    wordmarkOpacity,
    finalPulseProgress,
  };
}

/**
 * Full 11.2s 4-Act Story Cut for detailed playback & video export
 */
export function evaluateTimeline(timeMs: number): EvaluatedFrame {
  const tMs = Math.max(0, Math.min(STORY_DURATION_MS, timeMs));
  const progress = tMs / STORY_DURATION_MS;

  let wakeArc = ASSEMBLED_WAKE_ARC;
  let leftCradle = ASSEMBLED_LEFT_CRADLE;
  let centerSweep = ASSEMBLED_CENTER_SWEEP;
  let rightCorner = ASSEMBLED_RIGHT_CORNER;
  let dotPos = ASSEMBLED_DOT;
  let dotRadius = BASE_DOT_RADIUS;
  let strokeWidth = BASE_STROKE_WIDTH;
  let inkOpacity = 1;
  let terracottaOpacity = 1;
  let stageScale = 1;
  let logoOffsetY = 0;

  let voiceRippleProgress = 0;
  let voiceRippleOpacity = 0;
  let visionOverlayOpacity = 0;
  let visionScanProgress = 0;
  let guardrailStepsOpacity = 0;
  let guardrailStepIndex = 0;
  let wordmarkOpacity = 0;
  let finalPulseProgress = 0;

  let activeChapterIndex = 0;

  if (tMs < 800) {
    activeChapterIndex = 0;
    const e = easeOutQuart(tMs / 650);
    stageScale = lerp(0.92, 1, e);
    inkOpacity = e;
    terracottaOpacity = e;
  } else if (tMs < 3450) {
    activeChapterIndex = 0;
    const local = (tMs - 800) / (3450 - 800);
    const enter = easeInOutCubic(clamp01(local / 0.34));
    const wavePhase = local * Math.PI * 5.2;
    const waveAmp = 24 * Math.sin(clamp01(local / 0.92) * Math.PI);
    const liveWave = makeVoiceWaveSpline(wavePhase, Math.max(8, waveAmp));

    wakeArc = lerpSpline(ASSEMBLED_WAKE_ARC, liveWave, enter);
    leftCradle = lerpSpline(ASSEMBLED_LEFT_CRADLE, WAKE_LEFT_CRADLE, enter);
    centerSweep = lerpSpline(ASSEMBLED_CENTER_SWEEP, WAKE_CENTER_SWEEP, enter);
    rightCorner = lerpSpline(ASSEMBLED_RIGHT_CORNER, WAKE_RIGHT_CORNER, enter);
    dotPos = lerpPoint(ASSEMBLED_DOT, WAKE_DOT, enter);

    inkOpacity = lerp(1, 0.24, enter);
    strokeWidth = lerp(BASE_STROKE_WIDTH, 9.6, enter);
    dotRadius = BASE_DOT_RADIUS + Math.sin(local * Math.PI * 4) * 1.4 * enter;

    voiceRippleProgress = (local * 2.2) % 1;
    voiceRippleOpacity = Math.sin(clamp01(local) * Math.PI) * 0.75;
  } else if (tMs < 6250) {
    activeChapterIndex = 1;
    const local = (tMs - 3450) / (6250 - 3450);
    const enter = easeInOutCubic(clamp01(local / 0.32));
    const currentWave = makeVoiceWaveSpline(Math.PI * 5.2, 8);

    wakeArc = lerpSpline(currentWave, VISION_WAKE_ARC, enter);
    leftCradle = lerpSpline(WAKE_LEFT_CRADLE, VISION_LEFT_CRADLE, enter);
    centerSweep = lerpSpline(WAKE_CENTER_SWEEP, VISION_CENTER_SWEEP, enter);
    rightCorner = lerpSpline(WAKE_RIGHT_CORNER, VISION_RIGHT_CORNER, enter);
    dotPos = lerpPoint(WAKE_DOT, VISION_DOT, enter);

    inkOpacity = lerp(0.24, 1, enter);
    strokeWidth = lerp(9.6, 9.2, enter);

    const focusSnap =
      local > 0.35 && local < 0.75
        ? 1 + 0.28 * Math.sin(((local - 0.35) / 0.4) * Math.PI)
        : 1;
    dotRadius = BASE_DOT_RADIUS * focusSnap;

    visionOverlayOpacity =
      local < 0.25
        ? 0
        : local < 0.42
        ? (local - 0.25) / 0.17
        : local > 0.86
        ? (1 - local) / 0.14
        : 1;
    visionScanProgress = clamp01((local - 0.3) / 0.55);
  } else if (tMs < 9050) {
    activeChapterIndex = 2;
    const local = (tMs - 6250) / (9050 - 6250);
    const enter = easeInOutCubic(clamp01(local / 0.3));

    wakeArc = lerpSpline(VISION_WAKE_ARC, GUARD_WAKE_ARC, enter);
    leftCradle = lerpSpline(VISION_LEFT_CRADLE, GUARD_LEFT_CRADLE, enter);
    centerSweep = lerpSpline(VISION_CENTER_SWEEP, GUARD_CENTER_SWEEP, enter);
    rightCorner = lerpSpline(VISION_RIGHT_CORNER, GUARD_RIGHT_CORNER, enter);

    inkOpacity = 1;
    strokeWidth = lerp(9.2, 10.2, enter);

    const climbT = clamp01((local - 0.22) / 0.68);
    let targetDot: Point;
    if (climbT < 0.33) {
      const s = easeInOutCubic(climbT / 0.33);
      targetDot = lerpPoint(VISION_DOT, { x: 170, y: 150 }, s);
      guardrailStepIndex = 1;
    } else if (climbT < 0.66) {
      const s = easeInOutCubic((climbT - 0.33) / 0.33);
      targetDot = lerpPoint({ x: 170, y: 150 }, { x: 200, y: 122 }, s);
      guardrailStepIndex = 2;
    } else {
      const s = easeInOutCubic((climbT - 0.66) / 0.34);
      targetDot = lerpPoint({ x: 200, y: 122 }, { x: 230, y: 96 }, s);
      guardrailStepIndex = 3;
    }
    dotPos = climbT <= 0 ? lerpPoint(VISION_DOT, { x: 170, y: 150 }, enter * 0.35) : targetDot;
    dotRadius = BASE_DOT_RADIUS * (1 + 0.14 * Math.sin(climbT * Math.PI * 3));

    guardrailStepsOpacity =
      local < 0.22
        ? 0
        : local < 0.36
        ? (local - 0.22) / 0.14
        : local > 0.86
        ? (1 - local) / 0.14
        : 1;
  } else {
    activeChapterIndex = 3;
    const local = (tMs - 9050) / (STORY_DURATION_MS - 9050);
    const snap = easeOutBackSoft(clamp01(local / 0.56));

    wakeArc = lerpSpline(GUARD_WAKE_ARC, ASSEMBLED_WAKE_ARC, snap);
    leftCradle = lerpSpline(GUARD_LEFT_CRADLE, ASSEMBLED_LEFT_CRADLE, snap);
    centerSweep = lerpSpline(GUARD_CENTER_SWEEP, ASSEMBLED_CENTER_SWEEP, snap);
    rightCorner = lerpSpline(GUARD_RIGHT_CORNER, ASSEMBLED_RIGHT_CORNER, snap);
    dotPos = lerpPoint({ x: 230, y: 96 }, ASSEMBLED_DOT, snap);

    strokeWidth = lerp(10.2, BASE_STROKE_WIDTH, clamp01(local / 0.56));
    dotRadius = BASE_DOT_RADIUS;
    inkOpacity = 1;

    const settleWordmark = easeOutQuart(clamp01((local - 0.54) / 0.36));
    logoOffsetY = lerp(0, -18, settleWordmark);
    wordmarkOpacity = settleWordmark;

    if (local > 0.52) {
      finalPulseProgress = clamp01((local - 0.52) / 0.42);
    }
  }

  return {
    timeMs: tMs,
    progress,
    activeChapterIndex,
    wakeArc,
    leftCradle,
    centerSweep,
    rightCorner,
    dotPos,
    dotRadius,
    strokeWidth,
    inkOpacity,
    terracottaOpacity,
    wakeArcOpacity: terracottaOpacity,
    leftCradleOpacity: inkOpacity,
    centerSweepOpacity: inkOpacity,
    rightCornerOpacity: inkOpacity,
    dotOpacity: terracottaOpacity,
    stageScale,
    logoOffsetY,
    voiceRippleProgress,
    voiceRippleOpacity,
    visionOverlayOpacity,
    visionScanProgress,
    guardrailStepsOpacity,
    guardrailStepIndex,
    wordmarkOpacity,
    finalPulseProgress,
  };
}
