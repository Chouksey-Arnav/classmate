// Auto mode's "give me your links" step, done in a note instead of a tiny answer box. PURE MODULE (unit-tested).
// When Auto asks for the assignment's links, Classmate makes a note for this job and opens it. The student pastes
// everything there (any mess: a list, an email, notes with links in them) and says "okay". Whatever links are in the
// note go to Auto with their answer, so "okay" alone is enough.

import { sortPastedLinks } from './pasteLinks.ts';

/** Is Auto asking for links? (prompts.ts tells it to ask "Paste the link to the assignment, and any docs…".) */
export const wantsLinks = (question: string) => /\b(?:paste|send|share|give me|drop)\b[^.?!]{0,40}\b(?:links?|urls?)\b|\blinks? to (?:the|your) (?:assignment|doc|reading)/i.test(question);

export const LINKS_HEADING = 'Paste your links below, then say “okay” (or press Send).';

/** The note Classmate opens for this job. */
export function linksNoteBody(task: string, question: string): string {
  return `Job: ${task.trim()}\n\n${question.trim()}\n${LINKS_HEADING}\n\n`;
}

export const linksNoteTitle = (task: string) => {
  const t = task.trim().replace(/\s+/g, ' ');
  return `Links for: ${t.length > 50 ? `${t.slice(0, 49)}…` : t}`;
};

/** Their answer, plus every link in the note that the answer doesn't already have. */
export function withNoteLinks(answer: string, noteBody: string): string {
  const a = answer.trim();
  const have = new Set(sortPastedLinks(a).links.map((l) => l.url.replace(/\/+$/, '')));
  const extra = sortPastedLinks(noteBody).links.filter((l) => !have.has(l.url.replace(/\/+$/, '')));
  if (!extra.length) return a;
  return `${a}\n\nLinks the student pasted in the job's note:\n${extra.map((l) => `- ${l.name}: ${l.url}`).join('\n')}`;
}
