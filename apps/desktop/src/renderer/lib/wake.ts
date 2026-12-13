// Classmate's ears. Two jobs, two models, both on this computer:
//  1. "Hey Classmate" (optional): the small Vosk model (~40 MB) with a tiny grammar listens for the phrase only.
//     Fast and hard to fool; a bare "classmate" in conversation never wakes it.
//  2. What you SAY to Classmate: recorded, ended when you actually stop talking (shared/vad.ts), then transcribed by
//     Whisper (lib/transcribe.ts), which is far more accurate than Vosk on real questions, accents and noisy rooms.
//     If Whisper isn't downloaded, Vosk's own transcript is used instead.
// The mic is only open all the time when "Hey Classmate" is on. Otherwise it opens when you press the mic and closes
// when you finish. Audio is never recorded to disk or sent anywhere; only the final text goes to the AI.
import type { KaldiRecognizer, Model } from 'vosk-browser';
import { afterWakeWord, clean, commandAfter, hasWakeWord, isGrammarWake, WAKE_GRAMMAR } from '../../shared/wakePhrase.ts';
import { DEFAULT_ENDPOINT, newEndpoint, rms, stepEndpoint, to16k, updateNoise, type EndpointState } from '../../shared/vad.ts';

/** armed = listening for "Hey Classmate"; ready = push-to-talk only (wake word off). */
export type WakeState = 'off' | 'loading' | 'armed' | 'ready' | 'capturing' | 'error';
export type WakeHandlers = {
  onState: (s: WakeState, detail?: string) => void;
  onWake: () => void;
  onPartial: (text: string) => void;
  onCommand: (text: string) => void;
  onLevel: (level: number, bins: number[]) => void;
  /** Speech ended; Whisper is turning it into text. */
  onTranscribing: () => void;
  /** True while Classmate itself is talking, so it can't wake itself up. */
  muted: () => boolean;
  /** Whisper, when it's downloaded and turned on. Null = use Vosk's text. */
  transcribe: ((pcm16k: Float32Array) => Promise<string>) | null;
};
export type ListenerOptions = { wakeWord: boolean };

const MODEL_URL = 'classmate-model://vosk/model.tar.gz';
const PREROLL_S = 1.2;

export class WakeListener {
  private model: Model | null = null;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: ScriptProcessorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private wake: KaldiRecognizer | null = null;
  private free: KaldiRecognizer | null = null;
  private state: WakeState = 'off';
  private stopped = false;
  private lastPartial = '';
  private freeFed = 0;
  private wakeAt = 0;
  private heardSince = 0;
  private voskFinal = '';
  /** Audio of the current turn, and the last ~1 s before it (so words right after "Hey Classmate" aren't lost). */
  private chunks: Float32Array[] = [];
  private preroll: Float32Array[] = [];
  private ep: EndpointState | null = null;
  private noise = 0.004;
  private finishing = false;

  constructor(private h: WakeHandlers, private opts: ListenerOptions) {}

  get current() {
    return this.state;
  }
  private set(s: WakeState, detail?: string) {
    this.state = s;
    this.h.onState(s, detail);
  }
  private get idle(): WakeState {
    return this.opts.wakeWord ? 'armed' : 'ready';
  }

  async start() {
    this.stopped = false;
    if (!this.opts.wakeWord) return this.set('ready'); // push-to-talk: the mic stays closed until it's pressed
    this.set('loading');
    try {
      await this.openMic();
      if (!this.model) {
        const { createModel } = await import('vosk-browser'); // ~6 MB of WebAssembly, loaded only here
        this.model = await createModel(MODEL_URL, -1);
      }
      if (this.stopped) return this.stop();
      this.armWake();
      this.armFree();
      this.set('armed');
    } catch (e) {
      this.set('error', micError(e));
      this.teardown();
    }
  }

  private async openMic() {
    if (this.stream && this.ctx) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      video: false,
    });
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
  }

  private closeMic() {
    this.node?.disconnect();
    this.node = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  private armWake() {
    if (!this.model || !this.ctx) return;
    this.wake?.remove();
    const r = new this.model.KaldiRecognizer(this.ctx.sampleRate, WAKE_GRAMMAR);
    const hit = (text: string) => {
      if (this.state === 'armed' && !this.h.muted() && isGrammarWake(text)) this.beginCapture(true);
    };
    r.on('partialresult', (m: any) => hit(m.result?.partial ?? ''));
    r.on('result', (m: any) => hit(m.result?.text ?? ''));
    this.wake = r;
  }

  private armFree() {
    if (!this.model || !this.ctx) return;
    this.free?.remove();
    const r = new this.model.KaldiRecognizer(this.ctx.sampleRate);
    r.setWords(true);
    this.freeFed = 0;
    this.wakeAt = 0;
    // Vosk's text is only the live caption (and the fallback when Whisper isn't there). It never ends the turn:
    // silence does. Its first pause used to cut students off mid-question.
    r.on('partialresult', (m: any) => {
      if (this.state !== 'capturing') return;
      const raw = String(m.result?.partial ?? '');
      const p = hasWakeWord(raw) ? afterWakeWord(raw) : this.heardSince ? clean(raw) : '';
      const shown = [this.voskFinal, p].filter(Boolean).join(' ');
      if (shown && shown !== this.lastPartial) {
        this.lastPartial = shown;
        this.h.onPartial(shown);
      }
    });
    r.on('result', (m: any) => {
      const raw = String(m.result?.text ?? '');
      if (!raw.trim() || this.h.muted()) return;
      if (this.state === 'armed' && hasWakeWord(raw)) return this.beginCapture(true); // the grammar model missed it
      if (this.state !== 'capturing') return;
      const words: { word: string; start: number }[] = Array.isArray(m.result?.result) ? m.result.result : [];
      const part = hasWakeWord(raw) ? afterWakeWord(raw) : (commandAfter(words, this.wakeAt) ?? clean(raw));
      if (part) this.voskFinal = [this.voskFinal, part].filter(Boolean).join(' ');
      this.heardSince = Date.now();
    });
    this.free = r;
  }

  private beginCapture(fromWake: boolean) {
    if (fromWake) this.h.onWake();
    this.wakeAt = Math.max(0, this.freeFed - 0.3);
    this.heardSince = fromWake ? 0 : Date.now();
    this.lastPartial = '';
    this.voskFinal = '';
    this.chunks = fromWake ? [...this.preroll] : [];
    this.ep = newEndpoint(performance.now(), this.noise);
    if (fromWake) this.ep.heardSpeech = true; // they just said the name: a pause now means "I'm done"... after the command
    if (fromWake) this.ep.lastSpeechAt = performance.now() + 1500; // ...so give them a beat to start the command
    this.finishing = false;
    this.set('capturing');
  }

  /** The mic button: listen for one question now. */
  capture(): boolean {
    if (this.state === 'off' || this.state === 'error' || this.state === 'loading' || this.state === 'capturing') return this.state === 'capturing';
    if (!this.h.transcribe && !this.model) return false; // no recognizer at all: the hub explains how to set voice up
    void (async () => {
      try {
        await this.openMic();
        if (this.model && !this.free) (this.armWake(), this.armFree());
        this.beginCapture(false);
      } catch (e) {
        this.set('error', micError(e));
      }
    })();
    return true;
  }

  cancelCapture() {
    if (this.state === 'capturing') void this.finish('cancel');
  }

  private async finish(reason: 'done' | 'max' | 'no-speech' | 'cancel') {
    if (this.finishing) return;
    this.finishing = true;
    const audio = this.chunks;
    const rate = this.ctx?.sampleRate ?? 48000;
    this.chunks = [];
    this.ep = null;
    let text = '';
    if (reason === 'done' || reason === 'max') {
      this.h.onTranscribing();
      if (this.h.transcribe) {
        try {
          text = await this.h.transcribe(to16k(audio, rate));
        } catch {
          text = '';
        }
      }
      if (!text) text = this.voskFinal || this.lastPartial; // Whisper missing or failed: Vosk's best guess
      if (hasWakeWord(text)) text = afterWakeWord(text);
      text = text.replace(/^[\s,.!?-]+/, '').trim();
    }
    // Fresh recognizers, so half-heard words from this turn can't leak into the next one.
    this.armWake();
    this.armFree();
    if (!this.opts.wakeWord) this.closeMic();
    this.set(this.idle);
    this.finishing = false;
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
    const data = new Float32Array(buf.getChannelData(0));
    const r = rms(data);
    if (this.state === 'capturing' && this.ep && !this.finishing) {
      this.chunks.push(data);
      const v = stepEndpoint(this.ep, r, buf.duration * 1000, performance.now(), DEFAULT_ENDPOINT);
      if (v !== 'listening') void this.finish(v);
    } else {
      // Not in a turn: remember the last second (pre-roll) and learn how noisy the room is.
      this.preroll.push(data);
      let held = this.preroll.reduce((n, c) => n + c.length, 0);
      while (this.preroll.length > 1 && held - this.preroll[0].length > PREROLL_S * buf.sampleRate) held -= this.preroll.shift()!.length;
      if (!this.h.muted()) this.noise = updateNoise(this.noise, r);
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
    this.wake?.remove();
    this.free?.remove();
    this.wake = this.free = null;
    this.closeMic();
  }

  stop() {
    this.stopped = true;
    this.teardown();
    this.set('off');
  }
}

function micError(e: unknown) {
  const n = (e as Error)?.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Microphone access is off for Classmate. Turn it on in System Settings → Privacy & Security → Microphone.';
  if (n === 'NotFoundError') return 'No microphone found.';
  return 'The voice model couldn’t start.';
}

export { afterWakeWord, clean, commandAfter, hasWakeWord };
