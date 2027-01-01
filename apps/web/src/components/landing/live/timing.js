// The page's one scene has five moments, 0 to 4 (see scene.js). The section's height and the scroll both read these.
export const MOMENTS = 5;
// screens of scrolling from one moment to the next
export const GAP = 0.5;
export const SCREENS = (MOMENTS - 1) * GAP;
// For filming (G): when the picture starts to move on to each moment and when it gets there, in seconds. It matches the 15 seconds
// the page has in the pitch: what Classmate is, the missed day, the notes, the lesson, ready.
export const TAKE = [[2.9, 4.4], [6.1, 7.6], [9.1, 11.0], [12.9, 14.0]];
export const TAKE_END = 15.6;
