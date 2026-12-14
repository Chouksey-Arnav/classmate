// POST /api/chat — streams `data: {"text": "..."}` SSE frames to the mobile app.
//
// Known gaps before public launch (tracked in docs/ROADMAP.md):
//  - No user auth yet → anyone who finds this URL can spend our model budget. The in-memory limiter below
//    is per-instance and resets on cold start; it is a speed bump, not protection. Real fix: Sign in with
//    Apple + per-user quotas in a database.
import { ProviderError, streamModel, type Tier, type Turn } from '@/lib/provider';
import { systemPrompt, type Mode } from '@/lib/prompts';
import { quizSystemPrompt } from '@/lib/quizPrompt';
import { desktopBoard } from '@/lib/boardPrompt';

export const maxDuration = 120; // Auto mode thinks longer

const MODES: Mode[] = ['ask', 'learn', 'auto'];
const MAX_IMAGE_B64 = 2_500_000; // ~1.8MB JPEG
const hits = new Map<string, { n: number; reset: number }>();

function limited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  h.n += 1;
  return h.n > 20; // 20 requests/minute/IP
}

const bad = (status: number, error: string) => Response.json({ error }, { status });

const withBoard = (system: string, desktop: boolean) => (desktop ? `${system}\n\n${desktopBoard()}` : system);

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (limited(ip)) return bad(429, 'Slow down a little.');
  if (!process.env.GEMINI_API_KEY) return bad(503, 'Model provider is not configured.');

  let body: { mode?: string; tier?: string; client?: string; memories?: unknown; name?: unknown; agenda?: unknown; now?: unknown; history?: unknown };
  try {
    body = await req.json();
  } catch {
    return bad(400, 'Invalid JSON');
  }

  // "quiz" is the desktop app's quiz writer: its own system prompt (a JSON-only reply), kept apart from the chat Modes.
  const quiz = body.mode === 'quiz';
  const mode = MODES.includes(body.mode as Mode) ? (body.mode as Mode) : 'ask';
  const tier: Tier = body.tier === 'fast' || body.tier === 'deep' ? body.tier : 'smart';
  // The desktop app draws flowcharts, graphs, figures and labelled drawings; the phone can't yet, so only it gets those rules.
  const desktop = body.client === 'desktop';
  const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ').trim().slice(0, max) : undefined);
  const name = line(body.name, 40);
  const now = line(body.now, 40);
  const agenda = Array.isArray(body.agenda) ? body.agenda.map((a) => line(a, 120)).filter((a): a is string => !!a).slice(0, 8) : [];
  const memories = Array.isArray(body.memories)
    ? body.memories.filter((m): m is string => typeof m === 'string').slice(0, 40).map((m) => m.slice(0, 200))
    : [];
  if (!Array.isArray(body.history) || body.history.length === 0) return bad(400, 'history required');

  const history: Turn[] = [];
  for (const t of body.history.slice(-12)) {
    if (!t || typeof t !== 'object') return bad(400, 'bad turn');
    const { role, text, imageBase64 } = t as Record<string, unknown>;
    if (role !== 'user' && role !== 'model') return bad(400, 'bad role');
    if (typeof text !== 'string' || text.length > 8000) return bad(400, 'bad text');
    if (imageBase64 !== undefined && (typeof imageBase64 !== 'string' || imageBase64.length > MAX_IMAGE_B64)) {
      return bad(413, 'Image too large');
    }
    history.push({ role, text, imageBase64: imageBase64 as string | undefined });
  }
  if (history[history.length - 1].role !== 'user') return bad(400, 'last turn must be user');

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      try {
        for await (const text of streamModel({ system: quiz ? quizSystemPrompt({ name, now, memories }) : withBoard(systemPrompt(mode, { name, now, memories, agenda }), desktop), history, tier, signal: req.signal })) {
          send({ text });
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } catch (e) {
        send({ error: e instanceof ProviderError ? e.message : 'Unexpected error' });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' },
  });
}
