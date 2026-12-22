// Reads what the test page saw (events.jsonl from server.py) and what the app did (the self-test's JSON), prints one
// line per check, and exits 1 when this phase's expectation isn't met.
//   node --experimental-strip-types check.mts <phase> <works|blocked> <result.json> <events.jsonl>
// works:   every check must pass (Accessibility is on for this copy of Classmate).
// blocked: Accessibility is off: the app's own check must say so ("off"), so a student is told instead of nothing
//          happening. What the page did or didn't get is printed either way.
import { existsSync, readFileSync } from 'node:fs';

const [phase, expect, resultFile, eventsFile] = process.argv.slice(2);
const result = existsSync(resultFile) ? JSON.parse(readFileSync(resultFile, 'utf8')) : null;
const events = existsSync(eventsFile) ? readFileSync(eventsFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
const lines: string[] = [];
let failed = false;
const report = (ok: boolean, what: string, detail = '') => lines.push(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `  (${detail})` : ''}`);

if (!result) {
  console.log(`[${phase}] FAIL the app wrote no result (it didn't start, or crashed)`);
  process.exit(1);
}
console.log(`[${phase}] Classmate ${result.version}: Accessibility listed=${result.trusted}, input check=${JSON.stringify(result.check)}`);
for (const s of result.steps) console.log(`  step ${s.ok ? 'ok  ' : 'FAIL'} ${s.name} ${s.ms} ms ${s.ok ? JSON.stringify(s.result).slice(0, 220) : s.error}`);

for (const b of ['safari', 'chrome']) {
  if (!result.steps.some((s: { name: string }) => s.name.startsWith(`${b}:`))) continue;
  const ev = events.filter((e) => e.b === b);
  const of = (t: string) => ev.filter((e) => e.type === t);
  const lastInput = of('input').at(-1)?.value ?? '';
  const checks: [string, boolean, string][] = [
    ['pointer click reached the page', of('click').some((e) => e.trusted), `${of('click').length} clicks`],
    ['typing reached the field', of('input').some((e) => String(e.value).includes('Hello from Classmate 123')), `last value "${lastInput}"`],
    ['the clipboard was put back after typing', result.steps.some((s: { name: string; ok: boolean; result?: { clipboardRestored?: boolean } }) => s.name === `${b}: click a field and type` && s.ok && s.result?.clipboardRestored === true), ''],
    ['cmd+A then typing replaced the text', lastInput === 'replaced', `last value "${lastInput}"`],
    ['a plain key after shortcuts has no modifier stuck on', of('tab').length > 0 && of('tab').every((e) => !e.meta && !e.shift && !e.alt && !e.ctrl), JSON.stringify(of('tab'))],
    ['no click arrived as a Command-click', of('click').every((e) => !e.meta) && of('anyclick').every((e) => !e.meta), ''],
    ['drag moved the box', of('dragend').some((e) => e.dx >= 150 && e.moves > 3), JSON.stringify(of('dragend').at(-1) ?? null)],
    ['scroll wheel scrolled the page', of('scroll').some((e) => e.y > 0), JSON.stringify(of('scroll').at(-1) ?? null)],
    ['link pressed through the page tree', of('nav').length >= 1, `${of('nav').length} page loads`],
    ['link clicked with the pointer at its box', of('nav').length >= 2, `${of('nav').length} page loads`],
  ];
  for (const [what, ok, detail] of checks) {
    report(ok, `${b}: ${what}`, detail);
    if (expect === 'works' && !ok) failed = true;
  }
}
if (expect === 'blocked') {
  const said = result.check?.state;
  report(said === 'off', `the app's own check says Accessibility is off`, `said ${said}`);
  if (said !== 'off') failed = true;
}
console.log(lines.map((l) => `[${phase}] ${l}`).join('\n'));
process.exit(failed ? 1 : 0);
