// Learning about the student as they talk, without spending a model call. PURE MODULE (unit-tested).
// The model already keeps facts with <remember> (shared/prompts.ts MEMORY). This catches the plain ones the student
// says about themselves ("my bio teacher is Ms. Ortiz", "I'm in 10th grade", "my chem test is on Friday") straight
// from their own words, so nothing significant depends on the model remembering to tag it.

/** "AP Bio teacher: Ms. Rao" → "ap bio teacher". Facts with the same subject replace each other. Null = no subject. */
export function factKey(fact: string): string | null {
  const m = /^([^:]{2,40}):\s*\S/.exec(fact.trim());
  return m ? m[1].toLowerCase().replace(/\s+/g, ' ').trim() : null;
}

const cap = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/^\w/, (c) => c.toUpperCase());
const SUBJECT = "([a-z][a-z .&'-]{1,30}?)";
const NAME = "((?:mr|ms|mrs|mx|dr|prof|coach)\\.? [a-z][a-z'-]+(?: [a-z][a-z'-]+)?)";
const titleCase = (n: string) => n.split(' ').map((w) => w.replace(/^\w/, (c) => c.toUpperCase())).join(' ').replace(/^(Mr|Ms|Mrs|Mx|Dr|Prof)(?!\.)/, '$1.');

type Rule = { re: RegExp; fact: (m: RegExpExecArray) => string | null };
const RULES: Rule[] = [
  // "my bio teacher is Ms. Ortiz", "Mr. Chen is my history teacher"
  { re: new RegExp(`\\bmy ${SUBJECT} teacher(?:'s name)? is ${NAME}\\b`, 'i'), fact: (m) => `${cap(m[1])} teacher: ${titleCase(m[2])}` },
  { re: new RegExp(`\\b${NAME} is my ${SUBJECT} teacher\\b`, 'i'), fact: (m) => `${cap(m[2])} teacher: ${titleCase(m[1])}` },
  // "I'm in 10th grade", "I'm a junior", "I'm a sophomore in high school"
  { re: /\bi(?:'m| am) (?:in )?(?:the )?(\d{1,2})(?:st|nd|rd|th) grade\b/i, fact: (m) => `Grade: ${m[1]}` },
  { re: /\bi(?:'m| am) a (freshman|sophomore|junior|senior)\b/i, fact: (m) => `Year: ${m[1].toLowerCase()}` },
  // "I go to Lincoln High", "I attend Westview Middle School" (a name, not "the school" / "my school")
  { re: /\bi (?:go to|attend) (?!(?:the|my|a|our|this|that)\b)([a-z][\w .'-]{2,40}?(?:high|middle|elementary|academy|college|university|prep)(?: school)?)\b/i, fact: (m) => `School: ${titleCase(m[1].toLowerCase())}` },
  // "I'm taking AP Bio, Chem and Spanish 2": only when it names a class ("taking a break" / "taking notes" don't count)
  { re: /\bi(?:'m| am) taking (?!(?:a|an|the|my|notes|care|pictures|photos|forever|too long|it)\b)((?:ap|ib|honors|dual enrollment)\b[\w ,&+-]{1,80}?|[\w ,&+-]{0,40}?\b(?:bio(?:logy)?|chem(?:istry)?|physics|calc(?:ulus)?|pre-?calc|algebra(?: \d| i+)?|geometry|trig(?:onometry)?|stats|statistics|english|lit(?:erature)?|history|spanish|french|german|latin|mandarin|chinese|japanese|economics|econ|psych(?:ology)?|government|gov|computer science|cs|art|music|band|orchestra|chorus)\b[\w ,&+-]{0,40}?)(?: this (?:year|semester|term))?(?:[.!]|$)/i, fact: (m) => `Taking: ${m[1].trim()}` },
  // "my chem test is on Friday", "my history essay is due next Monday"
  { re: new RegExp(`\\bmy ${SUBJECT} (test|quiz|exam|final|midterm|essay|project|lab report|presentation) is (?:on |due )?((?:on |due )?(?:this |next )?(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|tomorrow|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \\d{1,2})\\b`, 'i'), fact: (m) => `${cap(m[1])} ${m[2].toLowerCase()}: ${m[3].replace(/^(?:on|due) /i, '')}` },
  // "I like short answers", "I prefer step-by-step explanations"
  { re: /\bi (?:like|prefer|want) (short|shorter|brief|detailed|longer|step[- ]by[- ]step|simple|simpler) (answers|explanations|replies)\b/i, fact: (m) => `Likes: ${m[1].toLowerCase()} ${m[2].toLowerCase()}` },
];

/** Lasting facts the student just said about themselves, as memory lines (most say nothing: []). Questions don't
 *  count ("is my bio teacher Ms. Ortiz?"), and neither do other people ("my friend's teacher…"). */
export function factsFrom(text: string): string[] {
  const t = String(text ?? '').replace(/[’‘]/g, "'").trim();
  if (!t || t.length > 600 || /\?\s*$/.test(t)) return [];
  const out: string[] = [];
  for (const sentence of t.split(/(?<!\b(?:mr|ms|mrs|mx|dr|prof)\.)(?<=[.!])\s+|\n+/i)) {
    if (/\b(?:my (?:friend|brother|sister|mom|dad|cousin)'s|if i|when i was|used to)\b/i.test(sentence)) continue;
    for (const r of RULES) {
      const m = r.re.exec(sentence);
      const f = m && r.fact(m);
      if (f && !out.includes(f)) out.push(f);
    }
  }
  return out.slice(0, 4);
}

/** Which part of the Memory tab a fact goes under. */
export type MemoryGroup = 'school' | 'teachers' | 'coming' | 'you';
export function memoryGroup(fact: string): MemoryGroup {
  const t = fact.toLowerCase();
  if (/\bteacher\b|^(?:mr|ms|mrs|mx|dr|prof|coach)\.? /.test(t)) return 'teachers';
  if (/\b(test|quiz|exam|final|midterm|essay|project|lab report|presentation)\b.*:|\bdue\b/.test(t)) return 'coming';
  if (/^(school|grade|year|taking|takes)\b/.test(t) || /\b(class|course|semester|unit)\b/.test(t)) return 'school';
  return 'you';
}
