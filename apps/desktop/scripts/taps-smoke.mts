// Runs Classmate Voice's double-tap watcher (src/main/modTaps.ts, the exact JXA script the app uses) on a real Mac:
// it must start, and two synthetic Shift taps (CoreGraphics key events, like a person pressing Shift) must come back
// as one double tap. Used by .github/workflows/desktop-hands.yml. Exit 1 on any failure.
import { execFileSync } from 'node:child_process';
import { tapStatus, watchTaps } from '../src/main/modTaps.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let hits = 0;
watchTaps((mod) => {
  console.log(`double tap: ${mod}`);
  if (mod === 'Shift') hits++;
});
for (let i = 0; i < 40 && tapStatus().status !== 'on'; i++) await sleep(250);
console.log('watcher:', JSON.stringify(tapStatus()));
if (tapStatus().status !== 'on') {
  console.error('FAIL the watcher never started');
  process.exit(1);
}
// Shift is key code 56. Two quick taps, posted at the HID level like a real keyboard.
const TAP = `ObjC.import('CoreGraphics');
function key(down) { var e = $.CGEventCreateKeyboardEvent($(), 56, down); $.CGEventSetFlags(e, down ? 0x20000 : 0); $.CGEventPost($.kCGHIDEventTap, e); }
key(true); delay(0.08); key(false); delay(0.15); key(true); delay(0.08); key(false); delay(0.3);`;
execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', TAP]);
await sleep(600);
watchTaps(null);
if (hits !== 1) {
  console.error(`FAIL expected one Shift double tap, saw ${hits}`);
  process.exit(1);
}
console.log('taps smoke: all ok');
process.exit(0);
