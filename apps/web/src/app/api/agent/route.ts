// POST /api/agent: one turn of the desktop app's Auto mode for students on the Classmate account (no key of their
// own). The app runs the whole loop, its safety checks and every click itself (apps/desktop/src/main/geminiAgent.ts);
// this only asks the model what to do next, with the server's key, and returns Gemini's answer as is.
//
// Same known gap as /api/chat: no sign-in check yet, so the limiter below is a speed bump, not protection. The
// sign-in lock (branch claude/lock-chat-to-accounts) has to cover this route too before launch.
import { MODELS, SAFETY_SETTINGS } from '@/lib/provider';

export const maxDuration = 120;

const MAX_BODY = 5_500_000; // three screenshots and a long run fit well under this
const MAX_TURNS = 80;
const MAX_TOOLS = 40;
const MAX_OUTPUT = 16_000;
const hits = new Map<string, { n: number; reset: number }>();

function limited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  h.n += 1;
  return h.n > 40; // an Auto run takes a turn every few seconds
}

const bad = (status: number, error: string) => Response.json({ error }, { status });
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (limited(ip)) return bad(429, 'Slow down a little.');
  const key = process.env.GEMINI_API_KEY;
  if (!key) return bad(503, 'Model provider is not configured.');
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return bad(413, 'That turn is too big.');

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return bad(400, 'Invalid body');
  }
  if (raw.length > MAX_BODY) return bad(413, 'That turn is too big.');
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return bad(400, 'Invalid JSON');
  }
  if (!isObj(body)) return bad(400, 'Invalid body');
  const { systemInstruction, contents, tools, toolConfig, generationConfig } = body;
  if (!Array.isArray(contents) || !contents.length || contents.length > MAX_TURNS) return bad(400, 'contents required');
  if (!contents.every((c) => isObj(c) && (c.role === 'user' || c.role === 'model') && Array.isArray(c.parts))) return bad(400, 'bad contents');
  if (!isObj(systemInstruction)) return bad(400, 'systemInstruction required');
  const decls = Array.isArray(tools) && isObj(tools[0]) && Array.isArray(tools[0].functionDeclarations) ? tools[0].functionDeclarations : null;
  if (!decls || decls.length > MAX_TOOLS) return bad(400, 'tools required');
  const gen = isObj(generationConfig) ? generationConfig : {};

  // The server decides the model, the output cap and the safety filters; the app decides only what it sends.
  const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELS.smart}:generateContent`, {
    method: 'POST',
    signal: req.signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction,
      contents,
      tools: [{ functionDeclarations: decls }],
      ...(isObj(toolConfig) ? { toolConfig } : {}),
      generationConfig: { ...gen, maxOutputTokens: Math.min(MAX_OUTPUT, Number(gen.maxOutputTokens) || MAX_OUTPUT) },
      safetySettings: SAFETY_SETTINGS,
    }),
  }).catch(() => null);
  if (!upstream) return bad(502, 'Can’t reach the model right now.');
  if (!upstream.ok) return bad(upstream.status === 429 ? 429 : 502, upstream.status === 429 ? 'Classmate is busy right now. Try again in a minute.' : 'The model couldn’t take that turn.');
  return new Response(await upstream.text(), { headers: { 'content-type': 'application/json' } });
}
