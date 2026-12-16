// How the pill comes and goes (pure, tested in __tests__/pillMotion.test.ts).
// The old pill popped: the window jumped to its new size and place in one frame and the content snapped with it.
// Now the window never moves while the pill animates. It grows to its awake size first (transparent, so you can't
// see it), the pill slides down out of the top edge of the screen (on a Mac with a notch, out from behind the
// camera housing) and widens with a little spring; folding away runs the same path backwards, and only once that
// has finished does the window shrink back to the resting icon. Presence.tsx plays it; windows.ts places the window.

import type { TargetAndTransition } from 'motion/react';

export type Placement = 'top-center' | 'bottom-center' | 'bottom-right';

/** Gap between the menu bar (or the top edge) and the awake pill. */
export const TOP_GAP = 6;
/** The pill's own height (Presence.tsx h-[52px]) plus the root's padding: how far up it starts, fully hidden. */
const PILL_TRAVEL = 64;

/** Where the awake window's top edge goes, and how far down inside it the pill sits.
 *  Mac: the window starts at the very top of the screen, over the menu bar, so the pill can come out of the top
 *  edge (the notch). Elsewhere it starts at the top of the work area (below a top taskbar, if there is one). */
export function awakeTop(p: { platform: string; boundsY: number; workY: number }): { windowY: number; inset: number } {
  const menu = Math.max(0, p.workY - p.boundsY);
  if (p.platform === 'darwin' && menu > 0) return { windowY: p.boundsY, inset: menu + TOP_GAP };
  return { windowY: p.workY, inset: TOP_GAP };
}

/** The strip above the pill that covers the menu bar: clicks there go through to the menu bar (macOS only, where
 *  the window reaches over it). True when a pointer at window y should pass through. */
export const passesThrough = (y: number, inset: number, platform: string) => platform === 'darwin' && inset > TOP_GAP && y < inset - TOP_GAP;

type Target = TargetAndTransition;
export interface PillMotion {
  initial: Target;
  animate: Target;
  exit: Target;
  /** How long the fold-away takes, ms: Presence waits this long (plus a frame) at most before shrinking the window. */
  exitMs: number;
}

/** Springy on the way out of the edge, drawn in (no bounce) on the way back. */
export function pillMotion(placement: Placement, inset: number, reduced: boolean): PillMotion {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.16 } },
      exit: { opacity: 0, transition: { duration: 0.14 } },
      exitMs: 140,
    };
  }
  if (placement === 'top-center') {
    const hidden = -(inset + PILL_TRAVEL);
    return {
      // Starts about the notch's width and fully above the window's top edge, so it reads as coming out of it.
      initial: { y: hidden, scaleX: 0.52, scaleY: 0.86, opacity: 1 },
      animate: {
        y: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        transition: {
          y: { type: 'spring', stiffness: 420, damping: 30, mass: 0.9 },
          scaleX: { type: 'spring', stiffness: 320, damping: 27, delay: 0.05 },
          scaleY: { type: 'spring', stiffness: 380, damping: 26 },
        },
      },
      exit: {
        y: hidden,
        scaleX: 0.52,
        scaleY: 0.86,
        transition: { y: { duration: 0.3, ease: [0.55, 0, 0.75, 0.2], delay: 0.04 }, scaleX: { duration: 0.24, ease: [0.5, 0, 0.7, 0.3] }, scaleY: { duration: 0.24, ease: 'easeIn' } },
      },
      exitMs: 340,
    };
  }
  // Bottom placements: rise out of the Dock / taskbar side and sink back into it.
  return {
    initial: { y: 18, scale: 0.94, opacity: 0 },
    animate: { y: 0, scale: 1, opacity: 1, transition: { type: 'spring', stiffness: 460, damping: 32, opacity: { duration: 0.14 } } },
    exit: { y: 14, scale: 0.95, opacity: 0, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } },
    exitMs: 200,
  };
}

/** The pill's contents: in once the shape has mostly arrived, out before it starts to shrink, so the words never
 *  squash with it. */
export function contentMotion(reduced: boolean): { initial: Target; animate: Target; exit: Target } {
  if (reduced) return { initial: { opacity: 1 }, animate: { opacity: 1 }, exit: { opacity: 1 } };
  return {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: { duration: 0.16, delay: 0.14 } },
    exit: { opacity: 0, transition: { duration: 0.08 } },
  };
}
