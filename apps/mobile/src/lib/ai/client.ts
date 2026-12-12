// One streaming interface, two transports:
//   - 'proxy'  (DEFAULT, production): app → Classmate backend → model provider. The provider key never
//              ships in the app, we can swap providers, rate-limit, and enforce safety server-side.
//   - 'direct' (DEVELOPER ONLY): app → Gemini with a user-supplied key.
//
// ⚠️ Gemini API terms (ai.google.dev/gemini-api/terms, checked Dec 2026): users must be 18+, and the API
// may not be used in apps "directed towards or likely to be accessed by individuals under the age of 18".
// A student app is exactly that. 'direct' mode exists only so an adult developer can test; it must not be
// the production path. See docs/PRODUCT.md → "Model provider".
import { fetch } from 'expo/fetch';
import Constants from 'expo-constants';
import { redact } from '../guardrails.ts';
import { systemPrompt, type Mode } from './prompts.ts';
import type { Tier } from './route.ts';

export type ChatTurn = { role: 'user' | 'model'; text: string; imageBase64?: string };
export type Transport = { kind: 'proxy' } | { kind: 'direct'; apiKey: string };

export const GEMINI_MODELS: Record<Tier, string> = {
  fast: 'gemini-3.5-flash-lite',
  smart: 'gemini-3.8-flash',
};

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export function backendUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  const fromConfig = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;
  return (fromEnv || fromConfig || 'http://localhost:3000').replace(/\/$/, '');
}

export type StreamArgs = {
  transport: Transport;
  mode: Mode;
  tier: Tier;
  history: ChatTurn[];
  memories: string[];
  signal?: AbortSignal;
};

/** Yields text deltas as they arrive. Throws ClassmateError with a human-readable message. */
export async function* streamReply(args: StreamArgs): AsyncGenerator<string> {
  const history = args.history.map((t) => ({ ...t, text: redact(t.text) }));
  if (args.transport.kind === 'direct') {
    yield* streamGemini(args.transport.apiKey, args, history);
  } else {
    yield* streamProxy(args, history);
  }
}

export class ClassmateError extends Error {}

function toGeminiContents(history: ChatTurn[]) {
  return history.map((t) => ({
    role: t.role,
    parts: [
      ...(t.imageBase64 ? [{ inline_data: { mime_type: 'image/jpeg', data: t.imageBase64 } }] : []),
      { text: t.text || ' ' },
    ],
  }));
}

async function* streamGemini(apiKey: string, args: StreamArgs, history: ChatTurn[]): AsyncGenerator<string> {
  const res = await fetch(`${GEMINI_BASE}/models/${GEMINI_MODELS[args.tier]}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    signal: args.signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt(args.mode, args.memories) }] },
      contents: toGeminiContents(history),
      generationConfig: { maxOutputTokens: args.tier === 'fast' ? 400 : 2048, temperature: 0.6 },
    }),
  });
  if (!res.ok || !res.body) throw new ClassmateError(await explainHttp(res.status, await res.text().catch(() => '')));
  yield* parseSse(res.body, (json) => {
    const parts = json?.candidates?.[0]?.content?.parts as { text?: string }[] | undefined;
    return parts?.map((p) => p.text ?? '').join('') ?? '';
  });
}

async function* streamProxy(args: StreamArgs, history: ChatTurn[]): AsyncGenerator<string> {
  let res: Response;
  try {
    res = await fetch(`${backendUrl()}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: args.signal,
      body: JSON.stringify({ mode: args.mode, tier: args.tier, memories: args.memories, history }),
    });
  } catch {
    throw new ClassmateError("Can't reach Classmate right now. Check your connection and try again.");
  }
  if (!res.ok || !res.body) throw new ClassmateError(await explainHttp(res.status, await res.text().catch(() => '')));
  yield* parseSse(res.body, (json) => (typeof json?.text === 'string' ? json.text : ''));
}

async function* parseSse(body: ReadableStream<Uint8Array>, pick: (json: any) => string): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      let json: any;
      try {
        json = JSON.parse(data);
      } catch {
        continue; // keep-alives / partial frames
      }
      if (typeof json?.error === 'string') throw new ClassmateError('Classmate hit a snag. Try again in a moment.');
      const delta = pick(json);
      if (delta) yield delta;
    }
  }
}

async function explainHttp(status: number, body: string): Promise<string> {
  if (status === 400 && /API key/i.test(body)) return 'That API key was rejected. Double-check it in Settings.';
  if (status === 401 || status === 403) return 'Classmate isn’t authorized. Re-check your key in Settings.';
  if (status === 429) return 'Too many requests right now — give it a few seconds.';
  if (status >= 500) return 'The AI service hiccuped. Try again in a moment.';
  return `Something went wrong (${status}).`;
}

/** Cheap validity check for a developer Gemini key: lists models (no tokens spent). */
export async function validateGeminiKey(apiKey: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const key = apiKey.trim();
  if (!/^AIza[0-9A-Za-z_-]{30,}$/.test(key)) return { ok: false, reason: 'That doesn’t look like a Gemini key (they start with “AIza”).' };
  try {
    const res = await fetch(`${GEMINI_BASE}/models?pageSize=1`, { headers: { 'x-goog-api-key': key } });
    if (res.ok) return { ok: true };
    return { ok: false, reason: await explainHttp(res.status, await res.text().catch(() => '')) };
  } catch {
    return { ok: false, reason: 'Couldn’t reach Google to check the key. Are you online?' };
  }
}
