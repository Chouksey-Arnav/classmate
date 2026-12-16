// "Open Classroom and Quizlet, then find my bio worksheet": the opening part needs no model. PURE MODULE (unit-tested).
//
// openLane() splits a request into the things to open (web addresses, the student's saved links, sites and apps
// Classmate knows, installed apps) and whatever is left. The app opens those itself in well under a second, with no
// screenshot and no tokens. Only the rest, if any, goes to the model, which then starts on the right page instead of
// spending a turn per click getting there. Anything it isn't sure about returns null: the model handles it as before.

import { asUrl, findDesktopApp } from './apps.ts';
import { plainRequest } from './chores.ts';

export type OpenKind = 'url' | 'link' | 'site' | 'app';
export type OpenStep = { target: string; kind: OpenKind; label: string };
export type OpenLane = { opens: OpenStep[]; rest: string };
export type LinkLike = { name: string; url: string };

const VERB = /^(?:open(?: up)?|go to|go on|get on|pull up|bring up|launch|take me to|navigate to|head to|load|visit|start up|fire up)\s+/;
// "then", "and then", "and", commas: where one step ends and the next begins.
const SPLIT = /\s*(?:,\s*(?:and\s+)?(?:then\s+)?|\s+and then\s+|\s+then\s+|\s+and\s+)\s*/;
// Words around a target that don't change what it is.
const FILLER_HEAD = /^(?:up\s+)?(?:my|the|our|a)\s+/;
const FILLER_TAIL = /\s+(?:in a new tab|in another tab|in a tab|in my browser|in the browser|for me|website|web site|site|page|tab|app|application)$/;

const clean = (t: string) => {
  let s = t.trim();
  for (let i = 0; i < 3; i++) s = s.replace(FILLER_HEAD, '').replace(FILLER_TAIL, '').trim();
  return s;
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** A saved link this target names: the same name, or a name that contains every word said (3+ letters). Never the
 *  other way round, so "math homework" doesn't open a link called "Math". */
export function matchLink<T extends LinkLike>(target: string, links: T[]): T | null {
  const t = norm(target);
  if (!t) return null;
  const exact = links.find((l) => norm(l.name) === t);
  if (exact) return exact;
  if (t.length < 3) return null;
  const words = t.split(' ');
  const hits = links.filter((l) => {
    const n = ` ${norm(l.name)} `;
    return words.every((w) => n.includes(` ${w} `));
  });
  return hits.length === 1 ? hits[0] : null; // two links match: not sure, so the model asks
}

/** What one target opens, or null if Classmate can't be sure without the model. */
export function resolveTarget(raw: string, links: LinkLike[], isInstalledApp: (name: string) => boolean, urls: string[] = []): OpenStep | null {
  const t = clean(raw);
  const held = /^urlslot(\d+)$/.exec(t);
  if (held && urls[Number(held[1])]) {
    const url = asUrl(urls[Number(held[1])]);
    return url ? { target: url, kind: 'url', label: new URL(url).hostname.replace(/^www\./, '') } : null;
  }
  if (!t || t.length > 60) return null;
  const url = asUrl(t);
  if (url) return { target: url, kind: 'url', label: new URL(url).hostname.replace(/^www\./, '') };
  const link = matchLink(t, links);
  if (link) return { target: link.url, kind: 'link', label: link.name };
  const app = findDesktopApp(t);
  if (app) return { target: app.name, kind: 'site', label: app.name };
  if (t.split(' ').length <= 3 && isInstalledApp(t)) return { target: t, kind: 'app', label: t };
  return null;
}

/** Web addresses are case-sensitive and full of dots, which plainRequest would flatten: hold them aside first, as
 *  "urlslot0", "urlslot1"… (resolveTarget reads them back). */
export function holdUrls(text: string): { held: string; urls: string[] } {
  const urls: string[] = [];
  const held = String(text ?? '').replace(/\b(?:https?:\/\/\S+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?)/gi, (u) => `urlslot${urls.push(u.replace(/[.,;:!?)]+$/, '')) - 1}`);
  return { held, urls };
}

/** The opens at the start of a request and what's left for the model, or null when it doesn't start with an open. */
export function openLane(text: string, links: LinkLike[], isInstalledApp: (name: string) => boolean = () => false): OpenLane | null {
  const { held, urls } = holdUrls(text);
  const t = plainRequest(held);
  if (!t || t.length > 300 || !VERB.test(t)) return null;
  // A browser chosen by name ("in Safari") or something to do inside the page ("open X and click Y") is fine; a
  // file or folder on disk isn't ours to guess.
  if (/\b(?:in|with|using) (?:safari|chrome|firefox|arc|edge|brave)\b/.test(t) || /(?:^|\s)[~/]/.test(t)) return null;
  const parts = t.replace(VERB, '').split(SPLIT).filter(Boolean);
  const opens: OpenStep[] = [];
  let i = 0;
  for (; i < parts.length; i++) {
    // Later parts may repeat the verb ("open Classroom and open Quizlet") or not ("open Classroom and Quizlet").
    const part = i === 0 ? parts[i] : parts[i].replace(VERB, '');
    // A later part without its own "open" is only another target when it names one outright (a link, a known site, a
    // web address), never a fuzzy app guess: "…and find my notes" must not launch Apple's Find My.
    const own = i === 0 || part !== parts[i];
    const step = resolveTarget(part, links, own ? isInstalledApp : () => false, urls);
    if (!step) break;
    if (!opens.some((o) => o.target === step.target)) opens.push(step);
  }
  if (!opens.length) return null;
  const rest = parts.slice(i).join(', then ').replace(/urlslot(\d+)/g, (_m, n) => urls[Number(n)] ?? '').trim();
  return { opens: opens.slice(0, 5), rest };
}

/** "Opened Google Classroom and Quizlet." */
export function openedLine(opens: OpenStep[]): string {
  const names = opens.map((o) => o.label);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  return `Opened ${list}`;
}
