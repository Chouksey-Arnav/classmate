// Paste everything at once: one box takes a whole dump of links (a list, an email, notes with links in them) and
// turns it into named quick links, marks the school ones, and picks up teachers it can see ("AP Bio, Ms. Rao: …").
// Also used on what the student answers Auto mode, so a link they paste there is saved for next time.
// PURE MODULE (unit-tested).

export type SortedLink = { name: string; url: string; school: boolean };
export type Sorted = { links: SortedLink[]; facts: string[] };

const URL_RE = /\bhttps?:\/\/[^\s<>"'`)\]]+|\b(?:www\.)[^\s<>"'`)\]]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|edu|net|io|us|gov|k12\.[a-z]{2}\.us)\/[^\s<>"'`)\]]*/gi;

// Sites that are school work: Auto mode gets their full addresses and goes straight there.
const SCHOOL_HOSTS: [RegExp, string][] = [
  [/(^|\.)classroom\.google\.com$/, 'Google Classroom'],
  [/(^|\.)docs\.google\.com$/, 'Google Doc'],
  [/(^|\.)drive\.google\.com$/, 'Google Drive'],
  [/(^|\.)sites\.google\.com$/, 'Class site'],
  [/(^|\.)instructure\.com$|(^|\.)canvas\./, 'Canvas'],
  [/(^|\.)schoology\.com$/, 'Schoology'],
  [/(^|\.)blackboard\.com$/, 'Blackboard'],
  [/(^|\.)(brightspace|d2l)\.com$/, 'Brightspace'],
  [/(^|\.)powerschool\.com$/, 'PowerSchool'],
  [/(^|\.)infinitecampus\.(org|com)$/, 'Infinite Campus'],
  [/(^|\.)clever\.com$/, 'Clever'],
  [/(^|\.)classlink\.com$/, 'ClassLink'],
  [/(^|\.)khanacademy\.org$/, 'Khan Academy'],
  [/(^|\.)quizlet\.com$/, 'Quizlet'],
  [/(^|\.)edpuzzle\.com$/, 'Edpuzzle'],
  [/(^|\.)deltamath\.com$/, 'DeltaMath'],
  [/(^|\.)(savvasrealize|pearson|mheducation|mcgraw-hill|hmhco|cengage)\.com$/, 'Textbook'],
  [/(^|\.)turnitin\.com$/, 'Turnitin'],
  [/(^|\.)collegeboard\.org$/, 'College Board'],
  [/(^|\.)apclassroom\.collegeboard\.org$/, 'AP Classroom'],
  [/(^|\.)office\.com$|(^|\.)sharepoint\.com$|(^|\.)onedrive\.live\.com$/, 'Office'],
  [/\.edu$|\.k12\.[a-z]{2}\.us$|(^|\.)k12\./, 'School site'],
];

const DOC_KIND: [RegExp, string][] = [
  [/\/document\//, 'Google Doc'],
  [/\/spreadsheets\//, 'Google Sheet'],
  [/\/presentation\//, 'Google Slides'],
  [/\/forms\//, 'Google Form'],
];

/** Lowercase host without "www.", or '' if it isn't a usable web address. */
function hostOf(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function clean(raw: string): string {
  let u = raw.replace(/[.,;:!?]+$/, '');
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
}

/** The words on the line before the link ("AP Bio – Ms. Rao: https://…" → "AP Bio – Ms. Rao"). */
function labelBefore(line: string, at: number): string {
  return line
    .slice(0, at)
    .replace(URL_RE, ' ')
    .replace(/^[\s\-–—•*·>#\d.)]+/, '')
    .replace(/[\s:\-–—|=>(\[]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

const TEACHER = /\b(Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Professor|Señora|Senora|Señor|Senor|Madame|Monsieur)\.?\s+([A-Z][A-Za-z'’-]+(?:\s+[A-Z][A-Za-z'’-]+)?)/;

/** A class + teacher fact from a label like "AP Bio – Ms. Rao" → "AP Bio teacher: Ms. Rao". */
function teacherFact(label: string): string | null {
  const m = TEACHER.exec(label);
  if (!m) return null;
  const title = m[1].replace(/\.$/, '');
  const who = `${title}${/^(Mr|Mrs|Ms|Mx|Dr)$/.test(title) ? '.' : ''} ${m[2]}`;
  const cls = label.replace(m[0], '').replace(/\b(teacher|class|with|by|from)\b/gi, ' ').replace(/[\s:\-–—|,()'’s]+$/, '').replace(/^[\s:\-–—|,()]+/, '').replace(/\s+/g, ' ').trim();
  return cls ? `${cls} teacher: ${who}` : `A teacher: ${who}`;
}

/** A short name for a link with no words next to it, from where it points. */
export function nameFromUrl(url: string): string {
  const host = hostOf(url);
  if (!host) return 'Link';
  for (const [re, name] of DOC_KIND) if (host === 'docs.google.com' && re.test(url)) return name;
  for (const [re, name] of SCHOOL_HOSTS) if (re.test(host)) return name;
  const base = host.split('.').slice(-2, -1)[0] ?? host;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

export function isSchoolUrl(url: string): boolean {
  const host = hostOf(url);
  return !!host && SCHOOL_HOSTS.some(([re]) => re.test(host));
}

/** Every link in a pasted dump, named, de-duplicated, school ones marked; plus teachers it could read. */
export function sortPastedLinks(text: string, max = 60): Sorted {
  const links: SortedLink[] = [];
  const facts: string[] = [];
  const seen = new Set<string>();
  const names = new Map<string, number>();
  for (const line of String(text ?? '').slice(0, 50_000).split(/\r?\n/)) {
    URL_RE.lastIndex = 0;
    const found = [...line.matchAll(URL_RE)];
    if (!found.length) {
      const f = teacherFact(line.trim());
      if (f && line.trim().length < 80 && !facts.includes(f)) facts.push(f);
      continue;
    }
    let prevEnd = 0;
    for (const m of found) {
      const url = clean(m[0]);
      if (!hostOf(url)) continue;
      const key = url.replace(/\/+$/, '').replace(/^https?:\/\/(www\.)?/i, '').toLowerCase();
      // The words between the previous link and this one name this one.
      const label = labelBefore(line.slice(prevEnd), m.index! - prevEnd);
      prevEnd = m.index! + m[0].length;
      if (seen.has(key)) continue;
      seen.add(key);
      const f = label ? teacherFact(label) : null;
      if (f && !facts.includes(f)) facts.push(f);
      let name = label && /[a-z0-9]{2}/i.test(label) && !/^(and|or|also|then|here|link|links|this|the|my|see|at|on|in|url)$/i.test(label) ? label : nameFromUrl(url);
      const n = (names.get(name.toLowerCase()) ?? 0) + 1;
      names.set(name.toLowerCase(), n);
      if (n > 1) name = `${name} ${n}`;
      links.push({ name, url, school: isSchoolUrl(url) });
      if (links.length >= max) return { links, facts };
    }
  }
  return { links, facts };
}
