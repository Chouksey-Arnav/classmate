// A tiny, safe reader for the maths in a plot: "x^2 - 3", "2sin(x)", "sqrt(x+1)/2", "e^(-x)". The model writes the
// formula as text; this turns it into numbers. Nothing the model wrote is ever run as code: the text is split into
// tokens and read by a small recursive-descent parser that only knows numbers, x, pi, e, + - * / ^, brackets and a
// fixed list of functions. Anything else is an error message the model can fix.
// PURE MODULE (unit-tested from apps/desktop/src/shared/__tests__). No React Native imports.

export type Fn = (x: number) => number;

const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp, floor: Math.floor, ceil: Math.ceil,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  const s = src.replace(/\s+/g, '').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/π/g, 'pi').replace(/\*\*/g, '^');
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    const n = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(s.slice(i));
    if (n && /[\d.]/.test(c)) {
      // "2e" is 2 times e, not the start of 2e5: only take the exponent when a digit follows it.
      const m = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i))![0];
      const exp = /^e[+-]?\d+/i.exec(s.slice(i + m.length));
      const text = exp ? m + exp[0] : m;
      out.push({ t: 'num', v: Number(text) });
      i += text.length;
      continue;
    }
    if (/[a-z]/i.test(c)) {
      let j = i;
      while (j < s.length && /[a-z]/i.test(s[j])) j++;
      const word = s.slice(i, j).toLowerCase();
      // "2xsin" or "pix": split a run of letters into the names we know, longest first.
      let k = 0;
      while (k < word.length) {
        const name = [...Object.keys(FUNCS), ...Object.keys(CONSTS), 'x'].sort((a, b) => b.length - a.length).find((nm) => word.startsWith(nm, k));
        if (!name) throw new Error(`"${word}" isn't something a plot understands. Use x, numbers, pi, e, + - * / ^ and ${Object.keys(FUNCS).join(', ')}.`);
        out.push({ t: 'id', v: name });
        k += name.length;
      }
      i = j;
      continue;
    }
    if ('+-*/^()'.includes(c)) {
      out.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new Error(`"${c}" can't be used in a formula.`);
  }
  return out;
}

type Node = (x: number) => number;

/** The formula as a function of x. Throws an Error whose message says what to fix. */
export function parseExpr(src: string): Fn {
  if (typeof src !== 'string' || !src.trim()) throw new Error('The formula is empty.');
  if (src.length > 120) throw new Error('The formula is too long (120 characters at most).');
  // "y = x^2" and "f(x) = x^2" are both fine: keep what's after the last "=".
  const body = src.includes('=') ? src.slice(src.lastIndexOf('=') + 1) : src;
  const toks = tokens(body);
  let i = 0;
  const peek = () => toks[i];
  const isOp = (v: string) => peek()?.t === 'op' && peek()!.v === v;
  const startsFactor = () => {
    const p = peek();
    return !!p && (p.t === 'num' || p.t === 'id' || (p.t === 'op' && p.v === '('));
  };

  function expr(): Node {
    let left = term();
    while (isOp('+') || isOp('-')) {
      const op = (toks[i++] as { v: string }).v;
      const a = left, b = term();
      left = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    return left;
  }
  function term(): Node {
    let left = unary();
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = (toks[i++] as { v: string }).v;
        const a = left, b = unary();
        left = op === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      } else if (startsFactor()) {
        // Written side by side: 2x, 3(x+1), x sin(x).
        const a = left, b = power();
        left = (x) => a(x) * b(x);
      } else return left;
    }
  }
  function unary(): Node {
    if (isOp('-')) {
      i++;
      const a = unary();
      return (x) => -a(x);
    }
    if (isOp('+')) {
      i++;
      return unary();
    }
    return power();
  }
  function power(): Node {
    const base = primary();
    if (isOp('^')) {
      i++;
      const exp = unary(); // right-associative: 2^3^2 = 2^9; -x^2 is -(x^2) because unary sits above power
      return (x) => Math.pow(base(x), exp(x));
    }
    return base;
  }
  function primary(): Node {
    const p = peek();
    if (!p) throw new Error('The formula ends too early.');
    i++;
    if (p.t === 'num') return () => p.v;
    if (p.t === 'op' && p.v === '(') {
      const inner = expr();
      if (!isOp(')')) throw new Error('A bracket is never closed.');
      i++;
      return inner;
    }
    if (p.t === 'id') {
      if (p.v === 'x') return (x) => x;
      if (p.v in CONSTS) return () => CONSTS[p.v];
      const f = FUNCS[p.v];
      // sin(x) or sin x (one factor, so "sin 2x" is sin(2)·x, as on most calculators).
      const arg = isOp('(') ? primary() : power();
      return (x) => f(arg(x));
    }
    throw new Error(`"${p.v}" is in the wrong place.`);
  }

  const fn = expr();
  if (i < toks.length) throw new Error(`Unexpected "${(toks[i] as { v: unknown }).v}" in the formula.`);
  return fn;
}

/** The problem with a formula, or null when it reads fine. */
export function exprProblem(src: unknown): string | null {
  try {
    parseExpr(String(src ?? ''));
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}
