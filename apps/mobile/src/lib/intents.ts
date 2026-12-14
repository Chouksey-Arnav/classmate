// Local, instant intent parsing. Anything we can resolve on-device without a model
// round-trip should be resolved here: it's the difference between "instant" and "2 seconds".
// PURE MODULE: no React Native imports (unit-tested with node --test).

import { parsePomodoro, parseTimer } from './plan/pomodoro.ts';

export type Intent =
  | { kind: 'open'; target: string }
  | { kind: 'saveLink'; name: string; url: string | null }
  | { kind: 'remember'; fact: string }
  | { kind: 'forget'; query: string }
  | { kind: 'camera' }
  | { kind: 'schedule' }
  | { kind: 'reminder'; text: string }
  | { kind: 'pomodoro'; config: NonNullable<ReturnType<typeof parsePomodoro>> }
  | { kind: 'timer'; minutes: number }
  | { kind: 'ask'; text: string };

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/i;

const clean = (s: string) =>
  s
    .trim()
    .replace(/^["'“”]+|["'“”.!?]+$/g, '')
    .trim();

/** Strip wake words / politeness so "Hey Classmate, can you open Claude please" → "open Claude". */
export function normalize(raw: string): string {
  return raw
    // Phones and Macs type curly quotes by default ("I’m"); every pattern below is written with straight ones.
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .trim()
    .replace(/^(hey|hi|ok|okay|yo)?[\s,]*classmate[\s,:!.-]*/i, '')
    .replace(/^(can you|could you|would you|please|pls)\s+/i, '')
    .replace(/\s+(please|pls|thanks|thank you)[.!?]*$/i, '')
    .trim();
}

export function parseIntent(raw: string): Intent {
  const text = normalize(raw);
  const lower = text.toLowerCase();

  // "take picture", "take a photo", "snap this", "scan my worksheet"
  if (/^(take|snap|grab)\s+(a\s+)?(picture|pic|photo|shot)\b|^(scan|snap)\b|^open (the )?camera$/.test(lower)) {
    return { kind: 'camera' };
  }

  // Plan & focus — checked before "open/start …" so "start a pomodoro" isn't an app launch.
  const pomo = parsePomodoro(text);
  if (pomo) return { kind: 'pomodoro', config: pomo };
  const minutes = parseTimer(text);
  if (minutes) return { kind: 'timer', minutes };
  if (/^(?:open|show|pull up|check|see)\s+(?:me\s+)?(?:my\s+|the\s+)?(?:schedule|plan|planner|calendar|reminders|to-?dos?|tasks)\b|^what(?:'s| is)\s+(?:due|on my (?:plate|schedule))\b/i.test(text)) {
    return { kind: 'schedule' };
  }
  if (/^(?:remind me|set (?:a )?reminder|add .+ to (?:my )?(?:schedule|plan|calendar))\b/i.test(text)) {
    return { kind: 'reminder', text: text.replace(/\s+to (?:my )?(?:schedule|plan|calendar)\b/i, '').replace(/^add\s+/i, '') };
  }

  // "save this link as my TED Talk", "save https://... as ted talk", "save link to my essay as essay"
  const save = text.match(/^save\s+(?:this\s+)?(?:(?:exact\s+)?(?:doc(?:ument)?|link|page|url)\s+)?(?:link\s+)?(.*?)\s*\bas\s+(?:my\s+)?(.+)$/i);
  if (save) {
    const url = (save[1].match(URL_RE) ?? text.match(URL_RE))?.[0] ?? null;
    const name = clean(save[2].replace(URL_RE, ''));
    if (name) return { kind: 'saveLink', name, url };
  }

  // "remember that my social studies teacher is Mr. Garver"
  const rem = text.match(/^(?:remember|note|keep in mind)(?:\s+that)?\s+(.+)$/i);
  if (rem) return { kind: 'remember', fact: clean(rem[1]) };

  const forget = text.match(/^forget\s+(?:about\s+|that\s+)?(.+)$/i);
  if (forget) return { kind: 'forget', query: clean(forget[1]) };

  // "open Claude", "open my TED talk", "launch spotify", "go to canvas"
  const open = text.match(/^(?:open|launch|start|go to|pull up)\s+(?:up\s+)?(?:my\s+|the\s+)?(.+)$/i);
  if (open) {
    const target = clean(open[1]).replace(/\s+(app|application|website|site)$/i, '');
    // "start a timer" with no length is a question for the timer, never an app called "a timer".
    if (target && target.toLowerCase() !== 'camera' && !/\b(?:timer|alarm|countdown|pomodoro|pomo|focus session|study session)\b/i.test(target)) return { kind: 'open', target };
  }

  return { kind: 'ask', text: raw.trim() };
}
