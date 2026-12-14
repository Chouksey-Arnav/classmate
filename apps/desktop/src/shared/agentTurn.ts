// What Auto mode does when the model answers with words and no tool call. This used to end the run on the spot,
// with those words as the "summary": a plan, or "I need the link to your assignment", came back to the student as
// if the job were done, and nothing happened. Now a question goes to the student (and the run waits for the
// answer), and anything else is sent back to work. PURE MODULE (unit-tested).

export type TextTurn = { kind: 'ask'; question: string } | { kind: 'nudge'; message: string } | { kind: 'end' };

/** How many times in a row a run is sent back to work before a chatty model is allowed to end it. */
export const MAX_NUDGES = 2;

const ASKS = /\?\s*$|\b(could you|can you|would you|please (paste|send|share|give|tell|open|sign|log)|i need (you|the|your|a)|i'll need|i will need|send me|paste (the|your|it)|share (the|your)|let me know|which (one|class|assignment)|what(’|')?s the (link|url|name)|do you want|should i)\b/i;
const HANDS_BACK = /\b(you(?: can| could| should| will need to| need to|'ll need to|'ll have to| have to) (open|go|do|write|finish|click|sign|log)|you may want to|i(?: can't| cannot| am unable to|'m unable to) (do|access|open|complete))\b/i;

export const KEEP_WORKING =
  'You are not finished. Keep doing the task with your tools: take a screenshot and act. If you need something only the student has (a link, which assignment, a login), call ask_student with one short question. Call finish only when the work is done.';

/** One text-only turn → ask the student, send the model back to work, or let it end. */
export function textOnlyTurn(text: string, nudgesSoFar: number): TextTurn {
  const t = String(text ?? '').trim().replace(/[’‘]/g, "'");
  // A real question (or a request for a link or login) goes to the student; the run waits for the answer.
  if (t && ASKS.test(t)) return { kind: 'ask', question: lastQuestion(t) };
  if (nudgesSoFar < MAX_NUDGES) return { kind: 'nudge', message: HANDS_BACK.test(t) ? `${KEEP_WORKING} Don’t hand the job back: do it yourself, or ask for exactly what you need.` : KEEP_WORKING };
  return { kind: 'end' };
}

/** The question part of a longer message (the last 1-2 sentences), short enough for the card. */
export function lastQuestion(text: string): string {
  const parts = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/);
  const q = parts.findLastIndex((p) => /\?$/.test(p));
  const pick = q >= 0 ? parts.slice(Math.max(0, q - 1), q + 1) : parts.slice(-2);
  return pick.join(' ').slice(0, 400);
}
