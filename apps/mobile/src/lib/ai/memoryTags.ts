// The model can propose memories by emitting <remember>…</remember> tags.
// We strip them from what the student sees and file them (after the guardrail check).
// PURE MODULE (unit-tested). Visuals and choices live in rich.ts, which also owns streaming visibility.
export { visibleWhileStreaming } from './rich.ts';

const TAG = /<remember>([\s\S]*?)<\/remember>/gi;

export function extractMemories(text: string): { visible: string; memories: string[] } {
  const memories: string[] = [];
  const visible = text
    .replace(TAG, (_, m: string) => {
      const fact = m.trim();
      if (fact) memories.push(fact);
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { visible, memories };
}
