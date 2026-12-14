// Ported verbatim from Chouksey-Arnav/Classmate-Animations@af77c37 src/animation/soundscape.ts. Edit there first, then re-copy.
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
      // 1. Orange wake arc enters
      if (timeMs >= 30 && timeMs < 280 && !this.firedCues.has('sig-step-1')) {
        this.firedCues.add('sig-step-1');
        this.playMatteTone(293.66, 0.42, 0.026, 0, 920); // D4
      }
      // 2. Bottom black line enters
      if (timeMs >= 380 && timeMs < 620 && !this.firedCues.has('sig-step-2')) {
        this.firedCues.add('sig-step-2');
        this.playTactileClick(0, 780, 0.012);
        this.playMatteTone(220.0, 0.32, 0.022, 0.008, 860); // A3
      }
      // 3. Lower-left black line above bottom enters
      if (timeMs >= 760 && timeMs < 1000 && !this.firedCues.has('sig-step-3')) {
        this.firedCues.add('sig-step-3');
        this.playTactileClick(0, 880, 0.013);
        this.playMatteTone(246.94, 0.32, 0.022, 0.008, 920); // B3
      }
      // 4. Top-right black line enters
      if (timeMs >= 1100 && timeMs < 1340 && !this.firedCues.has('sig-step-4')) {
        this.firedCues.add('sig-step-4');
        this.playTactileClick(0, 980, 0.014);
        this.playMatteTone(293.66, 0.34, 0.024, 0.008, 980); // D4
      }
      // 5. Terracotta dot lands with radiating impact & harmonic seal
      if (timeMs >= 1520 && timeMs < 1860 && !this.firedCues.has('sig-lock')) {
        this.firedCues.add('sig-lock');
        this.playTactileClick(0, 1140, 0.024);
        this.playMatteTone(146.83, 1.05, 0.044, 0, 840); // D3 anchor
        this.playWarmVoice(440.0, 1.05, 0.032, 0.015, 2200, 740); // A4
        this.playWarmVoice(587.33, 1.15, 0.034, 0.035, 2500, 820); // D5
        this.playWarmVoice(739.99, 1.2, 0.024, 0.065, 2600, 860); // F#5
        this.playWarmVoice(1318.51, 1.25, 0.014, 0.1, 2900, 950); // E6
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

  /**
   * Direct, matte studio tone: warm low-mid fundamental with steep damping
   * and zero bright high-octave sparkle.
   */
  private playMatteTone(
    freq: number,
    durationSec: number,
    peak = 0.05,
    delaySec = 0,
    cutoffHz = 1050
  ) {
    if (!this.enabled) return;
    const ctx = this.ensureGraph();
    if (!ctx || !this.masterGain || !this.reverbInput) return;

    const start = ctx.currentTime + delaySec;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq * 0.5, start);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.14;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, start);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(180, cutoffHz * 0.38),
      start + durationSec
    );

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + 0.009);
    env.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);

    env.connect(this.masterGain);
    env.connect(this.reverbInput);

    osc.start(start);
    sub.start(start);
    osc.stop(start + durationSec + 0.03);
    sub.stop(start + durationSec + 0.03);
  }

  /**
   * Composed, serious executive studio chord (grounded Dsus2: D3 · A3 · E4)
   */
  public playChromaticPop() {
    if (!this.enabled) return;
    this.playTactileClick(0, 740, 0.02);
    this.playMatteTone(146.83, 0.72, 0.052, 0.0, 780); // D3
    this.playMatteTone(220.0, 0.76, 0.044, 0.04, 920); // A3
    this.playMatteTone(329.63, 0.82, 0.03, 0.08, 1080); // E4
  }

  /**
   * Direct Wispr Flow wake cue: dry micro-snap + low-mid precision fifth (A3 -> E4)
   */
  public playVoicePillPop() {
    if (!this.enabled) return;
    this.playTactileClick(0, 920, 0.022);
    this.playMatteTone(220.0, 0.2, 0.044, 0.008, 960); // A3
    this.playMatteTone(329.63, 0.28, 0.036, 0.055, 1120); // E4
  }

  /**
   * Crisp downward settle when dictation completes (E4 -> A3)
   */
  public playVoicePillTuck() {
    if (!this.enabled) return;
    this.playTactileClick(0, 680, 0.016);
    this.playMatteTone(329.63, 0.16, 0.028, 0.0, 900); // E4
    this.playMatteTone(220.0, 0.26, 0.03, 0.045, 760); // A3
  }

  /**
   * Measured, serious initialization cadence (steady low-mid telemetry lock)
   */
  public playFlowDownloadSweep() {
    if (!this.enabled) return;
    const steps = [220.0, 246.94, 293.66]; // A3 -> B3 -> D4
    steps.forEach((freq, idx) => {
      this.playTactileClick(idx * 0.16, 820 + idx * 70, 0.014);
      this.playMatteTone(freq, 0.24, 0.028, idx * 0.16 + 0.008, 940);
    });
  }

  /**
   * Dry, understated mechanical keystroke (low matte thock, zero tinny click)
   */
  public playTypingKeyClick(stepIdx = 0) {
    if (!this.enabled) return;
    const ctx = this.ensureGraph();
    if (!ctx || !this.masterGain) return;

    const pitchScale = [1.0, 1.05, 0.96, 1.08, 1.01, 0.98][stepIdx % 6];
    const start = ctx.currentTime;

    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(190 * pitchScale, start);
    body.frequency.exponentialRampToValueAtTime(72 * pitchScale, start + 0.022);

    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.0001, start);
    bodyEnv.gain.linearRampToValueAtTime(0.026, start + 0.002);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, start + 0.024);

    body.connect(bodyEnv);
    bodyEnv.connect(this.masterGain);
    body.start(start);
    body.stop(start + 0.028);

    const tap = ctx.createOscillator();
    tap.type = 'triangle';
    tap.frequency.setValueAtTime(980 * pitchScale, start);
    tap.frequency.exponentialRampToValueAtTime(420 * pitchScale, start + 0.012);

    const tapEnv = ctx.createGain();
    tapEnv.gain.setValueAtTime(0.0001, start);
    tapEnv.gain.linearRampToValueAtTime(0.012, start + 0.0015);
    tapEnv.gain.exponentialRampToValueAtTime(0.0001, start + 0.013);

    tap.connect(tapEnv);
    tapEnv.connect(this.masterGain);
    tap.start(start);
    tap.stop(start + 0.016);
  }

  /**
   * Direct, crisp two-step mechanical lock (D4 -> A4, damped)
   */
  public playConfirmClick() {
    if (!this.enabled) return;
    this.playTactileClick(0, 960, 0.024);
    this.playMatteTone(293.66, 0.22, 0.04, 0.006, 980); // D4
    this.playMatteTone(440.0, 0.28, 0.032, 0.055, 1100); // A4
  }

  /**
   * Grounded studio seal when Parakeet architecture settles (D3 · A3 · D4)
   */
  public playParakeetLock() {
    if (!this.enabled) return;
    this.playTactileClick(0, 840, 0.02);
    this.playMatteTone(146.83, 0.62, 0.048, 0.0, 820); // D3
    this.playMatteTone(220.0, 0.68, 0.042, 0.04, 960); // A3
    this.playMatteTone(293.66, 0.76, 0.034, 0.08, 1080); // D4
  }

  /**
   * Deterministic audio cue sync for the 24.0s Classmate Voice product intro video
   */
  public tickVoiceVideo(timeMs: number, isPlaying: boolean) {
    if (!this.enabled || !isPlaying) return;

    // Act I: Voice pill wake (180ms) -> Classmate mark & title lock (860ms)
    if (timeMs >= 180 && timeMs < 500 && !this.firedCues.has('voice-act1-pop')) {
      this.firedCues.add('voice-act1-pop');
      this.playVoicePillPop();
    }
    if (timeMs >= 860 && timeMs < 1180 && !this.firedCues.has('voice-act1-wave')) {
      this.firedCues.add('voice-act1-wave');
      this.playChromaticPop();
    }

    // Act II: Voice pill pops out (5340ms) -> unhurried rhythmic typing -> pill tucks (11340ms)
    if (timeMs >= 5340 && timeMs < 5660 && !this.firedCues.has('voice-act2-wake')) {
      this.firedCues.add('voice-act2-wake');
      this.playVoicePillPop();
    }
    for (let i = 0; i < 19; i++) {
      const tickAt = 5720 + i * 220;
      const cueKey = `voice-type-${i}`;
      if (timeMs >= tickAt && timeMs < tickAt + 240 && !this.firedCues.has(cueKey)) {
        this.firedCues.add(cueKey);
        this.playTypingKeyClick(i);
      }
    }
    if (timeMs >= 11340 && timeMs < 11660 && !this.firedCues.has('voice-act2-tuck')) {
      this.firedCues.add('voice-act2-tuck');
      this.playVoicePillTuck();
    }

    // Act III: Parakeet runtime cadence (12680ms) -> Parakeet V2 & V3 reveal (14580ms)
    if (timeMs >= 12680 && timeMs < 13000 && !this.firedCues.has('voice-dl-start')) {
      this.firedCues.add('voice-dl-start');
      this.playFlowDownloadSweep();
    }
    if (timeMs >= 14580 && timeMs < 14920 && !this.firedCues.has('voice-models-reveal')) {
      this.firedCues.add('voice-models-reveal');
      this.playParakeetLock();
    }

    // Act IV: Serious closing lockup chord
    if (timeMs >= 19840 && timeMs < 20180 && !this.firedCues.has('voice-finale')) {
      this.firedCues.add('voice-finale');
      this.playChromaticPop();
    }
  }
}

export const soundscape = new StudioSoundscape();
