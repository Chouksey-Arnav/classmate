// Classmate's voice. Two engines behind one interface:
//   - 'fish':   Fish Audio with the student's own free key (Voice settings). Natural, expressive.
//   - 'device': iOS's built-in voice (expo-speech). Free, offline, works for everyone, no key, no age gate.
// Sentences arrive while the reply is still streaming (speakable.ts SentenceFeed). Fish requests for the next few
// sentences run in parallel while the current one plays, and audio always plays in order. If Fish fails (bad key,
// no credit, offline) the rest of the reply continues on the device voice, so the student never hears silence.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Speech from 'expo-speech';
import { FISH_PARALLEL, FishError, fishSpeech, type FishModel } from './fish.ts';

export type VoiceEngine = 'device' | 'fish';
export type SpeakerConfig = { engine: VoiceEngine; fishKey?: string | null; fishVoice?: string; fishModel?: FishModel };

type Clip = { text: string; audio?: Promise<File | null> };

let audioModeSet = false;
async function ensureAudioMode() {
  if (audioModeSet) return;
  audioModeSet = true;
  // Speak even with the ring/silent switch on: the student asked for a spoken answer.
  await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
}

let seq = 0;

export class Speaker {
  private clips: Clip[] = [];
  private next = 0; // index of the clip to play next
  private playing = false;
  private ended = false; // no more sentences coming
  private stopped = false;
  private engine: VoiceEngine;
  private player: AudioPlayer | null = null;
  private ctrl = new AbortController();
  private files: File[] = [];

  constructor(
    private cfg: SpeakerConfig,
    private events: { onStart?: () => void; onDone?: () => void; onNote?: (note: string) => void } = {},
  ) {
    this.engine = cfg.engine === 'fish' && cfg.fishKey ? 'fish' : 'device';
  }

  /** Queue sentences (in order). Safe to call any time; ignored after stop(). */
  say(sentences: string[]) {
    if (this.stopped) return;
    for (const text of sentences) if (text.trim()) this.clips.push({ text });
    this.prefetch();
    void this.pump();
  }

  /** No more sentences are coming: finish what's queued, then onDone. */
  end() {
    this.ended = true;
    void this.pump();
  }

  /** Silence now. */
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.ctrl.abort();
    Speech.stop().catch(() => {});
    try {
      this.player?.pause();
      this.player?.remove();
    } catch {}
    this.player = null;
    this.cleanup();
    this.events.onDone?.();
  }

  get active() {
    return !this.stopped && (this.playing || this.next < this.clips.length || !this.ended);
  }

  private prefetch() {
    if (this.engine !== 'fish') return;
    for (let i = this.next; i < this.clips.length && i < this.next + FISH_PARALLEL; i++) {
      const c = this.clips[i];
      if (!c.audio) c.audio = this.fetchClip(c.text);
    }
  }

  private async fetchClip(text: string): Promise<File | null> {
    try {
      const bytes = await fishSpeech(text, { key: this.cfg.fishKey!, voice: this.cfg.fishVoice, model: this.cfg.fishModel, signal: this.ctrl.signal });
      if (this.stopped) return null;
      const file = new File(Paths.cache, `classmate-voice-${Date.now()}-${seq++}.mp3`);
      await file.write(new Uint8Array(bytes));
      this.files.push(file);
      return file;
    } catch (e) {
      if (this.stopped) return null;
      // Bad key or no credit: every later sentence would fail too, so switch engines for the rest of this reply.
      if (e instanceof FishError && this.engine === 'fish') {
        this.engine = 'device';
        this.events.onNote?.(e.message);
      }
      return null;
    }
  }

  private async pump() {
    if (this.playing || this.stopped) return;
    if (this.next >= this.clips.length) {
      if (this.ended) this.finish();
      return;
    }
    this.playing = true;
    if (this.next === 0) this.events.onStart?.();
    const clip = this.clips[this.next++];
    this.prefetch();
    try {
      const file = clip.audio ? await clip.audio : null;
      if (this.stopped) return;
      if (file) await this.playFile(file);
      else await this.speakOnDevice(clip.text);
    } finally {
      this.playing = false;
    }
    void this.pump();
  }

  private async playFile(file: File) {
    await ensureAudioMode();
    await new Promise<void>((resolve) => {
      const player = createAudioPlayer({ uri: file.uri });
      this.player = player;
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        sub.remove();
        clearTimeout(guard);
        try {
          player.remove();
        } catch {}
        if (this.player === player) this.player = null;
        resolve();
      };
      const sub = player.addListener('playbackStatusUpdate', (st) => {
        if (st.didJustFinish || this.stopped) done();
      });
      // A sentence is never longer than ~25 s; never hang the queue on a missed event.
      const guard = setTimeout(done, 30_000);
      player.play();
    });
  }

  private speakOnDevice(text: string) {
    return new Promise<void>((resolve) => {
      Speech.speak(text, { language: 'en-US', rate: 1.02, pitch: 1, useApplicationAudioSession: false, onDone: () => resolve(), onStopped: () => resolve(), onError: () => resolve() });
    });
  }

  private finish() {
    if (this.stopped) return;
    this.stopped = true;
    this.cleanup();
    this.events.onDone?.();
  }

  private cleanup() {
    for (const f of this.files.splice(0)) {
      try {
        f.delete();
      } catch {}
    }
  }
}
