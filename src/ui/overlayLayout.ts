// Where on-screen messages may go (Todd 2026-12-12, "these pop-up messages are always covering up
// something"). Pure geometry, no DOM: src/ui/overlayHost.ts measures the screen and asks these
// functions for a spot. The rules:
//  - a toast / banner never overlaps another blocker (a panel, the tab bar, the hint, the HUD, a
//    button floating in the world): it goes in the free vertical band the blockers leave;
//  - bottom-hugging by default (just above the tab bar, or just above an open panel);
//  - when an open panel leaves no band that is tall enough, the host shrinks that panel from its
//    top edge by exactly the missing height (sheetReserve), so the panel's bottom buttons stay
//    where they were and nothing is covered.

export interface Rect { left: number; top: number; right: number; bottom: number }

export const rectW = (r: Rect) => r.right - r.left;
export const rectH = (r: Rect) => r.bottom - r.top;

/**
 * A rect painted on the world canvas (logical px of its lw x lh bitmap) in screen px. The bitmap is
 * stretched to the canvas box (#world: width 100%, height to the nav bar's top), so each axis scales
 * on its own; `box` is canvas.getBoundingClientRect(), which already includes any CSS transform.
 */
export function canvasToScreen(r: { x: number; y: number; w: number; h: number }, box: Rect, lw = 180, lh = 320): Rect {
  const sx = rectW(box) / lw, sy = rectH(box) / lh;
  return { left: box.left + r.x * sx, top: box.top + r.y * sy, right: box.left + (r.x + r.w) * sx, bottom: box.top + (r.y + r.h) * sy };
}

/** Do two rects share any area? Touching edges do not count. */
export function intersects(a: Rect, b: Rect, slack = 0): boolean {
  return a.left < b.right - slack && b.left < a.right - slack && a.top < b.bottom - slack && b.top < a.bottom - slack;
}

/** Free vertical intervals of [lo, hi] once every blocker's [top, bottom] span is cut out (top to bottom). */
export function freeBands(lo: number, hi: number, blockers: readonly Pick<Rect, 'top' | 'bottom'>[]): [number, number][] {
  const spans = blockers.filter(b => b.bottom > lo && b.top < hi).map(b => [Math.max(lo, b.top), Math.min(hi, b.bottom)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let at = lo;
  for (const [t, b] of spans) {
    if (t > at) out.push([at, t]);
    at = Math.max(at, b);
  }
  if (at < hi) out.push([at, hi]);
  return out;
}

export interface BandInput {
  /** The vertical range banners may use (below the top safe area / HUD, above the bottom safe area). */
  lo: number; hi: number;
  /** Everything that must stay uncovered. Only the vertical span matters: banners are full width. */
  blockers: readonly Rect[];
  /** Banner height. */
  h: number;
  /** Clear space kept between a banner and a blocker. */
  gap?: number;
  /** Which end of a free band the banner hugs. */
  hug?: 'bottom' | 'top';
}
export type BandResult = { top: number } | { top: null; /** how much taller the best free band would need to be */ deficit: number };

/**
 * Where a banner of height h fits: in the lowest free band that is tall enough (hug = bottom), or
 * the highest (hug = top). Nothing fits: the missing height (the best band falls short by that much).
 */
export function placeBand(i: BandInput): BandResult {
  const gap = i.gap ?? 4;
  const padded = i.blockers.map(b => ({ top: b.top - gap, bottom: b.bottom + gap }));
  const bands = freeBands(i.lo, i.hi, padded).filter(([t, b]) => b - t >= i.h);
  if (!bands.length) {
    const best = Math.max(0, ...freeBands(i.lo, i.hi, padded).map(([t, b]) => b - t));
    return { top: null, deficit: Math.max(0, i.h - best) };
  }
  const bottom = (i.hug ?? 'bottom') === 'bottom';
  const [t, b] = bottom ? bands[bands.length - 1] : bands[0];
  return { top: bottom ? b - i.h : t };
}

/**
 * A big centred card (the item reveal): the free band that fits it best, as near the preferred
 * vertical centre as possible. Null when no band is tall enough.
 */
export function placeCard(i: { lo: number; hi: number; blockers: readonly Rect[]; h: number; prefer: number; gap?: number }): number | null {
  const gap = i.gap ?? 6;
  const bands = freeBands(i.lo, i.hi, i.blockers.map(b => ({ top: b.top - gap, bottom: b.bottom + gap }))).filter(([t, b]) => b - t >= i.h);
  let best: number | null = null;
  for (const [t, b] of bands) {
    const top = Math.min(Math.max(i.prefer - i.h / 2, t), b - i.h);
    if (best === null || Math.abs(top + i.h / 2 - i.prefer) < Math.abs(best + i.h / 2 - i.prefer)) best = top;
  }
  return best;
}

/**
 * How much an open panel (bottom anchored, its top edge free to move down) must shrink so a banner
 * of height h fits between the HUD and the panel. sheetTop is where the panel's top edge would be
 * without shrinking; hudBottom is the HUD's lower edge. The panel's CSS keeps its top edge cssGap
 * below the HUD, and shrinking by r moves that limit down by r.
 */
export function sheetReserve(hudBottom: number, sheetTop: number, h: number, gap = 4, cssGap = 8): number {
  const needed = hudBottom + h + 2 * gap;
  return sheetTop >= needed ? 0 : needed - (hudBottom + cssGap);
}

/**
 * How tall an open panel would be with no toast above it (the input to sheetReserve), from what can
 * be measured while it is open: its height now, its content's visible and full heights, and the cap
 * it is held to now (CSS max-height, already lowered by any reserve). A panel that stretches to fill
 * its window (the Heroes panel: the hero's picture takes the spare room) has no overflow to measure,
 * so its height only ever says how tall it is allowed to be: shrinking it for a toast would read as
 * "short panel, no toast room needed", the reserve would go, it would grow back, and so on, flashing
 * bigger and smaller for as long as the toast stayed (Todd 2026-12-27). A panel at its cap is taken
 * to want the whole window (fullCap), which holds the reserve steady.
 */
export function sheetNaturalHeight(m: { height: number; clientH: number; scrollH: number; cap: number; fullCap: number }): number {
  const natural = m.height - m.clientH + m.scrollH;
  return m.height >= m.cap - 1 ? Math.max(natural, m.fullCap) : natural;
}

/** The kinds of screen takeover; which of them hold a message back or let it through. */
export type Surface = 'world' | 'sheet' | 'hero' | 'map-full' | 'modal' | 'blocking';

/** Highest-precedence surface from the set of flags. */
export function surfaceOf(f: { blocking?: boolean; modal?: boolean; away?: boolean; mapFull?: boolean; hero?: boolean; sheet?: boolean }): Surface {
  // The "While you were away" window is a sheet, but it is a report the player must collect: a blocking modal.
  return f.blocking ? 'blocking' : f.modal ? 'modal' : f.away ? 'modal' : f.mapFull ? 'map-full' : f.hero ? 'hero' : f.sheet ? 'sheet' : 'world';
}

/** Toasts wait (their clocks stop) behind a full takeover: the title, a cutscene, a modal window. */
export const holdsToasts = (s: Surface) => s === 'blocking' || s === 'modal';
/** Big pop-ups (item cards, monster banners) wait behind every panel, not only takeovers. */
export const holdsPopups = (s: Surface) => s !== 'world';

/** Windows that queue behind each other instead of stacking (PixelModal). */
export class ModalQueue<T> {
  private open: T | null = null;
  private waiting: T[] = [];
  /** Offer a window: true = open it now, false = it waits. */
  request(w: T): boolean {
    if (!this.open) { this.open = w; return true; }
    this.waiting.push(w);
    return false;
  }
  /** A window closed (or was withdrawn while waiting): the next one to open, if any. */
  release(w: T): T | null {
    const i = this.waiting.indexOf(w);
    if (i >= 0) { this.waiting.splice(i, 1); return null; }
    if (this.open !== w) return null;
    this.open = this.waiting.shift() ?? null;
    return this.open;
  }
  get current() { return this.open; }
  get pending() { return this.waiting.length; }
}

