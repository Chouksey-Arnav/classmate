// Desktop intents: everything we can resolve on this computer without a model round-trip.
// Builds on the phone app's parser (apps/mobile/src/lib/intents.ts) and adds what only a desktop can do.
// PURE MODULE (unit-tested with node --test).

import { normalize, parseIntent as parseMobileIntent } from '../../../mobile/src/lib/intents.ts';
import { parsePomodoro } from '../../../mobile/src/lib/plan/pomodoro.ts';

export type DesktopIntent =
  | { kind: 'tasks' }
  | { kind: 'notes' }
  | { kind: 'note'; text: string }
  | { kind: 'sketch' }
  | { kind: 'capture' }
  | { kind: 'camera' }
  | { kind: 'screen'; question: string }
  | { kind: 'stop' }
  | { kind: 'done' }
  | { kind: 'pomodoroSetup' }
  | { kind: 'pomodoro'; work: number; rest: number; rounds: number }
  | { kind: 'timer'; minutes: number }
  | { kind: 'reminder'; text: string }
  | { kind: 'saveLink'; name: string | null; url: string | null }
  | { kind: 'remember'; fact: string }
  | { kind: 'forget'; query: string }
  | { kind: 'open'; target: string }
  | { kind: 'auto'; task: string }
  | { kind: 'yes' }
  | { kind: 'no' }
  | { kind: 'search'; query: string; site: 'google' | 'youtube' }
  | { kind: 'act'; task: string }
  | { kind: 'ask'; text: string };

const AUTO_EXPLICIT = /^(?:(?:go\s+|run\s+(?:this\s+)?|use\s+|start\s+|switch\s+to\s+)?(?:on\s+)?auto(?:\s*mode)?\b[\s,:-]*)(.*)$/i;
// "...while I shower", "I'll be back in 20, handle X", "take care of my bio assignment"
const AUTO_HINT =
  /\b(while i(?:'m| am)?\s+(?:in the\s+)?(?:shower|bath|away|gone|out|at practice|eating|asleep)|when i(?:'m| am)? (?:back|out of the shower)|i(?:'ll| will) be back|take care of|handle (?:my|the|this)|get (?:my|the|this) .+ done|work on (?:my|the|this) .+ for me)\b/i;
// Short on-screen actions Classmate can do right now ("normal mode").
const ACT =
  /^(?:click|double[- ]click|right[- ]click|scroll|type|press|hit|move (?:my |the )?(?:cursor|mouse)|fill (?:in|out)|close (?:this|the) (?:tab|window)|switch to|go back|refresh|find .+ on (?:this|the) page|search (?:for )?.+ on)\b/i;
const SCREEN =
  /\b(?:look at|see|check|read|what(?:'s| is) on|help (?:me )?with) (?:my|this|the) (?:screen|page|tab|window|question|problem|worksheet on screen)\b|\bon my screen\b/i;

export function parseDesktopIntent(raw: string): DesktopIntent {
  const text = normalize(raw);
  const lower = text.toLowerCase().replace(/[.!?]+$/, '').trim();

  if (/^(stop|cancel|never ?mind|nevermind|shut up|be quiet|quiet|pause auto|stop auto(?: mode)?)$/.test(lower)) return { kind: 'stop' };
  if (/^(done|did it|i did it|finished|checked? (?:it )?off|check (?:it|that) off|mark (?:it|that) (?:as )?done|complete)$/.test(lower)) return { kind: 'done' };

  // Short answers to whatever Classmate just asked ("Want me to run this on Auto?").
  if (/^(?:yes|yeah|yep|yup|sure|ok|okay|do it|go ahead|go for it|please do|run it|sounds good)(?: please)?$/.test(lower)) return { kind: 'yes' };
  if (/^(?:no|nope|nah|no thanks|no thank you|not now|don'?t|maybe later)$/.test(lower)) return { kind: 'no' };

  // "search up photosynthesis", "google the french revolution", "look up mitosis on youtube"
  const search = lower.match(/^(?:search(?: up| for)?|google|look up|youtube)\s+(.+?)(?:\s+(?:on|in)\s+(google|youtube|the web|the internet))?$/);
  if (search && !/\bon (?:this|the) (?:page|tab|site)$/.test(lower)) {
    const site = search[2] === 'youtube' || lower.startsWith('youtube') ? 'youtube' : 'google';
    return { kind: 'search', query: search[1].replace(/^(?:for|up)\s+/, '').trim(), site };
  }

  // Camera: while the camera is up, "click the picture" / "take it" / "snap" capture.
  if (/^(?:click|take|snap|capture|shoot|grab)\s+(?:the\s+|a\s+)?(?:picture|pic|photo|shot|it|that|this)$|^(?:snap|capture|cheese|now)$/.test(lower)) {
    return { kind: 'capture' };
  }
  if (/^(?:open|turn on|start|show)\s+(?:the\s+|my\s+)?(?:camera|webcam)$|^(?:i(?:'m| am) working (?:on|through) .+ on paper|help (?:me )?with (?:my|this) paper)/.test(lower)) {
    return { kind: 'camera' };
  }

  if (/^(?:open|show|pull up|see)?\s*(?:me\s+)?(?:my\s+|the\s+)?(?:tasks?|to-?dos?|todo list|task list|checklist)$/.test(lower)) return { kind: 'tasks' };
  if (/^(?:open|show|pull up|see)?\s*(?:me\s+)?(?:my\s+|the\s+)?notes?$/.test(lower)) return { kind: 'notes' };
  // "note: quiz moved to friday", "make a note that the lab is due monday", "jot down chapter 5 pages 80-95"
  const note = text.match(/^(?:(?:make|take|add|write)\s+(?:a\s+)?note(?:\s+(?:that|saying|of|about))?|note(?:\s+that|\s*:)|jot(?:\s+(?:this|that|it))?\s+down(?:\s*:)?|jot down)\s*[:,-]?\s*(.+)$/i);
  if (note && note[1].trim().length > 1) return { kind: 'note', text: note[1].trim() };
  if (/^(?:quick\s+)?sketch(?:\s+(?:pad|mode|on (?:my )?screen))?$|^(?:let me |i want to )?draw on (?:my |the )?screen$|^(?:open|start)\s+(?:a\s+)?(?:quick\s+)?sketch(?:pad)?$/.test(lower)) {
    return { kind: 'sketch' };
  }

  // Pomodoro: a bare "pomodoro timer" asks how long; with numbers it starts straight away.
  if (/^(?:set\s+(?:a\s+|up\s+(?:a\s+)?)?|start\s+(?:a\s+)?)?(?:pomodoro|pomo)(?:\s+(?:timer|session|please))?$/.test(lower)) return { kind: 'pomodoroSetup' };
  const pomo = parsePomodoro(text);
  if (pomo) return { kind: 'pomodoro', work: pomo.work, rest: pomo.rest, rounds: pomo.rounds };

  // "save this", "save this link", "save this as TED Talk link"
  const bareSave = lower.match(/^save\s+(?:this|that|it|the\s+(?:link|page|tab|url))(?:\s+(?:link|page|tab|url))?$/);
  if (bareSave) return { kind: 'saveLink', name: null, url: null };

  const auto = text.match(AUTO_EXPLICIT);
  if (auto && /^auto|^(?:go|run|use|start|switch)/i.test(text)) return { kind: 'auto', task: auto[1].trim() };

  if (SCREEN.test(text)) return { kind: 'screen', question: text };

  const m = parseMobileIntent(text);
  switch (m.kind) {
    case 'camera':
      return { kind: 'camera' };
    case 'schedule':
      return { kind: 'tasks' };
    case 'reminder':
      return { kind: 'reminder', text: m.text };
    case 'timer':
      return { kind: 'timer', minutes: m.minutes };
    case 'saveLink':
      return { kind: 'saveLink', name: m.name, url: m.url };
    case 'remember':
      return { kind: 'remember', fact: m.fact };
    case 'forget':
      return { kind: 'forget', query: m.query };
    case 'open':
      return { kind: 'open', target: m.target };
    case 'pomodoro':
      return { kind: 'pomodoro', ...m.config };
    default:
      break;
  }

  if (AUTO_HINT.test(text)) return { kind: 'auto', task: text };
  if (ACT.test(text)) return { kind: 'act', task: text };
  return { kind: 'ask', text: raw.trim() };
}

/** "It sounds like you want the answer now": frustration, time pressure or a direct ask. Feeds the prompt as a hint. */
const WANTS_ANSWER =
  /\b(just (?:tell|give|show) me|what(?:'s| is) the answer|give me the answer|i give up|idk|i don'?t get (?:it|this)|i(?:'m| am) (?:so )?(?:lost|confused|stuck|done)|this is (?:so )?(?:hard|stupid|impossible)|ugh+|due in \d+|running out of time|no time|hurry|quick(?:ly)?!?)\b/i;
export const wantsAnswerNow = (text: string) => WANTS_ANSWER.test(text);
