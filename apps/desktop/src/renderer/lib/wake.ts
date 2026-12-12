// "Hey Classmate": on-device wake word and voice commands with Vosk (speech recognition compiled to WebAssembly).
// The model (~40 MB) is downloaded once by the main process and served from disk over classmate-model://; the
// microphone audio is only ever fed to these in-page recognizers. Nothing is recorded or sent anywhere.
//
// Two recognizers share one model and hear the same audio:
//  - `wake` only knows "hey classmate"/"classmate" (a tiny grammar): fast and hard to fool, so it triggers on a
//    partial result, the moment the name is said.
//  - `free` hears ordinary speech. The command is whatever follows "Classmate", whether it's in the same breath
//    ("Hey Classmate open my tasks") or the next sentence after a pause. It also catches the name if `wake` missed it.
import type { KaldiRecognizer, Model } from 'vosk-browser';

export type WakeState = 'off' | 'loading' | 'armed' | 'capturing' | 'error';
export type WakeHandlers = {
  onState: (s: WakeState, detail?: string) => void;
  onWake: () => void;
  onPartial: (text: string) => void;
  onCommand: (text: string) => void;
  onLevel: (level: number, bins: number[]) => void;
  /** True while Classmate itself is talking, so it can't wake itself up. */
  muted: () => boolean;
};

const MODEL_URL = 'classmate-model://vosk/model.tar.gz';
const WAKE_GRAMMAR = JSON.stringify(['hey classmate', 'hi classmate', 'okay classmate', 'classmate', '[unk]']);
const CAPTURE_MS = 9000;
const SILENT_GIVE_UP_MS = 5000;

export class WakeListener {
  private model: Model | null = null;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: ScriptProcessorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private wake: KaldiRecognizer | null = null;
  private free: KaldiRecognizer | null = null;
  private captureTimer = 0;
  private captureStarted = 0;
  private heardSince = 0;
  private lastPartial = '';
  /** Seconds of audio the free recognizer has been fed, and where in that audio the name was heard. */
  private freeFed = 0;
  private wakeAt = 0;
  private state: WakeState = 'off';
  private stopped = false;

  private h: WakeHandlers;
  constructor(handlers: WakeHandlers) {
    this.h = handlers;
  }

  get current() {
    return this.state;
  }

  private set(s: WakeState, detail?: string) {
    this.state = s;
    this.h.onState(s, detail);
  }

  async start() {
    this.stopped = false;
    this.set('loading');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 }, video: false });
      if (!this.model) {
        const { createModel } = await import('vosk-browser'); // ~6 MB of WebAssembly, loaded only here
        this.model = await createModel(MODEL_URL, -1);
      }
      if (this.stopped) return this.stop();
      this.ctx = new AudioContext();
      const src = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.7;
      // ScriptProcessor is deprecated but is what vosk-browser's recognizer expects (AudioBuffer chunks).
      this.node = this.ctx.createScriptProcessor(4096, 1, 1);
      this.node.onaudioprocess = (ev) => this.feed(ev.inputBuffer);
      src.connect(this.analyser);
      src.connect(this.node);
      this.node.connect(this.ctx.destination); // required for onaudioprocess to fire; the output is silence
      this.armWake();
      this.armFree();
      this.set('armed');
    } catch (e) {
      const msg = (e as Error)?.name === 'NotAllowedError' ? 'Microphone access is off for Classmate.' : 'The voice model couldn’t start.';
      this.set('error', msg);
      this.teardown();
    }
  }

  private armWake() {
    if (!this.model || !this.ctx) return;
    this.wake?.remove();
    const r = new this.model.KaldiRecognizer(this.ctx.sampleRate, WAKE_GRAMMAR);
    const hit = (text: string) => {
      if (this.state === 'armed' && !this.h.muted() && /\bclassmate\b/.test(text)) this.beginCapture();
    };
    r.on('partialresult', (m: any) => hit(m.result?.partial ?? ''));
    r.on('result', (m: any) => hit(m.result?.text ?? ''));
    this.wake = r;
  }

  private armFree() {
    if (!this.model || !this.ctx) return;
    this.free?.remove();
    const r = new this.model.KaldiRecognizer(this.ctx.sampleRate);
    r.setWords(true); // per-word timings, to tell the name apart from the command
    this.freeFed = 0;
    this.wakeAt = 0;
    r.on('partialresult', (m: any) => {
      if (this.state !== 'capturing') return;
      const raw = String(m.result?.partial ?? '');
      const p = hasWakeWord(raw) ? afterWakeWord(raw) : this.heardSince > this.captureStarted ? clean(raw) : '';
      if (p && p !== this.lastPartial) {
        this.lastPartial = p;
        this.h.onPartial(p);
      }
    });
    r.on('result', (m: any) => {
      const raw = String(m.result?.text ?? '');
      if (!raw.trim() || this.h.muted()) return;
      if (this.state === 'armed' && hasWakeWord(raw)) {
        // The grammar recognizer missed the name but this one heard it, command and all.
        const cmd = afterWakeWord(raw);
        this.beginCapture();
        if (cmd) this.finishCapture(cmd);
        return;
      }
      if (this.state !== 'capturing') return;
      const words: { word: string; start: number }[] = Array.isArray(m.result?.result) ? m.result.result : [];
      const cmd = hasWakeWord(raw) ? afterWakeWord(raw) : commandAfter(words, this.wakeAt) ?? clean(raw);
      if (cmd) this.finishCapture(cmd);
      else this.heardSince = Date.now(); // only the name so far: the command is the next thing they say
    });
    this.free = r;
  }

  private beginCapture() {
    this.h.onWake();
    this.listenNow();
  }

  /** Listen for one command (after the wake word, or when the mic button is pressed). */
  capture() {
    if (!this.model || !this.ctx || this.state === 'off' || this.state === 'error' || this.state === 'loading') return false;
    this.listenNow();
    this.heardSince = Date.now(); // pressed the mic: whatever comes next is the command
    return true;
  }

  private listenNow() {
    // Recognition runs a chunk or two behind the audio, so the name ended a little before "now".
    this.wakeAt = Math.max(0, this.freeFed - 0.3);
    this.captureStarted = Date.now();
    this.heardSince = 0;
    this.lastPartial = '';
    this.set('capturing');
    window.clearTimeout(this.captureTimer);
    const tick = () => {
      if (this.state !== 'capturing') return;
      const elapsed = Date.now() - this.captureStarted;
      if (!this.lastPartial && elapsed >= SILENT_GIVE_UP_MS) return this.finishCapture('');
      if (elapsed >= CAPTURE_MS) return this.finishCapture(this.lastPartial);
      this.captureTimer = window.setTimeout(tick, 250);
    };
    this.captureTimer = window.setTimeout(tick, 250);
  }

  cancelCapture() {
    if (this.state === 'capturing') this.finishCapture('');
  }

  private finishCapture(text: string) {
    window.clearTimeout(this.captureTimer);
    // Fresh recognizers, so half-heard words from this command can't leak into the next one.
    this.armWake();
    this.armFree();
    this.set('armed');
    this.h.onCommand(text);
  }

  private bins = new Uint8Array(32);
  private feed(buf: AudioBuffer) {
    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.bins);
      const arr = Array.from(this.bins.slice(1, 26), (b) => b / 255);
      const level = Math.min(1, Math.sqrt(arr.reduce((a, b) => a + b * b, 0) / arr.length) * 1.6);
      this.h.onLevel(level, arr);
    }
    if (this.h.muted() && this.state !== 'capturing') return;
    try {
      this.free?.acceptWaveform(buf);
      this.freeFed += buf.duration;
      if (this.state === 'armed') this.wake?.acceptWaveform(buf);
    } catch {
      /* a recognizer replaced mid-chunk */
    }
  }

  private teardown() {
    window.clearTimeout(this.captureTimer);
    this.node?.disconnect();
    this.node = null;
    this.wake?.remove();
    this.free?.remove();
    this.wake = this.free = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  stop() {
    this.stopped = true;
    this.teardown();
    this.set('off');
  }
}

// The small model hears the name a few ways ("classmate", "class mate", "classmates").
const WAKE_RE = /\b(?:(?:hey|hi|okay|ok|a)\s+)?class\s?mates?\b[\s,]*/gi;
export const hasWakeWord = (text: string) => new RegExp(WAKE_RE.source, 'i').test(text);
/** The words after the last time the name was said. */
export function afterWakeWord(text: string): string {
  let end = -1;
  for (const m of text.matchAll(WAKE_RE)) end = m.index! + m[0].length;
  return clean(end >= 0 ? text.slice(end) : text);
}
/** From word timings: the words said after `at` seconds, minus a misheard tail of the name ("mate", "the"). */
export function commandAfter(words: { word: string; start: number }[], at: number): string | null {
  if (!words.length || at <= 0) return null;
  const after = words.filter((w) => w.start >= at).map((w) => w.word);
  while (after.length && /^(hey|hi|okay|ok|class|mate|mates|classmate|classmates|the|a|that's|it's)$/i.test(after[0])) after.shift();
  return clean(after.join(' '));
}
export function clean(text: string) {
  return text.replace(/\[unk\]/g, '').replace(/\s+/g, ' ').trim();
}
