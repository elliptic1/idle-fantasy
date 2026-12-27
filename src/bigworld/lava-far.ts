// Lava seen from afar (Todd 2026-12-27, from the airship: "the lava is not being drawn far enough away").
// The tile chart ends 80 tiles from the party and the far heightfield's cells are 16 tiles across, too
// coarse for a lava pool. This keeps the lava of the ground in view as small world-anchored masks
// (gen.ts lavaBlock: the same pools, rivers and Molten Sea as the tiles) with averaged levels of detail, so a
// pixel that covers many tiles gets their share of lava, not one tile picked at random (sparkle). Blocks are
// made a little per frame, nearest first, and glow in over a few frames. Pure: no DOM.
import { LAVA_BLOCK, lavaBlockStale, lavaBlockSteps, type LavaBlock } from './gen';
import { N } from './sphere';

const B = LAVA_BLOCK, LEVELS = Math.log2(B) + 1, PER_FACE = N / B;
/** Lava is drawn this far out (tiles), melting into the ground's own colour over the last part. */
export const LAVA_FAR = 1500, LAVA_FADE = 900;
/** Frames a new block takes to glow in. */
const GLOW_IN = 24;
/** Milliseconds of block making per frame, and blocks kept (each ~5 KB). */
const BUILD_MS = 2, KEEP = 900;

interface Block { b: LavaBlock; /** share of lava 0..255 per cell, level by level (64x64, 32x32 .. 1) */ mip: Uint8Array[]; born: number; checked: number; used: number }
const EMPTY: Uint8Array[] = [];

export class LavaFar {
  private blocks = new Map<number, Block>();
  private want = new Map<number, number>();
  private frame = 0;
  // The last block looked up: rows of pixels ask for the same one again and again.
  private lastKey = -1; private last: Block | null = null;
  /** The block being made, a slice at a time across frames. */
  private job: { key: number; steps: Generator<void, LavaBlock, void> } | null = null;
  constructor(readonly seed: number) {}

  /** Start of a frame. */
  begin() { this.frame++; this.want.clear(); this.lastKey = -1; }

  private block(face: number, bx: number, by: number, d: number): Block | null {
    const key = (face * PER_FACE + bx) * PER_FACE + by;
    if (key === this.lastKey) return this.last;
    let e = this.blocks.get(key) ?? null;
    if (e && e.checked !== this.frame) {
      e.checked = e.used = this.frame;
      // (Made again in place: what changed is a pool, not the whole block.)
      if (lavaBlockStale(this.seed, e.b)) this.ask(key, d);
    }
    if (!e) this.ask(key, d);
    this.lastKey = key; this.last = e;
    return e;
  }
  private ask(key: number, d: number) { const o = this.want.get(key); if (o === undefined || d < o) this.want.set(key, d); }

  /** Level-l share (0..255) at face tile (x, y), blended between cell middles; outside a made block: 0. */
  private at(face: number, l: number, x: number, y: number, d: number) {
    const s = 1 / (1 << l), n = B >> l, fx = x * s - 0.5, fy = y * s - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
    const bx = Math.floor(ix / n), by = Math.floor(iy / n), cx = ix - bx * n, cy = iy - by * n;
    if (cx < n - 1 && cy < n - 1) {
      if (bx < 0 || by < 0 || bx >= PER_FACE || by >= PER_FACE) return 0;
      const e = this.block(face, bx, by, d);
      if (!e || !e.b.any) return 0;
      const m = e.mip[l], k = cy * n + cx, w = Math.min(1, (this.frame - e.born) / GLOW_IN);
      return ((m[k] * (1 - u) + m[k + 1] * u) * (1 - v) + (m[k + n] * (1 - u) + m[k + n + 1] * u) * v) * w;
    }
    return (this.cell(face, l, ix, iy, d) * (1 - u) + this.cell(face, l, ix + 1, iy, d) * u) * (1 - v)
      + (this.cell(face, l, ix, iy + 1, d) * (1 - u) + this.cell(face, l, ix + 1, iy + 1, d) * u) * v;
  }
  private cell(face: number, l: number, ix: number, iy: number, d: number) {
    const n = B >> l, bx = Math.floor(ix / n), by = Math.floor(iy / n);
    if (bx < 0 || by < 0 || bx >= PER_FACE || by >= PER_FACE) return 0;
    const e = this.block(face, bx, by, d);
    return e && e.b.any ? e.mip[l][(iy - by * n) * n + ix - bx * n] * Math.min(1, (this.frame - e.born) / GLOW_IN) : 0;
  }

  /** Share of lava (0..1) in the ground 8 to 16 tiles round face tile (x, y): the light it throws, and whether to look closer at all. */
  halo(face: number, x: number, y: number, d: number) { return this.at(face, 3, x, y, d) / 255; }

  /**
   * Share of lava (0..1) in a patch `w` tiles across round face tile (x, y), stretched to `len` tiles along
   * the unit direction (ax, ay): a pixel of ground seen at a slant. d: how far off (which blocks come first).
   */
  share(face: number, x: number, y: number, w: number, len: number, ax: number, ay: number, d: number) {
    const n = len > 2.4 * w && len > 2.4 ? 3 : len > 1.5 * w && len > 1.5 ? 2 : 1, size = Math.max(1, w, len / n);
    const l = Math.min(LEVELS - 1, Math.log2(size)), l0 = l | 0, u = l - l0;
    let sum = 0;
    for (let k = 0; k < n; k++) {
      const o = ((k + 0.5) / n - 0.5) * len, px = x + ax * o, py = y + ay * o, a = this.at(face, l0, px, py, d);
      sum += u > 0.1 && l0 < LEVELS - 1 ? a + (this.at(face, l0 + 1, px, py, d) - a) * u : a;
    }
    return sum / (n * 255);
  }

  /** Is the block of face tile (x, y) made (its shares known)? */
  ready(face: number, x: number, y: number) {
    return this.blocks.has((face * PER_FACE + Math.floor(x / B)) * PER_FACE + Math.floor(y / B));
  }

  /** End of a frame: make the blocks it missed, nearest first, for up to `ms`. `now`: no glowing in (the first frame, tests). */
  build(ms = BUILD_MS, now = false) {
    const t0 = performance.now(), next = [...this.want].sort((a, b) => b[1] - a[1]);
    for (;;) {
      if (!this.job) {
        const w = next.pop();
        if (!w) break;
        const key = w[0], by = key % PER_FACE, r = (key - by) / PER_FACE, bx = r % PER_FACE;
        this.job = { key, steps: lavaBlockSteps(this.seed, (r - bx) / PER_FACE, bx, by) };
      }
      const s = this.job.steps.next();
      if (s.done) {
        const key = this.job.key, b = s.value, old = this.blocks.get(key);
        this.job = null;
        for (let k = next.length - 1; k >= 0; k--) if (next[k][0] === key) next.splice(k, 1);   // (finished from an earlier frame)
        this.blocks.set(key, { b, mip: b.any ? mips(b.mask) : EMPTY, born: old ? old.born : now ? -1e9 : this.frame, checked: this.frame, used: this.frame });
      }
      if (performance.now() - t0 >= ms) break;
    }
    if (this.blocks.size > KEEP) for (const [key, e] of this.blocks) {
      if (e.used < this.frame - 60) this.blocks.delete(key);
      if (this.blocks.size <= KEEP * 0.8) break;
    }
  }
  get size() { return this.blocks.size; }
}

/** Averages of the mask over 1, 2, 4 .. 64 tiles. */
function mips(mask: Uint8Array): Uint8Array[] {
  const out = [Uint8Array.from(mask, v => v * 255)];
  for (let n = B / 2; n >= 1; n /= 2) {
    const p = out[out.length - 1], m = new Uint8Array(n * n), q = n * 2;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = y * 2 * q + x * 2; m[y * n + x] = (p[k] + p[k + 1] + p[k + q] + p[k + q + 1] + 2) >> 2; }
    out.push(m);
  }
  return out;
}
