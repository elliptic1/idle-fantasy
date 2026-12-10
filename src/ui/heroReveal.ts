// Hero screen "reveal" (Todd: "I had to scroll down to see [Job level up], so the character was off
// screen. So when I tapped it and the character changed, I didn't get to see it."). After Level up,
// Job level up or Change job the Hero screen scrolls back up to the stage, then plays, in order:
//   flash (the old look whitens) -> swap to the new look with a small hop -> sparkles -> floating text.
// Pure pieces live here (what changed, the timeline, the sparkle burst) so they can be tested.

/** What the reveal compares: one hero's look-affecting progress. */
export interface HeroSnap { level: number; job: number; jl: number; adult: boolean }

export type RevealKind = 'job' | 'jl' | 'level' | 'adult';
export interface Reveal { kind: RevealKind; text: string }

/** What changed between two snapshots of the same hero (null: nothing to celebrate). */
export function revealFor(a: HeroSnap | undefined, b: HeroSnap, jobName: string): Reveal | null {
  if (!a) return null;
  if (a.job !== b.job) return { kind: 'job', text: `${jobName}!` };
  if (a.adult !== b.adult && b.adult) return { kind: 'adult', text: `${jobName}!` };
  if (b.jl > a.jl) return { kind: 'jl', text: `Job Lv ${b.jl}!` };
  if (b.level > a.level) return { kind: 'level', text: `Lv ${b.level}!` };
  return null;
}

/** Timeline, in ms from the moment the stage is back on screen. */
export const REVEAL = {
  /** Longest wait for the smooth scroll back to the top. */
  scrollMax: 650,
  /** The old look whitens over this long, then swaps. */
  swap: 220,
  /** Hop after the swap. */
  hop: 340,
  /** The flash fades out after the swap. */
  flashOut: 260,
  /** Sparkles start a moment after the swap and live this long. */
  sparkAt: 40,
  sparkLife: 950,
  /** Floating text. */
  textAt: 160,
  textLife: 1400,
  /** Reduced motion: an instant swap and a short highlight. */
  calmLife: 900,
} as const;

export interface RevealFrame {
  /** 0..1: how white the hero is (and how bright the stage flash). */
  flash: number;
  /** Sprite px the hero is lifted. */
  hop: number;
  /** The new look is showing. */
  swapped: boolean;
  /** ms into the sparkle burst (<0: not yet; >= sparkLife: over). */
  sparkT: number;
  /** The floating text should be up. */
  text: boolean;
  done: boolean;
}

/** The reveal at time t (ms since the stage came back on screen). */
export function revealFrame(t: number, calm = false): RevealFrame {
  if (calm) {
    // No motion: the new look at once, a soft highlight that fades, the words held still.
    const f = t < REVEAL.calmLife ? 0.25 * (1 - t / REVEAL.calmLife) : 0;
    return { flash: f, hop: 0, swapped: true, sparkT: -1, text: t < REVEAL.textLife, done: t >= REVEAL.textLife };
  }
  const s = REVEAL.swap;
  const swapped = t >= s;
  const flash = !swapped ? Math.max(0, t) / s : Math.max(0, 1 - (t - s) / REVEAL.flashOut);
  const ht = (t - s) / REVEAL.hop;
  const hop = swapped && ht < 1 ? Math.round(Math.sin(ht * Math.PI) * 7) : 0;
  const sparkT = t - s - REVEAL.sparkAt;
  const textT = t - s - REVEAL.textAt;
  const end = s + Math.max(REVEAL.sparkAt + REVEAL.sparkLife, REVEAL.textAt + REVEAL.textLife);
  return { flash, hop, swapped, sparkT, text: textT >= 0 && textT < REVEAL.textLife, done: t >= end };
}

export interface Spark { x: number; y: number; vx: number; vy: number; color: string; size: number; delay: number }

/** A deterministic burst of sparkles around the hero (sprite px, relative to the body's middle). */
export function sparkBurst(n: number, w: number, h: number, colors: readonly string[], seed = 1): Spark[] {
  let s = seed >>> 0 || 1;
  const rnd = () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0; return s / 4294967296; };
  const out: Spark[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rnd() * 0.6;
    const sp = 30 + rnd() * 45;
    out.push({
      x: Math.cos(a) * w * 0.25, y: Math.sin(a) * h * 0.3,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 25,
      color: colors[k % colors.length], size: rnd() < 0.35 ? 2 : 1, delay: rnd() * 180,
    });
  }
  return out;
}

/** Where sparkle `p` is at `t` ms into the burst, and how visible (0..1). */
export function sparkAt(p: Spark, t: number) {
  const u = (t - p.delay) / 1000;
  if (u < 0) return null;
  const life = REVEAL.sparkLife / 1000 - p.delay / 1000;
  if (u >= life) return null;
  return { x: p.x + p.vx * u, y: p.y + p.vy * u + 40 * u * u, a: 1 - u / life };
}
