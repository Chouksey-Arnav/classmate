// The first-run film: what Classmate is, in 18 seconds, before setup. Plays once per computer (settings.introSeen),
// so a relaunch (macOS's "Quit & Reopen" after a permission) never sends someone back to the start.
import { useEffect, useRef, useState } from 'react';

/** onDone(watched): watched = it played to the end or was skipped; false = it couldn't play on this computer. */
export function IntroFilm({ onDone }: { onDone: (watched: boolean) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [leaving, setLeaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const done = useRef(false);
  const finish = (watched = true) => {
    if (done.current) return;
    done.current = true;
    setLeaving(true);
    window.setTimeout(() => onDone(watched), 320);
  };
  // Stuck (a decoder that never starts): don't trap anyone behind a blank screen.
  useEffect(() => {
    const t = window.setTimeout(() => video.current && video.current.currentTime === 0 && finish(false), 4000);
    return () => window.clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return finish();
    const v = video.current;
    // If the film can't play (codec, missing file), don't trap anyone behind it, and offer it again later.
    void v?.play().catch(() => finish(false));
    const k = (e: KeyboardEvent) => (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') && finish();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-[#FBFBF9] transition-opacity duration-300 ${leaving ? 'opacity-0' : 'opacity-100'}`} role="dialog" aria-modal="true" aria-label="Welcome to Classmate">
      <div className="drag absolute inset-x-0 top-0 h-10" />
      <video
        ref={video}
        src="./intro.webm"
        muted
        playsInline
        preload="auto"
        onEnded={() => finish()}
        onError={() => finish(false)}
        onTimeUpdate={(e) => setProgress(e.currentTarget.duration ? e.currentTarget.currentTime / e.currentTarget.duration : 0)}
        className="h-full w-full object-contain"
      />
      <div className="absolute bottom-6 right-7 flex items-center gap-3">
        <div className="h-[3px] w-24 overflow-hidden rounded-full bg-ink/10"><div className="h-full bg-ember" style={{ width: `${progress * 100}%` }} /></div>
        <button onClick={() => finish()} className="no-drag rounded-full border border-line bg-surface/90 px-3.5 py-1.5 text-[12.5px] font-medium text-ink-muted shadow-sm backdrop-blur hover:text-ink">
          Skip intro
        </button>
      </div>
    </div>
  );
}
