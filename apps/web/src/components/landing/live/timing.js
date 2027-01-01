// Where the story stops, as places in it (see story.js), and how the page's scroll maps onto them. The section's height, the
// scroll and the story all read it from here.
export const STOPS = [0, 1, 2, 3, 4.5, 5.48, 7];
// screens of scrolling from one stop to the next
export const GAP = 1.0;
export const SCREENS = (STOPS.length - 1) * GAP;
// Scroll (in screens) to place. Around every stop there's a little slack, so a small nudge doesn't throw you out of it.
const SLACK = 0.12;
export const placeAt = (y) => { const s = Math.min(Math.max(y / GAP, 0), STOPS.length - 1), i = Math.min(Math.floor(s), STOPS.length - 2), k = Math.min(Math.max((s - i - SLACK) / (1 - 2 * SLACK), 0), 1); return STOPS[i] + (STOPS[i + 1] - STOPS[i]) * k; };
// For filming (G): how long to stay on the first screen, on the part under it and at each stop of the story, in seconds.
export const TOP = [19.5, 9];
export const HOLD = [5.5, 7, 7, 6, 13, 7.5, 6.5];
// The short cut of it (Shift and G), cut to the four beats of the pitch: which stop (-1 is the first screen), how far into its
// little scene to start, and how long to stay.
export const SHORT = [[0, 0.6, 2.7], [2, 0.2, 5], [3, 0.2, 4], [6, 0, 3.4]];
// how long each of the four things on the first screen takes, in seconds
export const BEAT = 5;
