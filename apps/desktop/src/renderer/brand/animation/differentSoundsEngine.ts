// Ported verbatim from Chouksey-Arnav/Classmate-Animations@26a3425 src/animation/differentSoundsEngine.ts. Edit there first, then re-copy.
export type SoundCategoryId =
  | 'waking'
  | 'listening'
  | 'thinking'
  | 'answering'
  | 'vision'
  | 'guardrails'
  | 'edge';

export interface SynthToneSpec {
  freqHz: number;
  freqEndHz?: number;
  durationSec: number;
  peak: number;
  delaySec: number;
  cutoffStartHz?: number;
  cutoffEndHz?: number;
  detuneRatio?: number;
  wave1?: OscillatorType;
  wave2?: OscillatorType;
}

export interface SynthClickSpec {
  delaySec: number;
  pitchHz: number;
  endRatio?: number;
  durationSec?: number;
  gainAmt: number;
}

export interface SoundPreset {
  id: string;
  category: SoundCategoryId;
  categoryLabel: string;
  name: string;
  takeLabel: string;
  description: string;
  whenUsed: string;
  isLoop?: boolean;
  loopIntervalMs?: number;
  durationMs: number;
  defaultParams: TinkerParams;
  clicks: SynthClickSpec[];
  tones: SynthToneSpec[];
}

export interface TinkerParams {
  semitones: number; // -6 .. +6
  cutoffHz: number; // 600 .. 3600
  airMix: number; // 0 .. 0.85
  tightness: number; // 0.6 .. 1.4 (time multiplier inverse: >1 = tighter/faster)
  gainDb: number; // -12 .. +3
}

export const SOUND_CATEGORIES: { id: SoundCategoryId | 'all'; label: string }[] = [
  { id: 'all', label: 'All (21)' },
  { id: 'waking', label: 'Waking' },
  { id: 'listening', label: 'Listening' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'answering', label: 'Answering' },
  { id: 'vision', label: 'Vision' },
  { id: 'guardrails', label: 'Guardrails' },
  { id: 'edge', label: 'Edge States' },
];

export const DEFAULT_TINKER: TinkerParams = {
  semitones: 0,
  cutoffHz: 2400,
  airMix: 0.3,
  tightness: 1.0,
  gainDb: 0,
};

export const SOUND_PRESETS: SoundPreset[] = [
  // 1. Waking & Summoning
  {
    id: 'wake-studio-fifth',
    category: 'waking',
    categoryLabel: 'Waking',
    name: 'Warm Studio Fifth',
    takeLabel: 'Take 1 · Signature',
    description: 'Soft dampened click followed by a calm ascending fifth (A4 to E5).',
    whenUsed: 'When student says “Hey, Classmate” or presses ⌥ ⇧ Space',
    durationMs: 480,
    defaultParams: { semitones: 0, cutoffHz: 2600, airMix: 0.32, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 1280, gainAmt: 0.04 }],
    tones: [
      { freqHz: 440, durationSec: 0.26, peak: 0.085, delaySec: 0.01, cutoffStartHz: 2600, cutoffEndHz: 900 },
      { freqHz: 659.25, durationSec: 0.42, peak: 0.075, delaySec: 0.075, cutoffStartHz: 3000, cutoffEndHz: 1100 },
    ],
  },
  {
    id: 'wake-glass-bloom',
    category: 'waking',
    categoryLabel: 'Waking',
    name: 'Glass Bloom',
    takeLabel: 'Take 2 · Airy',
    description: 'Luminous three-note D5–A5–D6 shimmer for bright daytime setups.',
    whenUsed: 'Alternative open-room wake chime',
    durationMs: 560,
    defaultParams: { semitones: 0, cutoffHz: 3200, airMix: 0.48, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 1480, gainAmt: 0.025 }],
    tones: [
      { freqHz: 587.33, durationSec: 0.24, peak: 0.06, delaySec: 0.01, cutoffStartHz: 3200, cutoffEndHz: 1400 },
      { freqHz: 880, durationSec: 0.3, peak: 0.062, delaySec: 0.06, cutoffStartHz: 3400, cutoffEndHz: 1500 },
      { freqHz: 1174.66, durationSec: 0.44, peak: 0.045, delaySec: 0.115, cutoffStartHz: 3600, cutoffEndHz: 1300 },
    ],
  },
  {
    id: 'wake-library-marimba',
    category: 'waking',
    categoryLabel: 'Waking',
    name: 'Quiet Library Marimba',
    takeLabel: 'Take 3 · Minimal',
    description: 'Ultra-clean single warm wooden tap with zero lingering tail.',
    whenUsed: 'Quiet study mode or minimal distraction preference',
    durationMs: 220,
    defaultParams: { semitones: 0, cutoffHz: 1350, airMix: 0.08, tightness: 1.15, gainDb: -1 },
    clicks: [{ delaySec: 0, pitchHz: 920, gainAmt: 0.036 }],
    tones: [
      { freqHz: 523.25, durationSec: 0.16, peak: 0.095, delaySec: 0.004, cutoffStartHz: 1450, cutoffEndHz: 420 },
    ],
  },

  // 2. Listening & Speech Commit
  {
    id: 'listen-soft-commit',
    category: 'listening',
    categoryLabel: 'Listening',
    name: 'Soft Commit Pluck',
    takeLabel: 'Take 1 · Studio',
    description: 'Gentle downward glide (520Hz to 390Hz) confirming voice capture ended.',
    whenUsed: '180ms after student stops speaking to confirm question lock',
    durationMs: 180,
    defaultParams: { semitones: 0, cutoffHz: 1800, airMix: 0.18, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 760, gainAmt: 0.025 }],
    tones: [
      { freqHz: 520, freqEndHz: 390, durationSec: 0.13, peak: 0.075, delaySec: 0.005, cutoffStartHz: 1800, cutoffEndHz: 620 },
    ],
  },
  {
    id: 'listen-shutter-tick',
    category: 'listening',
    categoryLabel: 'Listening',
    name: 'Crisp Mic Gate Tick',
    takeLabel: 'Take 2 · Dry',
    description: 'Short mechanical-soft click like releasing a studio push-to-talk key.',
    whenUsed: 'Immediate endpoint signal on keybind release (⌥ ⇧ Space)',
    durationMs: 90,
    defaultParams: { semitones: 0, cutoffHz: 2200, airMix: 0.05, tightness: 1.1, gainDb: 0 },
    clicks: [
      { delaySec: 0, pitchHz: 1320, endRatio: 0.38, durationSec: 0.028, gainAmt: 0.055 },
      { delaySec: 0.032, pitchHz: 840, endRatio: 0.45, durationSec: 0.022, gainAmt: 0.028 },
    ],
    tones: [],
  },
  {
    id: 'listen-warm-dip',
    category: 'listening',
    categoryLabel: 'Listening',
    name: 'Heard-You Warm Dip',
    takeLabel: 'Take 3 · Musical',
    description: 'Reassuring two-note E5 to B4 drop telling the student Classmate caught it.',
    whenUsed: 'Longer voice prompt hand-off before Thinking begins',
    durationMs: 280,
    defaultParams: { semitones: 0, cutoffHz: 2000, airMix: 0.25, tightness: 1.0, gainDb: 0 },
    clicks: [],
    tones: [
      { freqHz: 659.25, durationSec: 0.13, peak: 0.065, delaySec: 0, cutoffStartHz: 2000, cutoffEndHz: 850 },
      { freqHz: 493.88, durationSec: 0.2, peak: 0.065, delaySec: 0.065, cutoffStartHz: 1800, cutoffEndHz: 680 },
    ],
  },

  // 3. Thinking & Working (Loops)
  {
    id: 'think-crystalline-pendulum',
    category: 'thinking',
    categoryLabel: 'Thinking',
    name: 'Crystalline Pendulum',
    takeLabel: 'Loop 1 · Balanced',
    description: 'Calm 1.1s D5/A4 shimmering heartbeat while Classmate reads or reasons.',
    whenUsed: 'Plays subtly during Thinking state (>550ms processing)',
    isLoop: true,
    loopIntervalMs: 1100,
    durationMs: 920,
    defaultParams: { semitones: 0, cutoffHz: 1250, airMix: 0.45, tightness: 1.0, gainDb: -3 },
    clicks: [],
    tones: [
      { freqHz: 587.33, durationSec: 0.48, peak: 0.038, delaySec: 0.02, cutoffStartHz: 1250, cutoffEndHz: 460 },
      { freqHz: 440.0, durationSec: 0.56, peak: 0.034, delaySec: 0.26, cutoffStartHz: 1100, cutoffEndHz: 420 },
    ],
  },
  {
    id: 'think-pebble-ripple',
    category: 'thinking',
    categoryLabel: 'Thinking',
    name: 'Pebble Ripple Pulse',
    takeLabel: 'Loop 2 · Rhythmic',
    description: 'Soft muted rhythmic triplet—evokes scanning steps on a page.',
    whenUsed: 'Active visual / step checking loop',
    isLoop: true,
    loopIntervalMs: 960,
    durationMs: 740,
    defaultParams: { semitones: 0, cutoffHz: 1150, airMix: 0.28, tightness: 1.0, gainDb: -2 },
    clicks: [
      { delaySec: 0, pitchHz: 680, durationSec: 0.022, gainAmt: 0.02 },
      { delaySec: 0.16, pitchHz: 780, durationSec: 0.022, gainAmt: 0.022 },
      { delaySec: 0.32, pitchHz: 900, durationSec: 0.024, gainAmt: 0.024 },
    ],
    tones: [
      { freqHz: 392.0, durationSec: 0.28, peak: 0.036, delaySec: 0.16, cutoffStartHz: 1150, cutoffEndHz: 450 },
    ],
  },
  {
    id: 'think-ambient-breath',
    category: 'thinking',
    categoryLabel: 'Thinking',
    name: 'Warm Pad Breath',
    takeLabel: 'Loop 3 · Whisper',
    description: 'Smooth low-passed harmonic swell with zero sharp percussive clicks.',
    whenUsed: 'Deep reasoning pauses where clicks might distract',
    isLoop: true,
    loopIntervalMs: 1400,
    durationMs: 1150,
    defaultParams: { semitones: 0, cutoffHz: 950, airMix: 0.58, tightness: 0.85, gainDb: -3 },
    clicks: [],
    tones: [
      { freqHz: 293.66, durationSec: 0.95, peak: 0.042, delaySec: 0.05, cutoffStartHz: 850, cutoffEndHz: 340 },
      { freqHz: 440.0, durationSec: 0.9, peak: 0.032, delaySec: 0.15, cutoffStartHz: 980, cutoffEndHz: 380 },
    ],
  },

  // 4. Answering & Talking Back
  {
    id: 'answer-air-pickup',
    category: 'answering',
    categoryLabel: 'Answering',
    name: 'Warm Air Pick-Up',
    takeLabel: 'Take 1 · Pre-Speech',
    description: 'Tiny 35ms soft intake transient 60ms before Classmate starts speaking.',
    whenUsed: 'Bridges Thinking → Speaking so voice never clips abruptly',
    durationMs: 180,
    defaultParams: { semitones: 0, cutoffHz: 1900, airMix: 0.24, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 1050, durationSec: 0.02, gainAmt: 0.024 }],
    tones: [
      { freqHz: 440, freqEndHz: 493.88, durationSec: 0.14, peak: 0.06, delaySec: 0.012, cutoffStartHz: 1900, cutoffEndHz: 750 },
    ],
  },
  {
    id: 'answer-guiding-entry',
    category: 'answering',
    categoryLabel: 'Answering',
    name: 'Guiding Turn Cadence',
    takeLabel: 'Take 2 · Explaining',
    description: 'Warm, confident rising E5–B5 inflection signaling an explanation start.',
    whenUsed: 'When Classmate begins walking through a concept aloud',
    durationMs: 420,
    defaultParams: { semitones: 0, cutoffHz: 2500, airMix: 0.34, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 1120, gainAmt: 0.02 }],
    tones: [
      { freqHz: 659.25, durationSec: 0.22, peak: 0.062, delaySec: 0.008, cutoffStartHz: 2500, cutoffEndHz: 950 },
      { freqHz: 987.77, durationSec: 0.34, peak: 0.052, delaySec: 0.075, cutoffStartHz: 2800, cutoffEndHz: 1050 },
    ],
  },
  {
    id: 'answer-open-handoff',
    category: 'answering',
    categoryLabel: 'Answering',
    name: 'Open Turn Hand-Off',
    takeLabel: 'Take 3 · Your Turn',
    description: 'Gentle open D5 → A4 cadence leaving conversational space for your reply.',
    whenUsed: 'End of Classmate’s turn when passing mic back to the student',
    durationMs: 460,
    defaultParams: { semitones: 0, cutoffHz: 2100, airMix: 0.36, tightness: 1.0, gainDb: 0 },
    clicks: [],
    tones: [
      { freqHz: 587.33, durationSec: 0.24, peak: 0.068, delaySec: 0, cutoffStartHz: 2200, cutoffEndHz: 800 },
      { freqHz: 440.0, durationSec: 0.42, peak: 0.064, delaySec: 0.07, cutoffStartHz: 1800, cutoffEndHz: 620 },
    ],
  },

  // 5. Vision & Photo Drops
  {
    id: 'vision-optical-lock',
    category: 'vision',
    categoryLabel: 'Vision',
    name: 'Optical Autofocus Lock',
    takeLabel: 'Take 1 · Camera',
    description: 'Crisp dual damped mechanical snap (1650Hz then 1180Hz).',
    whenUsed: 'When camera brackets tighten onto a handwritten problem',
    durationMs: 140,
    defaultParams: { semitones: 0, cutoffHz: 2800, airMix: 0.1, tightness: 1.0, gainDb: 0 },
    clicks: [
      { delaySec: 0, pitchHz: 1650, gainAmt: 0.055 },
      { delaySec: 0.048, pitchHz: 1180, gainAmt: 0.045 },
    ],
    tones: [],
  },
  {
    id: 'vision-photo-drop',
    category: 'vision',
    categoryLabel: 'Vision',
    name: 'Page Snapshot Drop',
    takeLabel: 'Take 2 · Upload',
    description: 'Tactile grounded settle followed by a light harmonic lift.',
    whenUsed: 'When a student drags/pastes a screenshot or worksheet photo',
    durationMs: 320,
    defaultParams: { semitones: 0, cutoffHz: 2200, airMix: 0.24, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 780, gainAmt: 0.04 }],
    tones: [
      { freqHz: 392.0, durationSec: 0.14, peak: 0.068, delaySec: 0.01, cutoffStartHz: 1700, cutoffEndHz: 620 },
      { freqHz: 587.33, durationSec: 0.26, peak: 0.058, delaySec: 0.06, cutoffStartHz: 2300, cutoffEndHz: 900 },
    ],
  },
  {
    id: 'vision-inline-pinpoint',
    category: 'vision',
    categoryLabel: 'Vision',
    name: 'In-Line Pinpoint Chime',
    takeLabel: 'Take 3 · Highlight',
    description: 'Clean surgical chime as the terracotta underline traces a missed term.',
    whenUsed: 'When Classmate pinpoints the exact slip on Line 3',
    durationMs: 490,
    defaultParams: { semitones: 0, cutoffHz: 3000, airMix: 0.34, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 980, gainAmt: 0.032 }],
    tones: [
      { freqHz: 659.25, durationSec: 0.34, peak: 0.068, delaySec: 0.01, cutoffStartHz: 2800, cutoffEndHz: 1000 },
      { freqHz: 987.77, durationSec: 0.46, peak: 0.054, delaySec: 0.065, cutoffStartHz: 3200, cutoffEndHz: 1200 },
    ],
  },

  // 6. Guardrails & Solved Seals
  {
    id: 'guardrail-double-tap',
    category: 'guardrails',
    categoryLabel: 'Guardrails',
    name: 'Guardrail Nudge',
    takeLabel: 'Take 1 · Boundary',
    description: 'Gentle double-tap cadence (G4 to F4) when pausing before an answer.',
    whenUsed: 'When student asks for the final answer too early',
    durationMs: 360,
    defaultParams: { semitones: 0, cutoffHz: 1450, airMix: 0.22, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 540, gainAmt: 0.038 }],
    tones: [
      { freqHz: 392.0, durationSec: 0.16, peak: 0.058, delaySec: 0.01, cutoffStartHz: 1350, cutoffEndHz: 460 },
      { freqHz: 349.23, durationSec: 0.24, peak: 0.056, delaySec: 0.095, cutoffStartHz: 1250, cutoffEndHz: 420 },
    ],
  },
  {
    id: 'guardrail-unlock-ascent',
    category: 'guardrails',
    categoryLabel: 'Guardrails',
    name: 'Student Unlock Ascent',
    takeLabel: 'Take 2 · Realization',
    description: 'Satisfying open A4–D5–A5 climb when the student cracks a paused hint.',
    whenUsed: 'When student answers the guardrail question correctly',
    durationMs: 680,
    defaultParams: { semitones: 0, cutoffHz: 2700, airMix: 0.36, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 1120, gainAmt: 0.036 }],
    tones: [
      { freqHz: 440.0, durationSec: 0.28, peak: 0.062, delaySec: 0.01, cutoffStartHz: 2400, cutoffEndHz: 900 },
      { freqHz: 587.33, durationSec: 0.34, peak: 0.068, delaySec: 0.06, cutoffStartHz: 2600, cutoffEndHz: 950 },
      { freqHz: 880.0, durationSec: 0.58, peak: 0.058, delaySec: 0.12, cutoffStartHz: 3100, cutoffEndHz: 1100 },
    ],
  },
  {
    id: 'guardrail-dmaj9-seal',
    category: 'guardrails',
    categoryLabel: 'Guardrails',
    name: 'Solved-by-You Dmaj9 Seal',
    takeLabel: 'Take 3 · Celebration',
    description: 'Grounded D4–A4–F#5–E6 harmonic seal blooming with the 5-stroke logo.',
    whenUsed: 'When student completes and verifies their own final step',
    durationMs: 1180,
    defaultParams: { semitones: 0, cutoffHz: 2800, airMix: 0.44, tightness: 1.0, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 1240, gainAmt: 0.032 }],
    tones: [
      { freqHz: 293.66, durationSec: 0.85, peak: 0.056, delaySec: 0, cutoffStartHz: 1900, cutoffEndHz: 620 },
      { freqHz: 440.0, durationSec: 0.92, peak: 0.06, delaySec: 0.04, cutoffStartHz: 2400, cutoffEndHz: 780 },
      { freqHz: 739.99, durationSec: 1.05, peak: 0.05, delaySec: 0.085, cutoffStartHz: 2800, cutoffEndHz: 920 },
      { freqHz: 1318.51, durationSec: 1.12, peak: 0.034, delaySec: 0.13, cutoffStartHz: 3200, cutoffEndHz: 1050 },
    ],
  },

  // 7. Edge States (Barge-In, Retry, Dismiss)
  {
    id: 'edge-barge-in',
    category: 'edge',
    categoryLabel: 'Edge States',
    name: 'Barge-In Soft Duck',
    takeLabel: 'Take 1 · Interrupt',
    description: 'Crisp gentle mute-dip when the student cuts in while Classmate speaks.',
    whenUsed: 'Pressing ⌥ ⇧ Space or speaking mid-explanation',
    durationMs: 140,
    defaultParams: { semitones: 0, cutoffHz: 1500, airMix: 0.08, tightness: 1.1, gainDb: 0 },
    clicks: [{ delaySec: 0, pitchHz: 720, endRatio: 0.35, durationSec: 0.025, gainAmt: 0.032 }],
    tones: [
      { freqHz: 493.88, freqEndHz: 369.99, durationSec: 0.1, peak: 0.052, delaySec: 0.004, cutoffStartHz: 1400, cutoffEndHz: 500 },
    ],
  },
  {
    id: 'edge-polite-retry',
    category: 'edge',
    categoryLabel: 'Edge States',
    name: 'Polite Mic Retry',
    takeLabel: 'Take 2 · Retry',
    description: 'Muted low double tone (280Hz to 240Hz)—signals “didn’t catch that” gently.',
    whenUsed: 'When audio is too quiet or mic capture fails',
    durationMs: 280,
    defaultParams: { semitones: 0, cutoffHz: 980, airMix: 0.14, tightness: 1.0, gainDb: 0 },
    clicks: [],
    tones: [
      { freqHz: 280, durationSec: 0.11, peak: 0.072, delaySec: 0, cutoffStartHz: 980, cutoffEndHz: 380 },
      { freqHz: 240, durationSec: 0.15, peak: 0.068, delaySec: 0.105, cutoffStartHz: 900, cutoffEndHz: 340 },
    ],
  },
  {
    id: 'edge-quiet-dismiss',
    category: 'edge',
    categoryLabel: 'Edge States',
    name: 'Quiet Dismiss Close',
    takeLabel: 'Take 3 · Close',
    description: 'Soft descending air resolve returning the floating bar back to rest.',
    whenUsed: 'Closing the Classmate overlay back to the quiet edge bar',
    durationMs: 260,
    defaultParams: { semitones: 0, cutoffHz: 1650, airMix: 0.2, tightness: 1.0, gainDb: -1 },
    clicks: [{ delaySec: 0.08, pitchHz: 620, durationSec: 0.02, gainAmt: 0.02 }],
    tones: [
      { freqHz: 523.25, freqEndHz: 329.63, durationSec: 0.2, peak: 0.056, delaySec: 0, cutoffStartHz: 1650, cutoffEndHz: 480 },
    ],
  },
];

function schedulePresetOnGraph(
  ctx: BaseAudioContext,
  masterDest: AudioNode,
  reverbDest: AudioNode,
  preset: SoundPreset,
  params: TinkerParams,
  startOffsetSec = 0
) {
  const pitchMult = Math.pow(2, params.semitones / 12);
  const timeMult = 1 / Math.max(0.4, params.tightness);
  const gainScale = Math.pow(10, params.gainDb / 20);
  const cutoffCap = params.cutoffHz;
  const now = ctx.currentTime + startOffsetSec;

  for (const click of preset.clicks) {
    const start = now + click.delaySec * timeMult;
    const dur = (click.durationSec ?? 0.028) * timeMult;
    const pitch = click.pitchHz * pitchMult;
    const endPitch = pitch * (click.endRatio ?? 0.42);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.min(18000, pitch), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(60, endPitch), start + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(click.gainAmt * gainScale, start + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.004);

    osc.connect(env);
    env.connect(masterDest);
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }

  for (const tone of preset.tones) {
    const start = now + tone.delaySec * timeMult;
    const dur = Math.max(0.05, tone.durationSec * timeMult);
    const freqStart = tone.freqHz * pitchMult;
    const freqEnd = (tone.freqEndHz ?? tone.freqHz) * pitchMult;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = tone.wave1 ?? 'sine';
    osc2.type = tone.wave2 ?? 'triangle';

    osc1.frequency.setValueAtTime(freqStart, start);
    osc2.frequency.setValueAtTime(freqStart * (tone.detuneRatio ?? 1.002), start);
    if (tone.freqEndHz !== undefined) {
      osc1.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + dur);
      osc2.frequency.exponentialRampToValueAtTime(
        Math.max(40, freqEnd * (tone.detuneRatio ?? 1.002)),
        start + dur
      );
    }

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.22;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const cStart = Math.min(cutoffCap, tone.cutoffStartHz ?? cutoffCap);
    const cEnd = Math.min(cStart, tone.cutoffEndHz ?? Math.max(240, cStart * 0.36));
    filter.frequency.setValueAtTime(Math.max(180, cStart), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(160, cEnd), start + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(tone.peak * gainScale, start + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);

    env.connect(masterDest);
    env.connect(reverbDest);

    osc1.start(start);
    osc2.start(start);
    osc1.stop(start + dur + 0.04);
    osc2.stop(start + dur + 0.04);
  }
}

function buildSpatialDelay(
  ctx: BaseAudioContext,
  masterDest: AudioNode,
  airMix: number
): GainNode {
  const reverbIn = ctx.createGain();
  reverbIn.gain.value = Math.max(0, Math.min(0.85, airMix));

  const delayL = ctx.createDelay(0.5);
  delayL.delayTime.value = 0.085;
  const delayR = ctx.createDelay(0.5);
  delayR.delayTime.value = 0.135;

  const damp = ctx.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 1850;

  const feedback = ctx.createGain();
  feedback.gain.value = 0.26;

  reverbIn.connect(delayL);
  reverbIn.connect(delayR);
  delayL.connect(damp);
  delayR.connect(damp);
  damp.connect(feedback);
  feedback.connect(delayL);
  damp.connect(masterDest);

  return reverbIn;
}

class DifferentSoundsEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbIn: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private loopTimerId: number | null = null;
  private seqTimers: number[] = [];

  private ensureGraph(airMix = 0.3): {
    ctx: AudioContext;
    master: GainNode;
    reverb: GainNode;
    analyser: AnalyserNode;
  } | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = 0.9;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;

      master.connect(analyser);
      analyser.connect(ctx.destination);

      const reverb = buildSpatialDelay(ctx, master, airMix);

      this.ctx = ctx;
      this.masterGain = master;
      this.reverbIn = reverb;
      this.analyser = analyser;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (this.reverbIn) {
      this.reverbIn.gain.setTargetAtTime(
        Math.max(0, Math.min(0.85, airMix)),
        this.ctx.currentTime,
        0.02
      );
    }

    return {
      ctx: this.ctx,
      master: this.masterGain!,
      reverb: this.reverbIn!,
      analyser: this.analyser!,
    };
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public playPreset(preset: SoundPreset, params: TinkerParams) {
    const graph = this.ensureGraph(params.airMix);
    if (!graph) return;
    schedulePresetOnGraph(
      graph.ctx,
      graph.master,
      graph.reverb,
      preset,
      params,
      0
    );
  }

  public stopLoop() {
    if (this.loopTimerId !== null) {
      window.clearInterval(this.loopTimerId);
      this.loopTimerId = null;
    }
  }

  public stopSequence() {
    this.seqTimers.forEach((id) => window.clearTimeout(id));
    this.seqTimers = [];
  }

  public stopAll() {
    this.stopLoop();
    this.stopSequence();
  }

  public startLoop(
    preset: SoundPreset,
    getParams: () => TinkerParams,
    onBeat?: () => void
  ) {
    this.stopLoop();
    const initial = getParams();
    this.playPreset(preset, initial);
    onBeat?.();

    const intervalMs = Math.max(
      450,
      Math.round((preset.loopIntervalMs ?? 1100) / initial.tightness)
    );
    this.loopTimerId = window.setInterval(() => {
      this.playPreset(preset, getParams());
      onBeat?.();
    }, intervalMs);
  }

  public scheduleTimeout(fn: () => void, ms: number) {
    const id = window.setTimeout(fn, ms);
    this.seqTimers.push(id);
    return id;
  }
}

export const differentSoundsEngine = new DifferentSoundsEngine();

/**
 * Renders any tuned SoundPreset offline into a studio-grade 48kHz stereo RIFF .wav Blob
 */
export async function exportPresetToWav(
  preset: SoundPreset,
  params: TinkerParams
): Promise<Blob> {
  const sampleRate = 48000;
  const tailSec = 0.65 + params.airMix * 0.85;
  const totalSec = Math.max(0.6, (preset.durationMs / 1000) / params.tightness + tailSec);
  const length = Math.ceil(sampleRate * totalSec);

  const offline = new OfflineAudioContext(2, length, sampleRate);
  const master = offline.createGain();
  master.gain.value = 0.92;
  master.connect(offline.destination);

  const reverb = buildSpatialDelay(offline, master, params.airMix);
  schedulePresetOnGraph(offline, master, reverb, preset, params, 0.02);

  const rendered = await offline.startRendering();
  return audioBufferToWavBlob(rendered);
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;

  const samples = buffer.length;
  const blockAlign = (numChannels * bitDepth) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples * blockAlign;
  const arrayBuf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuf);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < samples; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(
        offset,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true
      );
      offset += 2;
    }
  }

  return new Blob([arrayBuf], { type: 'audio/wav' });
}

export function buildPresetSpecSnippet(
  preset: SoundPreset,
  params: TinkerParams
): string {
  const pitchMult = Number(Math.pow(2, params.semitones / 12).toFixed(4));
  const timeMult = Number((1 / Math.max(0.4, params.tightness)).toFixed(3));
  const spec = {
    id: preset.id,
    name: preset.name,
    category: preset.categoryLabel,
    whenUsed: preset.whenUsed,
    isLoop: Boolean(preset.isLoop),
    loopIntervalMs: preset.isLoop
      ? Math.round((preset.loopIntervalMs ?? 1100) * timeMult)
      : undefined,
    tinkerSettings: {
      semitones: params.semitones,
      pitchMultiplier: pitchMult,
      cutoffCeilingHz: params.cutoffHz,
      studioAirMix: Number(params.airMix.toFixed(2)),
      tightness: params.tightness,
      gainDb: params.gainDb,
    },
    clicks: preset.clicks.map((c) => ({
      delayMs: Math.round(c.delaySec * timeMult * 1000),
      pitchHz: Math.round(c.pitchHz * pitchMult),
      durationMs: Math.round((c.durationSec ?? 0.028) * timeMult * 1000),
      gain: c.gainAmt,
    })),
    tones: preset.tones.map((t) => ({
      delayMs: Math.round(t.delaySec * timeMult * 1000),
      freqStartHz: Number((t.freqHz * pitchMult).toFixed(2)),
      freqEndHz: t.freqEndHz
        ? Number((t.freqEndHz * pitchMult).toFixed(2))
        : undefined,
      durationMs: Math.round(t.durationSec * timeMult * 1000),
      cutoffStartHz: Math.min(params.cutoffHz, t.cutoffStartHz ?? params.cutoffHz),
      peak: t.peak,
    })),
  };

  return JSON.stringify(spec, null, 2);
}
