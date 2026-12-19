// Model calls for answers (ask / learn / briefing). Keys never leave the main process.
// Claude: the student's own Anthropic key (default and recommended: it's also what drives Auto mode's hands).
// Gemini: the student's own key, 18+ only (Google's terms). Classmate: our backend, no key needed.

import Anthropic from '@anthropic-ai/sdk';
import { redact } from '../../../mobile/src/lib/guardrails.ts';
import { POLICY } from '../shared/agentPolicy.ts';
import { desktopSystemBlocks, desktopSystemPrompt, type DesktopContext, type DesktopMode } from '../shared/prompts.ts';
import { backoffMs, createLimits, extraFallbacks, geminiLimitFrom, isDailyQuota, jobFor, modelChain, parseGeminiCatalog, retryDelayMs, SWITCH_REASON, usable, waitLine, type CatalogModel, type GeminiJob } from '../shared/geminiModels.ts';
import { addUsage, budgetFor, gradeRequest, wantsDrawing, type Budget } from '../shared/effort.ts';
import { getSecret } from './secrets.ts';
import { getState, update } from './store.ts';
import { askAiConsent, currentBackend, hasAiConsent } from './aiConsent.ts';
import { declinedText } from '../shared/aiConsent.ts';
import type { Provider } from '../shared/types.ts';

export type Turn = { role: 'user' | 'assistant'; text: string; imageBase64?: string; imageType?: 'image/jpeg' | 'image/png' };
export class ClassmateError extends Error {}

/** Mac App Store copy: nothing about the student goes to an AI service before they allow it (shared/aiConsent.ts). */
async function consented(to: Provider): Promise<void> {
  if (!(await askAiConsent(to))) throw new ClassmateError(declinedText(to, to === 'classmate' ? (currentBackend() ?? undefined) : undefined));
}

export const BLOCKED_REPLY =
  'That’s something I can’t help with here. If you’re going through something hard, you don’t have to handle it alone: talk to a trusted adult, or call or text 988 (US).';

let claudeClient: { key: string; client: Anthropic } | null = null;
export function claude(): Anthropic {
  const key = getSecret('anthropic');
  if (!key) throw new ClassmateError('Add your Anthropic API key in Settings → AI to use Claude.');
  if (claudeClient?.key !== key) claudeClient = { key, client: new Anthropic({ apiKey: key, maxRetries: 2 }) };
  return claudeClient.client;
}

/** How long to wait for the first words, and between words, before saying so instead of hanging forever. */
const FIRST_WORDS_MS: Record<Budget['grade'], number> = { light: 20_000, standard: 35_000, heavy: 90_000 };
const BETWEEN_WORDS_MS = 30_000;

export async function* streamAnswer(opts: { mode: DesktopMode; history: Turn[]; context: DesktopContext; signal?: AbortSignal }): AsyncGenerator<string> {
  const history = opts.history.slice(-14).map((t) => ({ ...t, text: redact(t.text) }));
  const s = getState().settings;
  const last = [...history].reverse().find((t) => t.role === 'user');
  // Grade the request once (shared/effort.ts): light ones get the fast model, a slim prompt and no deep thinking.
  const budget = budgetFor(gradeRequest(last?.text ?? '', { mode: opts.mode, hasImage: history.some((t) => !!t.imageBase64) }), opts.mode, { draw: wantsDrawing(last?.text ?? '') });
  const context = { ...opts.context, slim: budget.slimPrompt };

  // A watchdog: no words for too long means the request is stuck (a dropped connection, a model that never answers).
  // Abort it and tell the student, so the pill never sits there silently.
  const ac = new AbortController();
  const onOuter = () => ac.abort();
  opts.signal?.addEventListener('abort', onOuter);
  let timedOut = false;
  await consented(s.provider === 'claude' ? 'claude' : s.provider === 'gemini' ? 'gemini' : 'classmate');
  let timer = setTimeout(() => ((timedOut = true), ac.abort()), FIRST_WORDS_MS[budget.grade]);
  const gen =
    s.provider === 'claude' ? streamClaude(opts.mode, history, context, budget, ac.signal)
    : s.provider === 'gemini' ? streamGemini(opts.mode, history, context, budget, ac.signal)
    : streamBackend(opts.mode, history, context, budget, ac.signal);
  let said = false;
  try {
    for await (const d of gen) {
      clearTimeout(timer);
      timer = setTimeout(() => ((timedOut = true), ac.abort()), BETWEEN_WORDS_MS);
      if (d) said = true;
      yield d;
    }
  } catch (e) {
    if (timedOut && !opts.signal?.aborted) throw new ClassmateError(said ? 'The answer stopped coming in. Ask again and I’ll pick it back up.' : 'That took too long to answer. Try again; if it keeps happening, check your connection.');
    throw e;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onOuter);
  }
  // Every model call that ends with nothing to show is a failure the student must see, never a blank pill.
  if (!said && !opts.signal?.aborted) throw new ClassmateError('I didn’t get an answer back that time. Ask again, or try rewording it.');
}

/** Today's spend, for Settings → AI ("12 answers today, 9 on the fast model"). */
function recordUsage(budget: Budget, model: string, tokens: number) {
  update((st) => void (st.usage = addUsage(st.usage, { grade: budget.grade, model, tokens })));
}

// Fast mode (speed: 'fast') runs on these models; anything else goes at standard speed.
const FAST_MODELS = new Set(['claude-opus-5-5']);
let fastRefused = false; // this key's organization can't use fast mode: stop asking for it until restart

/** Light and standard quick questions go to the quick model; hard ones and Learn to the main model. */
function claudeModel(mode: DesktopMode, budget?: Budget): string {
  const s = getState().settings;
  if (budget?.grade === 'light') return s.quickModel;
  if (budget?.grade === 'heavy') return s.model;
  return mode === 'ask' ? s.quickModel : s.model;
}

function claudeRequest(mode: DesktopMode, ctx: DesktopContext, messages: Anthropic.Beta.BetaMessageParam[], fast: boolean, maxTokens: number, budget?: Budget) {
  const { stable, dynamic } = desktopSystemBlocks(mode, ctx);
  return {
    model: claudeModel(mode, budget),
    max_tokens: maxTokens,
    // The stable part is the same for every request in a mode, so the API caches it (the prompt is read faster);
    // the time, tasks and memories change and go after the cache breakpoint.
    system: [{ type: 'text' as const, text: stable, cache_control: { type: 'ephemeral' as const } }, ...(dynamic ? [{ type: 'text' as const, text: dynamic }] : [])],
    messages,
    output_config: { effort: budget && (mode === 'ask' || mode === 'learn') ? budget.effort : POLICY[mode].effort },
    ...(fast ? { speed: 'fast' as const } : {}),
    // If a safety classifier declines a harmless school question, the API retries it on a fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default' as const,
  };
}

function wantsFast(mode: DesktopMode, budget?: Budget): boolean {
  const s = getState().settings;
  return s.fastReplies !== false && !fastRefused && (mode === 'ask' || mode === 'learn') && FAST_MODELS.has(claudeModel(mode, budget));
}

async function* streamClaude(mode: DesktopMode, history: Turn[], ctx: DesktopContext, budget: Budget, signal?: AbortSignal): AsyncGenerator<string> {
  const policy = POLICY[mode];
  const maxTokens = mode === 'ask' || mode === 'learn' ? budget.maxTokens : policy.maxTokens;
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((t) => ({
    role: t.role,
    content: [
      ...(t.imageBase64 ? [{ type: 'image' as const, source: { type: 'base64' as const, media_type: t.imageType ?? ('image/jpeg' as const), data: t.imageBase64 } }] : []),
      { type: 'text' as const, text: t.text || ' ' },
    ],
  }));
  let fast = wantsFast(mode, budget);
  for (;;) {
    let sent = false;
    try {
      const req = claudeRequest(mode, ctx, messages, fast, maxTokens, budget);
      const stream = claude().beta.messages.stream(req, { signal, maxRetries: fast ? 0 : 2 }); // fast: fall back now, not after retries
      for await (const ev of stream) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
          sent = true;
          yield ev.delta.text;
        }
      }
      const final = await stream.finalMessage();
      recordUsage(budget, req.model, (final.usage?.input_tokens ?? 0) + (final.usage?.output_tokens ?? 0));
      if (final.stop_reason === 'refusal') yield sent ? `\n\n${BLOCKED_REPLY}` : BLOCKED_REPLY;
      return;
    } catch (e) {
      // Fast mode busy (its own rate limit) or not on this account: answer at standard speed instead of failing.
      // Only before anything was shown, so the student never sees a reply start twice.
      if (fast && !sent && !signal?.aborted && (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.BadRequestError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.InternalServerError)) {
        if (!(e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError)) fastRefused = true;
        fast = false;
        continue;
      }
      throw explainClaude(e);
    }
  }
}

/** Get Claude ready before the question arrives: opens the connection and writes the mode's prompt to the cache, so
 *  the real request starts answering sooner. Called when the student starts talking or opens the camera. Throttled:
 *  the cache lives 5 minutes. A failure here is silent; the real request reports its own errors. */
const warmed = new Map<string, number>();
export function warmClaude(mode: 'ask' | 'learn', ctx: DesktopContext): void {
  const s = getState().settings;
  if (s.provider !== 'claude' || !getSecret('anthropic') || !hasAiConsent('claude')) return; // warming sends the prompt, memories included
  const fast = wantsFast(mode);
  const key = `${mode}:${fast}:${claudeModel(mode)}`;
  if (Date.now() - (warmed.get(key) ?? 0) < 4 * 60_000) return;
  warmed.set(key, Date.now());
  void claude()
    .beta.messages.create({ ...claudeRequest(mode, ctx, [{ role: 'user', content: [{ type: 'text', text: '.' }] }], fast, 0), stream: false })
    .catch(() => warmed.delete(key));
}

export function explainClaude(e: unknown): Error {
  if (e instanceof ClassmateError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new ClassmateError('Your Anthropic key was rejected. Re-check it in Settings → AI.');
  if (e instanceof Anthropic.PermissionDeniedError) return new ClassmateError('That Anthropic key can’t use this model. Check your Console plan, or pick another model in Settings.');
  if (e instanceof Anthropic.RateLimitError) return new ClassmateError('Too many requests right now. Give it a few seconds.');
  if (e instanceof Anthropic.BadRequestError) return new ClassmateError(`Claude couldn’t take that request: ${e.message.slice(0, 160)}`);
  if (e instanceof Anthropic.APIConnectionError) return new ClassmateError('Can’t reach Claude. Are you online?');
  if (e instanceof Anthropic.APIError) return new ClassmateError(`Claude hit a snag (${e.status ?? 'network'}). Try again in a moment.`);
  if (e instanceof Error && e.name === 'AbortError') return e;
  return new ClassmateError('Something went wrong. Try again.');
}

export const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_SAFETY = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
];

/** Which models answer for Gemini right now, and which are resting after a limit (shared/geminiModels.ts). */
export const geminiLimits = createLimits();
let catalog: { key: string; models: CatalogModel[]; at: number } | null = null;
let catalogRead: Promise<CatalogModel[]> | null = null;

/** The models this Gemini key can use (Google's own list), cached 6 hours. [] when it can't be read. */
export async function geminiCatalog(force = false): Promise<CatalogModel[]> {
  const key = getSecret('gemini');
  if (!key) return [];
  if (!force && catalog?.key === key && Date.now() - catalog.at < 6 * 3600_000) return catalog.models;
  catalogRead ??= (async () => {
    try {
      const res = await fetch(`${GEMINI}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return catalog?.key === key ? catalog.models : [];
      const models = parseGeminiCatalog(await res.json());
      if (models.length) catalog = { key, models, at: Date.now() };
      return models;
    } catch {
      return catalog?.key === key ? catalog.models : [];
    } finally {
      catalogRead = null;
    }
  })();
  return catalogRead;
}
/** Known model ids, without waiting for the network (null = not read yet; a read starts in the background). */
function knownModels(): string[] | null {
  if (catalog?.key === getSecret('gemini')) return catalog.models.map((m) => m.id);
  void geminiCatalog().catch(() => {});
  return null;
}
/** The models to try for this job, most wanted first, skipping the ones resting after a limit. */
export function geminiChain(job: GeminiJob): string[] {
  const known = knownModels();
  const chain = modelChain(job, getState().settings.geminiModels ?? {}, known);
  // When every usual model is resting, other Flash models on this key take the request instead of failing it.
  return usable([...chain, ...extraFallbacks(chain, known)], geminiLimits);
}

/** Check a Gemini key by listing its models (costs nothing). */
export async function validateGeminiKey(key: string): Promise<{ ok: boolean; reason?: string }> {
  try {
    const res = await fetch(`${GEMINI}/models?pageSize=1`, { headers: { 'x-goog-api-key': key.trim() }, signal: AbortSignal.timeout(8000) });
    // A bad key is a 400 (API_KEY_INVALID), not a 401.
    if (res.status === 400 || res.status === 401 || res.status === 403) return { ok: false, reason: 'Google rejected that key. Copy it again from aistudio.google.com/apikey.' };
    if (!res.ok) return { ok: false, reason: `Google didn’t answer (${res.status}). Try again in a moment.` };
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Can’t reach Google to check the key. Are you online?' };
  }
}

/** How long a request may wait out a busy Google before it gives up. Auto mode is a long job the student walked
 *  away from: waiting a few minutes beats failing. A spoken answer can't wait long. */
export type Patience = { maxWaitMs: number; onWait?: (ms: number, line: string) => void };
const PATIENCE: Record<GeminiJob, number> = { quick: 6_000, learn: 8_000, vision: 8_000, deep: 15_000, writing: 60_000, auto: 4 * 60_000 };

/** Sleep that ends early (and throws AbortError) when the request is cancelled. */
function nap(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('Stopped.'), { name: 'AbortError' }));
    const t = setTimeout(() => (signal?.removeEventListener('abort', stop), resolve()), ms);
    const stop = () => (clearTimeout(t), reject(Object.assign(new Error('Stopped.'), { name: 'AbortError' })));
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/**
 * One Gemini request with the job's model, moving down the chain when a model is at its limit, overloaded or not on
 * this key. Only moves before anything was shown, so a reply never starts twice. Returns the response to read.
 * When the whole chain is busy, it waits (Google's retryDelay, else backoff with jitter) and tries again, up to the
 * job's patience. Only a per-day quota on every model, which no wait fixes today, ends it straight away.
 */
export async function geminiFetch(job: GeminiJob, path: 'streamGenerateContent?alt=sse' | 'generateContent', body: unknown, signal?: AbortSignal, prefer?: string, patience?: Partial<Patience>): Promise<{ res: Response; model: string }> {
  const key = getSecret('gemini');
  if (!key || !getState().settings.gemini18) throw new ClassmateError('Add your Gemini key in Settings → AI (18+ only, per Google’s terms).');
  await consented('gemini');
  const maxWait = patience?.maxWaitMs ?? PATIENCE[job];
  const started = Date.now();
  const post = (model: string, b: unknown) =>
    fetch(`${GEMINI}/models/${model}:${path}`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(b),
    }).catch((e) => {
      if ((e as Error)?.name === 'AbortError') throw e;
      return null; // offline or a dropped connection: treated like a busy model, so a blip is waited out too
    });
  for (let attempt = 0; ; attempt++) {
    // An Auto run keeps the model it started on while that model works (its thought signatures are its own).
    const chain = prefer && !geminiLimits.isLimited(prefer) ? [...new Set([prefer, ...geminiChain(job)])] : geminiChain(job);
    let last = '';
    let hint: number | null = null;
    let daily = 0;
    let offline = 0;
    for (const model of chain) {
      let req = body;
      let res = await post(model, req);
      if (!res) {
        offline++;
        last = `can’t reach Google`;
        continue;
      }
      if (res.ok && res.body) return { res, model };
      let text = await res.text().catch(() => '');
      // Not every model takes every option (a thinking level, or a lower picture resolution). Ask again without it.
      for (const strip of [withoutThinking, withoutMediaResolution]) {
        if (res.status !== 400 || strip(req) === req || !/thinking|media.?resolution/i.test(text)) continue;
        req = strip(req);
        const again = await post(model, req);
        if (!again) break;
        res = again;
        if (res.ok && res.body) return { res, model };
        text = await res.text().catch(() => '');
      }
      const limit = geminiLimitFrom(res.status, text);
      if (!limit) {
        if (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(text)) throw new ClassmateError('Your Gemini key was rejected. Re-check it in Settings → AI.');
        if (res.status === 403) throw new ClassmateError('Your Gemini key can’t use this model. Pick another one in Settings → AI.');
        throw new ClassmateError(`Gemini couldn’t take that request (${res.status}). ${(/"message"\s*:\s*"([^"]{1,160})/.exec(text)?.[1] ?? '').trim()}`.trim());
      }
      if (limit.kind === 'limit' && isDailyQuota(text)) daily++;
      geminiLimits.mark(model, limit.until, limit.kind);
      const asked = retryDelayMs(text);
      if (asked !== null) hint = hint === null ? asked : Math.min(hint, asked);
      last = `${model} ${SWITCH_REASON[limit.kind]}`;
    }
    if (offline === chain.length) throw new ClassmateError('Can’t reach Google. Are you online?');
    if (daily && daily + offline === chain.length) {
      throw new ClassmateError('Your Gemini key used up today’s free allowance on every model. It resets tomorrow, or turn on billing for the key in Google AI Studio to keep going now.');
    }
    const wait = backoffMs(attempt, hint);
    if (Date.now() - started + wait > maxWait) {
      throw new ClassmateError(`Google’s Gemini models stayed busy for ${Math.round((Date.now() - started) / 1000)} s (${last}). Try again in a minute.`);
    }
    patience?.onWait?.(wait, waitLine(wait));
    await nap(wait, signal);
  }
}

/** The same request without a picture resolution (for a model that doesn't take the option). */
function withoutMediaResolution(body: unknown): unknown {
  const b = body as { generationConfig?: { mediaResolution?: unknown } };
  if (!b?.generationConfig?.mediaResolution) return body;
  const { mediaResolution: _drop, ...gen } = b.generationConfig;
  return { ...b, generationConfig: gen };
}

/** The same request with no thinkingConfig (for a model that refuses the level asked for). */
function withoutThinking(body: unknown): unknown {
  const b = body as { generationConfig?: { thinkingConfig?: unknown } };
  if (!b?.generationConfig?.thinkingConfig) return body;
  const { thinkingConfig: _drop, ...gen } = b.generationConfig;
  return { ...b, generationConfig: gen };
}

async function* streamGemini(mode: DesktopMode, history: Turn[], ctx: DesktopContext, budget: Budget, signal?: AbortSignal): AsyncGenerator<string> {
  const job = jobFor(mode, history.some((t) => !!t.imageBase64), budget.grade === 'heavy');
  const quick = mode === 'ask' || mode === 'learn';
  const body = (thinking: Budget['thinking'] | null, maxTokens: number) => ({
    systemInstruction: { parts: [{ text: desktopSystemPrompt(mode, ctx) }] },
    contents: history.map((t) => ({
      role: t.role === 'assistant' ? 'model' : 'user',
      parts: [...(t.imageBase64 ? [{ inline_data: { mime_type: t.imageType ?? 'image/jpeg', data: t.imageBase64 } }] : []), { text: t.text || ' ' }],
    })),
    generationConfig: { maxOutputTokens: maxTokens, ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) },
    safetySettings: GEMINI_SAFETY,
  });
  const thinking = quick ? budget.thinking : POLICY[mode].effort === 'low' ? 'low' : 'high';
  const maxTokens = quick ? budget.maxTokens : POLICY[mode].maxTokens;
  // Two tries at most. The second one runs only when the first gave back nothing at all (Gemini spent the whole
  // budget thinking, or the stream ended early): less thinking, more room, so the student always gets words.
  for (let attempt = 0; attempt < 2; attempt++) {
    const { res, model } = await geminiFetch(job, 'streamGenerateContent?alt=sse', attempt ? body('low', Math.max(maxTokens, 8000)) : body(thinking, maxTokens), signal);
    let blocked = false;
    let said = false;
    let tokens = 0;
    for await (const json of sse(res.body!)) {
      if (json?.error) throw new ClassmateError(`Gemini stopped partway (${json.error.status ?? json.error.code ?? 'error'}). Try again.`);
      const c = json?.candidates?.[0];
      if (json?.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(c?.finishReason ?? '')) blocked = true;
      if (typeof json?.usageMetadata?.totalTokenCount === 'number') tokens = json.usageMetadata.totalTokenCount;
      for (const p of c?.content?.parts ?? []) {
        if (typeof p.text === 'string' && !p.thought && p.text) {
          said = true;
          yield p.text;
        }
      }
    }
    recordUsage(budget, model, tokens);
    if (blocked) {
      yield BLOCKED_REPLY;
      return;
    }
    if (said || signal?.aborted) return;
  }
}

async function* streamBackend(mode: DesktopMode, history: Turn[], ctx: DesktopContext, budget: Budget, signal?: AbortSignal): AsyncGenerator<string> {
  // The backend speaks the phone app's protocol: ask / learn / auto, plus quiz (the desktop quiz writer), Gemini-style
  // roles. A server from before quiz mode treats "quiz" as "ask"; the quiz rules ride in the user turn for that case.
  const backendMode = mode === 'learn' ? 'learn' : mode === 'ask' ? 'ask' : mode === 'quiz' ? 'quiz' : 'auto';
  const base = getState().settings.backendUrl.trim().replace(/\/$/, '');
  if (!/^https:\/\//.test(base)) throw new ClassmateError('The Classmate server isn’t set up in this build. Use your own Claude or Gemini key in Settings → AI, or enter an https:// server address there.');
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      mode: backendMode,
      // Only light questions go to the server's fast tier: its 1,024-token cap (thinking included) cuts a picture off
      // halfway, and a cut-off picture is what showed up as a block of code.
      tier: budget.grade === 'light' ? 'fast' : 'smart',
      // The desktop draws on its board (flowcharts, graphs, figures, labelled drawings): the server adds those rules.
      client: 'desktop',
      name: ctx.name,
      now: ctx.now,
      memories: ctx.memories,
      agenda: ctx.agenda,
      history: history.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', text: t.text, imageBase64: t.imageBase64 })),
    }),
  }).catch(() => {
    throw new ClassmateError('Can’t reach Classmate right now. Check your connection.');
  });
  if (!res.ok || !res.body) throw new ClassmateError(res.status === 429 ? 'Slow down a little, then try again.' : `Classmate hit a snag (${res.status}).`);
  for await (const json of sse(res.body)) {
    if (typeof json?.error === 'string') throw new ClassmateError(json.error);
    if (typeof json?.text === 'string') yield json.text;
  }
}

async function* sse(body: ReadableStream<Uint8Array>): AsyncGenerator<any> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        yield JSON.parse(data);
      } catch {
        /* partial frame */
      }
    }
  }
}

/** One non-streaming call that returns the full text (briefings). */
export async function complete(mode: DesktopMode, history: Turn[], context: DesktopContext): Promise<string> {
  let out = '';
  for await (const d of streamAnswer({ mode, history, context })) out += d;
  return out.trim();
}

/** Check a key without spending tokens: list models. */
export async function validateAnthropicKey(key: string): Promise<{ ok: boolean; reason?: string }> {
  if (!/^sk-ant-/.test(key.trim())) return { ok: false, reason: 'Anthropic keys start with “sk-ant-”.' };
  try {
    await new Anthropic({ apiKey: key.trim(), maxRetries: 0 }).models.list({ limit: 1 });
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: explainClaude(e).message };
  }
}
