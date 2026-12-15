// Things the model can ask the app to do in a reply, as tags the app strips before showing or speaking it.
// The model never acts directly: each tag becomes an app action that the student can see, and anything that runs
// on its own (Auto mode) still asks first.
//   <look>camera</look> or <look>screen</look>   it needs to see their paper / their screen to help
//   <auto>task</auto>                             this is a multi-step job on the computer: offer Auto mode
//   <savelink>Name|https://…</savelink>           keep a link they'll want again
//   <open>https://… or app name</open>            open a page or app now
//   <note>Title|markdown body</note>                save a note to their Notes (study notes, a summary, what it just explained)
//   <event>{"title":"…","start":"2026-12-14T16:00","minutes":60}</event>   put something on their Google Calendar
//   <quiz>{"topic":"…","level":"…","count":8,"focus":"…"}</quiz>   build a real quiz (opens top-left; shared/quiz.ts)
//   <task>Write bio lab conclusion|mon</task>        add a task (one tag each; "when" in plain words, parsed by when.ts)
//   <keys>cmd+t</keys>                            press a shortcut in the app they're in, now (shared/quickHands.ts)
//   <type>text</type>                             type text the model wrote where their cursor is (pasted, all at once)
//   <do>task</do>                                 an on-screen job they asked for: the hands start on it straight away
// PURE MODULE (unit-tested).

import { parseQuizDraft, type QuizDraft } from './quiz.ts';
import { splitKeys, typedText } from './quickHands.ts';

export type Look = 'camera' | 'screen';
export type CalendarDraft = { title: string; start: string; minutes: number };
export type TaskDraft = { title: string; when: string };
export type Actions = { look: Look | null; auto: string | null; links: { name: string; url: string }[]; open: string[]; events: CalendarDraft[]; notes: { title: string; body: string }[]; quiz: QuizDraft | null; tasks: TaskDraft[]; keys: string[]; type: string | null; do: string | null };

const TAGS = ['look', 'auto', 'savelink', 'open', 'event', 'note', 'quiz', 'task', 'keys', 'type', 'do'] as const;
const block = (t: string) => new RegExp(`<${t}>([\\s\\S]*?)</${t}>`, 'gi');

export function actionsOf(text: string): Actions {
  const a: Actions = { look: null, auto: null, links: [], open: [], events: [], notes: [], quiz: null, tasks: [], keys: [], type: null, do: null };
  a.keys = splitKeys([...text.matchAll(block('keys'))].map((m) => m[1]));
  for (const m of text.matchAll(block('type'))) a.type ??= typedText(m[1]);
  for (const m of text.matchAll(block('do'))) {
    const v = m[1].replace(/\s+/g, ' ').trim();
    if (v) a.do ??= v.slice(0, 400);
  }
  for (const m of text.matchAll(block('task'))) {
    const [rawTitle, ...rest] = m[1].split('|');
    const title = rawTitle.replace(/^[\s\-*•\d.)]+/, '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const when = rest.join(' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (title && a.tasks.length < 12 && !a.tasks.some((t) => t.title.toLowerCase() === title.toLowerCase())) a.tasks.push({ title, when });
  }
  for (const m of text.matchAll(block('quiz'))) a.quiz ??= parseQuizDraft(m[1]);
  for (const m of text.matchAll(block('look'))) {
    const v = m[1].trim().toLowerCase();
    if (v === 'camera' || v === 'screen') a.look = v;
  }
  for (const m of text.matchAll(block('auto'))) {
    const v = m[1].trim();
    if (v) a.auto = v.slice(0, 400);
  }
  for (const m of text.matchAll(block('savelink'))) {
    const [name, url] = m[1].split('|').map((s) => s.trim());
    if (name && url && /^https?:\/\/\S+$/i.test(url) && a.links.length < 3) a.links.push({ name: name.slice(0, 60), url });
  }
  for (const m of text.matchAll(block('open'))) {
    const v = m[1].trim();
    if (v && a.open.length < 2) a.open.push(v.slice(0, 300));
  }
  for (const m of text.matchAll(block('note'))) {
    const raw = m[1].trim();
    const bar = raw.indexOf('|');
    const title = (bar > 0 ? raw.slice(0, bar) : raw.split('\n')[0]).trim().replace(/^#+\s*/, '').slice(0, 80);
    const body = (bar > 0 ? raw.slice(bar + 1) : raw.split('\n').slice(1).join('\n')).trim().slice(0, 20_000);
    if (title && body && a.notes.length < 2) a.notes.push({ title, body });
  }
  for (const m of text.matchAll(block('event'))) {
    try {
      const e = JSON.parse(m[1].trim()) as Partial<CalendarDraft>;
      const minutes = Number(e.minutes ?? 60);
      if (typeof e.title === 'string' && e.title.trim() && typeof e.start === 'string' && !Number.isNaN(Date.parse(e.start)) && a.events.length < 3) {
        a.events.push({ title: e.title.trim().slice(0, 120), start: e.start, minutes: Number.isFinite(minutes) && minutes > 0 && minutes <= 24 * 60 ? Math.round(minutes) : 60 });
      }
    } catch {
      /* a malformed event is dropped, never guessed at */
    }
  }
  return a;
}

/** The reply without action tags. While streaming, also hides a tag that has opened but not closed yet. */
export function stripActions(text: string, streaming = false): string {
  let out = text;
  for (const t of TAGS) out = out.replace(block(t), '');
  if (streaming) {
    const open = out.search(new RegExp(`<(?:${TAGS.join('|')})>`, 'i'));
    if (open !== -1) out = out.slice(0, open);
    const tail = out.match(/<([a-z]{0,8})$/i);
    if (tail && TAGS.some((t) => t.startsWith(tail[1].toLowerCase()))) out = out.slice(0, tail.index);
  }
  return out;
}
