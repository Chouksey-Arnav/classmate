// Model calls for answers (ask / learn / briefing). Keys never leave the main process.
// Claude: the student's own Anthropic key (default and recommended: it's also what drives Auto mode's hands).
// Gemini: the student's own key, 18+ only (Google's terms). Classmate: our backend, no key needed.

import Anthropic from '@anthropic-ai/sdk';
import { redact } from '../../../mobile/src/lib/guardrails.ts';
import { POLICY } from '../shared/agentPolicy.ts';
import { desktopSystemPrompt, type DesktopContext, type DesktopMode } from '../shared/prompts.ts';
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

async function* streamClaude(mode: DesktopMode, history: Turn[], ctx: DesktopContext, signal?: AbortSignal): AsyncGenerator<string> {
  const s = getState().settings;
  const policy = POLICY[mode];
  const model = mode === 'ask' ? s.quickModel : s.model;
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((t) => ({
    role: t.role,
    content: [
      ...(t.imageBase64 ? [{ type: 'image' as const, source: { type: 'base64' as const, media_type: t.imageType ?? ('image/jpeg' as const), data: t.imageBase64 } }] : []),
      { type: 'text' as const, text: t.text || ' ' },
    ],
  }));
  try {
    const stream = claude().beta.messages.stream(
      {
        model,
        max_tokens: policy.maxTokens,
        system: [{ type: 'text', text: desktopSystemPrompt(mode, ctx), cache_control: { type: 'ephemeral' } }],
        messages,
        output_config: { effort: policy.effort },
        // If a safety classifier declines a harmless school question, the API retries it on a fallback model.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      },
      { signal },
    );
    let sent = false;
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
        sent = true;
        yield ev.delta.text;
      }
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') yield sent ? `\n\n${BLOCKED_REPLY}` : BLOCKED_REPLY;
  } catch (e) {
    throw explainClaude(e);
  }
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

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_SAFETY = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
];

async function* streamGemini(mode: DesktopMode, history: Turn[], ctx: DesktopContext, signal?: AbortSignal): AsyncGenerator<string> {
  const key = getSecret('gemini');
  if (!key || !getState().settings.gemini18) throw new ClassmateError('Add your Gemini key in Settings → AI (18+ only, per Google’s terms).');
  const model = mode === 'ask' ? 'gemini-3.5-flash-lite' : 'gemini-3.8-flash';
  const res = await fetch(`${GEMINI}/models/${model}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: desktopSystemPrompt(mode, ctx) }] },
      contents: history.map((t) => ({
        role: t.role === 'assistant' ? 'model' : 'user',
        parts: [...(t.imageBase64 ? [{ inline_data: { mime_type: t.imageType ?? 'image/jpeg', data: t.imageBase64 } }] : []), { text: t.text || ' ' }],
      })),
      generationConfig: { maxOutputTokens: POLICY[mode].maxTokens, thinkingConfig: { thinkingLevel: POLICY[mode].effort === 'low' ? 'low' : 'high' } },
      safetySettings: GEMINI_SAFETY,
    }),
  }).catch(() => {
    throw new ClassmateError('Can’t reach Google. Are you online?');
  });
  if (!res.ok || !res.body) throw new ClassmateError(res.status === 400 || res.status === 403 ? 'Your Gemini key was rejected. Re-check it in Settings.' : `Gemini hit a snag (${res.status}).`);
  let blocked = false;
  for await (const json of sse(res.body)) {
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
