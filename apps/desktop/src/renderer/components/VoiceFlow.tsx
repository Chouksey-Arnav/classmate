// What the pill shows while Classmate hears you: your voice as a few soft, flowing waves, never the words.
// (Live captions of a half-heard sentence read as "it's getting me wrong" even when the final text is right.)
// Amplitude follows the mic level, smoothed; the waves taper to nothing at both ends. `settling` = you've stopped
// and Whisper is turning it into text: the waves calm into a slow shimmer.
import { useEffect, useRef } from 'react';

type Props = { level: number; settling?: boolean; className?: string; height?: number };

const WAVES = [
  { speed: 1.6, freq: 1.7, amp: 1, width: 2, color: 'rgba(232,106,66,0.95)' },
  { speed: -1.1, freq: 2.3, amp: 0.7, width: 1.5, color: 'rgba(255,170,130,0.55)' },
  { speed: 0.8, freq: 1.2, amp: 0.55, width: 1.25, color: 'rgba(255,255,255,0.35)' },
];

export function VoiceFlow({ level, settling = false, className = '', height = 36 }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef(0);
  target.current = settling ? 0.12 : Math.max(0.08, Math.min(1, level));
  const settlingRef = useRef(settling);
  settlingRef.current = settling;

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const g = c.getContext('2d');
    if (!g) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let amp = 0.1;
    let t = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      // Rise fast, fall slower: speech looks alive, pauses don't flatline instantly.
      const k = target.current > amp ? 0.35 : 0.08;
      amp += (target.current - amp) * k;
      t += dt * (settlingRef.current ? 0.6 : 1) * (reduce ? 0.3 : 1);
      const mid = h / 2;
      for (const wv of WAVES) {
        g.beginPath();
        g.lineWidth = wv.width;
        g.strokeStyle = wv.color;
        g.lineCap = 'round';
        for (let x = 0; x <= w; x += 2) {
          const u = x / w;
          const taper = Math.pow(Math.sin(Math.PI * u), 1.6); // 0 at the ends, 1 in the middle
          const y = mid + Math.sin(u * Math.PI * 2 * wv.freq + t * wv.speed * 4) * taper * wv.amp * amp * (h * 0.42);
          if (x === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvas} aria-hidden className={`block w-full ${className}`} style={{ height }} />;
}
