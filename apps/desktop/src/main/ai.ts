// Model calls for answers (ask / learn / briefing). Keys never leave the main process.
// Claude: the student's own Anthropic key (default and recommended: it's also what drives Auto mode's hands).
// Gemini: the student's own key, 18+ only (Google's terms). Classmate: our backend, no key needed.

import Anthropic from '@anthropic-ai/sdk';
import { redact } from '../../../mobile/src/lib/guardrails.ts';
import { POLICY } from '../shared/agentPolicy.ts';
import { desktopSystemBlocks, desktopSystemPrompt, type DesktopContext, type DesktopMode } from '../shared/prompts.ts';
import { createLimits, geminiLimitFrom, jobFor, modelChain, parseGeminiCatalog, SWITCH_REASON, usable, type CatalogModel, type GeminiJob } from '../shared/geminiModels.ts';
import { getSecret } from './secrets.ts';
import { getState } from './store.ts';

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

export async function* streamAnswer(opts: { mode: DesktopMode; history: Turn[]; context: DesktopContext; signal?: AbortSignal }): AsyncGenerator<string> {
  const history = opts.history.slice(-14).map((t) => ({ ...t, text: redact(t.text) }));
  const s = getState().settings;
  if (s.provider === 'claude') yield* streamClaude(opts.mode, history, opts.context, opts.signal);
  else if (s.provider === 'gemini') yield* streamGemini(opts.mode, history, opts.context, opts.signal);
  else yield* streamBackend(opts.mode, history, opts.context, opts.signal);
}

// Fast mode (speed: 'fast') runs on these models; anything else goes at standard speed.
const FAST_MODELS = new Set(['claude-opus-5-5']);
let fastRefused = false; // this key's organization can't use fast mode: stop asking for it until restart

function claudeRequest(mode: DesktopMode, ctx: DesktopContext, messages: Anthropic.Beta.BetaMessageParam[], fast: boolean, maxTokens: number) {
  const s = getState().settings;
  const { stable, dynamic } = desktopSystemBlocks(mode, ctx);
  return {
    model: mode === 'ask' ? s.quickModel : s.model,
    max_tokens: maxTokens,
    // The stable part is the same for every request in a mode, so the API caches it (the prompt is read faster);
    // the time, tasks and memories change and go after the cache breakpoint.
    system: [{ type: 'text' as const, text: stable, cache_control: { type: 'ephemeral' as const } }, ...(dynamic ? [{ type: 'text' as const, text: dynamic }] : [])],
    messages,
    output_config: { effort: POLICY[mode].effort },
    ...(fast ? { speed: 'fast' as const } : {}),
    // If a safety classifier declines a harmless school question, the API retries it on a fallback model.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default' as const,
  };
}

function wantsFast(mode: DesktopMode): boolean {
  const s = getState().settings;
  return s.fastReplies !== false && !fastRefused && (mode === 'ask' || mode === 'learn') && FAST_MODELS.has(mode === 'ask' ? s.quickModel : s.model);
}

async function* streamClaude(mode: DesktopMode, history: Turn[], ctx: DesktopContext, signal?: AbortSignal): AsyncGenerator<string> {
  const policy = POLICY[mode];
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((t) => ({
    role: t.role,
    content: [
      ...(t.imageBase64 ? [{ type: 'image' as const, source: { type: 'base64' as const, media_type: t.imageType ?? ('image/jpeg' as const), data: t.imageBase64 } }] : []),
      { type: 'text' as const, text: t.text || ' ' },
    ],
  }));
  let fast = wantsFast(mode);
  for (;;) {
    let sent = false;
    try {
      const stream = claude().beta.messages.stream(claudeRequest(mode, ctx, messages, fast, policy.maxTokens), { signal, maxRetries: fast ? 0 : 2 }); // fast: fall back now, not after retries
      for await (const ev of stream) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
          sent = true;
          yield ev.delta.text;
        }
      }
      const final = await stream.finalMessage();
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
  const key = `${mode}:${fast}:${mode === 'ask' ? s.quickModel : s.model}`;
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
  for (const model of chain) {
    const res = await fetch(`${GEMINI}/models/${model}:${path}`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
    }).catch((e) => {
      if ((e as Error)?.name === 'AbortError') throw e;
      throw new ClassmateError('Can’t reach Google. Are you online?');
    });
    if (res.ok && res.body) return { res, model };
    const text = await res.text().catch(() => '');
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

async function* streamGemini(mode: DesktopMode, history: Turn[], ctx: DesktopContext, signal?: AbortSignal): AsyncGenerator<string> {
  const job = jobFor(mode, history.some((t) => !!t.imageBase64));
  const { res } = await geminiFetch(
    job,
    'streamGenerateContent?alt=sse',
    {
      systemInstruction: { parts: [{ text: desktopSystemPrompt(mode, ctx) }] },
      contents: history.map((t) => ({
        role: t.role === 'assistant' ? 'model' : 'user',
        parts: [...(t.imageBase64 ? [{ inline_data: { mime_type: t.imageType ?? 'image/jpeg', data: t.imageBase64 } }] : []), { text: t.text || ' ' }],
      })),
      generationConfig: { maxOutputTokens: POLICY[mode].maxTokens, thinkingConfig: { thinkingLevel: POLICY[mode].effort === 'low' ? 'low' : 'high' } },
      safetySettings: GEMINI_SAFETY,
    },
    signal,
  );
  let blocked = false;
  for await (const json of sse(res.body!)) {
    const c = json?.candidates?.[0];
    if (json?.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(c?.finishReason ?? '')) blocked = true;
    for (const p of c?.content?.parts ?? []) if (typeof p.text === 'string' && !p.thought) yield p.text;
  }
  if (blocked) yield BLOCKED_REPLY;
}

async function* streamBackend(mode: DesktopMode, history: Turn[], ctx: DesktopContext, signal?: AbortSignal): AsyncGenerator<string> {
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
      tier: mode === 'ask' ? 'fast' : 'smart',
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
