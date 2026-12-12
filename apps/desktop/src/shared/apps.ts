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

export type OpenPlan = { how: 'app'; app: DesktopApp; say: string } | { how: 'web'; url: string; say: string } | { how: 'unknown'; say: string };

export function planOpen(target: string, installed: (app: DesktopApp) => boolean): OpenPlan {
  const app = findDesktopApp(target);
  if (app) {
    if (installed(app)) return { how: 'app', app, say: `Opening ${app.name}.` };
    const label = app.name === 'Perplexity' ? 'Perplexity AI' : app.name;
    return { how: 'web', url: app.web, say: `You don't have the ${app.name} app, so I'm opening ${label} in your browser.` };
  }
  const url = asUrl(target);
  if (url) return { how: 'web', url, say: `Opening ${new URL(url).hostname}.` };
  return { how: 'unknown', say: `I don't know "${target}" yet. Say "save this as ${target}" on the page you mean, and next time it's one word.` };
}
