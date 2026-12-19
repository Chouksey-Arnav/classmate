// Which screen a notification opens when the student taps it. PURE MODULE (unit-tested).
// Timer and Pomodoro notifications open Focus; task reminders open Tasks.

export type Route = '/' | '/focus';

/** Titles come from pomodoro.ts `boundaries` (Break · / Focus · / Session done) and actions.ts `startTimer` (⏱). */
export const routeFor = (title: string): Route => (/^(Break ·|Focus ·|Session done|⏱)/.test(title) ? '/focus' : '/');

/** A route read back from a tapped notification's data: anything unexpected opens Tasks. */
export const routeFromData = (data: unknown): Route => ((data as { route?: unknown } | null)?.route === '/focus' ? '/focus' : '/');

/** Quick reminder times offered on a task: in an hour, tonight at 8, tomorrow at 8 AM. Past ones are left out. */
export function quickTimes(now: Date): { label: string; at: number }[] {
  const at = (d: Date, h: number, m = 0) => {
    const x = new Date(d);
    x.setHours(h, m, 0, 0);
    return x.getTime();
  };
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const hour = now.getTime() + 60 * 60_000;
  return [
    { label: 'In 1 hour', at: Math.round(hour / 60_000) * 60_000 },
    { label: 'Tonight at 8 PM', at: at(now, 20) },
    { label: 'Tomorrow at 8 AM', at: at(tomorrow, 8) },
  ].filter((t) => t.at > now.getTime() + 5 * 60_000);
}
