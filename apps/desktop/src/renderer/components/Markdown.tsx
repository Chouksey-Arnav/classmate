// A small, safe Markdown renderer: builds React elements (never injects HTML), so a reply can't run script or load
// remote content. Covers what Classmate writes: headings, lists, code, tables, quotes, bold/italic/code/links.
import { Fragment, type ReactNode } from 'react';
import { invoke } from '../lib/api.ts';

function inline(text: string, key = 0): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let i = key;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**') || t.startsWith('__')) out.push(<strong key={i++}>{inline(t.slice(2, -2), i * 100)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={i++}>{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const [, label, url] = t.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)!;
      out.push(
        /^https:\/\//.test(url) ? (
          <a key={i++} onClick={() => void invoke('open:external', url)} title={url}>
            {label}
          </a>
        ) : (
          label
        ),
      );
    } else out.push(<em key={i++}>{inline(t.slice(1, -1), i * 100)}</em>);
    last = m.index! + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { k: 'h'; level: number; text: string }
  | { k: 'p'; text: string }
  | { k: 'ul' | 'ol'; items: string[] }
  | { k: 'code'; text: string }
  | { k: 'quote'; text: string }
  | { k: 'table'; head: string[]; rows: string[][] }
  | { k: 'hr' };

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r/g, '').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.trim().startsWith('```')) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) body.push(lines[i++]);
      i++;
      blocks.push({ k: 'code', text: body.join('\n') });
      continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) { blocks.push({ k: 'h', level: h[1].length, text: h[2] }); i++; continue; }
    if (/^\s*(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(l)) { blocks.push({ k: 'hr' }); i++; continue; }
    if (l.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = cells(l);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|')) rows.push(cells(lines[i++]));
      blocks.push({ k: 'table', head, rows });
      continue;
    }
    if (/^\s*[-*•]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, ''));
      blocks.push({ k: 'ul', items });
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''));
      blocks.push({ k: 'ol', items });
      continue;
    }
    if (l.startsWith('>')) {
      const body: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) body.push(lines[i++].replace(/^>\s?/, ''));
      blocks.push({ k: 'quote', text: body.join(' ') });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*[-*•]\s+|\s*\d+[.)]\s+|>)/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) para.push(lines[i++]);
    blocks.push({ k: 'p', text: para.join(' ') });
  }
  return blocks;
}

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  return (
    <div className={`prose-cm selectable ${className}`}>
      {parseBlocks(text).map((b, n) => {
        switch (b.k) {
          case 'h': {
            const T = (['h1', 'h2', 'h3', 'h3'] as const)[b.level - 1];
            return <T key={n}>{inline(b.text)}</T>;
          }
          case 'p': return <p key={n}>{inline(b.text)}</p>;
          case 'ul': return <ul key={n}>{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ul>;
          case 'ol': return <ol key={n}>{b.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ol>;
          case 'code': return <pre key={n}><code>{b.text}</code></pre>;
          case 'quote': return <blockquote key={n}>{inline(b.text)}</blockquote>;
          case 'hr': return <hr key={n} className="my-3 border-line" />;
          case 'table':
            return (
              <div key={n} className="mb-2 overflow-x-auto">
                <table className="w-full border-collapse text-[0.92em]">
                  <thead><tr>{b.head.map((c, j) => <th key={j} className="border-b border-line px-2 py-1 text-left font-semibold">{inline(c)}</th>)}</tr></thead>
                  <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, x) => <td key={x} className="border-b border-line/60 px-2 py-1 align-top">{inline(c)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            );
        }
        return <Fragment key={n} />;
      })}
    </div>
  );
}
