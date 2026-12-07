// Seeded, platform-independent randomness for quest generation (integer maths only).

/** FNV-1a 32-bit hash of a string. */
export function hashStr(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** mulberry32: small, fast, deterministic PRNG. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)],
    weighted: <T>(list: readonly (readonly [T, number])[]) => {
      const total = list.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [v, w] of list) { if ((r -= w) < 0) return v; }
      return list[list.length - 1][0];
    },
  };
}
export type Rng = ReturnType<typeof rng>;

/** Seed for a (world seed, scope, period) triple, e.g. (seed, town id, day key). */
export const periodSeed = (seed: number, scope: string, period: number) => hashStr(`${seed >>> 0}|${scope}|${period}`);
