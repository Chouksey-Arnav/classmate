// One streaming interface, two transports:
//   - 'proxy'  (DEFAULT, production): app → Classmate backend → model provider. The provider key never
//              ships in the app, we can swap providers, rate-limit, and enforce safety server-side.
//   - 'direct' (OPT-IN, 18+ ONLY): app → Gemini with the user's own key from Google AI Studio (src/app/key.tsx).
//              The key stays in the Keychain and requests go straight to Google; nothing passes through us.
//
// ⚠️ Gemini API terms (ai.google.dev/gemini-api/terms, checked Dec 2026): users must be 18+, and the API
// may not be used in apps "directed towards or likely to be accessed by individuals under the age of 18".
// A student app is exactly that, so 'direct' is gated on the user confirming they're 18+ and is never the
// default; under-18 students use 'proxy'. See docs/PRODUCT.md → launch blocker #1.
import { fetch } from 'expo/fetch';
import Constants from 'expo-constants';
import { redact } from '../guardrails.ts';
import { systemPrompt, type Mode, type PromptContext } from './prompts.ts';
import type { Tier } from './route.ts';

export type ChatTurn = { role: 'user' | 'model'; text: string; imageBase64?: string };
export type Transport = { kind: 'proxy' } | { kind: 'direct'; apiKey: string };

export const GEMINI_MODELS: Record<Tier, string> = {
  fast: 'gemini-3.5-flash-lite',
  smart: 'gemini-3.8-flash',
  deep: 'gemini-3.8-flash',
};

/**
 * Per-tier generation settings. Gemini 3 thinks at high effort by default and thinking tokens count against
 * maxOutputTokens, so a small cap with default thinking can return nothing. Students want the answer, not a long
 * think first (the Roamies lesson: default-high thinking is what made it slow), so fast and smart think LOW and only
 * Auto (deep), where the student has walked away, thinks high. Caps leave room for a <visual> block.
 */
export const GENERATION: Record<Tier, { maxOutputTokens: number; temperature: number; thinkingConfig?: { thinkingLevel: 'low' | 'high' } }> = {
  fast: { maxOutputTokens: 1024, temperature: 0.5, thinkingConfig: { thinkingLevel: 'low' } },
  smart: { maxOutputTokens: 4096, temperature: 0.6, thinkingConfig: { thinkingLevel: 'low' } },
  deep: { maxOutputTokens: 8192, temperature: 0.7, thinkingConfig: { thinkingLevel: 'high' } },
};

/** Stricter than Gemini's defaults: most users are 13–17. Keep in step with apps/web/src/lib/provider.ts. */
export const SAFETY_SETTINGS = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
];

/** Shown when the provider blocks a prompt or a reply. Must match BLOCKED_REPLY on the server. */
export const BLOCKED_REPLY =
  'That’s something I can’t help with here. If you’re going through something hard, you don’t have to handle it alone: talk to a trusted adult, or call or text 988 (US).';

const BLOCK_FINISH = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY']);

/** Text deltas from one Gemini SSE frame. Sets state.blocked when the provider's safety filter stopped it. PURE. */
export function geminiDelta(json: any, state: { blocked: boolean }): string {
  if (json?.promptFeedback?.blockReason || BLOCK_FINISH.has(json?.candidates?.[0]?.finishReason)) state.blocked = true;
  // Thought summaries (thought: true) are the model's reasoning: never shown, never spoken.
  const parts = json?.candidates?.[0]?.content?.parts as { text?: string; thought?: boolean }[] | undefined;
  return parts?.map((p) => (p.thought ? '' : (p.text ?? ''))).join('') ?? '';
}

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
  context: PromptContext;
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
      systemInstruction: { parts: [{ text: systemPrompt(args.mode, args.context) }] },
      contents: toGeminiContents(history),
      generationConfig: GENERATION[args.tier],
      safetySettings: SAFETY_SETTINGS,
    }),
  });
  if (!res.ok || !res.body) throw new ClassmateError(await explainHttp(res.status, await res.text().catch(() => '')));
  const state = { blocked: false };
  let sent = false;
  for await (const d of parseSse(res.body, (json) => geminiDelta(json, state))) {
    sent = true;
    yield d;
  }
  if (state.blocked) yield sent ? `\n\n${BLOCKED_REPLY}` : BLOCKED_REPLY;
}

async function* streamProxy(args: StreamArgs, history: ChatTurn[]): AsyncGenerator<string> {
  let res: Response;
  try {
    res = await fetch(`${backendUrl()}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: args.signal,
      body: JSON.stringify({
        mode: args.mode,
        tier: args.tier,
        memories: args.context.memories,
        name: args.context.name,
        agenda: args.context.agenda,
        now: args.context.now,
        history,
      }),
    });
  } catch {
    throw new ClassmateError("Can't reach Classmate right now. Check your connection and try again.");
  }
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    // The server needs a Classmate account for its answers, and this app can't sign in yet (desktop and web can).
    if (res.status === 401) throw new ClassmateError('Classmate’s answers need a Classmate account, and the iPhone app can’t sign in yet.');
    let why: { error?: unknown; code?: unknown } | null = null;
    try {
      why = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    if (typeof why?.error === 'string' && typeof why.code === 'string') throw new ClassmateError(why.error);
    throw new ClassmateError(await explainHttp(res.status, text));
  }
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
