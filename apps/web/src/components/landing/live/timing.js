// Where the journey stops, as places in the story (see story.js), and how the page's scroll maps onto them. The page's
// height, the scroll and the story all read it from here.
export const STOPS = [0, 0.42, 1.5, 2.5, 4.45, 5.5, 6.5, 7.42, 8.5, 10];
// screens of scrolling from one stop to the next
export const GAP = 1.4;
export const SCREENS = (STOPS.length - 1) * GAP;
// Scroll (in screens) to place. Around every stop there's a little slack, so a small nudge doesn't throw you out of it.
const SLACK = 0.14;
export const placeAt = (y) => { const s = Math.min(Math.max(y / GAP, 0), STOPS.length - 1), i = Math.min(Math.floor(s), STOPS.length - 2), k = Math.min(Math.max((s - i - SLACK) / (1 - 2 * SLACK), 0), 1); return STOPS[i] + (STOPS[i + 1] - STOPS[i]) * k; };
// For filming: how long to stay at each stop on the whole run (seconds), and the short cut of it: which stop, how far into its
// little scene to start, and how long to stay.
export const HOLD = [4.5, 7, 3.5, 8, 9.5, 14.5, 8.5, 4.5, 7, 6.5];
export const SHORT = [[3, 1.1, 3.2], [5, 6.5, 4.9], [6, 2.9, 3.1], [9, 0, 4.2]];
