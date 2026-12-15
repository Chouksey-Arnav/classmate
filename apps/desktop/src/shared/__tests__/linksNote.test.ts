import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linksNoteBody, linksNoteTitle, wantsLinks, withNoteLinks } from '../linksNote.ts';

test('linksNote: spots a request for links, not other questions', () => {
  assert.ok(wantsLinks('Paste the link to the assignment, and any docs or readings it uses.'));
  assert.ok(wantsLinks('Can you send me the links?'));
  assert.ok(!wantsLinks('Which class is this for?'));
  assert.ok(!wantsLinks('Should the essay be 500 or 800 words?'));
});

test('linksNote: "okay" picks up the links pasted in the note, without repeating ones in the answer', () => {
  const body = `${linksNoteBody('finish my bio worksheet', 'Paste the link to the assignment.')}https://docs.google.com/document/d/abc/edit\nreading: https://example.org/cells`;
  const out = withNoteLinks('okay', body);
  assert.match(out, /docs\.google\.com\/document\/d\/abc/);
  assert.match(out, /example\.org\/cells/);
  const again = withNoteLinks('here https://example.org/cells', body);
  assert.equal(again.match(/example\.org\/cells/g)?.length, 1);
  assert.equal(withNoteLinks('okay', linksNoteBody('x', 'Paste the links.')), 'okay');
  assert.ok(linksNoteTitle('a'.repeat(80)).length <= 61);
});
