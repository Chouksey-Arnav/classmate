// Auto mode's read_page tool: a web page's readable text in one step, instead of scrolling and screenshotting a long
// article one screenful (and one model round-trip) at a time. PURE MODULE (unit-tested); the fetch is in agent.ts.
// Not a full Readability port: it keeps <article>/<main> when the page has one, drops chrome (nav, header, footer,
// aside, forms, scripts), keeps headings, paragraphs and list items on their own lines, and caps the length.

const DROP = ['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'nav', 'header', 'footer', 'aside', 'form', 'button', 'select', 'figure'];
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** The page's main text. `max` caps the characters (the model reads it; a book-length page would flood the turn). */
export function readableText(html: string, max = 12_000): { title: string; text: string; truncated: boolean } {
  const title = decodeEntities((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim());
  let body = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const tag of DROP) body = body.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>`, 'gi'), ' ');
  const main = /<article\b[\s\S]*?<\/article>/i.exec(body)?.[0] ?? /<main\b[\s\S]*?<\/main>/i.exec(body)?.[0];
  if (main && main.replace(/<[^>]+>/g, '').trim().length > 400) body = main;
  const text = decodeEntities(
    body
      .replace(/<(h[1-6])\b[^>]*>/gi, '\n\n## ')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr|\/blockquote|\/section)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^## *\n/gm, '')
    .trim();
  return text.length > max ? { title, text: `${text.slice(0, max).replace(/\s+\S*$/, '')}…`, truncated: true } : { title, text, truncated: false };
}

/** Only plain web pages: no local files, no private network addresses (a page could point Auto at the router). */
export function readableUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === '[::1]' || /^\[f[cd]/.test(h)) return null;
  return u;
}
