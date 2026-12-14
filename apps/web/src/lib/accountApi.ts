// Where the Classmate account API lives (Supabase Edge Function "api", supabase/functions/api). Server-side only.
// The live project's URL is not a secret. CLASSMATE_API_URL overrides it, e.g. for a staging project.
export const ACCOUNT_API = (process.env.CLASSMATE_API_URL || 'https://fswtipaajefyxgqdbfop.supabase.co/functions/v1/api').replace(/\/+$/, '');

/** A session token as the account API issues it (`cm_` + 32 random bytes, base64url). */
export const SESSION_TOKEN = /^cm_[A-Za-z0-9_-]{40,60}$/;

/** Headers that let the account API's rate limits see the student's IP instead of ours (only with PROXY_KEY set). */
export const proxyHeaders = (ip: string): Record<string, string> =>
  process.env.PROXY_KEY && ip ? { 'x-classmate-proxy-key': process.env.PROXY_KEY, 'x-classmate-client-ip': ip } : {};
