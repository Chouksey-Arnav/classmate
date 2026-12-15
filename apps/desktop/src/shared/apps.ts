// "Open Perplexity" → the installed app if there is one, else the website. PURE MODULE (unit-tested).
// Detection itself (is it installed?) happens in the main process per OS; this file decides and words the reply.

export type DesktopApp = {
  name: string;
  aliases: string[];
  web: string;
  /** macOS app bundle names to look for in /Applications (without .app). */
  mac?: string[];
  /** Windows: Start Menu shortcut names (without .lnk), or a URI scheme the app registers. */
  win?: string[];
  scheme?: string;
};

export const DESKTOP_APPS: DesktopApp[] = [
  { name: 'Perplexity', aliases: ['perplexity', 'perplexity ai'], web: 'https://www.perplexity.ai', mac: ['Perplexity'], win: ['Perplexity'] },
  { name: 'Claude', aliases: ['claude', 'claude ai'], web: 'https://claude.ai', mac: ['Claude'], win: ['Claude'] },
  { name: 'ChatGPT', aliases: ['chatgpt', 'chat gpt'], web: 'https://chatgpt.com', mac: ['ChatGPT'], win: ['ChatGPT'] },
  { name: 'Google Docs', aliases: ['google docs', 'docs'], web: 'https://docs.google.com' },
  { name: 'Google Drive', aliases: ['google drive', 'drive'], web: 'https://drive.google.com', mac: ['Google Drive'] },
  { name: 'Google Classroom', aliases: ['google classroom', 'classroom'], web: 'https://classroom.google.com' },
  { name: 'Gmail', aliases: ['gmail', 'email', 'mail', 'my email'], web: 'https://mail.google.com' },
  { name: 'Canvas', aliases: ['canvas'], web: 'https://canvas.instructure.com' },
  { name: 'Quizlet', aliases: ['quizlet'], web: 'https://quizlet.com' },
  { name: 'Khan Academy', aliases: ['khan academy', 'khan'], web: 'https://www.khanacademy.org' },
  { name: 'Desmos', aliases: ['desmos', 'graphing calculator'], web: 'https://www.desmos.com/calculator' },
  { name: 'YouTube', aliases: ['youtube', 'yt'], web: 'https://www.youtube.com' },
  { name: 'Spotify', aliases: ['spotify', 'music'], web: 'https://open.spotify.com', mac: ['Spotify'], win: ['Spotify'], scheme: 'spotify:' },
  { name: 'Notion', aliases: ['notion'], web: 'https://www.notion.so', mac: ['Notion'], win: ['Notion'] },
  { name: 'Zoom', aliases: ['zoom'], web: 'https://zoom.us', mac: ['zoom.us'], win: ['Zoom'] },
  { name: 'Microsoft Word', aliases: ['word', 'microsoft word'], web: 'https://www.office.com/launch/word', mac: ['Microsoft Word'], win: ['Word'] },
  { name: 'PowerPoint', aliases: ['powerpoint', 'ppt', 'slides'], web: 'https://www.office.com/launch/powerpoint', mac: ['Microsoft PowerPoint'], win: ['PowerPoint'] },
  { name: 'Excel', aliases: ['excel'], web: 'https://www.office.com/launch/excel', mac: ['Microsoft Excel'], win: ['Excel'] },
  { name: 'Chrome', aliases: ['chrome', 'google chrome', 'browser'], web: 'https://www.google.com', mac: ['Google Chrome'], win: ['Google Chrome'] },
  { name: 'Safari', aliases: ['safari'], web: 'https://www.google.com', mac: ['Safari'] },
  { name: 'Calculator', aliases: ['calculator', 'calc'], web: 'https://www.desmos.com/scientific', mac: ['Calculator'], win: ['Calculator'] },
  { name: 'Notes', aliases: ['apple notes'], web: 'https://www.icloud.com/notes', mac: ['Notes'] },
];

export function findDesktopApp(target: string): DesktopApp | undefined {
  const t = target.trim().toLowerCase().replace(/^(?:the|my)\s+/, '').replace(/\s+(?:app|application|website|site)$/, '');
  return DESKTOP_APPS.find((a) => a.aliases.includes(t) || a.name.toLowerCase() === t);
}

/** A bare domain or URL the student said ("open wikipedia.org"). */
export function asUrl(target: string): string | null {
  const t = target.trim();
  if (/^https?:\/\/\S+$/i.test(t)) return t;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t)) return `https://${t}`;
  return null;
}

export type OpenPlan = { how: 'app'; app: DesktopApp; say: string } | { how: 'web'; url: string; say: string } | { how: 'search'; url: string; say: string };

/** What they said, minus "the", "my", "app": "the blorp app" → "blorp". */
export const bareTarget = (target: string) => target.trim().replace(/^(?:the|my)\s+/i, '').replace(/\s+(?:app|application|website|site)$/i, '').trim();

export function planOpen(target: string, installed: (app: DesktopApp) => boolean): OpenPlan {
  const app = findDesktopApp(target);
  if (app) {
    if (installed(app)) return { how: 'app', app, say: `Opening ${app.name}.` };
    const label = app.name === 'Perplexity' ? 'Perplexity AI' : app.name;
    return { how: 'web', url: app.web, say: `You don't have the ${app.name} app, so I'm opening ${label} in your browser.` };
  }
  const url = asUrl(target);
  if (url) return { how: 'web', url, say: `Opening ${new URL(url).hostname}.` };
  // Never a lecture ("say save this as…"): do the most useful thing, which is find it on the web.
  const q = bareTarget(target);
  return { how: 'search', url: `https://www.google.com/search?q=${encodeURIComponent(q)}`, say: `No app called ${q} here, so I searched for it.` };
}

// ---------- any installed app ("open GarageBand", "open vs code", "launch minecraft") ----------
export type InstalledApp = { name: string; path: string };

const STOP = /\b(?:the|my|app|application|program|please)\b/g;
const squash = (s: string) => s.toLowerCase().replace(/\.(?:app|lnk)$/i, '').replace(/[’']/g, '').replace(STOP, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
// Words that are usually just the publisher: "Microsoft Teams" is "teams", "Adobe Photoshop 2026" is "photoshop".
const VENDOR = /^(?:microsoft|adobe|google|apple|autodesk|jetbrains|mozilla)\s+/;
// Words people say for apps whose real name is different.
const SPOKEN: Record<string, string> = { 'vs code': 'visual studio code', vscode: 'visual studio code', 'code': 'visual studio code', 'app store': 'app store', settings: 'system settings', 'system preferences': 'system settings', 'file explorer': 'file explorer', finder: 'finder', terminal: 'terminal', 'command prompt': 'command prompt', photoshop: 'photoshop', 'garage band': 'garageband', 'face time': 'facetime', 'i movie': 'imovie', 'key note': 'keynote' };

/** Best installed app for what they said, or null. Exact name > name minus publisher/version > starts with > all
 *  words present. Short or vague targets (< 3 letters) never fuzzy-match, so "open a" doesn't launch something odd. */
export function matchInstalledApp(target: string, apps: InstalledApp[]): InstalledApp | null {
  let t = squash(target);
  if (!t) return null;
  t = SPOKEN[t] ?? t;
  const tight = t.replace(/\s+/g, '');
  let best: { app: InstalledApp; score: number } | null = null;
  for (const app of apps) {
    const n = squash(app.name);
    const bare = n.replace(VENDOR, '').replace(/\s+(?:\d{2,4}|cc|x64|x86)$/g, '');
    let score = 0;
    if (n === t || n.replace(/\s+/g, '') === tight) score = 100;
    else if (bare === t || bare.replace(/\s+/g, '') === tight) score = 90;
    else if (t.length >= 3 && (n.startsWith(`${t} `) || bare.startsWith(`${t} `))) score = 70;
    else if (t.length >= 4 && t.split(' ').every((w) => n.split(' ').includes(w))) score = 50;
    // Shorter names win ties: "Zoom" over "Zoom Outlook Plugin".
    if (score && (!best || score > best.score || (score === best.score && app.name.length < best.app.name.length))) best = { app, score };
  }
  return best?.app ?? null;
}
