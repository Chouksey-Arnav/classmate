// Classmate's small design system for the app window: one set of controls so every page looks and behaves the same,
// and everything you can hover explains itself.
import { useEffect, useRef, useState } from 'react';

/** Hover (or focus) for ~350 ms and a short explanation appears. Optional keyboard shortcut on the right. */
export function Tip({ label, keys, side = 'top', children, className = '' }: { label: React.ReactNode; keys?: string; side?: 'top' | 'bottom' | 'right' | 'left'; children: React.ReactNode; className?: string }) {
  const [show, setShow] = useState(false);
  const t = useRef(0);
  const on = () => {
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setShow(true), 350);
  };
  const off = () => {
    window.clearTimeout(t.current);
    setShow(false);
  };
  useEffect(() => () => window.clearTimeout(t.current), []);
  const pos = {
    top: 'bottom-full left-1/2 mb-2 -translate-x-1/2',
    bottom: 'top-full left-1/2 mt-2 -translate-x-1/2',
    right: 'left-full top-1/2 ml-2 -translate-y-1/2',
    left: 'right-full top-1/2 mr-2 -translate-y-1/2',
  }[side];
  return (
    <span className={`relative inline-flex ${className}`} onMouseEnter={on} onMouseLeave={off} onFocus={on} onBlur={off}>
      {children}
      {show && (
        <span role="tooltip" className={`pointer-events-none absolute z-50 flex w-max max-w-[260px] items-center gap-2 rounded-lg bg-[#16181B] px-2.5 py-1.5 text-[12px] leading-snug font-normal text-white shadow-lg ${pos}`}>
          <span>{label}</span>
          {keys && <Kbd dark>{keys}</Kbd>}
        </span>
      )}
    </span>
  );
}

export const Kbd = ({ children, dark }: { children: React.ReactNode; dark?: boolean }) => (
  <kbd className={`rounded-[5px] px-1.5 py-px font-sans text-[11px] font-medium ${dark ? 'bg-white/12 text-white/80' : 'border border-line bg-surface text-ink-muted shadow-[0_1px_0_rgba(0,0,0,0.04)]'}`}>{children}</kbd>
);

export const PageHeader = ({ title, sub, actions }: { title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode }) => (
  <div className="mb-7 flex items-end gap-4">
    <div className="min-w-0 flex-1">
      <h1 className="font-display text-[30px] font-normal leading-tight tracking-[-0.015em] text-ink">{title}</h1>
      {sub && <p className="mt-1 max-w-[600px] text-[13.5px] leading-relaxed text-ink-muted">{sub}</p>}
    </div>
    {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
  </div>
);

export const Panel = ({ children, className = '', title, action, sub }: { children: React.ReactNode; className?: string; title?: React.ReactNode; action?: React.ReactNode; sub?: React.ReactNode }) => (
  <section className={`rounded-[14px] border border-line bg-surface ${className}`}>
    {title && (
      <header className="flex items-center gap-3 border-b border-line/70 px-5 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-semibold text-ink">{title}</div>
          {sub && <div className="text-[12px] text-ink-faint">{sub}</div>}
        </div>
        {action}
      </header>
    )}
    <div className={title ? 'px-5 py-4' : 'p-5'}>{children}</div>
  </section>
);

/** A quiet list section (Home): a sentence-case heading with an optional link, then rows split by hairlines. No box. */
export const Section = ({ title, action, children, className = '' }: { title: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section className={className}>
    <header className="mb-1 flex items-baseline gap-3 border-b border-line pb-2">
      <h2 className="flex-1 text-[13px] font-semibold text-ink">{title}</h2>
      {action}
    </header>
    <div className="divide-y divide-line/70">{children}</div>
  </section>
);

/** One setting: what it is and why on the left, the control on the right. */
export const Row = ({ title, desc, children, badge }: { title: React.ReactNode; desc?: React.ReactNode; children?: React.ReactNode; badge?: React.ReactNode }) => (
  <div className="flex items-start gap-6 border-b border-line/60 py-3.5 first:pt-0 last:border-0 last:pb-0">
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2 text-[13.5px] font-medium text-ink">{title}{badge}</div>
      {desc && <div className="mt-0.5 text-[12.5px] leading-relaxed text-ink-muted">{desc}</div>}
    </div>
    {children && <div className="flex shrink-0 items-center gap-2 pt-0.5">{children}</div>}
  </div>
);

export const Badge = ({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'ember' | 'success' | 'warn' }) => {
  const c = { neutral: 'bg-ink/[0.05] text-ink-muted', ember: 'bg-ember-soft text-ember', success: 'bg-[#E6F2EC] text-success', warn: 'bg-[#FDF3E1] text-[#9A6412]' }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${c}`}>{children}</span>;
};

export function Toggle({ on: value, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={value} aria-label={label} onClick={() => set(!value)} className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-150 ${value ? 'bg-ember' : 'bg-[#DCDCD6]'}`}>
      <span className={`absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] transition-all duration-150 ${value ? 'left-[18px]' : 'left-[2px]'}`} />
    </button>
  );
}

export const Empty = ({ icon, title, children }: { icon?: React.ReactNode; title?: string; children?: React.ReactNode }) => (
  <div className="flex flex-col items-center rounded-2xl bg-ink/[0.025] px-6 py-12 text-center">
    {icon && <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-ink/[0.04] text-ink-faint">{icon}</div>}
    {title && <div className="text-[14px] font-medium text-ink">{title}</div>}
    {children && <div className="mt-1 max-w-[380px] text-[13px] text-ink-faint">{children}</div>}
  </div>
);

export const Label = ({ children }: { children: React.ReactNode }) => <div className="mb-1.5 text-[12px] font-medium text-ink-muted">{children}</div>;
export const input = 'w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[13.5px] text-ink placeholder:text-ink-faint transition focus:border-ember/60 focus:outline-none focus:ring-[3px] focus:ring-ember/12';
export const primary = 'inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-ink px-3.5 py-2 text-[13px] font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] transition hover:bg-ink/88 active:translate-y-px disabled:opacity-40';
export const accent = 'inline-flex items-center justify-center gap-1.5 rounded-[10px] bg-ember px-3.5 py-2 text-[13px] font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] transition hover:bg-ember/90 active:translate-y-px disabled:opacity-40';
export const ghost = 'inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink transition hover:bg-ink/[0.03] active:translate-y-px disabled:opacity-40';
export const iconBtn = 'grid h-8 w-8 place-items-center rounded-[9px] text-ink-muted transition hover:bg-ink/[0.05] hover:text-ink';
