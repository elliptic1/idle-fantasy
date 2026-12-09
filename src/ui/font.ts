// The UI's pixel font stack (pure: no CSS imports, so scene modules and tests can use it).
// Pixelify Sans (OFL, bundled via @fontsource) with Idle Symbols (tools/pixel-symbols.py) for
// the arrows, stars and checks it lacks, and Idle Digits (tools/pixel-digits.py) first for 0-9 only:
// Pixelify's 9 and 5 read as S and its 0 as O (t372u).
export const PIXEL_FONT = "'Idle Digits', 'Pixelify Sans', 'Idle Symbols', monospace";
