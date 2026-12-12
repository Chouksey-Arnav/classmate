// "Open Claude" → try the installed app, else offer the web.
// iOS only lets us *check* schemes listed in app.json → ios.infoPlist.LSApplicationQueriesSchemes.
// PURE MODULE (unit-tested).
//
// ⚠️ Schemes marked `verified: false` are best guesses. Verify each on a real device before launch;
// a wrong scheme just falls back to the web URL, so failure is graceful, not broken.

export type KnownApp = { name: string; aliases: string[]; scheme?: string; web: string; verified: boolean };

export const KNOWN_APPS: KnownApp[] = [
  { name: 'Claude', aliases: ['claude', 'claude ai'], scheme: 'claude://', web: 'https://claude.ai', verified: false },
  { name: 'ChatGPT', aliases: ['chatgpt', 'chat gpt'], scheme: 'chatgpt://', web: 'https://chatgpt.com', verified: false },
  { name: 'Google Docs', aliases: ['google docs', 'docs'], scheme: 'googledocs://', web: 'https://docs.google.com', verified: true },
  { name: 'Google Classroom', aliases: ['google classroom', 'classroom'], scheme: 'googleclassroom://', web: 'https://classroom.google.com', verified: false },
  { name: 'Canvas', aliases: ['canvas', 'canvas student'], scheme: 'canvas-courses://', web: 'https://canvas.instructure.com', verified: false },
  { name: 'YouTube', aliases: ['youtube', 'yt'], scheme: 'youtube://', web: 'https://youtube.com', verified: true },
  { name: 'Spotify', aliases: ['spotify'], scheme: 'spotify://', web: 'https://open.spotify.com', verified: true },
  { name: 'Notion', aliases: ['notion'], scheme: 'notion://', web: 'https://notion.so', verified: false },
  { name: 'Quizlet', aliases: ['quizlet'], scheme: 'quizlet://', web: 'https://quizlet.com', verified: false },
  { name: 'Khan Academy', aliases: ['khan academy', 'khan'], scheme: 'khanacademy://', web: 'https://khanacademy.org', verified: false },
  { name: 'Chrome', aliases: ['chrome', 'google chrome'], scheme: 'googlechrome://', web: 'https://google.com', verified: true },
  { name: 'Zoom', aliases: ['zoom'], scheme: 'zoomus://', web: 'https://zoom.us', verified: true },
];

export function findApp(target: string): KnownApp | undefined {
  const t = target.trim().toLowerCase();
  return KNOWN_APPS.find((a) => a.aliases.includes(t) || a.name.toLowerCase() === t);
}

export type QuickLinkLike = { name: string; url: string };

/** Fuzzy match "ted talk" against saved quick links ("TED Talk", "my ted talk doc"). */
export function findQuickLink<T extends QuickLinkLike>(target: string, links: T[]): T | undefined {
  const norm = (s: string) => s.toLowerCase().replace(/\b(my|the|doc|document|link)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const t = norm(target);
  if (!t) return undefined;
  return links.find((l) => norm(l.name) === t) ?? links.find((l) => norm(l.name).includes(t) || t.includes(norm(l.name)));
}
