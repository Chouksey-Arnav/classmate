// Ported verbatim from Chouksey-Arnav/Classmate-Animations@26a3425 src/animation/soundscape.ts. Edit there first, then re-copy.
import { AnimationCut } from './logoGeometry';

class StudioSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbInput: GainNode | null = null;
  private enabled = true;
  private firedCues = new Set<string>();
  private unlockBound = false;

  constructor() {
    if (typeof window !== 'undefined' && !this.unlockBound) {
      this.unlockBound = true;
      const unlock = () => {
        if (this.enabled) {
          this.ensureGraph();
        }
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean) {
    this.enabled = next;
    if (next) {
      this.ensureGraph();
    }
  }

  public resetCues() {
    this.firedCues.clear();
  }

  private ensureGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Subtle warm spatial delay network for studio-grade air/tail
      const reverbIn = ctx.createGain();
      reverbIn.gain.value = 0.28;
      const delayL = ctx.createDelay(0.5);
      delayL.delayTime.value = 0.085;
      const delayR = ctx.createDelay(0.5);
      delayR.delayTime.value = 0.135;

      const dampFilter = ctx.createBiquadFilter();
      dampFilter.type = 'lowpass';
      dampFilter.frequency.value = 1850;

      const feedback = ctx.createGain();
      feedback.gain.value = 0.26;

      reverbIn.connect(delayL);
      reverbIn.connect(delayR);
      delayL.connect(dampFilter);
      delayR.connect(dampFilter);
      dampFilter.connect(feedback);
      feedback.connect(delayL);
      dampFilter.connect(master);

      this.reverbInput = reverbIn;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playWarmVoice(
    freq: number,
    durationSec: number,
    peak = 0.06,
    delaySec = 0,
    cutoffStart = 2400,
    cutoffEnd = 750
  ) {
    if (!this.enabled) return;
    const ctx = this.ensureGraph();
    if (!ctx || !this.masterGain || !this.reverbInput) return;

    const start = ctx.currentTime + delaySec;

    // Dual slightly detuned oscillators for lush organic warmth
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, start);
    osc2.frequency.setValueAtTime(freq * 1.002, start);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.22;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffStart, start);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(180, cutoffEnd),
      start + durationSec
    );

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);

    env.connect(this.masterGain);
    env.connect(this.reverbInput);

    osc1.start(start);
    osc2.start(start);
    osc1.stop(start + durationSec + 0.03);
    osc2.stop(start + durationSec + 0.03);
  }

  private playTactileClick(delaySec = 0, pitchHz = 1100, gainAmt = 0.03) {
    if (!this.enabled) return;
    const ctx = this.ensureGraph();
    if (!ctx || !this.masterGain) return;

    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitchHz, start);
    osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.42, start + 0.025);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gainAmt, start + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, start + 0.03);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(start);
    osc.stop(start + 0.035);
  }

  /**
   * Sleek, immediate "Hey, Classmate" listening chime:
   * crisp soft tactile pop + warm ascending fifth (A4 -> E5)
   */
  public playMicroWake() {
    if (!this.enabled) return;
    this.playTactileClick(0, 1280, 0.026);
    this.playWarmVoice(440.0, 0.26, 0.048, 0.01, 2600, 900); // A4
    this.playWarmVoice(659.25, 0.42, 0.044, 0.075, 3000, 1100); // E5
  }

  /**
   * Gentle resolving tone when listening finishes & guidance appears
   */
  public playGuideResolve() {
    if (!this.enabled) return;
    this.playWarmVoice(587.33, 0.24, 0.036, 0, 2200, 800); // D5
    this.playWarmVoice(440.0, 0.42, 0.034, 0.065, 1800, 620); // A4
  }

  /**
   * Crisp damped mechanical autofocus snap for Camera Optical Lock
   */
  public playCameraLock() {
    if (!this.enabled) return;
    this.playTactileClick(0, 1650, 0.028);
    this.playTactileClick(0.045, 1180, 0.022);
  }

  /**
   * Subtle surgical pinpoint chime when the slipped term is underlined
   */
  public playPinpointConfirm() {
    if (!this.enabled) return;
    this.playTactileClick(0, 980, 0.018);
    this.playWarmVoice(659.25, 0.34, 0.04, 0.01, 2800, 1000); // E5
    this.playWarmVoice(987.77, 0.48, 0.03, 0.065, 3200, 1200); // B5
  }

  /**
   * Calm suspended two-note cadence when Classmate catches the answer boundary
   */
  public playGuardrailPause() {
    if (!this.enabled) return;
    this.playTactileClick(0, 760, 0.02);
    this.playWarmVoice(523.25, 0.32, 0.038, 0.01, 2000, 680); // C5
    this.playWarmVoice(440.0, 0.56, 0.034, 0.09, 1750, 520); // A4 (open suspended hold)
  }

  /**
   * Gentle double-tap acoustic nudge if student asks to skip straight to the final answer
   */
  public playGuardrailDeflect() {
    if (!this.enabled) return;
    this.playTactileClick(0, 540, 0.022);
    this.playWarmVoice(392.0, 0.16, 0.028, 0.01, 1300, 460); // G4
    this.playWarmVoice(349.23, 0.24, 0.026, 0.09, 1200, 420); // F4
  }

  /**
   * Satisfying ascending resolution when the student unlocks the guardrail step themselves
   */
  public playGuardrailUnlock() {
    if (!this.enabled) return;
    this.playTactileClick(0, 1120, 0.022);
    this.playWarmVoice(440.0, 0.28, 0.036, 0.01, 2400, 900); // A4
    this.playWarmVoice(587.33, 0.34, 0.038, 0.06, 2600, 950); // D5
    this.playWarmVoice(880.0, 0.62, 0.032, 0.12, 3100, 1100); // A5
  }

  /**
   * Tactile graphite/key snap as the student's own answer seats into the paused blank
   */
  public playInputSnap() {
    if (!this.enabled) return;
    this.playTactileClick(0, 880, 0.024);
    this.playWarmVoice(293.66, 0.22, 0.032, 0.008, 1600, 560); // D4 grounded thump
  }

  /**
   * Calm Dmaj9 harmonic seal when the 5-stroke Classmate mark draws & locks the finished step
   */
  public playStepSettle() {
    if (!this.enabled) return;
    this.playTactileClick(0, 1240, 0.018);
    this.playWarmVoice(293.66, 0.85, 0.03, 0.0, 1900, 620); // D4
    this.playWarmVoice(440.0, 0.92, 0.032, 0.04, 2400, 780); // A4
    this.playWarmVoice(739.99, 1.05, 0.026, 0.085, 2800, 920); // F#5
    this.playWarmVoice(1318.51, 1.15, 0.016, 0.13, 3200, 1050); // E6 shimmer
  }

  public tick(timeMs: number, isPlaying: boolean, cut: AnimationCut = 'story') {
    if (!this.enabled || !isPlaying) return;

    if (cut === 'signature') {
      // Soft atmospheric breath as the dot blooms
      if (timeMs >= 40 && timeMs < 320 && !this.firedCues.has('sig-breath')) {
        this.firedCues.add('sig-breath');
        this.playWarmVoice(293.66, 0.65, 0.035, 0, 900, 1600); // D4
        this.playWarmVoice(440.0, 0.72, 0.028, 0.05, 1100, 1800); // A4
      }
      // Crisp crystalline major-9th lock as the Classmate mark snaps home
      if (timeMs >= 1320 && timeMs < 1640 && !this.firedCues.has('sig-lock')) {
        this.firedCues.add('sig-lock');
        this.playTactileClick(0, 1080, 0.022);
        this.playWarmVoice(587.33, 1.05, 0.042, 0.01, 2800, 850); // D5
        this.playWarmVoice(739.99, 1.1, 0.028, 0.04, 2600, 850); // F#5
        this.playWarmVoice(880.0, 1.2, 0.026, 0.07, 2900, 900); // A5
        this.playWarmVoice(1318.51, 1.25, 0.016, 0.11, 3200, 1000); // E6
      }
      return;
    }

    // Act I: Optical dissolve into "Hey, Classmate" capsule (760ms) + keycap press (2350ms)
    if (timeMs >= 760 && timeMs < 1080 && !this.firedCues.has('story-wake')) {
      this.firedCues.add('story-wake');
      this.playMicroWake();
    }
    if (timeMs >= 2350 && timeMs < 2680 && !this.firedCues.has('story-keybind-tap')) {
      this.firedCues.add('story-keybind-tap');
      this.playTactileClick(0, 1180, 0.026);
      this.playWarmVoice(587.33, 0.28, 0.028, 0.01, 2200, 750);
    }

    // Act II: Photo snapshot snaps in & merges with voice (6180ms)
    if (timeMs >= 6180 && timeMs < 6500 && !this.firedCues.has('story-voice-photos')) {
      this.firedCues.add('story-voice-photos');
      this.playPinpointConfirm();
    }

    // Act III: Step 2 Guardrail Pause (10550ms) + Step 3 "Solved by you" seal (12250ms)
    if (timeMs >= 10550 && timeMs < 10880 && !this.firedCues.has('story-guardrail-pause')) {
      this.firedCues.add('story-guardrail-pause');
      this.playGuardrailPause();
    }
    if (timeMs >= 12250 && timeMs < 12580 && !this.firedCues.has('story-step-settle')) {
      this.firedCues.add('story-step-settle');
      this.playStepSettle();
    }

    // Act IV: Authoritative final lockup pulse (14860ms) + gentle closing keycap tap (16250ms)
    if (timeMs >= 14860 && timeMs < 15220 && !this.firedCues.has('story-resolve')) {
      this.firedCues.add('story-resolve');
      this.playTactileClick(0, 1080, 0.022);
      this.playWarmVoice(392.0, 1.45, 0.034, 0, 2200, 750);
      this.playWarmVoice(493.88, 1.45, 0.028, 0.03, 2400, 800);
      this.playWarmVoice(587.33, 1.45, 0.028, 0.06, 2600, 850);
      this.playWarmVoice(880.0, 1.55, 0.02, 0.1, 3000, 900);
    }
    if (timeMs >= 16250 && timeMs < 16560 && !this.firedCues.has('story-final-tap')) {
      this.firedCues.add('story-final-tap');
      this.playTactileClick(0, 1140, 0.02);
    }
  }
}

export const soundscape = new StudioSoundscape();
