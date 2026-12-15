// Gmail, read-only: school emails → assignments for Tasks and teachers for Memory. PURE MODULE (unit-tested).
// Everything here runs on the student's computer: no email (or any part of one) is sent to the AI or to Classmate's
// server, so reading mail costs no credits. Network calls live in main/gmail.ts; only the subject, sender, date and
// Google's short snippet of each message are fetched, never bodies or attachments.

import { parseWhen } from '../../../mobile/src/lib/plan/when.ts';

export type MailMeta = { id: string; from: string; subject: string; snippet: string; date: number };
export type MailAssignment = { gmailId: string; title: string; at: number | null; dayOnly: boolean };

/** What Classmate asks Gmail for: the last two weeks, without promotions and social mail. */
export const GMAIL_QUERY = 'newer_than:14d -category:promotions -category:social -category:forums';

const SCHOOL_SENDERS = /(?:classroom\.google\.com|instructure\.com|canvaslms|schoology\.com|blackboard|powerschool|infinitecampus|edpuzzle|turnitin|khanacademy|quizlet|gradescope|\.edu|\.k12\.[a-z]{2}\.us|\.sch\.uk|\.school)\b/i;
const WORK = /\b(?:assignment|homework|hw|quiz|test|exam|midterm|final exam|project|essay|lab(?: report)?|worksheet|reading|problem set|pset|presentation|paper|draft|study guide)\b/i;
const NOT_A_TASK = /\b(?:graded|returned|grade (?:posted|released)|grades? (?:are|is) (?:in|up|posted)|commented|private comment|reply to|newsletter|unsubscribe|receipt|order|invoice)\b/i;
const PREFIX = /^(?:(?:re|fwd?|fw)\s*:\s*)+/i;
const LABEL = /^(?:new (?:assignment|material|question)|due (?:today|tomorrow|soon|this week)|reminder|missing(?: assignment)?|upcoming|assignment(?: due)?|posted)\s*[:\-–—]\s*/i;

const domainOf = (from: string) => /@([^>\s]+)/.exec(from)?.[1]?.toLowerCase() ?? '';

/** Mail from school (Classroom, Canvas, a teacher) or about schoolwork. */
export function isSchoolMail(m: MailMeta): boolean {
  return SCHOOL_SENDERS.test(domainOf(m.from)) || SCHOOL_SENDERS.test(m.from) || (WORK.test(m.subject) && /\bdue\b/i.test(`${m.subject} ${m.snippet}`));
}

/** The due date said in the mail ("Due tomorrow", "due Friday at 11:59 PM", "due Oct 30"), or null. */
export function dueFrom(text: string, now: Date): { at: number; dayOnly: boolean } | null {
  const t = text.replace(/\s+/g, ' ');
  const m = /\bdue(?:\s+(?:on|by|date:?))?\s+((?:today|tonight|tomorrow|(?:this |next )?(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?|\d{1,2}\/\d{1,2})(?:,? (?:at )?\d{1,2}(?::\d{2})? ?(?:am|pm)?)?)/i.exec(t);
  if (!m) return null;
  const said = m[1];
  // "Oct 30" and "10/30" (US order): a day, not a time. A date more than a month gone means next year's.
  const md = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})/i.exec(said) ?? /^(\d{1,2})\/(\d{1,2})/.exec(said);
  if (md) {
    const month = /^\d/.test(md[1]) ? Number(md[1]) - 1 : MONTHS.indexOf(md[1].slice(0, 3).toLowerCase());
    const day = Number(md[2]);
    if (month < 0 || month > 11 || day < 1 || day > 31) return null;
    let d = new Date(now.getFullYear(), month, day, 8, 0);
    if (d.getTime() < now.getTime() - 31 * 86_400_000) d = new Date(now.getFullYear() + 1, month, day, 8, 0);
    return { at: d.getTime(), dayOnly: true };
  }
  const p = parseWhen(`x ${said.replace(/tonight/i, 'today 9pm')}`, now);
  return p.at ? { at: p.at, dayOnly: !!p.dayOnly } : null;
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** An assignment in this mail, or null. A notice about a grade or a comment is not something to do. */
export function assignmentFrom(m: MailMeta, now: Date): MailAssignment | null {
  if (!isSchoolMail(m) || NOT_A_TASK.test(m.subject)) return null;
  const subject = m.subject.replace(PREFIX, '').trim();
  const fromClassroom = /classroom\.google\.com/i.test(m.from);
  const isNew = /^new assignment\b|^due (?:today|tomorrow|soon|this week)\b|^missing\b|^upcoming\b/i.test(subject);
  if (!isNew && !(WORK.test(subject) && /\bdue\b/i.test(`${subject} ${m.snippet}`))) return null;
  const quoted = /[“"]([^”"]{3,120})[”"]/.exec(subject)?.[1];
  let title = (quoted ?? subject.replace(LABEL, '')).replace(/\s+/g, ' ').trim();
  if (title.length < 3) return null;
  if (title.length > 100) title = `${title.slice(0, 97)}…`;
  const due = dueFrom(subject, now) ?? dueFrom(m.snippet, now) ?? (fromClassroom && /^due tomorrow/i.test(subject) ? dueFrom('due tomorrow', now) : null);
  return { gmailId: m.id, title, at: due?.at ?? null, dayOnly: due?.dayOnly ?? false };
}

/** "Ms. Ortiz" from a teacher's mail ("Ms. Ortiz <ortiz@school.org>", or Classroom's "Ms. Ortiz (Classroom)"). Only
 *  names with a title, so a classmate's or a company's name is never saved as a teacher. */
export function teacherFrom(m: MailMeta): string | null {
  const name = m.from.replace(/<[^>]*>/, '').replace(/["']/g, '').replace(/\((?:classroom|via [^)]*|google classroom)\)/i, '').trim();
  const t = /^(?:(Mr|Ms|Mrs|Mx|Dr|Prof|Coach|Señora?|Sra?|Madame|Mme)\.?)\s+([A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+)?)$/u.exec(name);
  if (!t) return null;
  if (!isSchoolMail(m)) return null;
  return `${t[1]}. ${t[2]}`.replace('..', '.');
}

/** New assignments and teacher facts from a batch of mail, skipping mail already read (`seen`). */
export function readSchoolMail(mail: MailMeta[], seen: Set<string>, now: Date): { assignments: MailAssignment[]; teachers: string[] } {
  const assignments: MailAssignment[] = [];
  const titles = new Set<string>();
  const teachers = new Set<string>();
  for (const m of mail) {
    if (seen.has(m.id)) continue;
    const a = assignmentFrom(m, now);
    // The same assignment often comes twice ("New assignment", then "Due tomorrow"): keep the first, with a date.
    if (a && !titles.has(a.title.toLowerCase())) {
      titles.add(a.title.toLowerCase());
      assignments.push(a);
    }
    const t = teacherFrom(m);
    if (t) teachers.add(t);
  }
  return { assignments, teachers: [...teachers] };
}
