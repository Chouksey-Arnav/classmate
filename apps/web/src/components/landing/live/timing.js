// How many screens of scrolling each of the six places gets. The page's height and the story both read it from here.
export const LONG = [1.0, 1.5, 1.9, 1.8, 1.6, 1.0];
export const SCREENS = LONG.reduce((a, b) => a + b, 0);
