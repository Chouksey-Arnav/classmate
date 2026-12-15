// A feature's intro film (muted webm + jpg poster in public/, rendered frame by frame from Classmate-Animations).
// Used by Classmate Voice (classmate-voice-intro) and Auto mode (auto-mode-intro). It plays by itself only the first
// time (`autoPlay`), then waits on its poster with a play button. Nobody has to sit through it: everything around it
// works from the first frame. Reduced motion, or a film that can't play: the poster as a still.
import { Play, RotateCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export type FilmProps = {
  /** File name in public/ without the extension: `<name>.webm` and `<name>.jpg` must both exist. */
  name: string;
  /** What the film says, for screen readers and the still. */
  alt: string;
  /** "Watch the intro · 25 s" */
  seconds: number;
  compact?: boolean;
  autoPlay?: boolean;
  /** Called once, when the film plays to its end. */
  onEnded?: () => void;
};

export function FeatureFilm({ name, alt, seconds, compact = false, autoPlay = true, onEnded }: FilmProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [ended, setEnded] = useState(false);
  const [playing, setPlaying] = useState(autoPlay);
  const replay = () => {
    const v = video.current;
    if (!v) return;
    v.currentTime = 0;
    setEnded(false);
    setPlaying(true);
    void v.play().catch(() => setStill(true));
  };
  useEffect(() => {
    if (!still && autoPlay) void video.current?.play().catch(() => setStill(true));
  }, [still, autoPlay]);
  return (
    <div className={`relative overflow-hidden bg-[#080A0F] ${compact ? 'rounded-xl' : 'rounded-t-2xl'}`} style={{ aspectRatio: '16 / 9' }}>
      {still ? (
        <img src={`./${name}.jpg`} alt={alt} className="h-full w-full object-cover" />
      ) : (
        <video
          ref={video}
          src={`./${name}.webm`}
          poster={`./${name}.jpg`}
          muted
          playsInline
          preload="auto"
          aria-label={alt}
          onPlay={() => setPlaying(true)}
          onEnded={() => (setEnded(true), onEnded?.())}
          onError={() => setStill(true)}
          className="h-full w-full object-cover"
        />
      )}
      {!still && !playing && !ended && (
        <button onClick={replay} aria-label={`Play: ${alt}`} className="absolute inset-0 grid place-items-center bg-black/[0.04] transition hover:bg-black/[0.08]">
          <span className="flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 text-[13px] font-medium text-ink shadow-md"><Play size={13} className="text-ember" />Watch the intro · {seconds} s</span>
        </button>
      )}
      {!still && ended && (
        <button onClick={replay} className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full border border-black/10 bg-white/90 px-3 py-1 text-[12px] font-medium text-ink-muted shadow-sm backdrop-blur hover:text-ink">
          <RotateCw size={12} />Watch again
        </button>
      )}
    </div>
  );
}
