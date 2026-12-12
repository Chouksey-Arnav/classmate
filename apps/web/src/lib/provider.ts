// Model provider, server-side only. The key lives in env, never in the app binary.
//
// ⚠️ LAUNCH BLOCKER: this calls the Gemini Developer API. Its terms (ai.google.dev/gemini-api/terms)
// forbid use in services "directed towards or likely to be accessed by individuals under the age of 18".
// Before App Store launch, swap this for a provider/plan whose terms allow a teen-facing product
// (and document the decision in docs/PRODUCT.md). The rest of the stack doesn't care — only this file changes.

export type Tier = 'fast' | 'smart';
export type Turn = { role: 'user' | 'model'; text: string; imageBase64?: string };

const MODELS: Record<Tier, string> = {
  fast: process.env.MODEL_FAST ?? 'gemini-3.5-flash-lite',
  smart: process.env.MODEL_SMART ?? 'gemini-3.8-flash',
};

export async function* streamModel(opts: {
  system: string;
  history: Turn[];
  tier: Tier;
  signal?: AbortSignal;
}): AsyncGenerator<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ProviderError(503, 'Model provider is not configured.');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODELS[opts.tier]}:streamGenerateContent?alt=sse`,
    {
      method: 'POST',
      signal: opts.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: opts.history.map((t) => ({
          role: t.role,
          parts: [
            ...(t.imageBase64 ? [{ inline_data: { mime_type: 'image/jpeg', data: t.imageBase64 } }] : []),
            { text: t.text || ' ' },
          ],
        })),
        generationConfig: { maxOutputTokens: opts.tier === 'fast' ? 400 : 2048, temperature: 0.6 },
      }),
    },
  );
  if (!res.ok || !res.body) throw new ProviderError(res.status === 429 ? 429 : 502, 'Upstream model error.');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      try {
        const json = JSON.parse(line.slice(5));
        const text = (json?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
        if (text) yield text;
      } catch {
        /* partial frame */
      }
    }
  }
}

export class ProviderError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
