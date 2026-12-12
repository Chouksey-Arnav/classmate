// POST /api/report — a student flagged an AI reply (App Store guideline 1.2). Body: { reason, mode, reply }.
// Only the flagged reply text and the reason arrive here: no chat history, name, memory or photo.
// Where it goes: always the server log (Vercel → Logs, search "classmate.report"), and REPORT_WEBHOOK_URL if set
// (a Slack or Discord incoming webhook), so a person sees it the same day. Nothing is stored in a database.
const REASONS = new Set(['Harmful or unsafe', 'Sexual or inappropriate', 'Hateful or harassing', 'Wrong or misleading', 'Something else']);
const MODES = new Set(['ask', 'learn', 'auto']);
const hits = new Map<string, { n: number; reset: number }>();

function limited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + 600_000 });
    return false;
  }
  h.n += 1;
  return h.n > 20; // 20 reports per 10 minutes per IP
}

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (limited(ip)) return Response.json({ error: 'Too many reports.' }, { status: 429 });

  let body: { reason?: unknown; mode?: unknown; reply?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const reason = typeof body.reason === 'string' && REASONS.has(body.reason) ? body.reason : 'Something else';
  const mode = typeof body.mode === 'string' && MODES.has(body.mode) ? body.mode : 'ask';
  const reply = typeof body.reply === 'string' ? body.reply.slice(0, 4000) : '';
  if (!reply.trim()) return Response.json({ error: 'reply required' }, { status: 400 });

  const report = { at: new Date().toISOString(), reason, mode, reply };
  console.warn('classmate.report', JSON.stringify(report));

  const hook = process.env.REPORT_WEBHOOK_URL;
  if (hook) {
    const text = `🚩 Classmate reply reported: *${reason}* (${mode})\n>>> ${reply.slice(0, 1800)}`;
    // `text` is read by Slack, `content` by Discord; each ignores the other.
    await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, content: text.slice(0, 1990) }) }).catch(() => {});
  }
  return Response.json({ ok: true });
}
