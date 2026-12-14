import test from 'node:test';
import assert from 'node:assert/strict';
import { splitLead } from '../lead.ts';

test('splitLead: the first line is the answer, the rest follows', () => {
  assert.deepEqual(splitLead('Mitochondria make the cell’s energy.\n\n- They burn glucose\n- They make ATP'), { lead: 'Mitochondria make the cell’s energy.', rest: '- They burn glucose\n- They make ATP' });
});

test('splitLead: a reply still streaming its first line is all lead, so its style never flips', () => {
  for (const partial of ['Mito', 'Mitochondria make', 'Mitochondria make the cell’s energy. They also']) assert.deepEqual(splitLead(partial), { lead: partial, rest: '' });
});

test('splitLead: a list, heading, table or code first has no lead', () => {
  for (const t of ['- one\n- two', '1. one', '## Title\ntext', '| a | b |', '```js\nx\n```', '> quote']) assert.equal(splitLead(t).lead, '');
});

test('splitLead: empty and junk', () => {
  assert.deepEqual(splitLead(''), { lead: '', rest: '' });
  assert.deepEqual(splitLead(undefined as unknown as string), { lead: '', rest: '' });
});
