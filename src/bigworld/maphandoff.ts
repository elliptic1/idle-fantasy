// Pinch between the world and the full-screen World Map (2026-12-11, Todd: "if I go out far enough,
// it turns into the full-screen map ... or just zoom back in until it turns into the game again").
//
// The world side pulls out through the scout camera (scoutcam.ts: walking 0, hilltop 1, bird's-eye 2,
// sky 3, high 4, the map 5). A pull that settles past MAP_ENTER opens the map on the very view the camera ends
// on (mapfade.ts, 2026-12-22), and pinching back in past that by MAP_BACK comes down to the world again. A map
// opened any other way zooms on in to its closest view and leaves MAP_EXIT past that. A map zoomed in on anything
// but the party (the ship, a town) just stops at its closest view (IDLE-128, Todd 2026-12-25).
// Either way back lands at the high view (level 4, well under MAP_ENTER). Each switch starts a cooldown during which the other way is refused, so the
// tail of a pinch or a finger wobbling near either threshold can never flip the view back and forth.
// Pure state on an injectable clock (seconds; wall time by default, since the world's update loop
// pauses in places the map can still be open); scoutcam.ts (world side) and main.ts (map side) drive it.

/** Scout level a pull-out must settle beyond to open the map (high, the closest stop, is 4). */
export const MAP_ENTER = 4.4;
/** Pinch-in factor past the map's closest zoom that returns to the world. */
export const MAP_EXIT = 1.6;
/** The same past the view the world handed over, while the party is still in it. */
export const MAP_BACK = 1.2;
/** Seconds after either switch during which the other way is refused. */
export const MAP_COOLDOWN = 0.8;

export type HandoffMode = 'world' | 'map';

const wallClock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

export class MapHandoff {
  mode: HandoffMode = 'world';
  /** Clock time (s) until which a switch is refused. */
  private until = -Infinity;
  /** How far (as a zoom factor) the map has been pinched in past its closest zoom. */
  private over = 1;

  constructor(private readonly now: () => number = wallClock) {}

  get cooling() { return this.now() < this.until; }
  private cool() { this.until = this.now() + MAP_COOLDOWN; }

  /** World side: a pull-out settled at scout level `goal`. True: open the map now. */
  wantsMap(goal: number) { return this.mode === 'world' && !this.cooling && goal > MAP_ENTER; }

  /** The map is showing (whichever way it was opened). */
  opened() {
    if (this.mode !== 'map') this.cool();
    this.mode = 'map'; this.over = 1;
  }

  /** The map closed by some other path (Back, a tab, the close button): the world is showing. */
  closed() {
    if (this.mode === 'map') this.cool();
    this.mode = 'world'; this.over = 1;
  }

  /**
   * Map side: a pinch or wheel step asks to go from zoom `zoom` to `next` (the map's closest is `max`).
   * Returns the zoom to show, and `exit` once the pinch in past `max` has gone far enough (the caller
   * then closes the map and shows the world). `past` Infinity: not zooming in on the party, never an exit.
   */
  mapZoom(zoom: number, next: number, max: number, min = 0, past = MAP_EXIT): { zoom: number; exit: boolean } {
    const at = Math.max(min, Math.min(max, next));
    // Only a pinch that keeps going in from the closest zoom counts; any step back out starts over.
    if (zoom >= max && next > max && zoom > 0) this.over *= next / zoom;
    else this.over = 1;
    if (this.cooling || this.mode !== 'map' || past === Infinity) this.over = 1;
    if (this.over > past) {
      this.mode = 'world'; this.cool(); this.over = 1;
      return { zoom: at, exit: true };
    }
    return { zoom: at, exit: false };
  }
}
