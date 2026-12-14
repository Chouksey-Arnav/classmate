// /api/account/* → the Classmate account API (Supabase Edge Function "api", supabase/functions/api).
//
// Why a proxy instead of calling the API from the page: the session token lives in an httpOnly, Secure, SameSite=Lax
// cookie that page JavaScript can't read, so a script injected into the page can't steal it. Writes must also carry
// `x-classmate: 1`, which a form on another site can't add without a CORS preflight we never answer: that's the CSRF
// guard. Only the routes the web app uses are forwarded. Env: CLASSMATE_API_URL (the function's URL), PROXY_KEY
// (optional, the same value as the function's secret, so its rate limits see the student's IP and not ours).
import type { NextRequest } from 'next/server';

// The live account API (not a secret). CLASSMATE_API_URL overrides it, e.g. for a staging project.
const API = (process.env.CLASSMATE_API_URL || 'https://fswtipaajefyxgqdbfop.supabase.co/functions/v1/api').replace(/\/+$/, '');
const COOKIE = 'cm_session';
const MAX_AGE = 90 * 24 * 3600;
const ALLOWED: [string, RegExp][] = [
  ['POST', /^auth\/(start|verify|signup|signout)$/],
  ['GET', /^me$/],
  ['PATCH', /^me\/profile$/],
  ['POST', /^me\/focus$/],
  ['GET', /^me\/devices$/],
  ['DELETE', /^me\/devices\/[0-9a-f-]{36}$/i],
  ['GET', /^me\/export$/],
  ['GET', /^me\/sync$/],
  ['POST', /^me\/sync$/],
  ['GET', /^config$/],
  ['DELETE', /^me$/],
];

const cookie = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/api/account; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const out = (status: number, body: unknown, setCookie?: string) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(setCookie ? { 'set-cookie': setCookie } : {}) } });

async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const path = (await ctx.params).path.join('/');
  if (!ALLOWED.some(([m, re]) => m === req.method && re.test(path))) return out(404, { error: 'not_found' });
  if (!API) return out(503, { error: 'not_configured' });
  if (req.method !== 'GET' && req.headers.get('x-classmate') !== '1') return out(403, { error: 'forbidden' });

  let body: string | undefined;
  if (req.method !== 'GET') {
    body = await req.text();
    if (body.length > 64 * 1024) return out(413, { error: 'too_large' });
    // Sign-ins from the browser are always "web", whatever the page says.
    if (path === 'auth/verify' || path === 'auth/signup') {
      try {
        body = JSON.stringify({ ...JSON.parse(body || '{}'), platform: 'web', version: null });
      } catch {
        return out(400, { error: 'bad_json' });
      }
    }
  }

  const token = req.cookies.get(COOKIE)?.value;
  const ip = (req.headers.get('x-nf-client-connection-ip') ?? req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  let r: Response;
  try {
    // Only the sync cursor is passed through as a query; anything else is dropped.
    const since = path === 'me/sync' && req.method === 'GET' ? req.nextUrl.searchParams.get('since') : null;
    const query = since && /^[0-9]{1,15}$/.test(since) ? `?since=${since}` : '';
    r = await fetch(`${API}/${path}${query}`, {
      method: req.method,
      headers: {
        'content-type': 'application/json',
        ...(token && /^cm_[A-Za-z0-9_-]{40,60}$/.test(token) ? { authorization: `Bearer ${token}` } : {}),
        ...(process.env.PROXY_KEY && ip ? { 'x-classmate-proxy-key': process.env.PROXY_KEY, 'x-classmate-client-ip': ip } : {}),
      },
      body,
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch {
    return out(502, { error: 'offline' });
  }

  const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (r.status === 401) return out(401, data, cookie('', 0));
  if (r.ok && typeof data.token === 'string') {
    const { token: t, ...rest } = data; // the token never reaches page JavaScript
    return out(200, rest, cookie(t as string, MAX_AGE));
  }
  if (r.ok && (path === 'auth/signout' || (req.method === 'DELETE' && path === 'me'))) return out(200, data, cookie('', 0));
  if (path === 'me/export' && r.ok) {
    return new Response(JSON.stringify(data, null, 2), { headers: { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="classmate-account.json"', 'cache-control': 'no-store' } });
  }
  return out(r.status, data);
}

export const GET = forward;
export const POST = forward;
export const PATCH = forward;
export const DELETE = forward;
