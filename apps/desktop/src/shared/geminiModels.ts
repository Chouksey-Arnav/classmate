// Gemini: one key, every model. The student picks which model does which job (quick answers, explaining, looking at a
// photo or the screen, writing quizzes and notes, Auto mode), and when one hits Google's limit the request moves to
// the next model instead of failing, then goes back once the limit resets. Same idea as Jarvis's hybrid models
// (route.mjs: a job → the model set for it) and its limits (limits.mjs: note the limit, move on, come back later).
// PURE MODULE (unit-tested). No network: main/ai.ts and main/geminiAgent.ts do the calls.

import type { DesktopMode } from './prompts.ts';

export type GeminiJob = 'quick' | 'learn' | 'vision' | 'deep' | 'writing' | 'auto';

export const GEMINI_JOBS: { job: GeminiJob; label: string; desc: string }[] = [
  { job: 'quick', label: 'Quick questions', desc: 'Short spoken answers. Pick a fast, cheap model.' },
  { job: 'learn', label: 'Explaining', desc: 'Walking you through a problem step by step.' },
  { job: 'vision', label: 'Photos and your screen', desc: 'When it looks at your paper or your screen.' },
  { job: 'deep', label: 'Hard questions', desc: 'Step-by-step work, essays, proofs, long pasted text. Only these use it.' },
  { job: 'writing', label: 'Quizzes and notes', desc: 'Writing quizzes and notes after Auto mode.' },
  { job: 'auto', label: 'Auto mode', desc: 'Clicking and typing on your screen. Use your strongest model.' },
];

/** The light model is the normal one: it answers everyday questions, explanations and photos (fast, and the free
 *  allowance lasts longest). Flash only does what needs it: hard questions (graded in shared/effort.ts), quizzes and
 *  notes (a wrong fact there costs the student), and Auto mode (clicking needs the strongest model). */
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_DEFAULTS: Record<GeminiJob, string> = {
  quick: GEMINI_DEFAULT_MODEL,
  learn: GEMINI_DEFAULT_MODEL,
  vision: GEMINI_DEFAULT_MODEL,
  deep: 'gemini-3.8-flash',
  writing: 'gemini-3.8-flash',
  auto: 'gemini-3.8-flash',
};
/** What earlier versions saved as defaults for the jobs that now default to the light model (store.ts moves them once). */
export const OLD_DEFAULTS: Partial<Record<GeminiJob, string>> = { learn: 'gemini-3.8-flash', vision: 'gemini-3.8-flash' };
/** Where a request goes when the model picked for it is at its limit, in order. */
export const GEMINI_FALLBACKS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];

/** Which job a request is. A photo or screenshot is a vision job unless it's a hard one; a heavy grade
 *  (shared/effort.ts) goes to the hard-questions model. */
export function jobFor(mode: DesktopMode, hasImage = false, heavy = false): GeminiJob {
  if (mode === 'auto' || mode === 'act') return 'auto';
  if (mode === 'quiz' || mode === 'briefing') return 'writing';
  if (heavy) return 'deep';
  if (hasImage) return 'vision';
  return mode === 'learn' ? 'learn' : 'quick';
}

/** A model id that is safe to put in a request URL ("gemini-3.8-flash"). Anything else is refused. */
export const isModelId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9][a-z0-9.-]{1,79}$/.test(id);

/** Keep only valid picks for known jobs; a missing or bad one falls back to its default. */
export function cleanPicks(raw: unknown): Record<GeminiJob, string> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...GEMINI_DEFAULTS };
  for (const { job } of GEMINI_JOBS) if (isModelId(r[job])) out[job] = r[job] as string;
  return out;
}

export type CatalogModel = { id: string; name: string; description: string };

// Models in the list that can't answer a chat: speech, pictures, video, embeddings, the live socket.
const NOT_CHAT = /(?:tts|embedding|embed|imagen|image-generation|veo|live|native-audio|aqa|learnlm|computer-use)/i;

/** Google's /v1beta/models answer → the models that can write a reply, newest first. Junk in → []. */
export function parseGeminiCatalog(raw: unknown): CatalogModel[] {
  const list = (raw as { models?: unknown })?.models;
  if (!Array.isArray(list)) return [];
  const out: CatalogModel[] = [];
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    const id = String((m as { name?: unknown }).name ?? '').replace(/^models\//, '');
    const methods = (m as { supportedGenerationMethods?: unknown }).supportedGenerationMethods;
    if (!isModelId(id) || !id.startsWith('gemini') || NOT_CHAT.test(id)) continue;
    if (Array.isArray(methods) && !methods.includes('generateContent')) continue;
    out.push({ id, name: String((m as { displayName?: unknown }).displayName ?? id).slice(0, 80), description: String((m as { description?: unknown }).description ?? '').slice(0, 200) });
  }
  const ver = (id: string) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0);
  // Newest version first; within one, stable before preview/experimental, then by name.
  const rank = (id: string) => (/preview|exp/.test(id) ? 1 : 0);
  return out.sort((a, b) => ver(b.id) - ver(a.id) || rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
}

/** The models to try for a job, in order: the student's pick, then the fallbacks. Models Google says this key doesn't
 *  have (when the list is known) are left out, except the pick itself: the student chose it, so it's tried. */
export function modelChain(job: GeminiJob, picks: Partial<Record<GeminiJob, string>>, known: string[] | null = null): string[] {
  const pick = isModelId(picks[job]) ? picks[job]! : GEMINI_DEFAULTS[job];
  const rest = [GEMINI_DEFAULTS[job], ...GEMINI_FALLBACKS].filter((m) => !known || known.includes(m));
  return [...new Set([pick, ...rest])];
}

// ---------- limits ----------
export type LimitKind = 'limit' | 'busy' | 'missing';
const MIN = 60_000;
// busy is short on purpose: an overload usually clears in seconds, and a resting model is skipped by the next request.
const COOLDOWN: Record<LimitKind, number> = { limit: 5 * MIN, busy: 20_000, missing: 60 * MIN };

/** How long Google said to wait: RetryInfo's "retryDelay": "37s", or "Please retry in 37.5s". Null if it didn't say. */
export function retryDelayMs(body: string): number | null {
  const a = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body);
  if (a) return Math.round(Number(a[1]) * 1000);
  const b = /retry in (\d+(?:\.\d+)?)\s*(ms|s|m|h)\b/i.exec(body);
  if (!b) return null;
  const unit = { ms: 1, s: 1000, m: MIN, h: 60 * MIN }[b[2].toLowerCase() as 'ms' | 's' | 'm' | 'h'];
  return Math.round(Number(b[1]) * unit);
}

/** Does this failed response mean "use another model for now"? A bad key or a bad request is not: those say so. */
export function geminiLimitFrom(status: number, body: string, now = Date.now()): { kind: LimitKind; until: number } | null {
  let kind: LimitKind | null = null;
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(body)) kind = 'limit';
  else if (status === 503 || status === 500 || /overloaded|UNAVAILABLE/i.test(body)) kind = 'busy';
  else if (status === 404 || /is not found for API version|not supported for generateContent|NOT_FOUND/i.test(body)) kind = 'missing';
  if (!kind) return null;
  const wait = retryDelayMs(body) ?? COOLDOWN[kind];
  return { kind, until: now + Math.min(24 * 60 * MIN, Math.max(15_000, wait)) };
}

/** Which models are resting until when. Lives as long as the app runs. */
export function createLimits(now: () => number = Date.now) {
  const until = new Map<string, { at: number; kind: LimitKind }>();
  const live = () => {
    for (const [k, v] of until) if (v.at <= now()) until.delete(k);
  };
  return {
    mark: (model: string, at: number, kind: LimitKind) => {
      if (at > (until.get(model)?.at ?? 0)) until.set(model, { at, kind });
    },
    isLimited: (model: string) => (live(), until.has(model)),
    list: () => (live(), [...until].map(([model, v]) => ({ model, until: v.at, kind: v.kind }))),
    clear: () => until.clear(),
  };
}
export type Limits = ReturnType<typeof createLimits>;

/** The chain minus the models that are resting. If every one is, the whole chain (one of them may be back). */
export const usable = (chain: string[], limits: Limits): string[] => {
  const free = chain.filter((m) => !limits.isLimited(m));
  return free.length ? free : chain;
};

/** For the student: "Gemini 3.8 Flash hit its limit, so this used gemini-3.5-flash-lite." */
export const SWITCH_REASON: Record<LimitKind, string> = { limit: 'reached its usage limit', busy: 'is overloaded', missing: 'isn’t available on your key' };

// ---------- riding out a busy Google ----------
// A 503 ("overloaded") or a per-minute 429 passes in seconds. Auto mode used to try each model once and fail the whole
// job; now a long job waits it out (backoff below) and only a daily quota, which no wait fixes today, ends it.

/** A quota that resets tomorrow, not in a minute: Google names the per-day limit in the error. */
export const isDailyQuota = (body: string) => /PerDay|per[ _-]?day|daily/i.test(body) && /quota|RESOURCE_EXHAUSTED/i.test(body);

/** How long to wait before trying the chain again: what Google asked for, else 2 s doubling to 30 s, plus jitter so a
 *  crowd of clients doesn't come back in the same second. `rand` is injectable for tests. */
export function backoffMs(attempt: number, hint: number | null, rand: () => number = Math.random): number {
  const base = hint ?? Math.min(30_000, 2000 * 2 ** Math.max(0, attempt));
  return Math.round(Math.min(60_000, base) * (1 + 0.25 * rand()));
}

/** More models to fall back to when the usual ones are all resting: other Flash and Flash-Lite models this key has,
 *  newest first (Pro's free allowance is tiny, so it isn't a fallback). `known` is the live list, newest first. */
export function extraFallbacks(chain: string[], known: string[] | null, max = 3): string[] {
  if (!known) return [];
  return known.filter((m) => /flash/i.test(m) && !/(?:tts|image|live|audio|thinking-exp)/i.test(m) && !chain.includes(m)).slice(0, max);
}

/** The student-facing wait line: "Google is busy. Trying again in 8 s." */
export const waitLine = (ms: number) => `Google is busy right now. Trying again in ${Math.max(1, Math.round(ms / 1000))} s.`;
