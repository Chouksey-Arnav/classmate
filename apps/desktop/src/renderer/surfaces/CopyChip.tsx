// Classmate Voice's Copy chip (main/windows.ts copyChipWindow): what you just said, with a Copy button, at the bottom
// of the screen for 5 s when there was no text field for the words to land in. Hovering keeps it open; it never takes
// the keyboard. Clicking Copy puts the words on the clipboard (main does it: this page has no clipboard access).
import { Check, Copy, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { invoke, on } from '../lib/api.ts';

const SHOW_MS = 5000;

export function CopyChip() {
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const hover = useRef(false);
  const timer = useRef<number | null>(null);
  const close = () => void invoke('copy:close').catch(() => {});
  const arm = (ms = SHOW_MS) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => (hover.current ? arm(1500) : close()), ms);
  };
  const load = () => {
    setCopied(false);
    void invoke<string>('copy:get').then((t) => (setText(t), arm()));
  };
  useEffect(() => {
    document.body.className = 'clear';
    load();
    const off = on('copy:text', load); // a new dictation while the chip is still up
    return () => {
      off();
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);
  const copy = async () => {
    if (await invoke<boolean>('copy:copy').catch(() => false)) {
      setCopied(true);
      arm(1200);
    }
  };
  if (!text) return null;
  return (
    <div className="flex h-screen items-center justify-center p-1.5" onMouseEnter={() => (hover.current = true)} onMouseLeave={() => (hover.current = false)}>
      <div className="flex max-w-full items-center gap-2 rounded-full border border-black/10 bg-white/95 py-1.5 pl-4 pr-1.5 text-[13px] text-ink shadow-[0_10px_30px_-12px_rgba(16,18,20,0.45)] backdrop-blur">
        <span className="min-w-0 flex-1 truncate text-ink-muted" title={text}>{text}</span>
        <button onClick={() => void copy()} className="flex shrink-0 items-center gap-1.5 rounded-full bg-ember px-3 py-1.5 text-[12.5px] font-medium text-white hover:brightness-105" aria-label="Copy what you said">
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button onClick={close} aria-label="Close" className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-faint hover:bg-ink/[0.06] hover:text-ink"><X size={13} /></button>
      </div>
    </div>
  );
}
