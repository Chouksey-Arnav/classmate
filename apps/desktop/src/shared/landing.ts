// Did Auto's pointer actually get where it was sent? PURE MODULE (unit-tested in __tests__/landing.test.ts).
//
// The failure this catches: the OS silently drops synthetic input. macOS does it when Accessibility is off or still
// held by an older copy of Classmate (ad-hoc builds); Windows when the cursor can't be set. Every click "succeeds",
// the model sees "OK", takes a screenshot, sees nothing changed and tries again, forever. Reading the cursor back is
// cheap and works without any permission, so after each pointer action with a target we check it landed.
//
// "Didn't get there" alone isn't proof: Auto keeps going while the student uses the mouse, so the pointer may have
// landed and then been moved. The proof is a pointer that never left where it was before the action. Two of those in a
// row and the hands are blocked: stop and say why. An action is never re-run (a second click could submit twice).

export type Point = { x: number; y: number };

/** How close counts as there: 3 points on a Mac, 3 physical pixels on Windows (sub-pixel rounding, DPI maths). */
export const LANDING_TOLERANCE = 3;

export function landed(target: Point, actual: Point | null, tolerance = LANDING_TOLERANCE): boolean {
  if (!actual) return true; // couldn't read the cursor: don't call it blocked on no evidence
  return Math.abs(actual.x - target.x) <= tolerance && Math.abs(actual.y - target.y) <= tolerance;
}

/** Which actions put the pointer at a known place we can check. Scroll only does when it was given a spot. */
export function landingTarget(action: string, at: { coordinate?: Point; end?: Point }): Point | null {
  if (/^(left|right|middle|double|triple)_click$/.test(action) || action === 'mouse_move' || action === 'scroll') return at.coordinate ?? null;
  if (action === 'left_click_drag') return at.end ?? null;
  return null;
}

/** What happened to the pointer: it got there, it never moved (input dropped), or it's somewhere else (the student). */
export type Outcome = 'landed' | 'stuck' | 'elsewhere';

export function judge(target: Point, before: Point | null, after: Point | null, tolerance = LANDING_TOLERANCE): Outcome {
  if (landed(target, after, tolerance)) return 'landed';
  if (before && after && landed(before, after, 1)) return 'stuck';
  return 'elsewhere';
}

/** Counts "stuck" actions in a row across a run. Two in a row = blocked. */
export class LandingWatch {
  private stuck = 0;
  record(o: Outcome): 'ok' | 'blocked' {
    if (o !== 'stuck') {
      this.stuck = 0;
      return 'ok';
    }
    return ++this.stuck >= 2 ? 'blocked' : 'ok';
  }
}
/** What the student is told when the OS is dropping Classmate's clicks. */
export function blockedHandsText(platform: string): string {
  if (platform === 'darwin') {
    return 'My clicks aren’t reaching the screen: macOS is blocking them. I opened System Settings → Privacy & Security → Accessibility. Switch Classmate off and on again there (or click Fix next to Accessibility in Classmate → Settings → Permissions), then ask me again.';
  }
  if (platform === 'win32') {
    return 'My clicks aren’t reaching the screen: Windows won’t let me move the pointer right now. Close any sign-in, User Account Control or lock screen that’s up. If the app in front runs as administrator, open it normally instead (Windows keeps other apps out of admin windows). Then ask me again.';
  }
  return 'Classmate can use the mouse and keyboard on macOS and Windows only.';
}
