// Should Classmate look before it answers, and with which eye? Decided from the student's own words, before any
// model call, so "I'm stuck on number 4 on my worksheet" opens the camera straight away instead of asking.
// The model can still ask for a look itself (<look>camera</look>, shared/actions.ts) when the words weren't enough.
// PURE MODULE (unit-tested).

import type { Look } from './actions.ts';

// Things that live on a desk, not on a screen: saying one is enough to open the camera.
const PAPER = /\b(?:on (?:my |the |this |a )?(?:paper|sheet)|worksheet|work ?sheet|handout|homework sheet|lab sheet|quiz paper|test paper|graph paper|scratch paper|printout|printed (?:out|sheet)|my (?:hand)?writing|handwritten|written (?:down|out)|i wrote (?:it|this|that|them|down)|i(?:'ve| have)? drew|my drawing|my sketch|whiteboard|(?:my|this|the) notebook|this page in my (?:book|textbook)|my notes on paper)\b/i;
// "Paper" or a book on its own is only something to look at when they also point at it or ask about their work.
const SOFT_PAPER = /\b(?:paper|textbook|my book|page \d+)\b/i;
const POINTING = /\b(?:this|that|here|look|see|check|show|read|scan|grade|mark|stuck|wrong|right|correct|solve|answer|number \d+|question \d+|problem|my work|my working|my answers?)\b/i;
// "Paper" that's an essay, a newspaper or a thing, not a page on the desk.
const NOT_A_PAGE = /\b(?:(?:research|term|position|white|final|english|history|science|reaction|argumentative|persuasive|college|academic|scientific|review|news|toilet|tissue|wrapping|crepe|construction) ?paper|paper (?:on|about|towels?|airplanes?|plane|mache|cuts?|clips?|weight|trail|route|money|straws?|bags?|cups?|plates?|due|is due|deadline|topic|prompt|outline|draft|thesis)|(?:write|writing|wrote|finish|start|edit|proofread|outline|cite|submit|turn in|draft)\b[^.?!]{0,20}\bpaper|newspaper|rock,? paper|jupyter notebook|colab notebook|notebooklm|online (?:textbook|worksheet))\b/i;
// Things that live on the screen.
const SCREEN = /\b(?:on (?:my |the |this )?(?:screen|monitor|laptop|computer|tab|page|website|site|doc|slide|canvas|classroom)|this (?:tab|website|site|google doc|doc|slide|pdf|window)|what(?:'s| is) on (?:my |the )?screen|screenshot)\b/i;
// "look at this", "check my work", "is this right": a look is needed, but not which kind.
const DEICTIC = /\b(?:look at (?:this|that|it|my work)|check (?:this|that|my (?:work|answer|answers|working))|is (?:this|that|it|my answer) (?:right|correct|wrong)|what(?:'s| is) wrong with (?:this|my)|see (?:this|my work)|can you see|show you|this (?:problem|question|equation|diagram) here|number \d+ here|grade (?:this|my))\b/i;
const NEGATED = /\b(?:no(?:t)? (?:on )?paper|without (?:the )?camera|don'?t (?:open|use|turn on) (?:the )?camera|no camera|don'?t (?:look|need to see))\b/i;

/** Their words point at a real page on the desk: "on paper", a worksheet, or "check my paper" (not "my research paper"). */
export function mentionsPage(text: string): boolean {
  const t = text.trim();
  if (NOT_A_PAGE.test(t) && !/\bon (?:my |the |this |a )?paper\b|\bworksheet\b/i.test(t)) return false;
  return PAPER.test(t) || (SOFT_PAPER.test(t) && POINTING.test(t));
}

/** camera, screen, or null (answer from words alone). `lastLook` breaks ties for "check this" style follow-ups. */
export function visionNeed(text: string, lastLook: Look | null = null): Look | null {
  const t = text.trim();
  if (!t || NEGATED.test(t)) return null;
  const paper = mentionsPage(t);
  const screen = SCREEN.test(t);
  if (paper && !screen) return 'camera';
  if (screen && !paper) return 'screen';
  if (paper && screen) return /\bon (?:my |the |this |a )?paper|notebook|worksheet|handwrit/i.test(t) ? 'camera' : 'screen';
  if (DEICTIC.test(t)) return lastLook ?? 'screen';
  return null;
}
