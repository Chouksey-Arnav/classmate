// A diagram pinned on top of your work. Drag it by its top bar; close it when you're done.
import { X } from 'lucide-react';
import { useEffect } from 'react';
import { toVisual } from '../../../../mobile/src/lib/ai/rich.ts';
import { invoke } from '../lib/api.ts';
import { Visual } from '../components/Visual.tsx';

export function Pin({ json }: { json: string }) {
  useEffect(() => void (document.body.className = 'clear'), []);
  let v = null;
  try {
    v = toVisual(JSON.parse(json));
  } catch {
    /* fall through */
  }
  return (
    <div className="h-full p-2">
      <div className="flex h-full flex-col overflow-hidden rounded-[18px] border border-line bg-surface/97 shadow-[0_14px_40px_-12px_rgba(29,33,37,0.35)]">
        <div className="drag flex h-8 shrink-0 items-center px-3">
          <div className="h-1 w-8 rounded-full bg-line" />
          <div className="flex-1" />
          <button aria-label="Unpin" onClick={() => void invoke('window:hide')} className="no-drag text-ink-faint hover:text-ink"><X size={14} /></button>
        </div>
        <div className="no-drag flex-1 overflow-auto px-2 pb-2">{v ? <Visual v={v} actions={false} /> : <div className="p-4 text-[13px] text-ink-muted">This diagram couldn’t be drawn.</div>}</div>
      </div>
    </div>
  );
}
