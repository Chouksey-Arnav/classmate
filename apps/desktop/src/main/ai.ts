// Model calls for answers (ask / learn / briefing). Keys never leave the main process.
// Claude: the student's own Anthropic key (default and recommended: it's also what drives Auto mode's hands).
// Gemini: the student's own key, 18+ only (Google's terms). Classmate: our backend, no key needed.

import Anthropic from '@anthropic-ai/sdk';
import { redact } from '../../../mobile/src/lib/guardrails.ts';
import { POLICY } from '../shared/agentPolicy.ts';
import { desktopSystemBlocks, desktopSystemPrompt, type DesktopContext, type DesktopMode } from '../shared/prompts.ts';
import { createLimits, geminiLimitFrom, jobFor, modelChain, parseGeminiCatalog, SWITCH_REASON, usable, type CatalogModel, type GeminiJob } from '../shared/geminiModels.ts';
import { addUsage, budgetFor, gradeRequest, type Budget } from '../shared/effort.ts';
import { getSecret } from './secrets.ts';
import { getState, update } from './store.ts';

export type Turn = { role: 'user' | 'assistant'; text: string; imageBase64?: string; imageType?: 'image/jpeg' | 'image/png' };
export class ClassmateError extends Error {}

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
  const budget = budgetFor(gradeRequest(last?.text ?? '', { mode: opts.mode, hasImage: history.some((t) => !!t.imageBase64) }), opts.mode);
  const context = { ...opts.context, slim: budget.slimPrompt };

  // A watchdog: no words for too long means the request is stuck (a dropped connection, a model that never answers).
  // Abort it and tell the student, so the pill never sits there silently.
  const ac = new AbortController();
  const onOuter = () => ac.abort();
  opts.signal?.addEventListener('abort', onOuter);
  let timedOut = false;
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
  if (s.provider !== 'claude' || !getSecret('anthropic')) return;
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
  return usable(modelChain(job, getState().settings.geminiModels ?? {}, knownModels()), geminiLimits);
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

/**
 * One Gemini request with the job's model, moving down the chain when a model is at its limit, overloaded or not on
 * this key. Only moves before anything was shown, so a reply never starts twice. Returns the response to read.
 */
export async function geminiFetch(job: GeminiJob, path: 'streamGenerateContent?alt=sse' | 'generateContent', body: unknown, signal?: AbortSignal, prefer?: string): Promise<{ res: Response; model: string }> {
  const key = getSecret('gemini');
  if (!key || !getState().settings.gemini18) throw new ClassmateError('Add your Gemini key in Settings → AI (18+ only, per Google’s terms).');
  // An Auto run keeps the model it started on while that model works (its thought signatures are its own).
  const chain = prefer && !geminiLimits.isLimited(prefer) ? [...new Set([prefer, ...geminiChain(job)])] : geminiChain(job);
  let last = '';
  const post = (model: string, b: unknown) =>
    fetch(`${GEMINI}/models/${model}:${path}`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(b),
    }).catch((e) => {
      if ((e as Error)?.name === 'AbortError') throw e;
      throw new ClassmateError('Can’t reach Google. Are you online?');
    });
  for (const model of chain) {
    let res = await post(model, body);
    if (res.ok && res.body) return { res, model };
    let text = await res.text().catch(() => '');
    // Not every model takes every thinking level ("minimal" is newer than some models). Ask again without it.
    if (res.status === 400 && /thinking/i.test(text) && withoutThinking(body) !== body) {
      res = await post(model, withoutThinking(body));
      if (res.ok && res.body) return { res, model };
      text = await res.text().catch(() => '');
    }
    const limit = geminiLimitFrom(res.status, text);
    if (!limit) {
      if (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(text)) throw new ClassmateError('Your Gemini key was rejected. Re-check it in Settings → AI.');
      if (res.status === 403) throw new ClassmateError('Your Gemini key can’t use this model. Pick another one in Settings → AI.');
      throw new ClassmateError(`Gemini couldn’t take that request (${res.status}). ${(/"message"\s*:\s*"([^"]{1,160})/.exec(text)?.[1] ?? '').trim()}`.trim());
    }
    geminiLimits.mark(model, limit.until, limit.kind);
    last = `${model} ${SWITCH_REASON[limit.kind]}`;
  }
  throw new ClassmateError(`Every Gemini model you can use is busy or at its limit right now (${last}). Wait a minute, or pick other models in Settings → AI.`);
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
  // Classmate's own answers need the account (the server counts each one against a daily cap).
  const token = getSecret('account:token');
  if (!token) throw new ClassmateError('Sign in to your Classmate account in Settings → Account to get answers, or use your own Claude or Gemini key in Settings → AI.');
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({
      mode: backendMode,
      tier: budget.grade === 'heavy' || (mode !== 'ask' && budget.grade !== 'light') ? 'smart' : 'fast',
      name: ctx.name,
      now: ctx.now,
      memories: ctx.memories,
      agenda: ctx.agenda,
      history: history.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', text: t.text, imageBase64: t.imageBase64 })),
    }),
  }).catch(() => {
    throw new ClassmateError('Can’t reach Classmate right now. Check your connection.');
  });
  if (!res.ok || !res.body) {
    // The server says why in {error, code}: signed_out, daily_limit, account_offline, slow_down.
    const why = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
    if (res.status === 401) throw new ClassmateError('Your Classmate sign-in ended. Sign in again in Settings → Account.');
    if (typeof why?.error === 'string' && typeof why.code === 'string') throw new ClassmateError(why.error);
    throw new ClassmateError(res.status === 429 ? 'Slow down a little, then try again.' : `Classmate hit a snag (${res.status}).`);
  }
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
