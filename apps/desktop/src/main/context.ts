// What the model knows about the student on each request (built fresh, so it's always current).
import { formatWhen } from '../../../mobile/src/lib/plan/when.ts';
import type { DesktopContext } from '../shared/prompts.ts';
import { describeForModel } from '../shared/vault.ts';
import { notesForModel } from '../shared/notes.ts';
import { DEFAULT_AUTO_SCOPE } from '../shared/autoScope.ts';
import { sheetForModel } from '../shared/autoSetup.ts';
import { cachedEventLines, calendarConnected } from './calendar.ts';
import { schoolContext } from './classroom.ts';
import { getState } from './store.ts';
import { isMas } from './distribution.ts';

export function buildContext(extra: Partial<DesktopContext> = {}, query = ''): DesktopContext {
  const s = getState();
  const now = new Date();
  const school = schoolContext();
  return {
    name: s.settings.name || undefined,
    os: process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : 'Linux',
    now: now.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
    memories: s.memories.map((m) => m.text),
    agenda: s.tasks
      .filter((t) => !t.done)
      .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity))
      .slice(0, 8)
      .map((t) => (t.at ? `${formatWhen(t.at, now)} · ${t.title}` : t.title)),
    links: s.links.map((l) => l.name),
    linkUrls: s.links.map((l) => `${l.name} — ${l.url}`),
    schoolLinks: [...s.links.filter((l) => l.school).map((l) => `${l.name} — ${l.url}`), ...school.links],
    classes: school.lines.length ? school.lines : undefined,
    logins: describeForModel(s.credentials),
    writingStyle: s.settings.writingStyle || undefined,
    autoScope: s.settings.autoScope ?? DEFAULT_AUTO_SCOPE,
    calendar: calendarConnected() ? cachedEventLines() : undefined,
    notes: notesForModel(s.notes, query),
    autoSheet: sheetForModel(s.autoProfile?.sheet),
    noHands: isMas() || undefined,
    ...extra,
  };
}
