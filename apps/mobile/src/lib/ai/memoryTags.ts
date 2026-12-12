// The model can propose memories by emitting <remember>…</remember> tags.
// We strip them from what the student sees and file them (after the guardrail check).
// PURE MODULE (unit-tested).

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

/** While streaming, hide any half-written tag so it never flashes on screen. */
export function visibleWhileStreaming(partial: string): string {
  const withoutClosed = partial.replace(TAG, '');
  const open = withoutClosed.search(/<(r(e(m(e(m(b(e(r(>)?)?)?)?)?)?)?)?)?$|<remember>/i);
  return (open === -1 ? withoutClosed : withoutClosed.slice(0, open)).trimEnd();
}
