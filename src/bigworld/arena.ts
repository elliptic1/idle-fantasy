// The battle arena clear-out (Todd, t401u/t402u: "Can we clear out the battle scene before the
// battle starts? ... that tree that's right in the middle of the fight"). When an encounter locks
// in, every prop standing in the corridor between the party and the foes, or within a small margin
// of any fighter, fades and shrinks out over ARENA_FADE seconds, and grows back once the fight is
// over and the party walks on. Purely visual: a mask the prop drawing consults, in party-relative
// ground units (side to the right, fwd ahead), the same frame as the battle stage (projection.ts).
// It never touches the simulation, pathing or the offline walk. The polish thread's backdrop ring
// (backdrop.ts, t415u) is drawn outside this mask on purpose: a clearing with trees around it.

export interface Spot { side: number; fwd: number }
export interface ArenaMask {
  /** The corridor: the fighters' side span (padded) from behind the party to beyond the foes. */
  x0: number; x1: number; y0: number; y1: number;
  /** Every fighter, each cleared within ARENA_MARGIN. */
  spots: Spot[];
}

/** Seconds for props to fade and shrink out when a fight locks in (and to grow back after). */
export const ARENA_FADE = 0.4;
/** Ground units kept clear around each fighter (feet to the edge of a big crown). */
export const ARENA_MARGIN = 0.9;
/** Ground units the corridor reaches past the outermost fighters, sideways and lengthways. */
export const CORRIDOR_PAD = 0.5;
/** Size a prop shrinks to as it goes (it fades to nothing on the way). */
export const ARENA_MIN_SCALE = 0.35;

/** The arena from the fighters' stage spots (null with nobody on stage). */
export function arenaMask(party: readonly Spot[], foes: readonly Spot[]): ArenaMask | null {
  const all = [...party, ...foes];
  if (!all.length) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const s of all) {
    x0 = Math.min(x0, s.side); x1 = Math.max(x1, s.side);
    y0 = Math.min(y0, s.fwd); y1 = Math.max(y1, s.fwd);
  }
  return { x0: x0 - CORRIDOR_PAD, x1: x1 + CORRIDOR_PAD, y0: y0 - CORRIDOR_PAD, y1: y1 + CORRIDOR_PAD, spots: all.map(s => ({ ...s })) };
}

/** Whether a prop standing at `p` is cleared for the fight. */
export function cleared(m: ArenaMask | null, p: Spot) {
  if (!m) return false;
  if (p.side >= m.x0 && p.side <= m.x1 && p.fwd >= m.y0 && p.fwd <= m.y1) return true;
  return m.spots.some(s => Math.hypot(p.side - s.side, p.fwd - s.fwd) <= ARENA_MARGIN);
}

/** The props cleared for a fight, by index into `props` (the test hook, and handy for debugging). */
export function clearedSet(m: ArenaMask | null, props: readonly Spot[]) {
  const out = new Set<number>();
  props.forEach((p, i) => { if (cleared(m, p)) out.add(i); });
  return out;
}

/**
 * Advance the clear-out (0 = props standing, 1 = cleared). It runs out while `fighting`; afterwards
 * it holds until the party walks on (`walking`), so nothing regrows under a victory pose.
 */
export function arenaStep(t: number, dt: number, fighting: boolean, walking: boolean, time = ARENA_FADE) {
  const dir = fighting ? 1 : walking ? -1 : 0;
  const v = t + dir * Math.max(0, dt) / time;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** How a cleared prop draws at clear-out `t`: eased opacity and scale (feet stay planted). */
export function arenaLook(t: number) {
  const e = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  return { alpha: 1 - e, scale: 1 - (1 - ARENA_MIN_SCALE) * e };
}
