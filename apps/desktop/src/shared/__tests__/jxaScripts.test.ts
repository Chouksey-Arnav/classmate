// The macOS hands are JavaScript programs inside template strings (run by osascript -l JavaScript). A stray escape in
// the template (a '\n' that becomes a real line break) breaks the whole program, and only a real Mac would notice:
// every key press and every typed word fails. So each one has to at least parse here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOCUS, KEYBOARD, POINTER } from '../../main/hands/mac.ts';
import { PAGE } from '../../main/hands/page.ts';

test('every macOS hands script parses as JavaScript', () => {
  for (const [name, src] of Object.entries({ POINTER, KEYBOARD, FOCUS, PAGE })) {
    assert.doesNotThrow(() => new Function(src), `${name} has a syntax error`);
  }
});

test('the typing script compares against newline and tab escapes, not real line breaks inside a string', () => {
  assert.match(KEYBOARD, /part === '\\n'/);
  assert.match(KEYBOARD, /split\(\/\(\\n\|\\t\)\/\)/);
});
