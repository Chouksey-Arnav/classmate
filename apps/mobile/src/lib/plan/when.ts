// Natural-language times for lazy input: "bio test fri 8am", "remind me at 9 to stop", "call mom in 20 min".
// PURE MODULE (unit-tested): no React Native imports, `now` is always passed in.

export type Parsed = {
  title: string;
  /** Epoch ms, or null when no time was given. */
  at: number | null;
  /** True when only a day was given ("friday"), so `at` is a default hour on that day. */
  dayOnly: boolean;
};

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_RE = /\b(?:on\s+|this\s+|next\s+)?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|urday|rsday)?\b/i;
const IN_RE = /\bin\s+(\d+(?:\.\d+)?|an?|half an?)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\b/i;
const WORD_TIME: Record<string, [number, number]> = { noon: [12, 0], midnight: [23, 59], morning: [8, 0], afternoon: [15, 0], evening: [19, 0] };
const DAY_ONLY_HOUR = 8; // "bio test friday" → 8am that day

const atClock = (base: Date, h: number, m: number) => {
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d;
};

const strip = (s: string, re: RegExp) => s.replace(re, ' ');

function tidyTitle(s: string): string {
  return s
    .replace(/^\s*(?:hey\s+)?(?:classmate[,:]?\s*)?/i, '')
    .replace(/^\s*(?:please\s+)?(?:remind\s+me|reminder|add|schedule|put)\s*(?:to|that|about|for)?\s*/i, '')
    .replace(/\b(?:on|at|by|for|due|in|to)\s*$/i, '')
    .replace(/^\s*(?:to|that|about)\s+/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.:-]+|[\s,.:-]+$/g, '')
    .trim();
}

export function parseWhen(input: string, now: Date): Parsed {
  let rest = ` ${input.trim()} `;

  // 1) Relative: "in 20 min", "in an hour", "in half an hour", "in 1.5 hours".
  const rel = rest.match(IN_RE);
  if (rel) {
    const nRaw = rel[1].toLowerCase();
    const n = nRaw.startsWith('half') ? 0.5 : nRaw === 'a' || nRaw === 'an' ? 1 : Number(nRaw);
    const unitMin = /^h/i.test(rel[2]) ? 60 : 1;
    const at = now.getTime() + Math.round(n * unitMin * 60_000);
    return { title: tidyTitle(strip(rest, IN_RE)), at, dayOnly: false };
  }

  // 2) Day: today / tomorrow / tonight / weekday. "Tonight" is today, 8pm unless a time is said ("by 9 tonight").
  let day: Date | null = null;
  let explicitDay = false;
  let tonight = false;
  if (/\btonight\b/i.test(rest)) {
    day = new Date(now);
    explicitDay = true;
    tonight = true;
    rest = strip(rest, /\b(?:by\s+|at\s+)?tonight\b/gi);
  } else if (/\btomorrow\b|\btmrw\b|\btmr\b/i.test(rest)) {
    day = new Date(now);
    day.setDate(day.getDate() + 1);
    explicitDay = true;
    rest = strip(rest, /\b(tomorrow|tmrw|tmr)\b/gi);
  } else if (/\btoday\b/i.test(rest)) {
    day = new Date(now);
    explicitDay = true;
    rest = strip(rest, /\btoday\b/gi);
  } else {
    const dm = rest.match(DAY_RE);
    if (dm) {
      const key = dm[1].toLowerCase().slice(0, 3);
      const target = DAYS.findIndex((d) => d.startsWith(key));
      let diff = (target - now.getDay() + 7) % 7;
      if (/next\s+/i.test(dm[0]) && diff === 0) diff = 7;
      day = new Date(now);
      day.setDate(day.getDate() + diff);
      explicitDay = true;
      rest = strip(rest, DAY_RE);
    }
  }

  // 3) Time of day: word times, then clock times.
  let hm: [number, number] | null = null;
  let ampm: string | undefined;
  for (const [w, v] of Object.entries(WORD_TIME)) {
    const re = new RegExp(`\\b(?:at\\s+|by\\s+|this\\s+|in the\\s+)?${w}\\b`, 'i');
    if (re.test(rest)) {
      hm = v;
      ampm = 'fixed';
      rest = strip(rest, re);
      if (!day) day = new Date(now);
      break;
    }
  }
  if (!hm) {
    // A bare number only counts as a time with "at/by", a colon, or am/pm ("chapter 5" is not 5 o'clock).
    const cm = rest.match(/\b(?:at|by|@)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?=\s|$|[,.!?])|\b(\d{1,2})(?::(\d{2}))\s*(am|pm|a\.m\.|p\.m\.)?(?=\s|$|[,.!?])|\b(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)(?=\s|$|[,.!?])/i);
    if (cm) {
      const h = Number(cm[1] ?? cm[4] ?? cm[7]);
      const m = Number(cm[2] ?? cm[5] ?? 0);
      ampm = (cm[3] ?? cm[6] ?? cm[8])?.toLowerCase().replace(/\./g, '');
      if (h <= 23 && m <= 59) {
        hm = [h, m];
        rest = rest.replace(cm[0], ' ');
      }
    }
  }

  if (!hm && tonight) [hm, ampm] = [[20, 0], 'fixed'];
  if (hm && tonight && !ampm && hm[0] >= 1 && hm[0] < 12) ampm = 'pm';
  if (!hm && !day) return { title: tidyTitle(rest), at: null, dayOnly: false };

  const base = day ?? new Date(now);
  if (!hm) {
    return { title: tidyTitle(rest), at: atClock(base, DAY_ONLY_HOUR, 0).getTime(), dayOnly: true };
  }

  let [h, m] = hm;
  if (ampm === 'pm' && h < 12) h += 12;
  if (ampm === 'am' && h === 12) h = 0;
  let when = atClock(base, h, m);

  if (!ampm && h >= 1 && h <= 12) {
    // "at 9" → the next 9 o'clock that hasn't passed (9am if it's 7am now, 9pm if it's noon).
    const am = atClock(base, h === 12 ? 12 : h, m);
    const pm = atClock(base, h === 12 ? 12 : h + 12, m);
    when = am.getTime() > now.getTime() ? am : pm;
  }
  if (when.getTime() <= now.getTime() && !explicitDay) when.setDate(when.getDate() + 1);
  return { title: tidyTitle(rest), at: when.getTime(), dayOnly: false };
}

/** "Fri 8:00 PM", "Today 9:00 PM", "Tomorrow 8:00 AM" — short, for list rows. */
export function formatWhen(at: number, now: Date): string {
  const d = new Date(at);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(d) - startOf(now)) / 86_400_000);
  const h = d.getHours();
  const time = `${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  const dayLabel =
    days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : days > 1 && days < 7 ? DAYS[d.getDay()].slice(0, 3).replace(/^./, (c) => c.toUpperCase()) : `${d.getMonth() + 1}/${d.getDate()}`;
  return `${dayLabel} ${time}`;
}
