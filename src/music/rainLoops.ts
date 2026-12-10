// Pre-rendered rain stems: long, seamless, stereo loops built sample by sample, so keeping the rain
// going costs the main thread nothing (an AudioBufferSourceNode with loop=true plays them on the
// audio thread) and a busy frame can never make it stutter.
//
// Real rain is not hiss: it is thousands of separate impacts. Each stem is a sum of
//   wash      pink noise, band-limited, breathing slowly (the far-off rain on everything)
//   rumble    brown noise under ~250 Hz (rain on distant fields and trees)
//   ticks     tiny pitched clicks, 0.4-3 ms, 1.5-9 kHz: drops on leaves, stone, tiles
//   splats    short resonant noise bursts, 8-30 ms: heavier drops on foliage and ground
//   plinks    drops into puddles: a sine whose pitch jumps upward as the bubble rings
//   drips     heavier, lower drips off eaves and branches
// with random pitch, loudness, pan and timing. Every event wraps around the loop end, filters are
// run twice so their state carries across the seam, and slow modulation uses whole cycles per loop,
// so the last sample flows into the first with no click and no gap.

export type StemId = 'field' | 'heavy' | 'roof' | 'drip' | 'wind';

export interface Stem { id: StemId; sampleRate: number; left: Float32Array; right: Float32Array }

/** Loop length per stem (seconds): long enough that the repeat is not noticeable. */
export const STEM_SECONDS: Record<StemId, number> = { field: 30, heavy: 30, roof: 30, drip: 24, wind: 20 };
/** Every stem is normalised to this RMS (about -20 dBFS) so the mix levels are predictable. */
export const STEM_RMS = 0.1;
/** Rain is mostly below 10 kHz: 22.05 kHz keeps a 30 s stereo stem at about 5 MB. */
export const STEM_RATE = 22050;

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }
function biquad(type: 'lowpass' | 'highpass' | 'bandpass', f: number, q: number, sr: number): Biquad {
  const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (type === 'lowpass') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
  else if (type === 'highpass') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
  else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * cs) / a0, a2: (1 - al) / a0 };
}

/** Filter in place, circularly: a first pass warms the state up on the loop's own tail. */
function filterLoop(x: Float32Array, fs: Biquad[]): void {
  const st = fs.map(() => [0, 0, 0, 0]);
  const run = (write: boolean) => {
    for (let i = 0; i < x.length; i++) {
      let v = x[i];
      for (let k = 0; k < fs.length; k++) {
        const f = fs[k], s = st[k];
        const y = f.b0 * v + f.b1 * s[0] + f.b2 * s[1] - f.a1 * s[2] - f.a2 * s[3];
        s[1] = s[0]; s[0] = v; s[3] = s[2]; s[2] = y;
        v = y;
      }
      if (write) x[i] = v;
    }
  };
  run(false);
  run(true);
}

function pinkNoise(n: number, rnd: () => number): Float32Array {
  const d = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  // Two passes so the slowest pole has settled by the time the samples we keep begin.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      if (pass) d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }
  return seamless(d, 512);
}

function brownNoise(n: number, rnd: () => number): Float32Array {
  const d = new Float32Array(n);
  let last = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      last = (last + 0.02 * (rnd() * 2 - 1)) / 1.02;
      if (pass) d[i] = last * 3.5;
    }
  }
  return seamless(d, 512);
}

/**
 * Raw noise is generated linearly, so its end does not lead into its start. Make an (n - m)-sample
 * loop whose first m samples crossfade (equal power) from the natural continuation of the end,
 * d[N..N+m), into the original start: the sample after the last one is exactly what would have come
 * next, so the seam is continuous and the level stays even.
 */
function seamless(d: Float32Array, m: number): Float32Array {
  const N = d.length - m;
  const out = d.slice(0, N);
  for (let j = 0; j < m; j++) {
    const k = j / m;
    out[j] = d[j] * Math.sin(k * Math.PI / 2) + d[N + j] * Math.cos(k * Math.PI / 2);
  }
  return out;
}

class Mix {
  readonly n: number;
  readonly L: Float32Array;
  readonly R: Float32Array;
  constructor(readonly sr: number, seconds: number) {
    this.n = Math.round(sr * seconds);
    this.L = new Float32Array(this.n);
    this.R = new Float32Array(this.n);
  }
  /** Add a mono signal at sample `at` (wrapping round the loop) with an equal-power pan -1..1. */
  add(sig: Float32Array, at: number, gain: number, pan: number): void {
    const a = (pan + 1) * Math.PI / 4, gl = Math.cos(a) * gain, gr = Math.sin(a) * gain;
    const n = this.n;
    let j = ((at % n) + n) % n;
    for (let i = 0; i < sig.length; i++) {
      this.L[j] += sig[i] * gl;
      this.R[j] += sig[i] * gr;
      if (++j === n) j = 0;
    }
  }
  /** Add a whole-loop bed (same length as the loop) with a per-channel gain. */
  bed(l: Float32Array, r: Float32Array, gain: number, mod?: (i: number) => number): void {
    for (let i = 0; i < this.n; i++) {
      const g = gain * (mod ? mod(i) : 1);
      this.L[i] += l[i % l.length] * g;
      this.R[i] += r[i % r.length] * g;
    }
  }
}

/** Fit a noise loop to the stem length (noise beds are generated a little long, then trimmed). */
function fit(d: Float32Array, n: number): Float32Array {
  if (d.length === n) return d;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = d[i % d.length];
  return out;
}

/** Slow "breathing" with whole cycles per loop (seamless): 1 ± depth. */
function breath(n: number, depth: number, cycles: number[], phase: number) {
  return (i: number) => {
    let v = 0;
    for (const [k, c] of cycles.entries()) v += Math.sin(2 * Math.PI * c * i / n + phase * (k + 1));
    return 1 + depth * v / cycles.length;
  };
}

// ---- single impacts -------------------------------------------------------------------------

/** A tiny pitched click: a damped sine (r^i sin wi, by recursion) with a breath of noise on the attack. */
function tick(sr: number, f: number, tauMs: number, rnd: () => number): Float32Array {
  const tau = tauMs / 1000 * sr, len = Math.ceil(tau * 6.5) + 2;
  const out = new Float32Array(len);
  const w = 2 * Math.PI * f / sr, r = Math.exp(-1 / tau), c = 2 * r * Math.cos(w), r2 = r * r;
  let y2 = 0, y1 = r * Math.sin(w);
  out[1] = y1;
  for (let i = 2; i < len; i++) { const y = c * y1 - r2 * y2; y2 = y1; y1 = y; out[i] = y; }
  const click = Math.max(2, Math.round(sr * 0.0003));
  for (let i = 0; i < click && i < len; i++) out[i] += (rnd() * 2 - 1) * 0.5 * (1 - i / click);
  return out;
}

/** A heavier drop on foliage or earth: white noise through a resonator, fast attack, short decay. */
function splat(sr: number, f: number, q: number, ms: number, rnd: () => number): Float32Array {
  const len = Math.ceil(sr * ms / 1000);
  const out = new Float32Array(len);
  const bq = biquad('bandpass', f, q, sr);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const att = Math.max(1, Math.round(len * 0.08)), tau = len / 4;
  for (let i = 0; i < len; i++) {
    const env = i < att ? i / att : Math.exp(-(i - att) / tau);
    const x = (rnd() * 2 - 1) * env;
    const y = bq.b0 * x + bq.b1 * x1 + bq.b2 * x2 - bq.a1 * y1 - bq.a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = y * 3;
  }
  return out;
}

/** A drop into water: a sine that sweeps up as the bubble rings, with a soft click on impact. */
function plink(sr: number, f0: number, rise: number, decayMs: number, rnd: () => number): Float32Array {
  const len = Math.ceil(sr * decayMs * 5 / 1000);
  const out = new Float32Array(len);
  const sweep = sr * 0.02, tau = sr * decayMs / 1000;
  let ph = rnd() * 0.3;
  for (let i = 0; i < len; i++) {
    const f = f0 * Math.pow(rise, Math.min(1, i / sweep));
    ph += 2 * Math.PI * f / sr;
    const env = (i < 20 ? i / 20 : 1) * Math.exp(-i / tau);
    out[i] = Math.sin(ph) * env + (i < 8 ? (rnd() * 2 - 1) * 0.3 * (1 - i / 8) : 0);
  }
  return out;
}

const logU = (rnd: () => number, a: number, b: number) => a * Math.pow(b / a, rnd());
/** Most drops are faint, a few are loud (a heavy-tailed loudness spread). */
const loud = (rnd: () => number, lo: number, hi: number) => lo + (hi - lo) * Math.pow(rnd(), 3);

/** Scatter `rate` events per second over the loop (Poisson-ish), calling `put(sample)`. */
function scatter(mix: Mix, rate: number, rnd: () => number, put: (at: number) => void): void {
  if (rate <= 0) return;
  let t = rnd() / rate;
  const secs = mix.n / mix.sr;
  while (t < secs) {
    put(Math.floor(t * mix.sr));
    t += -Math.log(1 - rnd() * 0.999) / rate;
  }
}

// ---- stems ----------------------------------------------------------------------------------

function washBed(mix: Mix, rnd: () => number, hp: number, lp: number, gain: number, mod: (i: number) => number) {
  const n = mix.n + 512, sr = mix.sr;
  const l = pinkNoise(n, rnd), r = pinkNoise(n, rnd);
  const fs = () => [biquad('highpass', hp, 0.6, sr), biquad('lowpass', lp, 0.6, sr), biquad('lowpass', lp * 1.4, 0.5, sr)];
  filterLoop(l, fs()); filterLoop(r, fs());
  mix.bed(fit(l, mix.n), fit(r, mix.n), gain, mod);
}

function rumbleBed(mix: Mix, rnd: () => number, lp: number, gain: number, mod?: (i: number) => number) {
  const n = mix.n + 512, sr = mix.sr;
  const l = brownNoise(n, rnd), r = brownNoise(n, rnd);
  filterLoop(l, [biquad('lowpass', lp, 0.7, sr), biquad('highpass', 35, 0.7, sr)]);
  filterLoop(r, [biquad('lowpass', lp, 0.7, sr), biquad('highpass', 35, 0.7, sr)]);
  mix.bed(fit(l, mix.n), fit(r, mix.n), gain, mod);
}

function ticks(mix: Mix, rnd: () => number, rate: number, fLo: number, fHi: number, tLo: number, tHi: number, gLo: number, gHi: number) {
  scatter(mix, rate, rnd, at => mix.add(tick(mix.sr, logU(rnd, fLo, fHi), logU(rnd, tLo, tHi), rnd), at, loud(rnd, gLo, gHi), rnd() * 1.8 - 0.9));
}

function splats(mix: Mix, rnd: () => number, rate: number, fLo: number, fHi: number, gLo: number, gHi: number) {
  scatter(mix, rate, rnd, at => mix.add(splat(mix.sr, logU(rnd, fLo, fHi), 0.8 + rnd() * 1.6, 8 + rnd() * 22, rnd), at, loud(rnd, gLo, gHi), rnd() * 2 - 1));
}

function plinks(mix: Mix, rnd: () => number, rate: number, fLo: number, fHi: number, gLo: number, gHi: number, decay = [18, 40]) {
  scatter(mix, rate, rnd, at => mix.add(plink(mix.sr, logU(rnd, fLo, fHi), 1.3 + rnd() * 0.9, decay[0] + rnd() * (decay[1] - decay[0]), rnd), at, loud(rnd, gLo, gHi), rnd() * 1.6 - 0.8));
}

const SEEDS: Record<StemId, number> = { field: 0x5eed1, heavy: 0x5eed2, roof: 0x5eed3, drip: 0x5eed4, wind: 0x5eed5 };

/** Build one stem. Pure and deterministic (same id and rate give the same samples). */
export function renderStem(id: StemId, sampleRate = STEM_RATE, seconds = STEM_SECONDS[id]): Stem {
  const rnd = lcg(SEEDS[id]);
  const mix = new Mix(sampleRate, seconds);
  const n = mix.n;
  switch (id) {
    case 'field': // steady rain in the open: a soft wash, a low bed, and a dense spray of separate drops
      washBed(mix, rnd, 500, 3200, 0.55, breath(n, 0.22, [2, 5], 0.7));
      rumbleBed(mix, rnd, 240, 0.5, breath(n, 0.15, [3], 1.9));
      ticks(mix, rnd, 260, 1500, 7000, 0.5, 2.6, 0.02, 0.5);
      splats(mix, rnd, 32, 700, 2600, 0.05, 0.6);
      plinks(mix, rnd, 3.2, 900, 2400, 0.08, 0.35);
      plinks(mix, rnd, 0.6, 450, 900, 0.2, 0.5, [40, 70]);       // heavier drips off branches
      break;
    case 'heavy': // a downpour on top of the field stem: denser, brighter, more body
      washBed(mix, rnd, 350, 5200, 0.9, breath(n, 0.3, [3, 7], 0.2));
      rumbleBed(mix, rnd, 320, 0.8, breath(n, 0.2, [2, 5], 0.4));
      ticks(mix, rnd, 650, 1200, 8000, 0.5, 3, 0.03, 0.55);
      splats(mix, rnd, 90, 500, 2200, 0.08, 0.7);
      plinks(mix, rnd, 5, 700, 2000, 0.06, 0.25);
      break;
    case 'roof': // in town: rain on tiles and shutters, gutters dripping into puddles
      washBed(mix, rnd, 900, 6000, 0.35, breath(n, 0.15, [2, 3], 2.3));
      ticks(mix, rnd, 420, 2600, 9000, 0.35, 1.4, 0.03, 0.6);
      splats(mix, rnd, 26, 1500, 4000, 0.05, 0.4);
      plinks(mix, rnd, 2.2, 600, 1500, 0.15, 0.5, [30, 60]);      // gutters and eaves
      plinks(mix, rnd, 4, 1200, 2800, 0.05, 0.25);
      break;
    case 'drip': // after the rain: eaves and leaves still dripping into puddles
      plinks(mix, rnd, 1.4, 700, 2000, 0.15, 0.6, [25, 55]);
      plinks(mix, rnd, 0.5, 400, 800, 0.2, 0.6, [45, 80]);
      ticks(mix, rnd, 6, 1500, 5000, 0.8, 2.5, 0.05, 0.4);
      break;
    case 'wind': { // snow (and storms): a soft moving wind
      const nn = n + 512, l = pinkNoise(nn, rnd), r = pinkNoise(nn, rnd);
      filterLoop(l, [biquad('bandpass', 480, 0.9, sampleRate), biquad('lowpass', 1400, 0.7, sampleRate)]);
      filterLoop(r, [biquad('bandpass', 560, 0.9, sampleRate), biquad('lowpass', 1400, 0.7, sampleRate)]);
      mix.bed(fit(l, n), fit(r, n), 1, breath(n, 0.45, [1, 2, 3], 0.5));
      break;
    }
  }
  // Normalise to the common RMS, then make sure no single drop is near full scale.
  let sum = 0, peak = 0;
  for (let i = 0; i < n; i++) { sum += mix.L[i] ** 2 + mix.R[i] ** 2; peak = Math.max(peak, Math.abs(mix.L[i]), Math.abs(mix.R[i])); }
  const rms = Math.sqrt(sum / (2 * n)) || 1;
  const g = Math.min(STEM_RMS / rms, 0.9 / (peak || 1));
  for (let i = 0; i < n; i++) { mix.L[i] *= g; mix.R[i] *= g; }
  return { id, sampleRate, left: mix.L, right: mix.R };
}

/** A short seamless mono noise loop (thunder roll and crack). */
export function noiseLoop(kind: 'pink' | 'brown', sampleRate: number, seconds: number, seed: number): Float32Array {
  const rnd = lcg(seed), n = Math.round(sampleRate * seconds) + 512;
  return kind === 'pink' ? pinkNoise(n, rnd) : brownNoise(n, rnd);
}
