// World Map: where the tapped-spot card sits over the globe (Todd: "I would have to scroll down to
// see what I just tapped on"). The card is overlaid on the globe itself so it is always on screen
// with the globe; it sits along the bottom edge, and flips to the top edge when the pin is in the
// lower part of the globe so it never hides the spot it describes.

export type TapCardSide = 'top' | 'bottom';

export interface TapCardLayout {
  side: TapCardSide;
  /** Move the pin this far (CSS px, negative = up) to get it out from under the card; 0 = fine. */
  nudge: number;
}

/**
 * Where the card goes, from the pin's y on the globe (CSS px, 0 = top; null = far side), the
 * globe's height and the card's height. The card stays where it is while the pin is clear of it
 * (so it never flaps as the globe is dragged), moves to the other edge when it would cover the pin,
 * and when it is too tall to avoid the pin at either edge (a small phone), it stays at the bottom
 * and asks for the globe to be turned so the pin sits in the middle of the strip left above it.
 */
export function tapCardLayout(pinY: number | null, globeH: number, cardH: number, current: TapCardSide = 'bottom', margin = 12): TapCardLayout {
  if (pinY === null || cardH <= 0 || globeH <= 0) return { side: current, nudge: 0 };
  const underBottom = pinY > globeH - cardH - margin;
  const underTop = pinY < cardH + margin;
  if (current === 'bottom' && !underBottom) return { side: 'bottom', nudge: 0 };
  if (current === 'top' && !underTop) return { side: 'top', nudge: 0 };
  if (!underTop) return { side: 'top', nudge: 0 };
  if (!underBottom) return { side: 'bottom', nudge: 0 };
  return { side: 'bottom', nudge: (globeH - cardH) / 2 - pinY };
}

/** "1,234 tiles away" / "here", for the card's distance line. */
export function tilesAway(tiles: number): string {
  if (tiles < 3) return 'You are here';
  return `${Math.round(tiles).toLocaleString('en-US')} tiles away`;
}
