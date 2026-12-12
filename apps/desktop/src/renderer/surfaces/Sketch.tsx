// Quick sketch: a transparent pen layer over the whole screen. Draw on top of anything; save it to Notes or clear it.
import { useEffect, useRef, useState } from 'react';
import { Eraser, Highlighter, NotebookPen, Pen, Trash2, X } from 'lucide-react';
import { invoke } from '../lib/api.ts';

const COLORS = ['#D85934', '#1D2125', '#2F7D5B', '#2563EB', '#F4F5F7'];
type Tool = 'pen' | 'marker' | 'eraser';

export function Sketch() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(COLORS[0]);
  const [tool, setTool] = useState<Tool>('pen');
  const [saved, setSaved] = useState(false);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  const history = useRef<ImageData[]>([]);

  useEffect(() => void (document.body.className = 'clear'), []);
  useEffect(() => {
    const c = canvas.current!;
    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      const g0 = c.getContext('2d', { willReadFrequently: true })!;
      const img = c.width ? g0.getImageData(0, 0, c.width, c.height) : null;
      c.width = window.innerWidth * dpr;
      c.height = window.innerHeight * dpr;
      g0.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (img) g0.putImageData(img, 0, 0);
    };
    fit();
    window.addEventListener('resize', fit);
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void invoke('window:hide');
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') undo();
    };
    window.addEventListener('keydown', k);
    return () => (window.removeEventListener('resize', fit), window.removeEventListener('keydown', k));
  }, []);

  const ctx = () => canvas.current!.getContext('2d', { willReadFrequently: true })!;
  const undo = () => {
    const last = history.current.pop();
    if (last) ctx().putImageData(last, 0, 0);
  };
  const down = (e: React.PointerEvent) => {
    const c = canvas.current!;
    history.current.push(ctx().getImageData(0, 0, c.width, c.height));
    if (history.current.length > 30) history.current.shift();
    drawing.current = { x: e.clientX, y: e.clientY };
    c.setPointerCapture(e.pointerId);
    setSaved(false);
  };
  const move = (e: React.PointerEvent) => {
    const p = drawing.current;
    if (!p) return;
    const g = ctx();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    g.globalAlpha = tool === 'marker' ? 0.35 : 1;
    g.strokeStyle = color;
    g.lineWidth = (tool === 'eraser' ? 28 : tool === 'marker' ? 18 : 3.5) * (e.pressure > 0 && e.pointerType === 'pen' ? 0.5 + e.pressure : 1);
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(e.clientX, e.clientY);
    g.stroke();
    drawing.current = { x: e.clientX, y: e.clientY };
  };
  const up = () => (drawing.current = null);

  const save = async () => {
    const c = canvas.current!;
    // Put the drawing on paper so it reads in Notes (the layer itself is transparent).
    const out = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(c.width, c.height));
    out.width = c.width * scale;
    out.height = c.height * scale;
    const g = out.getContext('2d')!;
    g.fillStyle = '#FAFAF7';
    g.fillRect(0, 0, out.width, out.height);
    g.drawImage(c, 0, 0, out.width, out.height);
    await invoke('notes:add', { title: `Sketch · ${new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`, body: '', source: 'sketch', image: out.toDataURL('image/jpeg', 0.85) });
    setSaved(true);
  };

  const tb = (active: boolean) => `grid h-9 w-9 place-items-center rounded-xl ${active ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10'}`;
  return (
    <div className="fixed inset-0">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full cursor-crosshair" style={{ background: 'rgba(0,0,0,0.04)' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div className="absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-white/10 bg-[#141618]/95 p-1.5 text-white shadow-2xl">
        <button aria-label="Pen" title="Pen" className={tb(tool === 'pen')} onClick={() => setTool('pen')}><Pen size={16} /></button>
        <button aria-label="Highlighter" title="Highlighter" className={tb(tool === 'marker')} onClick={() => setTool('marker')}><Highlighter size={16} /></button>
        <button aria-label="Eraser" title="Eraser" className={tb(tool === 'eraser')} onClick={() => setTool('eraser')}><Eraser size={16} /></button>
        <div className="mx-1 h-6 w-px bg-white/10" />
        {COLORS.map((c) => (
          <button key={c} aria-label={`Colour ${c}`} onClick={() => (setColor(c), tool === 'eraser' && setTool('pen'))} className="grid h-9 w-7 place-items-center">
            <span className={`h-4 w-4 rounded-full ${color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#141618]' : ''}`} style={{ background: c }} />
          </button>
        ))}
        <div className="mx-1 h-6 w-px bg-white/10" />
        <button aria-label="Clear" title="Clear" className={tb(false)} onClick={() => { const c = canvas.current!; ctx().clearRect(0, 0, c.width, c.height); history.current = []; }}><Trash2 size={16} /></button>
        <button title="Save to Notes" onClick={() => void save()} className="flex h-9 items-center gap-1.5 rounded-xl px-3 text-[13px] hover:bg-white/10"><NotebookPen size={15} />{saved ? 'Saved' : 'Save'}</button>
        <button aria-label="Close sketch (Esc)" title="Close (Esc)" className={tb(false)} onClick={() => void invoke('window:hide')}><X size={16} /></button>
      </div>
    </div>
  );
}
