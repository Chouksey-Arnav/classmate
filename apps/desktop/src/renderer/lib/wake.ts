// Classmate's ears. Three jobs, all on this computer:
//  1. "Hey Classmate" (optional): the small Vosk model (~40 MB) with a tiny grammar listens for the phrase only.
//     It must pass two keys before anything happens (shared/wakePhrase.ts acceptWake + confirmsWake): a stable,
//     loud, name-confirmed guess from Vosk, then Whisper hearing "Hey Classmate" in the recording. A false wake is
//     dropped silently (onDismiss), so random speech, videos and "my classmate said…" never reach the AI.
//  2. What you SAY to Classmate: recorded, ended when you actually stop talking (shared/vad.ts), then transcribed by
//     Whisper (lib/transcribe.ts). If Whisper isn't downloaded, Vosk's own transcript is used instead.
//  3. Keywords (camera open): "snap", "take a picture"… heard by a second tiny grammar, no wake word needed, so the
//     photo is taken the instant they say it.
// Audio is captured at 16 kHz (what both models want; Chromium's resampler is far cleaner than ours).
// The mic is only open all the time when "Hey Classmate" is on, or while the camera listens for "snap".
// Audio is never recorded to disk or sent anywhere; only the final text goes to the AI.
import type { KaldiRecognizer, Model } from 'vosk-browser';
import { acceptWake, afterWakeWord, clean, commandAfter, confirmsWake, confirmsWakeEarly, hasWakeWord, wakeTurnOutcome, isGrammarWake, loudEnough, WAKE_GRAMMAR } from '../../shared/wakePhrase.ts';
import { DEFAULT_ENDPOINT, DICTATION_ENDPOINT, endpointFromHeld, keepSamples, newEndpoint, rms, stepEndpoint, to16k, updateNoise, type EndpointState } from '../../shared/vad.ts';
import { keywordGrammar, matchKeyword } from '../../shared/keywords.ts';

/** armed = listening for "Hey Classmate"; ready = push-to-talk only (wake word off). */
export type WakeState = 'off' | 'loading' | 'armed' | 'ready' | 'capturing' | 'error';
export type WakeHandlers = {
  onState: (s: WakeState, detail?: string) => void;
  onWake: () => void;
  /** missed: they talked, Whisper heard no real words (not a cancel or a silent turn). */
  onCommand: (text: string, missed?: boolean) => void;
  /** Key 1 passed but Whisper didn't hear "Hey Classmate": fold away quietly. */
  onDismiss: () => void;
  /** They said only "Hey Classmate" (or "are you listening?"): listening for the question now, no wake word needed. */
  onListening: () => void;
  onLevel: (level: number, bins: number[]) => void;
  /** Speech ended; Whisper is turning it into text. */
  onTranscribing: () => void;
  /** Classmate Voice dictation ended: the words to type ('' = nothing heard / cancelled). */
  onDictation?: (text: string) => void;
  /** A listened-for keyword was said ("snap"). */
  onKeyword: (kw: string) => void;
  /** True while Classmate itself is talking, so it can't wake itself up. */
  muted: () => boolean;
  /** Whisper, when it's downloaded and turned on. Null = use Vosk's text. */
  transcribe: ((pcm16k: Float32Array) => Promise<string>) | null;
  /** How long each stage of a "Hey Classmate" turn took, in ms from when the phrase was first heard. */
  onTiming?: (t: WakeTiming) => void;
};
/** One woken turn, stage by stage (ms after the grammar recognizer first heard "hey"). Shown in Settings → Voice. */
export type WakeTiming = { key1: number; shown: number | null; speechEnd: number | null; transcribed: number | null; outcome: string };
export type ListenerOptions = { wakeWord: boolean; /** The Vosk model is downloaded (needed for keywords). */ vosk: boolean };

const MODEL_URL = 'classmate-model://vosk/model.tar.gz';
const PREROLL_S = 2.0;
/** How much of the turn (after the wake) the early check hears before the pill may show. The phrase itself is already
 *  in the ~2 s held from before the wake, so this only needs a beat (it was 1.2 s: the pill felt asleep). */
const EARLY_CHECK_MS = 200;
/** The early check never holds the pill back longer than this. Slow Whisper (Intel Macs run it in WebAssembly) used
 *  to mean seconds of nothing after "Hey Classmate". Past this, the pill shows and key 2 still guards the command. */
const EARLY_CHECK_MAX_MS = 550;
const FREE_MEMORY_MS = 2500;
const LOUD_WINDOW_MS = 1500;

export class WakeListener {
  private model: Model | null = null;
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: ScriptProcessorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private wake: KaldiRecognizer | null = null;
  private free: KaldiRecognizer | null = null;
  private kw: KaldiRecognizer | null = null;
  private keywords: string[] | null = null;
  private state: WakeState = 'off';
  private stopped = false;
  private freeFed = 0;
  private wakeAt = 0;
  private heardSince = 0;
  private voskFinal = '';
  private lastPartial = '';
  private fromWake = false;
  /** Grammar partials in a row that said "hey classmate". */
  private stable = 0;
  /** What the open-vocabulary recognizer heard lately (for key 1), with when. */
  private freeHeard: { text: string; at: number }[] = [];
  /** Recent chunk loudness, for "is someone actually talking right here". */
  private loud: { r: number; at: number }[] = [];
  /** Audio of the current turn, and the last ~2 s before it (so "Hey Classmate" itself is in the recording). */
  private chunks: Float32Array[] = [];
  private preroll: Float32Array[] = [];
  /** Everything heard while the last turn was being transcribed (up to 30 s), for a turn that follows straight on. */
  private overhang: Float32Array[] = [];
  private ep: EndpointState | null = null;
  private leadS = 0;
  private noise = 0.004;
  private finishing = false;
  /** Stage times of the current woken turn (performance.now()). */
  private heyAt = 0;
  private tm: { key1: number; shown: number | null; speechEnd: number | null; transcribed: number | null } | null = null;
  private mark(k: 'shown' | 'speechEnd' | 'transcribed') {
    if (this.tm && this.tm[k] === null) this.tm[k] = performance.now();
  }
  private report(outcome: string) {
    const t = this.tm;
    this.tm = null;
    if (!t || !this.h.onTiming) return;
    const rel = (v: number | null) => (v === null ? null : Math.round(v - this.heyAt));
    this.h.onTiming({ key1: Math.round(t.key1 - this.heyAt), shown: rel(t.shown), speechEnd: rel(t.speechEnd), transcribed: rel(t.transcribed), outcome });
  }

  constructor(private h: WakeHandlers, private opts: ListenerOptions) {}

  get current() {
    return this.verifying ? 'armed' : this.state;
  }
  private set(s: WakeState, detail?: string) {
    this.state = s;
    if (this.verifying && s === 'capturing') return; // nothing on screen until the early check hears the name
    this.h.onState(s, detail);
  }

  // ----- the early check: "only when I say Hey Classmate" -----
  // Key 1 (Vosk) is fast but loose. Before, the pill opened and chimed on key 1 and key 2 only ran after you stopped
  // talking, so a false wake still flashed on screen. Now the turn records quietly while the first ~1.2 s (plus the
  // ~2 s before the wake) is transcribed; only "Hey Classmate" in that audio shows the pill. Anything else is dropped
  // without a sound or a pixel. No transcriber (voice model not downloaded) → key 1 alone, as before.
  private verifying = false;
  private verifyTimer: ReturnType<typeof setTimeout> | null = null;
  private startVerify() {
    this.verifying = true;
    if (this.verifyTimer) clearTimeout(this.verifyTimer);
    this.verifyTimer = setTimeout(() => void this.verify(), EARLY_CHECK_MS);
  }
  private async verify() {
    this.verifyTimer = null;
    if (!this.verifying || this.state !== 'capturing' || !this.h.transcribe) return;
    const rate = this.ctx?.sampleRate ?? 16000;
    let heard = '';
    let ok = true;
    try {
      const late = new Promise<null>((r) => setTimeout(() => r(null), EARLY_CHECK_MAX_MS));
      const got = await Promise.race([this.h.transcribe(to16k(this.chunks.slice(), rate)), late]);
      if (got !== null) {
        heard = got;
        ok = confirmsWakeEarly(heard) || confirmsWake(heard);
      } // too slow: show the pill now; key 2 (the whole turn) still drops a false wake silently
    } catch {
      ok = true; // the transcriber broke: don't make the student repeat themselves; key 2 still runs at the end
    }
    if (!this.verifying || this.state !== 'capturing') return; // the turn ended or was cancelled meanwhile
    this.verifying = false;
    if (ok) {
      this.mark('shown');
      this.h.onWake();
      this.h.onState('capturing');
      return;
    }
    // Not the wake phrase: forget this turn as if it never started.
    this.report('not the wake phrase (early check)');
    this.chunks = [];
    this.ep = null;
    this.freeHeard = [];
    this.armWake();
    this.armFree();
    this.armKeywords();
    this.set(this.idle);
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
      await this.loadModel();
      if (this.stopped) return this.stop();
      this.armWake();
      this.armFree();
      this.set('armed');
    } catch (e) {
      this.set('error', micError(e));
      this.teardown();
    }
  }

  private async loadModel() {
    if (this.model) return;
    const { createModel } = await import('vosk-browser'); // ~6 MB of WebAssembly, loaded only here
    this.model = await createModel(MODEL_URL, -1);
  }

  private async openMic() {
    if (this.stream && this.ctx) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      video: false,
    });
    let src: MediaStreamAudioSourceNode;
    try {
      this.ctx = new AudioContext({ sampleRate: 16000 });
      src = this.ctx.createMediaStreamSource(this.stream);
    } catch {
      // Some audio stacks refuse a 16 kHz graph: use the device rate; to16k() resamples for Whisper.
      void this.ctx?.close().catch(() => {});
      this.ctx = new AudioContext();
      src = this.ctx.createMediaStreamSource(this.stream);
    }
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 64;
    this.analyser.smoothingTimeConstant = 0.7;
    // ScriptProcessor is deprecated but is what vosk-browser's recognizer expects (AudioBuffer chunks).
    // ~128 ms chunks: quick enough for the wake word and the end-of-speech timer.
    const size = this.ctx.sampleRate <= 16000 ? 2048 : 4096;
    this.node = this.ctx.createScriptProcessor(size, 1, 1);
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
    this.wake?.remove();
    this.free?.remove();
    this.kw?.remove();
    this.wake = this.free = this.kw = null; // recognizers are tied to the old context's sample rate
  }

  /** Mic still needed after a turn or a keyword session ends? */
  private get micWanted() {
    return this.opts.wakeWord || !!this.keywords;
  }

  private recentFree(now = performance.now()) {
    this.freeHeard = this.freeHeard.filter((f) => now - f.at < FREE_MEMORY_MS);
    return this.freeHeard.map((f) => f.text).join(' ');
  }
  private recentlyLoud(now = performance.now()) {
    this.loud = this.loud.filter((l) => now - l.at < LOUD_WINDOW_MS);
    return loudEnough(this.loud.reduce((m, l) => Math.max(m, l.r), 0), this.noise);
  }

  private armWake() {
    if (!this.model || !this.ctx) return;
    this.wake?.remove();
    const r = new this.model.KaldiRecognizer(this.ctx.sampleRate, WAKE_GRAMMAR);
    r.setWords(true);
    this.stable = 0;
    const consider = (text: string, final: boolean, words: { conf?: number }[]) => {
      if (this.state !== 'armed' || this.h.muted()) return;
      if (!final) this.stable = isGrammarWake(text) ? this.stable + 1 : 0;
      if (/\bhey\b/.test(text)) {
        if (!this.heyAt || performance.now() - this.heyAt > 3000) this.heyAt = performance.now();
      } else if (!final) this.heyAt = 0;
      const confs = words.map((w) => w.conf).filter((c): c is number => typeof c === 'number');
      const ok = acceptWake({ grammar: text, final, stable: this.stable, minConf: confs.length ? Math.min(...confs) : null, freeHeard: this.recentFree(), loud: this.recentlyLoud() });
      // Vosk sure of every word of a final "hey classmate" AND the open recognizer heard the phrase too: no need to
      // wait for Whisper before showing the pill. The grammar alone isn't enough: it only knows four words, so it is
      // "sure" of "hey classmate" when someone says "my classmate" (the pill used to flash, then fold away).
      if (ok) this.beginCapture(true, false, final && confs.length > 0 && Math.min(...confs) >= 0.9 && hasWakeWord(this.recentFree()));
      if (final) this.stable = 0;
    };
    r.on('partialresult', (m: any) => consider(m.result?.partial ?? '', false, []));
    r.on('result', (m: any) => consider(m.result?.text ?? '', true, Array.isArray(m.result?.result) ? m.result.result : []));
    this.wake = r;
  }

  private armFree() {
    if (!this.model || !this.ctx) return;
    this.free?.remove();
    const r = new this.model.KaldiRecognizer(this.ctx.sampleRate);
    r.setWords(true);
    this.freeFed = 0;
    this.wakeAt = 0;
    // Vosk's free text is evidence for key 1 and the fallback transcript when Whisper isn't there. It never ends
    // the turn (silence does), and it is never shown: while you talk, the pill only shows your voice moving.
    r.on('partialresult', (m: any) => {
      const raw = String(m.result?.partial ?? '');
      if (raw.trim()) this.freeHeard.push({ text: raw, at: performance.now() });
      if (this.state !== 'capturing') return;
      const p = hasWakeWord(raw) ? afterWakeWord(raw) : this.heardSince ? clean(raw) : '';
      const shown = [this.voskFinal, p].filter(Boolean).join(' ');
      if (shown) this.lastPartial = shown;
    });
    r.on('result', (m: any) => {
      const raw = String(m.result?.text ?? '');
      if (!raw.trim() || this.h.muted()) return;
      this.freeHeard.push({ text: raw, at: performance.now() });
      if (this.state === 'armed' && hasWakeWord(raw) && this.recentlyLoud()) return this.beginCapture(true, false, true); // the grammar missed it; the open model heard the phrase itself
      if (this.state !== 'capturing') return;
      const words: { word: string; start: number }[] = Array.isArray(m.result?.result) ? m.result.result : [];
      const part = hasWakeWord(raw) ? afterWakeWord(raw) : (commandAfter(words, this.wakeAt) ?? clean(raw));
      if (part) this.voskFinal = [this.voskFinal, part].filter(Boolean).join(' ');
      this.heardSince = Date.now();
    });
    this.free = r;
  }

  private armKeywords() {
    this.kw?.remove();
    this.kw = null;
    if (!this.model || !this.ctx || !this.keywords) return;
    const r = new this.model.KaldiRecognizer(this.ctx.sampleRate, keywordGrammar(this.keywords));
    let lastHit = 0;
    const hit = (text: string) => {
      if (!this.keywords || this.h.muted() || this.state === 'capturing') return;
      const kw = matchKeyword(text, this.keywords);
      if (!kw || performance.now() - lastHit < 1500) return;
      lastHit = performance.now();
      this.h.onKeyword(kw);
    };
    r.on('partialresult', (m: any) => hit(m.result?.partial ?? ''));
    r.on('result', (m: any) => hit(m.result?.text ?? ''));
    this.kw = r;
  }

  /** Listen for these words (no wake word) until cleared with null. False if there's no on-device model for it. */
  async listenFor(words: string[] | null): Promise<boolean> {
    this.keywords = words?.length ? words : null;
    if (!this.keywords) {
      this.kw?.remove();
      this.kw = null;
      if (!this.micWanted && this.state !== 'capturing') this.closeMic();
      return true;
    }
    if (!this.opts.vosk) return false;
    try {
      await this.openMic();
      await this.loadModel();
      if (!this.keywords) return true; // cleared while loading
      if (!this.free) (this.armWake(), this.armFree());
      this.armKeywords();
      return true;
    } catch {
      return false;
    }
  }

  /** sure: two recognizers already agree on the phrase, so the pill shows at once (key 2 still runs at the end). */
  private beginCapture(fromWake: boolean, keepPreroll = false, sure = false) {
    if (fromWake) this.tm = { key1: performance.now(), shown: null, speechEnd: null, transcribed: null };
    if (fromWake && !this.heyAt) this.heyAt = performance.now();
    if (fromWake && this.h.transcribe && !sure) this.startVerify();
    else if (fromWake) (this.mark('shown'), this.h.onWake());
    this.fromWake = fromWake;
    this.wakeAt = Math.max(0, this.freeFed - 0.3);
    this.heardSince = fromWake ? 0 : Date.now();
    this.lastPartial = '';
    this.voskFinal = '';
    this.stable = 0;
    const rate = this.ctx?.sampleRate ?? 16000;
    // Straight on from "Hey Classmate.": everything said while that turn was checked (not just the last 2 s).
    const held = keepPreroll && this.overhang.length ? this.overhang : this.preroll;
    this.chunks = fromWake || keepPreroll ? [...held] : [];
    // Seconds of audio held from before this turn started, so the recording can be cut at the end of real speech.
    this.leadS = this.chunks.reduce((n, c) => n + c.length, 0) / rate;
    this.preroll = []; // what's held from now on is only what comes after this turn
    this.overhang = [];
    this.ep = newEndpoint(performance.now(), this.noise);
    if (keepPreroll && this.chunks.length) {
      // They may have asked the whole question already: count it, or the turn waits for speech that's over.
      const r = endpointFromHeld(this.chunks.map((c) => ({ rms: rms(c), ms: (c.length / rate) * 1000 })), performance.now(), this.noise);
      this.ep = r.ep;
      this.leadS = r.leadS;
    }
    if (fromWake) this.ep.heardSpeech = true; // they just said the name: a pause now means "I'm done"... after the command
    if (fromWake) this.ep.lastSpeechAt = performance.now() + 1500; // ...so give them a beat to start the command
    this.finishing = false;
    this.set('capturing');
  }

  // ----- Classmate Voice: press the shortcut, talk, press again (or pause 3 s): the words are typed for you -----
  private dictating = false;
  /** Start dictation, or end it if it's running. False if there's nothing to transcribe with. */
  dictate(): 'started' | 'stopping' | false {
    if (this.state === 'capturing' && this.dictating) {
      void this.finish('done');
      return 'stopping';
    }
    if (!this.h.transcribe || !this.h.onDictation) return false;
    if (this.state === 'capturing') return false; // in the middle of a question: let that finish first
    if (this.state === 'off' || this.state === 'error' || this.state === 'loading') return false;
    void (async () => {
      try {
        await this.openMic();
        this.dictating = true;
        this.verifying = false;
        this.beginCapture(false);
      } catch (e) {
        this.dictating = false;
        this.set('error', micError(e));
      }
    })();
    return 'started';
  }

  /** The mic button: listen for one question now. */
  capture(): boolean {
    if (this.state === 'off' || this.state === 'error' || this.state === 'loading' || this.state === 'capturing') return this.state === 'capturing';
    if (!this.h.transcribe && !this.model && !this.opts.vosk) return false; // no recognizer at all: the hub explains how to set voice up
    void (async () => {
      try {
        await this.openMic();
        if (!this.h.transcribe && !this.model) await this.loadModel();
        if (this.model && !this.free) (this.armWake(), this.armFree(), this.armKeywords());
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
    this.overhang = [];
    if (this.verifyTimer) clearTimeout(this.verifyTimer);
    this.verifyTimer = null;
    const unseen = this.verifying; // the pill never showed this turn
    this.verifying = false;
    if (unseen && reason !== 'done' && reason !== 'max') {
      // Ended before the early check: drop it silently (nothing was shown, so there's nothing to dismiss).
      this.chunks = [];
      this.ep = null;
      this.freeHeard = [];
      if (this.micWanted) (this.armWake(), this.armFree(), this.armKeywords());
      else this.closeMic();
      this.finishing = false;
      return this.set(this.idle);
    }
    const audio = this.chunks;
    const rate = this.ctx?.sampleRate ?? 16000;
    const fromWake = this.fromWake;
    const ep = this.ep;
    this.chunks = [];
    this.ep = null;
    let text = '';
    let missed = false;
    let dismiss = fromWake && reason !== 'done' && reason !== 'max'; // woke, then nobody said anything
    let listenAgain = false;
    let tail: Float32Array[] = [];
    if (reason === 'done' || reason === 'max') {
      this.mark('speechEnd');
      this.h.onTranscribing();
      let whisper = '';
      let whisperRan = false;
      if (this.h.transcribe) {
        try {
          // Only up to the end of real speech (+ a short tail): trailing room noise is where Whisper invents words.
          const pcm = to16k(audio, rate);
          const keep = keepSamples(pcm.length, 16000, ep, this.leadS);
          // What came after the cut (the start of a question said right after "Hey Classmate.") goes first in line
          // for a turn that follows straight on.
          if (fromWake && keep < pcm.length) tail = sliceFrom(audio, (keep / 16000) * rate);
          whisper = await this.h.transcribe(pcm.slice(0, keep));
          whisperRan = true;
          this.mark('transcribed');
        } catch {
          whisper = '';
        }
      }
      if (this.dictating) {
        const said = whisper.trim();
        this.dictating = false;
        this.freeHeard = [];
        if (this.micWanted) (this.armWake(), this.armFree(), this.armKeywords());
        else this.closeMic();
        this.finishing = false;
        this.set(this.idle);
        return this.h.onDictation?.(said);
      }
      if (whisper && fromWake) {
        // Key 2: the recording starts ~2 s before the wake, so a real "Hey Classmate" is in it.
        const turn = wakeTurnOutcome(whisper);
        if (turn.kind === 'dismiss') dismiss = true;
        else if (turn.kind === 'listen') listenAgain = true;
        else text = turn.text;
      } else if (whisper) {
        text = hasWakeWord(whisper) ? afterWakeWord(whisper) : whisper;
      } else if (whisperRan) {
        // Whisper listened and heard no real words (noise, a cough, a hallucination it filtered out). Don't fall back
        // to the tiny wake-word model's guess: acting on that is how "everything I say is taken for something else"
        // happened. Say "didn't catch that" instead.
        text = '';
        if (fromWake) dismiss = true; // and no "Hey Classmate" in it either: key 2 failed
        else missed = true;
      } else {
        text = this.voskFinal || this.lastPartial; // Whisper missing or failed: Vosk's best guess
        if (hasWakeWord(text)) text = afterWakeWord(text);
      }
      text = text.replace(/^[\s,.!?-]+/, '').trim();
    }
    // Fresh recognizers, so half-heard words from this turn can't leak into the next one.
    this.freeHeard = [];
    if (this.micWanted) {
      this.armWake();
      this.armFree();
      this.armKeywords();
    } else this.closeMic();
    this.finishing = false;
    if (listenAgain) {
      // "Hey Classmate." … and the question is coming. Start the question's turn now, keeping what they've said since
      // the last turn ended (Whisper took a moment), so a first word said quickly isn't lost.
      this.report('listening for the question');
      this.h.onListening();
      this.overhang = [...tail, ...this.overhang];
      return this.beginCapture(false, true);
    }
    this.set(this.idle);
    if (this.dictating) {
      this.dictating = false; // cancelled, or nothing was said
      return this.h.onDictation?.('');
    }
    this.report(dismiss ? 'dismissed' : missed ? 'missed' : text ? 'question' : 'nothing said');
    if (dismiss) this.h.onDismiss();
    else this.h.onCommand(text, missed);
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
    const now = performance.now();
    if (!this.h.muted()) this.loud.push({ r, at: now });
    if (this.state === 'capturing' && this.ep && !this.finishing) {
      this.chunks.push(data);
      const v = stepEndpoint(this.ep, r, buf.duration * 1000, now, this.dictating ? DICTATION_ENDPOINT : DEFAULT_ENDPOINT);
      if (v !== 'listening') void this.finish(v);
    } else {
      // A turn is being transcribed: keep all of it, in case it was only "Hey Classmate." and the question is now.
      if (this.state === 'capturing' && this.finishing && this.fromWake) {
        this.overhang.push(data);
        let kept = this.overhang.reduce((n, c) => n + c.length, 0);
        while (this.overhang.length > 1 && kept - this.overhang[0].length > 30 * buf.sampleRate) kept -= this.overhang.shift()!.length;
      }
      // Not in a turn: remember the last ~2 s (pre-roll) and learn how noisy the room is.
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
      if (this.keywords && this.state !== 'capturing') this.kw?.acceptWaveform(buf);
    } catch {
      /* a recognizer replaced mid-chunk */
    }
  }

  private teardown() {
    this.keywords = null;
    this.closeMic();
  }

  stop() {
    this.stopped = true;
    this.teardown();
    this.set('off');
  }
}

/** The audio from sample `from` (at the chunks' own rate) to the end. */
function sliceFrom(chunks: Float32Array[], from: number): Float32Array[] {
  const out: Float32Array[] = [];
  let at = 0;
  const start = Math.max(0, Math.floor(from));
  for (const c of chunks) {
    if (at + c.length > start) out.push(at >= start ? c : c.subarray(start - at));
    at += c.length;
  }
  return out;
}

function micError(e: unknown) {
  const n = (e as Error)?.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Microphone access is off for Classmate. Turn it on in System Settings → Privacy & Security → Microphone.';
  if (n === 'NotFoundError') return 'No microphone found.';
  return 'The voice model couldn’t start.';
}

export { afterWakeWord, clean, commandAfter, hasWakeWord };
