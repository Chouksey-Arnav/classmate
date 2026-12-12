// Classmate's sounds: the 21 presets from the Classmate-Animations sound library, played by its own synth engine
// (brand/animation/differentSoundsEngine.ts, copied verbatim). Nothing here changes how a preset sounds; this file
// only decides which preset plays for which moment, at what volume.
import { DEFAULT_TINKER, SOUND_PRESETS, differentSoundsEngine, type SoundCategoryId, type SoundPreset, type TinkerParams } from '../brand/animation/differentSoundsEngine.ts';
import type { Cue, Settings } from '../../shared/types.ts';

/** Categories where the student picks which preset plays (Settings → Sounds). */
export const PICKABLE: { category: SoundCategoryId; label: string; role: string; fallback: string }[] = [
  { category: 'waking', label: 'Waking', role: 'When you say “Hey Classmate” or a reminder fires', fallback: 'wake-studio-fifth' },
  { category: 'listening', label: 'Listening', role: 'When Classmate has your question', fallback: 'listen-soft-commit' },
  { category: 'thinking', label: 'Thinking', role: 'Soft loop while Classmate works', fallback: 'think-crystalline-pendulum' },
  { category: 'answering', label: 'Answering', role: 'When the answer starts', fallback: 'answer-air-pickup' },
];

/** Fixed roles: these moments always use the library's sound written for them. */
const FIXED: Partial<Record<Cue, string>> = {
  'listen-heard': 'listen-warm-dip',
  'answer-handoff': 'answer-open-handoff',
  'vision-lock': 'vision-optical-lock',
  'vision-drop': 'vision-photo-drop',
  'vision-pinpoint': 'vision-inline-pinpoint',
  guardrail: 'guardrail-double-tap',
  unlock: 'guardrail-unlock-ascent',
  seal: 'guardrail-dmaj9-seal',
  'barge-in': 'edge-barge-in',
  retry: 'edge-polite-retry',
  dismiss: 'edge-quiet-dismiss',
};
const PICKED: Partial<Record<Cue, SoundCategoryId>> = { wake: 'waking', 'listen-commit': 'listening', 'think-start': 'thinking', 'answer-start': 'answering' };

export const presetById = (id: string) => SOUND_PRESETS.find((p) => p.id === id);
export const presetsIn = (c: SoundCategoryId) => SOUND_PRESETS.filter((p) => p.category === c);

export function presetFor(cue: Cue, settings: Pick<Settings, 'soundPicks'>): SoundPreset | undefined {
  const fixed = FIXED[cue];
  if (fixed) return presetById(fixed);
  const cat = PICKED[cue];
  if (!cat) return undefined;
  const pick = settings.soundPicks[cat];
  const chosen = pick ? presetById(pick) : undefined;
  return chosen && chosen.category === cat ? chosen : presetById(PICKABLE.find((p) => p.category === cat)!.fallback);
}

/** 0..1 volume → the engine's gain in dB (−12…+3). 1 = the preset's designed level. */
export function paramsFor(preset: SoundPreset, volume: number): TinkerParams {
  const v = Math.max(0.05, Math.min(1.4, volume));
  const gainDb = Math.max(-12, Math.min(3, 20 * Math.log10(v)));
  return { ...DEFAULT_TINKER, ...preset.defaultParams, gainDb: (preset.defaultParams?.gainDb ?? 0) + gainDb };
}

let thinking = false;
export function playCue(cue: Cue, settings: Pick<Settings, 'sounds' | 'soundVolume' | 'soundPicks'>) {
  if (cue === 'think-stop') return stopThinking();
  if (!settings.sounds || settings.soundVolume <= 0) return;
  const preset = presetFor(cue, settings);
  if (!preset) return;
  const params = paramsFor(preset, settings.soundVolume);
  if (preset.isLoop) {
    thinking = true;
    differentSoundsEngine.startLoop(preset, () => params);
    return;
  }
  if (cue !== 'think-start' && thinking && (cue === 'answer-start' || cue === 'answer-handoff' || cue === 'seal' || cue === 'retry' || cue === 'barge-in')) stopThinking();
  differentSoundsEngine.playPreset(preset, params);
}

export function stopThinking() {
  thinking = false;
  differentSoundsEngine.stopLoop();
}

export function preview(preset: SoundPreset, volume: number) {
  stopThinking();
  differentSoundsEngine.playPreset(preset, paramsFor(preset, volume || 0.8));
  if (preset.isLoop) window.setTimeout(() => differentSoundsEngine.playPreset(preset, paramsFor(preset, volume || 0.8)), preset.loopIntervalMs ?? 1100);
}

/** Live level of whatever Classmate is playing (for the ribbon). */
export const soundAnalyser = () => differentSoundsEngine.getAnalyser();
