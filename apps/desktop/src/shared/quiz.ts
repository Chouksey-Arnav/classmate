// Quiz mode: validating what the model wrote, and making the answer key fair. PURE MODULE (unit-tested).
// The model writes questions; the APP decides where each correct answer sits. Models drift toward "B" and toward
// patterns, so we never trust their letter placement: every quiz gets an A/B/C/D spread that's as even as the count
// allows (10 questions → 3/3/2/2), in an order with no runs of three and no repeating cycle a student could game.

export const LETTERS = ['A', 'B', 'C', 'D'] as const;
export type Letter = (typeof LETTERS)[number];

export type QuizQuestion = {
  q: string;
  choices: [string, string, string, string];
  /** Index of the correct choice, 0-3. */
  answer: number;
  /** Why the answer is right, and why the tempting wrong one is wrong. */
  explain: string;
};

export type Quiz = {
  id: string;
  title: string;
  topic: string;
  level: string;
  createdAt: number;
  status: 'generating' | 'ready' | 'error';
  error?: string;
  questions: QuizQuestion[];
  /** The student's pick per question (null = not answered). First pick is final, like a real quiz. */
  picks: (number | null)[];
  /** What it was built from, so "Try again" can rebuild it. */
  request?: { count: number; focus?: string; material?: string };
};

/** What the chat model puts in <quiz>…</quiz> when it knows enough to write a good quiz. */
export type QuizDraft = { topic: string; level: string; count: number; focus?: string };

/** What the quiz-writing call returns: a quiz, or a question back because it doesn't know enough yet. */
export type QuizReply = { ok: true; title: string; level: string; questions: QuizQuestion[] } | { ok: false; ask: string; studyGuide?: string };

export const QUIZ_MIN = 3;
export const QUIZ_MAX = 20;
export const QUIZ_DEFAULT = 8;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function parseQuizDraft(raw: string): QuizDraft | null {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(raw.trim());
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object') return null;
  const topic = str(j.topic, 160);
  const level = str(j.level, 80);
  if (topic.length < 2 || level.length < 2) return null; // no topic or no level: not enough to write a fair quiz
  const n = Math.round(Number(j.count ?? QUIZ_DEFAULT));
  const count = Number.isFinite(n) ? Math.min(QUIZ_MAX, Math.max(QUIZ_MIN, n)) : QUIZ_DEFAULT;
  const focus = str(j.focus, 400) || undefined;
  return { topic, level, count, focus };
}

/** "A) Mitosis" / "(b) Mitosis" / "C. Mitosis" → "Mitosis". The app adds its own letters. */
const stripLetter = (s: string) => s.replace(/^\(?[A-Da-d][).:]\s+/, '').trim();

/** Choices whose meaning depends on where they sit ("All of the above", "Both A and B") can't be moved. We ask the
 *  model never to write them; if one slips through, that question is dropped rather than shuffled into nonsense. */
export const positional = (choices: string[]) => choices.some((c) => /\b(?:all|none|both|neither) of (?:the )?(?:above|these|those)\b|\bboth [A-D] and [A-D]\b|\b[A-D] (?:and|&|or) [A-D]\b|^(?:both|neither)$/i.test(c));

function parseQuestion(v: unknown): QuizQuestion | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const q = str(o.q ?? o.question, 600);
  const raw = Array.isArray(o.choices ?? o.options) ? ((o.choices ?? o.options) as unknown[]) : [];
  const choices = raw.map((c) => stripLetter(str(c, 300)));
  if (q.length < 6 || choices.length !== 4 || choices.some((c) => !c)) return null;
  if (new Set(choices.map((c) => c.toLowerCase())).size !== 4) return null; // duplicate choices = two right answers or a free one
  if (positional(choices)) return null;
  let answer = typeof o.answer === 'string' && /^[A-Da-d]$/.test(o.answer.trim()) ? 'ABCD'.indexOf(o.answer.trim().toUpperCase()) : Number(o.answer);
  if (!Number.isInteger(answer) || answer < 0 || answer > 3) return null;
  return { q, choices: choices as QuizQuestion['choices'], answer, explain: str(o.explain ?? o.why, 700) };
}

/** Pull the JSON object out of the model's reply (tolerates ```json fences and a stray sentence around it). */
function jsonIn(text: string): Record<string, unknown> | null {
  const t = text.replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(t.slice(a, b + 1));
    return j && typeof j === 'object' ? j : null;
  } catch {
    return null;
  }
}

export function parseQuizReply(text: string): QuizReply | null {
  const j = jsonIn(text);
  if (!j) return null;
  if (j.ok === false) {
    const ask = str(j.ask, 400);
    if (!ask) return null;
    const guide = typeof j.studyGuide === 'string' ? j.studyGuide.trim().slice(0, 12_000) : '';
    return { ok: false, ask, studyGuide: guide || undefined };
  }
  const list = Array.isArray(j.questions) ? j.questions : [];
  const seen = new Set<string>();
  const questions: QuizQuestion[] = [];
  for (const v of list) {
    const q = parseQuestion(v);
    if (!q || seen.has(q.q.toLowerCase())) continue;
    seen.add(q.q.toLowerCase());
    questions.push(q);
    if (questions.length === QUIZ_MAX) break;
  }
  if (questions.length < QUIZ_MIN) return null;
  return { ok: true, title: str(j.title, 100) || 'Quiz', level: str(j.level, 80), questions };
}

// ---------- the fair answer key ----------

/** Small seeded PRNG so tests are deterministic; the app seeds it from crypto. */
export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** How many times each letter is the right answer. */
export function letterCounts(answers: number[]): [number, number, number, number] {
  const c: [number, number, number, number] = [0, 0, 0, 0];
  for (const x of answers) c[x]++;
  return c;
}

/** Longest stretch of the same letter in a row. */
export function longestRun(answers: number[]): number {
  let best = 0;
  let run = 0;
  for (let i = 0; i < answers.length; i++) {
    run = i > 0 && answers[i] === answers[i - 1] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/** A sequence a student could game: it repeats with a period of 1-4 (AAAA, ABAB, ABCABC, ABCDABCD) or walks
 *  straight up or down the letters (ABCD, DCBA) for 4+ in a row. */
export function predictable(answers: number[]): boolean {
  const n = answers.length;
  for (let p = 1; p <= 4; p++) {
    if (n < 2 * p) continue;
    let periodic = true;
    for (let i = p; i < n && periodic; i++) periodic = answers[i] === answers[i - p];
    if (periodic) return true;
  }
  for (let i = 3; i < n; i++) {
    const w = answers.slice(i - 3, i + 1);
    const up = w.every((x, k) => k === 0 || x === w[k - 1] + 1);
    const down = w.every((x, k) => k === 0 || x === w[k - 1] - 1);
    if (up || down) return true;
  }
  return false;
}

/** As-even-as-possible letter counts for n questions, with the leftover letters picked at random. */
export function evenCounts(n: number, rand: () => number): [number, number, number, number] {
  const base = Math.floor(n / 4);
  const c: [number, number, number, number] = [base, base, base, base];
  for (const i of shuffle([0, 1, 2, 3], rand).slice(0, n % 4)) c[i]++;
  return c;
}

/** The positions of the correct answers for an n-question quiz: even spread, no run of 3, no pattern. */
export function answerKey(n: number, rand: () => number): number[] {
  if (n <= 0) return [];
  const counts = evenCounts(n, rand);
  const bag: number[] = [];
  counts.forEach((c, letter) => {
    for (let k = 0; k < c; k++) bag.push(letter);
  });
  const good = (s: number[]) => longestRun(s) <= 2 && !predictable(s);
  for (let tries = 0; tries < 400; tries++) {
    const s = shuffle(bag, rand);
    if (good(s)) return s;
  }
  // Very short quizzes (n ≤ 3) may have no "unpredictable" order by the strict rules: settle for no repeats.
  for (let tries = 0; tries < 400; tries++) {
    const s = shuffle(bag, rand);
    if (longestRun(s) <= 1 || (n > 3 && longestRun(s) <= 2)) return s;
  }
  return shuffle(bag, rand);
}

/** Moves each question's correct answer to its slot in a fresh fair key and shuffles the wrong answers around it. */
export function balanceQuiz(questions: QuizQuestion[], rand: () => number): QuizQuestion[] {
  const key = answerKey(questions.length, rand);
  return questions.map((q, i) => {
    const right = q.choices[q.answer];
    const wrong = shuffle(q.choices.filter((_, k) => k !== q.answer), rand);
    const choices = [...wrong];
    choices.splice(key[i], 0, right);
    return { ...q, choices: choices as QuizQuestion['choices'], answer: key[i] };
  });
}

export function quizScore(quiz: Pick<Quiz, 'questions' | 'picks'>): { answered: number; right: number; total: number } {
  let answered = 0;
  let right = 0;
  quiz.questions.forEach((q, i) => {
    const p = quiz.picks[i];
    if (p === null || p === undefined) return;
    answered++;
    if (p === q.answer) right++;
  });
  return { answered, right, total: quiz.questions.length };
}

/** A short review note: what they missed, the right answer, and why. */
export function reviewNote(quiz: Quiz): string {
  const s = quizScore(quiz);
  const missed = quiz.questions.map((q, i) => ({ q, i, p: quiz.picks[i] })).filter((x) => x.p !== null && x.p !== undefined && x.p !== x.q.answer);
  const lines = [`**Score: ${s.right}/${s.total}**${quiz.level ? ` · ${quiz.level}` : ''}`, ''];
  if (!missed.length) lines.push(s.answered === s.total ? 'You got every question right.' : 'No misses so far.');
  else {
    lines.push('## Review these');
    for (const { q, i, p } of missed) {
      lines.push(`- **${i + 1}. ${q.q}**`, `  - You picked ${LETTERS[p!]}: ${q.choices[p!]}`, `  - Answer ${LETTERS[q.answer]}: ${q.choices[q.answer]}`);
      if (q.explain) lines.push(`  - Why: ${q.explain}`);
    }
  }
  return lines.join('\n');
}
