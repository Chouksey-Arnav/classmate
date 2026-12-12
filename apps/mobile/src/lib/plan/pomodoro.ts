// Pomodoro + one-shot timers as plain timestamps, so they survive the app being closed: the phase is
// always *computed* from startedAt and now, and every phase change is a scheduled local notification.
// PURE MODULE (unit-tested).

export type Pomodoro = {
  work: number; // minutes
  rest: number; // minutes
  rounds: number; // work blocks; a long break is not modelled (students just start another set)
  startedAt: number; // epoch ms of the (virtual) start, shifted on resume so pauses don't count
  pausedAt?: number;
  label?: string;
};

export type Phase = { phase: 'work' | 'rest' | 'done'; round: number; remainingMs: number; endsAt: number };

const MIN = 60_000;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

/** Rest scales with work the way most students use it: 25→5, 50→10, 90→15. */
export const defaultRest = (work: number) => clamp(work / 5, 5, 20);

/**
 * "pomodoro", "focus 50/10", "pomodoro 45 min", "study 30 minutes 5 minute break 3 rounds",
 * "25 5" after "pomodoro". Returns null if the text isn't asking for a pomodoro.
 */
export function parsePomodoro(text: string): Omit<Pomodoro, 'startedAt'> | null {
  const t = text.toLowerCase();
  if (!/\b(pomodoro|pomo|focus (session|timer|block|mode)|study (session|timer|block)|focus\s+\d+|study\s+\d+|start focusing|lock in)\b/.test(t)) return null;
  let work = 25;
  let rest: number | null = null;
  const ratio = t.match(/\b(\d{1,3})\s*[\/:-]\s*(\d{1,2})\b/);
  if (ratio) {
    work = Number(ratio[1]);
    rest = Number(ratio[2]);
  } else {
    const w = t.match(/\b(\d{1,3})\s*(?:m|min|mins|minutes?)?\b(?!\s*(?:m|min|mins|minutes?)?\s*(?:break|rest))/);
    const r = t.match(/\b(\d{1,2})\s*(?:m|min|mins|minutes?)?\s*(?:break|rest)\b|\b(?:break|rest)\s*(?:of|for)?\s*(\d{1,2})\b/);
    if (w) work = Number(w[1]);
    if (r) rest = Number(r[1] ?? r[2]);
  }
  const roundsM = t.match(/\b(\d{1,2})\s*(?:rounds?|sessions?|sets?|times|x)\b/);
  work = clamp(work, 5, 180);
  return { work, rest: clamp(rest ?? defaultRest(work), 1, 60), rounds: clamp(roundsM ? Number(roundsM[1]) : 4, 1, 12) };
}

/** "timer 10 min", "set a 10 minute timer", "timer for an hour", "I'm taking a 10 min shower, set a timer". */
export function parseTimer(text: string): number | null {
  const t = text.toLowerCase();
  if (!/\btimer\b/.test(t)) return null;
  const m = t.match(/\b(\d{1,3})\s*(?:-\s*)?(m|min|mins|minutes?|h|hr|hrs|hours?)\b/) ?? t.match(/\b(an?|half an?)\s*(hour)\b/);
  if (!m) return null;
  const n = m[1].startsWith('half') ? 0.5 : m[1] === 'a' || m[1] === 'an' ? 1 : Number(m[1]);
  const minutes = /^h/.test(m[2]) ? n * 60 : n;
  return minutes >= 1 && minutes <= 600 ? minutes : null;
}

export function phaseAt(p: Pomodoro, now: number): Phase {
  const at = p.pausedAt ?? now;
  let t = Math.max(0, at - p.startedAt);
  let edge = p.startedAt;
  for (let round = 1; round <= p.rounds; round++) {
    for (const phase of ['work', 'rest'] as const) {
      if (phase === 'rest' && round === p.rounds) continue; // no break after the last block
      const len = (phase === 'work' ? p.work : p.rest) * MIN;
      edge += len;
      if (t < len) return { phase, round, remainingMs: len - t, endsAt: edge };
      t -= len;
    }
  }
  return { phase: 'done', round: p.rounds, remainingMs: 0, endsAt: edge };
}

/** Every phase change after `now`, for local notifications. */
export function boundaries(p: Pomodoro, now: number): { at: number; title: string; body: string }[] {
  const out: { at: number; title: string; body: string }[] = [];
  let edge = p.startedAt;
  for (let round = 1; round <= p.rounds; round++) {
    edge += p.work * MIN;
    const last = round === p.rounds;
    out.push(
      last
        ? { at: edge, title: 'Session done 🎉', body: `${p.rounds} × ${p.work} min${p.label ? ` on ${p.label}` : ''}. Nice work.` }
        : { at: edge, title: `Break · ${p.rest} min`, body: `Round ${round} of ${p.rounds} done. Stand up, water, no phone doom-scroll.` },
    );
    if (!last) {
      edge += p.rest * MIN;
      out.push({ at: edge, title: `Focus · round ${round + 1}`, body: `${p.work} minutes. Back to it${p.label ? `: ${p.label}` : ''}.` });
    }
  }
  return out.filter((b) => b.at > now);
}

export const pause = (p: Pomodoro, now: number): Pomodoro => (p.pausedAt ? p : { ...p, pausedAt: now });
export const resume = (p: Pomodoro, now: number): Pomodoro => {
  if (!p.pausedAt) return p;
  const { pausedAt, ...rest } = p;
  return { ...rest, startedAt: p.startedAt + (now - pausedAt) };
};

export const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
