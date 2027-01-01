// Desktop intents: everything we can resolve on this computer without a model round-trip.
// Builds on the phone app's parser (apps/mobile/src/lib/intents.ts) and adds what only a desktop can do.
// PURE MODULE (unit-tested with node --test).

import type { AutoScope } from './autoScope.ts';
import { isSmallChore, plainRequest, quickChore } from './chores.ts';
import { pageToOpen } from './openNow.ts';
import { pageAsk } from './pageAsk.ts';
import { normalize, parseIntent as parseMobileIntent } from '../../../mobile/src/lib/intents.ts';
import { parsePomodoro } from '../../../mobile/src/lib/plan/pomodoro.ts';

export type DesktopIntent =
  | { kind: 'tasks' }
  /** "add read chapter 5 to my tasks": add it and show the task list. Empty text = "what should I add?". */
  | { kind: 'addTask'; text: string }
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
  /** "set a timer" with no length: ask how long. */
  | { kind: 'timerSetup' }
  /** Stop / pause / resume the running timer or Pomodoro, or say how long is left. */
  | { kind: 'timerControl'; action: 'stop' | 'pause' | 'resume' | 'left' }
  | { kind: 'reminder'; text: string }
  | { kind: 'saveLink'; name: string | null; url: string | null }
  | { kind: 'remember'; fact: string }
  | { kind: 'forget'; query: string }
  | { kind: 'open'; target: string }
  /** Auto mode. `direct`: the student said "Auto" themselves, so it starts without "Want me to run this on Auto?".
   *  An empty task means they turned Auto on without saying what to do yet. */
  | { kind: 'auto'; task: string; direct?: boolean }
  | { kind: 'yes' }
  | { kind: 'no' }
  | { kind: 'search'; query: string; site: 'google' | 'youtube' }
  | { kind: 'act'; task: string }
  | { kind: 'ask'; text: string };

const AUTO_EXPLICIT = /^(?:(?:go\s+|run\s+(?:this\s+)?(?:on\s+)?|use\s+|start\s+|switch\s+to\s+|turn\s+on\s+|enable\s+|put\s+(?:it\s+)?on\s+)?(?:(?:on|in|with)\s+)?auto(?:\s*mode)?\b[\s,:-]*)(.*)$/i;
// "do my homework", "finish my english essay on google docs", "write my essay for me", "complete my Classroom
// assignment", "fill out this worksheet for me", "answer the questions on this page". The real work Auto is for: it
// used to fall through to the chat model, which can only talk, so the hands never moved.
const WORK = String.raw`(?:home\s?work|hw|assignments?|essays?|worksheets?|papers?|lab(?:\s+report)?s?|projects?|problem\s+sets?|psets?|questions|discussion\s+posts?|responses?|reports?|class\s?work|work|quiz\s+corrections|readings?|slides|presentation|outline|draft|notes|flashcards|study\s+guide|form|application)`;
const DO_WORK = new RegExp(String.raw`^(?:(?:can|could|will|would)\s+you\s+)?(?:please\s+)?(?:(?:go\s+)?(?:do|finish|complete|write|fill\s+(?:in|out)|answer|work\s+on|start|knock\s+out|make)\s+(?:all\s+)?(?:of\s+)?(?:my|this|the|these|our|that)\s+(?:[\w'’-]+\s+){0,5}?${WORK}\b.*|(?:do|finish|complete|fill\s+(?:in|out)|answer)\s+(?:this|it|that)(?:\s+(?:one|page|form))?\s+for\s+me(?:\s+on\s+my\s+screen)?)$`, 'i');
// "open google docs and write my essay": an app plus a job is Auto, not "open an app called …".
const OPEN_AND_DO = /^(?:open|launch|go to|pull up)\s+.+?\s+and\s+(?:write|do|finish|complete|type|fill|answer|make|start|draft|create|work on|read|summari[sz]e|research)\b/i;
const TIMER_WORD = String.raw`(?:the\s+|my\s+|this\s+)?(?:timer|pomodoro|pomo|focus(?:\s+(?:session|timer|block))?|study\s+(?:session|timer|block)|countdown|alarm|break)`;
const TIMER_STOP = new RegExp(String.raw`^(?:stop|cancel|end|kill|clear|turn\s+off|delete|remove|reset|get\s+rid\s+of|shut\s+off)\s+${TIMER_WORD}$`, 'i');
const TIMER_PAUSE = new RegExp(String.raw`^(?:pause|hold)\s+${TIMER_WORD}$|^pause$`, 'i');
const TIMER_RESUME = new RegExp(String.raw`^(?:resume|unpause|un-pause|continue|restart|start)\s+${TIMER_WORD}(?:\s+again)?$|^(?:resume|unpause)$`, 'i');
const TIMER_LEFT = /^(?:how\s+(?:much|long)\s+(?:time\s+)?(?:is\s+|'s\s+)?(?:left|remaining)(?:\s+on\s+(?:the|my)\s+(?:timer|pomodoro|focus session|break))?|how\s+long\s+(?:until|till|til)\s+(?:my\s+|the\s+)?(?:break|timer|the timer ends|focus ends)|time\s+(?:left|remaining)|what(?:'s| is)\s+(?:left\s+on\s+)?(?:the|my)\s+timer(?:\s+at)?|how(?:'s| is)\s+(?:the|my)\s+timer)$/i;
// "set a timer", "start a timer", "timer" with no length: ask how long instead of guessing.
const TIMER_BARE = /^(?:(?:set|start|make|begin)\s+(?:a\s+|an\s+|the\s+|up\s+a\s+)?)?(?:timer|countdown)(?:\s+(?:for\s+me|please))?$/i;
// "I need to finish my lab report by friday, add that", "study for the chem test, save it to my list"
const ADD_THAT = /^(.{3,}?)[,.;]?\s+(?:add|save|put)\s+(?:that|it|this)(?:\s+(?:to|on|in)\s+(?:my\s+)?(?:tasks?|to-?dos?|to[\s-]do\s+list|list))?$/i;
// "...while I shower", "I'll be back in 20, handle X", "take care of my bio assignment"
const AUTO_HINT =
  /\b(while i(?:'m| am)?\s+(?:in the\s+)?(?:shower|bath|away|gone|out|at practice|eating|asleep)|when i(?:'m| am)? (?:back|out of the shower)|i(?:'ll| will) be back|take care of|handle (?:my|the|this)|get (?:my|the|this) .+ done|work on (?:my|the|this) .+ for me)\b/i;
/** What Classmate says before an Auto run it guessed from their words. Homework says which way it will go: by default
 *  Auto sets it up and they write it (shared/autoScope.ts). */
export function autoOffer(task: string, scope: AutoScope): string {
  const t = task.trim();
  const homework = DO_WORK.test(t) || (OPEN_AND_DO.test(t) && WRITE_IT.test(t)) || (AUTO_HINT.test(t) && HOMEWORK.test(t));
  return homework && scope === 'prep' ? 'I’ll set it up so you can write it. Want me to run that on Auto?' : 'Want me to run this on Auto?';
}
/** Work a student hands in. Narrower than WORK, so "handle my notes" isn't called homework. */
const HOMEWORK = /\b(?:home\s?work|hw|assignments?|essays?|worksheets?|papers?|lab\s+reports?|problem\s+sets?|psets?|discussion\s+posts?|book\s+reports?)\b/i;
const WRITE_IT = new RegExp(String.raw`\b(?:write|do|finish|complete|answer|fill|draft)\b.*\b${WORK}\b`, 'i');
// Short on-screen actions that need the screen ("normal mode"). "Type …" and "press …" are NOT here: the chat model
// does those itself in one reply (<type>, <keys>; shared/quickHands.ts), with the text from its own head, instead of
// a screenshot loop that types key by key.
const ACT =
  /^(?:click|double[- ]click|right[- ]click|scroll|move (?:my |the )?(?:cursor|mouse)|fill (?:in|out)|close (?:this|the) (?:tab|window)|switch to|go back|refresh|find .+ on (?:this|the) page|search (?:for )?.+ on)\b/i;
const SCREEN =
  /\b(?:look at|see|check|read|what(?:'s| is) on|help (?:me )?with) (?:my|this|the) (?:screen|page|tab|window|question|problem|worksheet on screen)\b|\bon my screen\b/i;

// "Pull up the camera", "let me show you", "can you see my paper", "look at my worksheet", "camera".
const CAMERA =
  /^(?:(?:can you |could you |please )?(?:open|turn on|start|show|pull up|bring up|use|get)\s+(?:up\s+)?(?:the\s+|my\s+|your\s+)?(?:camera|webcam|cam)(?:\s+(?:please|now))?|camera|webcam|(?:let me|i(?:'ll| will| want to)|can i) show you(?:\s+(?:something|this|my (?:work|paper|homework|worksheet|notebook|problem)))?|(?:can|could) you (?:see|look at|check) (?:my|this) (?:paper|work|worksheet|notebook|homework|handwriting|problem)|(?:see|look at|check|scan|read) (?:my|this) (?:paper|worksheet|notebook|handwriting|homework sheet|work on paper)|i(?:'m| am) working (?:on|through) .+ on paper)$/;

// Where tasks live, however they say it: "my tasks", "my daily to-dos", "the to do list", "today's checklist".
const LIST = String.raw`(?:my\s+|the\s+)?(?:daily\s+|today'?s\s+|to-?day's\s+)?(?:tasks?|to[\s-]?dos?(?:\s+list)?|todo\s+list|task\s+list|check\s?list|list)`;
// "add X to my tasks (for friday)", "put X on my to-do list", "throw X on the list"
const ADD_TO = new RegExp(String.raw`^(?:add|put|stick|throw|write|jot|pop)\s+(.+?)\s+(?:to|on|onto|in|into)\s+${LIST}(?:\s+(.+))?$`, 'i');
// "add to my tasks: X", "add to my daily to-dos read chapter 5", "add to my to do list"
const ADD_TO_FIRST = new RegExp(String.raw`^(?:add|put)\s+(?:something\s+)?(?:to|on|onto|in|into)\s+${LIST}\s*[:,-]?\s*(.*)$`, 'i');
// "new task: X", "add a task to study for bio", "todo: lab report thursday", "make a to-do for X"
const NEW_TASK = /^(?:(?:add|create|make|new|save|set|set up|write down|log)\s+(?:a\s+|an\s+)?(?:new\s+)?(?:task|to[\s-]?do|reminder\s+task)|new task|task|to[\s-]?do)(?:\s+(?:to|that|for|called|named|saying|that says))?\s*[:,-]?\s*(.*)$/i;

// Speech models often hear a quick "add" as "I had" / "and" / "at": "I had finished the lab to my tasks". Only taken
// when the sentence still ends in "to my tasks/to-dos", which nobody says for any other reason.
const MISHEARD_ADD = new RegExp(String.raw`^(?:i\s+had|i'd|had|and|at|ad|added)\s+(.+?)\s+(?:to|on|onto)\s+${LIST}(?:\s+(.+))?$`, 'i');

/** The task in "add X to my tasks" style requests; null if it isn't one. '' = they didn't say what yet. */
export function taskToAdd(text: string): string | null {
  const found = findTask(text);
  // 'Add "study for the chem quiz" to my list' → study for the chem quiz (no quotes in the task).
  return found === null ? null : found.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
}

function findTask(text: string): string | null {
  const t = text.trim().replace(/[.!?]+$/, '');
  const that = t.match(ADD_THAT);
  if (that && !/^(?:can|could|would|will|should|did|do|does|is|are)\b/i.test(that[1])) return that[1].replace(/^i\s+(?:need|have|got)\s+to\s+/i, '').trim();
  const a = t.match(ADD_TO);
  if (a) return [a[1], a[2]].filter(Boolean).join(' ').replace(/^(?:a\s+task\s+(?:to\s+)?|to\s+)/i, '').trim();
  const b = t.match(ADD_TO_FIRST);
  if (b) return b[1].trim();
  const d = t.match(MISHEARD_ADD);
  if (d && /\b(?:tasks?|to[\s-]?dos?|list)\b/i.test(t)) return [d[1].replace(/^finished\b/i, 'finish'), d[2]].filter(Boolean).join(' ').trim();
  const c = t.match(NEW_TASK);
  if (c && (c[1].trim() || /^(?:add|create|make|new)\b/i.test(t))) return c[1].trim();
  return null;
}

// Verbs a new task usually starts with: "… and read ch 4" is a second task, "read and annotate ch 4" is one.
const TASK_VERB = /^(?:read|write|finish|study|do|submit|turn in|email|text|call|review|practice|watch|start|work on|make|prepare|prep|print|buy|pick up|clean|pack|sign|fill out|complete|memorize|revise|edit|outline|draft|research|ask|meet|go to|book|schedule|apply|register|pay|send|bring|return|take|look over|go over|redo|fix|check|update|plan|organize|organise|email|message)\b/i;

/** Commas split tasks only when each side is a task: "read ch 4, 5 and 6" and "math, bio and chem hw" stay whole. */
function commaTasks(line: string): string[] {
  const bits = line.split(',').map((b) => b.trim()).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < bits.length; i++) {
    const b = bits[i];
    const lone = b.split(/\s+/).length < 2 || /^(?:and\s+)?\d/.test(b) || /^(?:and|or)\s+\S+$/i.test(b);
    if (lone && out.length) out[out.length - 1] += `, ${b}`;
    else if (lone && i + 1 < bits.length) bits[i + 1] = `${b}, ${bits[i + 1]}`;
    else out.push(b);
  }
  return out.length > 1 && out.slice(1).every((b) => TASK_VERB.test(b.replace(/^and\s+/i, '')) || /\b(?:mon|tue|wed|thu|fri|sat|sun|tmrw|tomorrow|tonight|today)\w*\b/i.test(b)) ? out : [line];
}

/**
 * One line said or typed with several tasks in it → each task on its own ("bio essay MON, read ch 4 fri and study
 * for the math test thurs" → 3). Splits on new lines, bullets, ";", ",", " then ", and on " and " only when what
 * follows starts like a new task. Each piece keeps its own day or time, which when.ts reads later.
 */
export function splitTasks(text: string): string[] {
  const clean = String(text ?? '').replace(/\s*\n\s*[-*•]?\s*/g, '\n').trim();
  if (!clean) return [];
  const parts: string[] = [];
  for (const line of clean.split(/\n|;|\s+(?:and\s+)?then\s+/i).flatMap(commaTasks)) {
    let rest = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^and\s+/i, '').trim();
    // Peel off " and <verb> …" from the end, one task at a time.
    const pieces: string[] = [];
    for (;;) {
      const m = /^(.+?)\s+and\s+(.+)$/i.exec(rest);
      if (!m || m[1].split(/\s+/).length < 2 || !TASK_VERB.test(m[2])) break;
      pieces.push(m[1].trim());
      rest = m[2].trim();
    }
    pieces.push(rest);
    for (const p of pieces) if (p.replace(/[.!?]+$/, '').trim()) parts.push(p.replace(/[.!?]+$/, '').trim());
  }
  return parts.slice(0, 12);
}

// "Stop", and the ways people say it out loud to a running Auto job: "okay stop", "stop it", "stop working", "stop the
// run", "turn off auto mode". Anything else that merely starts with "stop" ("stop the music") is a question as before.
const STOP_FILLER = String.raw`(?:ok(?:ay)?|hey|please|just|classmate|no|wait|alright|all right)`;
const STOP =
  new RegExp(String.raw`^(?:${STOP_FILLER}[\s,]+)*(?:stop|cancel|halt|never ?mind|nevermind|shut up|be quiet|quiet|that'?s enough|enough)(?:[\s,]+(?:it|that|this|everything|all|now|right now|working|doing (?:it|that|this)|the (?:run|job|task)|auto(?: mode)?|clicking|please|classmate|immediately))*$`);
const STOP_AUTO = /^(?:(?:ok(?:ay)?|please|hey)[\s,]+)?(?:turn off|exit|quit|end|cancel|close|leave|stop|pause) (?:the )?auto(?: mode)?(?: please| now)?$/;

const REMIND_QUESTION = /^(?:can you |could you |please )?remind me (?:what|how|who|why|which|whether|if|of the (?:difference|formula|definition|rule|steps)|the (?:difference|formula|definition|rule|steps|meaning|name|order|parts))\b/;

export function parseDesktopIntent(raw: string): DesktopIntent {
  const text = normalize(raw);
  const lower = text.toLowerCase().replace(/[.!?]+$/, '').trim();

  // The running timer, before the plain "stop" (which stops talking and Auto mode).
  if (TIMER_STOP.test(lower)) return { kind: 'timerControl', action: 'stop' };
  if (TIMER_PAUSE.test(lower)) return { kind: 'timerControl', action: 'pause' };
  if (TIMER_RESUME.test(lower)) return { kind: 'timerControl', action: 'resume' };
  if (TIMER_LEFT.test(lower)) return { kind: 'timerControl', action: 'left' };
  if (TIMER_BARE.test(lower)) return { kind: 'timerSetup' };
  if (STOP.test(lower) || STOP_AUTO.test(lower)) return { kind: 'stop' };
  if (/^(done|did it|i did it|finished|checked? (?:it )?off|check (?:it|that) off|mark (?:it|that) (?:as )?done|complete)$/.test(lower)) return { kind: 'done' };

  // Short answers to whatever Classmate just asked ("Want me to run this on Auto?").
  if (/^(?:yes|yeah|yep|yup|sure|ok|okay|do it|go ahead|go for it|please do|run it|sounds good)(?: please)?$/.test(lower)) return { kind: 'yes' };
  if (/^(?:no|nope|nah|no thanks|no thank you|not now|don'?t|maybe later)$/.test(lower)) return { kind: 'no' };

  // "open a new tab", "go back", "refresh": one browser shortcut, pressed by the app (shared/chores.ts). Before "open
  // X", which used to look for an app called "a new tab".
  if (quickChore(text, 'darwin')) return { kind: 'act', task: text };
  // "open youtube in a new tab", "open google.com in chrome": one page, opened by the app straight away (openNow.ts).
  if (pageToOpen(text)) return { kind: 'act', task: text };
  // "Click the Unit 3 link", "open the second link", "copy the paragraph about mitosis": done on the page in front by
  // the app itself, no model (shared/pageAsk.ts, main/pageLane.ts). "Open the X link" used to look for an app called
  // "the X link", and "can you click on X" reached the chat, which can only talk.
  if (pageAsk(text)) return { kind: 'act', task: text };

  // "search up photosynthesis", "google the french revolution", "look up mitosis on youtube"
  // "open a new tab and search for X" is just the search: it opens in a new browser tab anyway.
  const searchText = lower.replace(/^(?:(?:open|make|pull up)(?: up)? )?(?:a )?new tab (?:and |then )/, '');
  const search = searchText.match(/^(?:search(?: up| for)?|google|look up|youtube)\s+(.+?)(?:\s+(?:on|in)\s+(google|youtube|the web|the internet))?$/);
  if (search && !/\bon (?:this|the) (?:page|tab|site)$/.test(lower)) {
    const site = search[2] === 'youtube' || searchText.startsWith('youtube') ? 'youtube' : 'google';
    return { kind: 'search', query: search[1].replace(/^(?:for|up)\s+/, '').trim(), site };
  }

  // Camera: while the camera is up, "click the picture" / "take it" / "snap" capture.
  if (/^(?:click|take|snap|capture|shoot|grab)\s+(?:the\s+|a\s+)?(?:picture|pic|photo|shot|it|that|this)$|^(?:snap|capture|cheese|now)$/.test(lower)) {
    return { kind: 'capture' };
  }
  if (CAMERA.test(lower)) return { kind: 'camera' };

  if (/^(?:open|show|pull up|see|bring up)?\s*(?:me\s+)?(?:my\s+|the\s+)?(?:daily\s+|today'?s\s+)?(?:tasks?|to[\s-]?dos?(?: list)?|todo list|task list|checklist)$/.test(lower)) return { kind: 'tasks' };
  const task = taskToAdd(text);
  if (task !== null) return { kind: 'addTask', text: task };
  if (/^(?:open|show|pull up|see)?\s*(?:me\s+)?(?:my\s+|the\s+)?notes?$/.test(lower)) return { kind: 'notes' };
  // "note: quiz moved to friday", "make a note that the lab is due monday", "jot down chapter 5 pages 80-95"
  const note = text.match(/^(?:(?:make|take|add|write)\s+(?:a\s+)?note(?:\s+(?:that|saying|of|about))?|note(?:\s+that|\s*:)|jot(?:\s+(?:this|that|it))?\s+down(?:\s*:)?|jot down)\s*[:,-]?\s*(.+)$/i);
  if (note && note[1].trim().length > 1) return { kind: 'note', text: note[1].trim() };
  if (/^(?:quick\s+)?sketch(?:\s+(?:pad|mode|on (?:my )?screen))?$|^(?:let me |i want to )?draw on (?:my |the )?screen$|^(?:open|start)\s+(?:a\s+)?(?:quick\s+)?sketch(?:pad)?$/.test(lower)) {
    return { kind: 'sketch' };
  }

  // Pomodoro: a bare "pomodoro timer" asks how long; with numbers it starts straight away.
  // "Start a study session" / "let's do a focus block" are the same thing.
  if (/^(?:(?:let'?s\s+)?(?:set|start|begin|do)\s+(?:a\s+|up\s+(?:a\s+)?|my\s+)?)?(?:pomodoro|pomo|study (?:session|block)|focus (?:session|block))(?:\s+(?:timer|session|please))?$/.test(lower)) return { kind: 'pomodoroSetup' };
  const pomo = parsePomodoro(text);
  if (pomo) return { kind: 'pomodoro', work: pomo.work, rest: pomo.rest, rounds: pomo.rounds };

  // "save this", "save this link", "save this as TED Talk link"
  const bareSave = lower.match(/^save\s+(?:this|that|it|the\s+(?:link|page|tab|url))(?:\s+(?:link|page|tab|url))?$/);
  if (bareSave) return { kind: 'saveLink', name: null, url: null };

  const auto = text.match(AUTO_EXPLICIT);
  if (auto && /^(?:(?:on|in|with)\s+)?auto|^(?:go|run|use|start|switch|turn|enable|put)/i.test(text)) {
    // "use auto mode to finish my homework" → "finish my homework"; "turn on auto mode" → no task yet.
    const task = auto[1].trim().replace(/^(?:and|to|then|for me to|please)\s+/i, '').replace(/^(?:for me|please)$/i, '').trim();
    return { kind: 'auto', task, direct: true };
  }
  if (OPEN_AND_DO.test(text) || DO_WORK.test(text)) return { kind: 'auto', task: text };

  if (SCREEN.test(text)) return { kind: 'screen', question: text };

  const m = parseMobileIntent(text);
  switch (m.kind) {
    case 'camera':
      return { kind: 'camera' };
    case 'schedule':
      return { kind: 'tasks' };
    case 'reminder':
      // "remind me what a noun is" / "remind me how to find the slope" is a question, not a reminder to set.
      if (REMIND_QUESTION.test(lower)) break;
      return { kind: 'reminder', text: m.text };
    case 'timer':
      return { kind: 'timer', minutes: m.minutes };
    case 'saveLink':
      return { kind: 'saveLink', name: m.name, url: m.url };
    case 'remember':
      return { kind: 'remember', fact: m.fact };
    case 'forget':
      return { kind: 'forget', query: m.query };
    case 'open': {
      // "open chrome for me please" → "chrome" (it used to look for an app called "chrome for me").
      const target = m.target.replace(/(?:[\s,]+(?:for me|please|pls|plz|thanks|thank you|now|right now|real quick|quickly))+[.!?]*$/i, '').trim();
      // "open safari and go to khan academy": two steps, so the hands do it, not the app launcher.
      if (/\s(?:and|then)\s/i.test(target)) return isSmallChore(text) ? { kind: 'act', task: plainRequest(text) } : { kind: 'auto', task: text };
      return { kind: 'open', target };
    }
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
