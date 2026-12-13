// Should Classmate look before it answers, and with which eye? Decided from the student's own words, before any
// model call, so "I'm stuck on number 4 on my worksheet" opens the camera straight away instead of asking.
// The model can still ask for a look itself (<look>camera</look>, shared/actions.ts) when the words weren't enough.
// PURE MODULE (unit-tested).

import type { Look } from './actions.ts';

// Things that live on a desk, not on a screen.
const PAPER = /\b(?:on (?:my |the |this )?paper|paper(?:work)?|notebook|worksheet|handout|work ?sheet|textbook|my (?:hand)?writing|handwritten|written (?:down|out)|i wrote|i(?:'ve| have)? drew|my drawing|my sketch|whiteboard|this page in my book|printout|printed|homework sheet|quiz paper|test paper|lab sheet|graph paper|scratch paper|my notes on paper)\b/i;
// Things that live on the screen.
const SCREEN = /\b(?:on (?:my |the |this )?(?:screen|monitor|laptop|computer|tab|page|website|site|doc|slide|canvas|classroom)|this (?:tab|website|site|google doc|doc|slide|pdf|window)|what(?:'s| is) on (?:my |the )?screen|screenshot)\b/i;
// "look at this", "check my work", "is this right": a look is needed, but not which kind.
const DEICTIC = /\b(?:look at (?:this|that|it|my work)|check (?:this|that|my (?:work|answer|answers|working))|is (?:this|that|it|my answer) (?:right|correct|wrong)|what(?:'s| is) wrong with (?:this|my)|see (?:this|my work)|can you see|show you|this (?:problem|question|equation|diagram) here|number \d+ here|grade (?:this|my))\b/i;
const NEGATED = /\b(?:no(?:t)? (?:on )?paper|without (?:the )?camera|don'?t (?:open|use|turn on) (?:the )?camera|no camera)\b/i;

/** camera, screen, or null (answer from words alone). `lastLook` breaks ties for "check this" style follow-ups. */
export function visionNeed(text: string, lastLook: Look | null = null): Look | null {
  const t = text.trim();
  if (!t || NEGATED.test(t)) return null;
  const paper = PAPER.test(t);
  const screen = SCREEN.test(t);
  if (paper && !screen) return 'camera';
  if (screen && !paper) return 'screen';
  if (paper && screen) return /\bpaper|notebook|worksheet|handwrit/i.test(t) ? 'camera' : 'screen';
  if (DEICTIC.test(t)) return lastLook ?? 'screen';
  return null;
}
