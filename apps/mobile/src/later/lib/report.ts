// Report an AI reply (App Store guideline 1.2: apps with generated content need a way to flag objectionable content).
// Only the reply the student flags and the reason are sent: never the chat, memory, name or photo.
import { backendUrl } from './ai/client.ts';

export const REPORT_REASONS = ['Harmful or unsafe', 'Sexual or inappropriate', 'Hateful or harassing', 'Wrong or misleading', 'Something else'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export async function sendReport(reply: string, reason: ReportReason, mode: string): Promise<boolean> {
  try {
    const res = await fetch(`${backendUrl()}/api/report`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason, mode, reply: reply.slice(0, 4000) }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
