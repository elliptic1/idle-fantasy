// The zoom slider's scale (Todd 2026-12-27): one line from the low chase camera, through the close and wide
// chase views, up the scout camera's stops to the high bird's-eye view. In "stops": 0 is closest. The map is not
// on it, so no drag can open it. Pure math; world.ts reads and sets its cameras with it, src/ui/hudTools.ts draws it.
import { LEVEL } from './scoutcam';
import { ZOOM_CHASE } from './view3d';

/** Chase zoom a doubling of the view takes (world.zoomBy). */
export const ZOOM_OCTAVE = 0.8;
/** The scale's length for the chase camera alone, and all of it: a pinch that halves the fingers' spread goes 1. */
export const CHASE_SPAN = (1 - ZOOM_CHASE) / ZOOM_OCTAVE, ZOOM_SPAN = CHASE_SPAN + LEVEL.high;
/** Where the − and + ends step to: low chase, close, wide, hilltop, bird's-eye, sky, high. */
export const ZOOM_STOPS = [0, (0 - ZOOM_CHASE) / ZOOM_OCTAVE, CHASE_SPAN, ...[1, 2, 3, LEVEL.high].map(l => CHASE_SPAN + l)];

/** Place on the scale of chase zoom `zoom` and scout level `level`. */
export const zoomPlace = (zoom: number, level: number) =>
  level > 0 ? CHASE_SPAN + Math.min(LEVEL.high, level) : Math.max(0, Math.min(CHASE_SPAN, (zoom - ZOOM_CHASE) / ZOOM_OCTAVE));

/** The chase zoom and scout level at `place` (kept on the scale). */
export function zoomFrom(place: number): { zoom: number; level: number } {
  const v = Math.max(0, Math.min(ZOOM_SPAN, place));
  return { zoom: Math.min(1, ZOOM_CHASE + v * ZOOM_OCTAVE), level: Math.max(0, v - CHASE_SPAN) };
}

/** The next stop out (`dir` 1) or in (-1) from `place`; the end of the scale when there is none. */
export const zoomStep = (place: number, dir: 1 | -1) =>
  dir > 0 ? ZOOM_STOPS.find(s => s > place + 0.05) ?? ZOOM_SPAN : [...ZOOM_STOPS].reverse().find(s => s < place - 0.05) ?? 0;
