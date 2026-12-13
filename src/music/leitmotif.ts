// The heroes' leitmotif and its transformations.
//
// Original (C major, 4/4, eighth = 1 unit), two bars:
//
//   C4 q   G4 q   F4 e E4 e  F4 q | G4 q.  A4 e  G4 q  (rest q)
//   1      5      4    3     4      5      6     5
//
// A rising perfect fifth (the "call to adventure"), a turning figure that
// leans back toward the fifth, and a hopeful upper-neighbour sigh (6-5).
// Every theme quotes it transformed; see docs/music-design.md.

/** Diatonic scale steps above the tonic (0-based). */
export const HERO_STEPS = [0, 4, 3, 2, 3, 4, 5, 4] as const;
/** Rhythm in eighth-note units; sums to 14, plus a 2-unit rest = 2 bars of 4/4. */
export const HERO_RHYTHM = [2, 2, 1, 1, 2, 3, 1, 2] as const;

export interface HeroOpts {
  /** Steps per rhythm unit (eighth note). 1 = eighths on a 2-steps-per-quarter grid. */
  unit?: number;
  /** Replace the rhythm (in units); length must match the notes taken. */
  rhythm?: number[];
  /** Melodic inversion around the first note. */
  invert?: boolean;
  /** Retrograde (play backwards). */
  retro?: boolean;
  /** Diatonic shift of the whole motif (e.g. 4 = start on the 5th). */
  start?: number;
  /** Keep only the first n notes (fragmentation). */
  take?: number;
  /** Trailing rest in units (default 2). */
  tail?: number;
  /** Semitone alterations per note index (e.g. {1: -1} flattens the 5th to a tritone). */
  chroma?: Record<number, number>;
  /** Scale length of the target mode (7 heptatonic, 6 whole-tone, 8 octatonic, 5 pentatonic). */
  scaleLen?: number;
  /** Interval stretch: multiply every interval from the first note (1 = original). */
  stretch?: number;
}

/** Format a diatonic step (0-based, may be negative) as a degree token. */
export function stepToken(step: number, n = 7, chroma = 0): string {
  const deg = ((step % n) + n) % n;
  const oct = Math.floor(step / n);
  const acc = chroma > 0 ? '#' : chroma < 0 ? 'b' : '';
  return acc + String(deg + 1) + (oct > 0 ? "'".repeat(oct) : ','.repeat(-oct));
}

/** The leitmotif as degree tokens (see compose.ts token grammar). */
export function hero(o: HeroOpts = {}): string {
  const unit = o.unit ?? 1;
  const n = o.scaleLen ?? 7;
  let steps: number[] = HERO_STEPS.slice(0, o.take ?? HERO_STEPS.length);
  let rhythm: number[] = o.rhythm ? o.rhythm.slice() : HERO_RHYTHM.slice(0, steps.length);
  if (rhythm.length !== steps.length) throw new Error('hero(): rhythm length mismatch');
  if (o.stretch) steps = steps.map(s => Math.round(s * o.stretch!));
  if (o.invert) steps = steps.map(s => -s);
  const chroma = steps.map((_, i) => o.chroma?.[i] ?? 0);
  if (o.retro) { steps.reverse(); rhythm.reverse(); chroma.reverse(); }
  const start = o.start ?? 0;
  const toks = steps.map((s, i) => `${stepToken(s + start, n, chroma[i])}:${rhythm[i] * unit}`);
  const tail = (o.tail ?? 2) * unit;
  if (tail > 0) toks.push(`r:${tail}`);
  return toks.join(' ');
}

/** Total length in steps of a token string (handy for sanity checks in themes). */
export function tokenSteps(src: string): number {
  let n = 0;
  for (const t of src.replace(/\|/g, ' ').trim().split(/\s+/)) {
    if (!t) continue;
    const m = /:(\d+)$/.exec(t);
    n += m ? Number(m[1]) : 1;
  }
  return n;
}
