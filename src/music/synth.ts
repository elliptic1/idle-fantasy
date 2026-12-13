// Procedural instruments for the soundtrack: band-limited pulse/saw/organ
// waves via PeriodicWave, 2-operator FM bells, detuned pads, and noise drums.
// Every voice is a couple of native nodes scheduled ahead; no per-sample JS.

import { mtof } from './theory';

export type WaveId = 'p12' | 'p25' | 'p50' | 'saw' | 'tri' | 'sine' | 'organ' | 'choir' | 'reed' | 'soft';

export type InstId =
  | 'pulse12' | 'pulse25' | 'square' | 'tri' | 'sine'
  | 'brass' | 'strings' | 'pad' | 'warmpad' | 'glass' | 'bell' | 'epiano' | 'celesta'
  | 'flute' | 'ocarina' | 'pluck' | 'koto' | 'harp' | 'organ' | 'choir' | 'reed' | 'accordion'
  | 'bass' | 'pickbass' | 'subbass' | 'fmbass' | 'marimba' | 'drone' | 'squarebass';

export interface InstDef {
  wave: WaveId;
  /** Second oscillator detuned by this many cents (chorus). */
  detune?: number;
  /** Two-operator FM: modulator at ratio×f with peak index (in units of f), decaying over `decay` s. */
  fm?: { ratio: number; index: number; decay: number; floor?: number };
  a: number; d: number; s: number; r: number;
  gain: number;
  /** Fraction of the written duration the note is held. */
  gate: number;
  /** Channel lowpass cutoff (Hz) and Q. */
  cutoff: number;
  q?: number;
  /** Channel vibrato in cents and Hz (shared LFO on the channel). */
  vib?: { depth: number; rate: number };
  /** Cap note length in seconds (plucked/percussive instruments). */
  maxHold?: number;
  /** Pitch drop on attack in semitones (pluck/koto "twang"). */
  bend?: number;
}

export const INSTS: Record<InstId, InstDef> = {
  pulse12: { wave: 'p12', a: 0.004, d: 0.12, s: 0.45, r: 0.12, gain: 0.26, gate: 0.82, cutoff: 4800, vib: { depth: 9, rate: 5.5 } },
  pulse25: { wave: 'p25', a: 0.006, d: 0.18, s: 0.55, r: 0.12, gain: 0.28, gate: 0.9, cutoff: 5200, vib: { depth: 10, rate: 5.2 } },
  square: { wave: 'p50', a: 0.008, d: 0.15, s: 0.5, r: 0.1, gain: 0.22, gate: 0.86, cutoff: 3000, vib: { depth: 7, rate: 5 } },
  tri: { wave: 'tri', a: 0.01, d: 0.2, s: 0.7, r: 0.12, gain: 0.42, gate: 0.9, cutoff: 6000, vib: { depth: 8, rate: 5 } },
  sine: { wave: 'sine', a: 0.02, d: 0.2, s: 0.7, r: 0.2, gain: 0.4, gate: 0.92, cutoff: 6000 },
  brass: { wave: 'saw', detune: 7, a: 0.03, d: 0.25, s: 0.7, r: 0.12, gain: 0.15, gate: 0.9, cutoff: 2600, q: 1.2, vib: { depth: 8, rate: 5 } },
  strings: { wave: 'saw', detune: 9, a: 0.12, d: 0.3, s: 0.85, r: 0.35, gain: 0.12, gate: 1, cutoff: 3200, vib: { depth: 12, rate: 5.4 } },
  pad: { wave: 'p50', detune: 6, a: 0.4, d: 0.6, s: 0.8, r: 0.6, gain: 0.08, gate: 1, cutoff: 1500 },
  warmpad: { wave: 'saw', detune: 8, a: 0.6, d: 0.8, s: 0.85, r: 0.9, gain: 0.07, gate: 1, cutoff: 1100 },
  glass: { wave: 'soft', fm: { ratio: 3.5, index: 1.2, decay: 0.6, floor: 0.15 }, a: 0.004, d: 0.9, s: 0.25, r: 0.6, gain: 0.2, gate: 1, cutoff: 7000 },
  bell: { wave: 'sine', fm: { ratio: 2.76, index: 2.2, decay: 0.9 }, a: 0.002, d: 1.2, s: 0, r: 0.8, gain: 0.22, gate: 1, cutoff: 8000, maxHold: 0.15 },
  epiano: { wave: 'sine', fm: { ratio: 1, index: 1.6, decay: 0.5, floor: 0.2 }, a: 0.003, d: 0.8, s: 0.35, r: 0.3, gain: 0.26, gate: 0.95, cutoff: 5000 },
  celesta: { wave: 'sine', fm: { ratio: 4, index: 1.4, decay: 0.25 }, a: 0.002, d: 0.6, s: 0, r: 0.5, gain: 0.22, gate: 1, cutoff: 9000, maxHold: 0.1 },
  flute: { wave: 'tri', a: 0.06, d: 0.3, s: 0.78, r: 0.16, gain: 0.4, gate: 0.94, cutoff: 3600, vib: { depth: 14, rate: 5.2 } },
  ocarina: { wave: 'soft', a: 0.04, d: 0.25, s: 0.8, r: 0.12, gain: 0.34, gate: 0.92, cutoff: 3000, vib: { depth: 10, rate: 4.8 } },
  pluck: { wave: 'p25', a: 0.002, d: 0.22, s: 0, r: 0.1, gain: 0.3, gate: 1, cutoff: 3400, maxHold: 0.06 },
  koto: { wave: 'saw', a: 0.002, d: 0.5, s: 0.0, r: 0.25, gain: 0.2, gate: 1, cutoff: 2600, q: 2, maxHold: 0.08, bend: 0.4 },
  harp: { wave: 'tri', a: 0.002, d: 0.9, s: 0.0, r: 0.5, gain: 0.42, gate: 1, cutoff: 5000, maxHold: 0.1 },
  organ: { wave: 'organ', a: 0.02, d: 0.1, s: 0.9, r: 0.1, gain: 0.11, gate: 0.95, cutoff: 3600 },
  choir: { wave: 'choir', detune: 10, a: 0.35, d: 0.5, s: 0.85, r: 0.6, gain: 0.1, gate: 1, cutoff: 2600, vib: { depth: 14, rate: 4.6 } },
  reed: { wave: 'reed', a: 0.03, d: 0.2, s: 0.75, r: 0.1, gain: 0.16, gate: 0.9, cutoff: 3000, vib: { depth: 12, rate: 5.6 } },
  accordion: { wave: 'reed', detune: 12, a: 0.03, d: 0.2, s: 0.8, r: 0.1, gain: 0.1, gate: 0.85, cutoff: 3200 },
  bass: { wave: 'tri', a: 0.004, d: 0.12, s: 0.75, r: 0.05, gain: 0.55, gate: 0.78, cutoff: 3000 },
  pickbass: { wave: 'p25', a: 0.003, d: 0.2, s: 0.35, r: 0.06, gain: 0.26, gate: 0.8, cutoff: 900, q: 1.5 },
  squarebass: { wave: 'p50', a: 0.004, d: 0.15, s: 0.6, r: 0.05, gain: 0.22, gate: 0.8, cutoff: 1200 },
  subbass: { wave: 'sine', a: 0.05, d: 0.4, s: 0.85, r: 0.4, gain: 0.5, gate: 0.96, cutoff: 1200 },
  fmbass: { wave: 'sine', fm: { ratio: 1, index: 2.5, decay: 0.15, floor: 0.3 }, a: 0.003, d: 0.2, s: 0.6, r: 0.06, gain: 0.42, gate: 0.8, cutoff: 1800 },
  marimba: { wave: 'sine', fm: { ratio: 4, index: 0.8, decay: 0.06 }, a: 0.002, d: 0.35, s: 0, r: 0.2, gain: 0.36, gate: 1, cutoff: 6000, maxHold: 0.08 },
  drone: { wave: 'saw', detune: 5, a: 1.2, d: 1, s: 0.9, r: 1.4, gain: 0.07, gate: 1, cutoff: 700 },
};

export type DrumId =
  | 'kick' | 'snare' | 'hat' | 'ohat' | 'crash' | 'tomL' | 'tomM' | 'tomH' | 'rim'
  | 'shaker' | 'clap' | 'tamb' | 'gong' | 'timp' | 'chime' | 'wind' | 'block';

export const DRUM_CHARS: Record<string, DrumId> = {
  k: 'kick', s: 'snare', h: 'hat', o: 'ohat', c: 'crash', l: 'tomL', m: 'tomM', i: 'tomH',
  r: 'rim', p: 'shaker', x: 'clap', b: 'tamb', g: 'gong', T: 'timp', j: 'chime', w: 'wind', n: 'block',
};

export interface SynthRes {
  waves: Record<WaveId, PeriodicWave | null>;
  noise: AudioBuffer;
}

function harmonicWave(c: BaseAudioContext, amp: (n: number) => number, N = 32): PeriodicWave {
  const real = new Float32Array(N);
  const imag = new Float32Array(N);
  for (let n = 1; n < N; n++) imag[n] = amp(n);
  return c.createPeriodicWave(real, imag);
}

export function makeRes(c: BaseAudioContext): SynthRes {
  const pulse = (duty: number) => {
    const N = 32;
    const real = new Float32Array(N);
    const imag = new Float32Array(N);
    for (let n = 1; n < N; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
    return c.createPeriodicWave(real, imag);
  };
  const noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const nd = noise.getChannelData(0);
  // Deterministic LCG noise so offline renders are reproducible.
  let seed = 12345;
  for (let i = 0; i < nd.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    nd[i] = seed / 2147483648 - 1;
  }
  return {
    waves: {
      p12: pulse(0.125), p25: pulse(0.25), p50: pulse(0.5),
      saw: harmonicWave(c, n => (n % 2 ? 1 : -1) / n, 24),
      organ: harmonicWave(c, n => ({ 1: 1, 2: 0.7, 3: 0.45, 4: 0.35, 6: 0.2, 8: 0.15 } as Record<number, number>)[n] ?? 0, 12),
      choir: harmonicWave(c, n => [0, 1, 0.5, 0.65, 0.25, 0.12, 0.08, 0.1, 0.08, 0.04, 0.02][n] ?? 0, 12),
      reed: harmonicWave(c, n => (n % 2 ? 1 / n : 0.35 / n), 20),
      soft: harmonicWave(c, n => (n === 1 ? 1 : n === 2 ? 0.12 : n === 3 ? 0.18 : 0), 6),
      tri: null, sine: null,
    },
    noise,
  };
}

function osc(c: BaseAudioContext, res: SynthRes, wave: WaveId, freq: number, t: number): OscillatorNode {
  const o = c.createOscillator();
  if (wave === 'tri') o.type = 'triangle';
  else if (wave === 'sine') o.type = 'sine';
  else {
    const w = res.waves[wave];
    if (w) o.setPeriodicWave(w); else o.type = 'square';
  }
  o.frequency.setValueAtTime(freq, t);
  return o;
}

/** Schedule one note. Returns the time the voice is fully silent. */
export function playNote(
  c: BaseAudioContext, res: SynthRes, dest: AudioNode, inst: InstDef,
  midi: number, t: number, holdSec: number, vel: number, vib?: AudioNode | null,
): number {
  const f = mtof(midi);
  // Gate is articulation: the gap before the next note scales with short
  // notes but is capped, so long tied notes and pedals hold their full length.
  let hold = holdSec - (1 - inst.gate) * Math.min(holdSec, 0.4);
  if (inst.maxHold !== undefined) hold = Math.min(hold, inst.maxHold);
  hold = Math.max(hold, inst.a + 0.01);
  const end = t + hold;
  const stop = end + inst.r * 2.5 + 0.03;
  const peak = inst.gain * vel;
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + inst.a);
  g.gain.setTargetAtTime(peak * inst.s, t + inst.a, Math.max(0.002, inst.d / 3));
  g.gain.setTargetAtTime(0, end, Math.max(0.002, inst.r / 3));
  g.connect(dest);
  const nodes: AudioNode[] = [g];
  const oscs: OscillatorNode[] = [];
  const main = osc(c, res, inst.wave, f, t);
  if (inst.bend) {
    main.frequency.setValueAtTime(f * Math.pow(2, inst.bend / 12), t);
    main.frequency.exponentialRampToValueAtTime(f, t + 0.06);
  }
  oscs.push(main);
  if (inst.detune) {
    const o2 = osc(c, res, inst.wave, f, t);
    o2.detune.setValueAtTime(inst.detune, t);
    main.detune.setValueAtTime(-inst.detune * 0.5, t);
    oscs.push(o2);
  }
  const mix = inst.detune ? c.createGain() : null;
  if (mix) { mix.gain.value = 0.62; mix.connect(g); nodes.push(mix); }
  for (const o of oscs) {
    o.connect(mix ?? g);
    if (vib) vib.connect(o.detune);
  }
  if (inst.fm) {
    const m = c.createOscillator();
    m.type = 'sine';
    m.frequency.setValueAtTime(f * inst.fm.ratio, t);
    const mg = c.createGain();
    const idx = inst.fm.index * f;
    mg.gain.setValueAtTime(idx, t);
    mg.gain.setTargetAtTime(idx * (inst.fm.floor ?? 0), t + 0.001, Math.max(0.005, inst.fm.decay / 3));
    m.connect(mg);
    mg.connect(main.frequency);
    m.start(t);
    m.stop(stop);
    nodes.push(m, mg);
  }
  for (const o of oscs) { o.start(t); o.stop(stop); }
  main.onended = () => {
    for (const o of oscs) o.disconnect();
    for (const n of nodes) n.disconnect();
  };
  return stop;
}

function noiseHit(
  c: BaseAudioContext, res: SynthRes, dest: AudioNode, t: number, dur: number,
  type: BiquadFilterType, freq: number, peak: number, freqTo?: number, q = 1, attack = 0,
): number {
  const src = c.createBufferSource();
  src.buffer = res.noise;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.Q.value = q;
  if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
  const g = c.createGain();
  if (attack > 0) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
  } else g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  // Offset into the noise buffer varies by time (deterministic).
  src.start(t, (t * 7.31) % 0.5);
  src.stop(t + dur + 0.02);
  src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); };
  return t + dur + 0.02;
}

function sweep(c: BaseAudioContext, dest: AudioNode, t: number, f0: number, f1: number, dur: number, peak: number, type: OscillatorType = 'sine'): number {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.003);
  g.gain.setTargetAtTime(0, t + 0.01, dur / 3);
  o.connect(g);
  g.connect(dest);
  o.start(t);
  o.stop(t + dur * 1.6 + 0.02);
  o.onended = () => { o.disconnect(); g.disconnect(); };
  return t + dur * 1.6 + 0.02;
}

/** Schedule a drum hit. `tonic` is a MIDI note used by tuned drums (timpani). */
export function playDrum(c: BaseAudioContext, res: SynthRes, dest: AudioNode, id: DrumId, t: number, vel: number, tonic: number): number {
  const v = vel;
  switch (id) {
    case 'kick': return sweep(c, dest, t, 140, 42, 0.14, 0.95 * v);
    case 'snare':
      sweep(c, dest, t, 200, 130, 0.06, 0.3 * v, 'triangle');
      return noiseHit(c, res, dest, t, 0.14, 'bandpass', 1900, 0.7 * v, undefined, 0.8);
    case 'hat': return noiseHit(c, res, dest, t, 0.04, 'highpass', 7500, 0.26 * v);
    case 'ohat': return noiseHit(c, res, dest, t, 0.22, 'highpass', 6500, 0.22 * v);
    case 'crash':
      sweep(c, dest, t, 140, 42, 0.14, 0.8 * v);
      return noiseHit(c, res, dest, t, 1.1, 'highpass', 4200, 0.28 * v);
    case 'tomL': return sweep(c, dest, t, 140, 80, 0.22, 0.7 * v);
    case 'tomM': return sweep(c, dest, t, 200, 120, 0.18, 0.6 * v);
    case 'tomH': return sweep(c, dest, t, 280, 170, 0.15, 0.5 * v);
    case 'rim': return noiseHit(c, res, dest, t, 0.03, 'bandpass', 3200, 0.5 * v, undefined, 4);
    case 'block': return sweep(c, dest, t, 1250, 1100, 0.05, 0.35 * v, 'triangle');
    case 'shaker': return noiseHit(c, res, dest, t, 0.07, 'highpass', 5200, 0.16 * v, undefined, 1, 0.02);
    case 'clap': {
      for (let i = 0; i < 3; i++) noiseHit(c, res, dest, t + i * 0.011, 0.03, 'bandpass', 1300, 0.45 * v, undefined, 1.5);
      return noiseHit(c, res, dest, t + 0.033, 0.16, 'bandpass', 1200, 0.4 * v, undefined, 1.2);
    }
    case 'tamb': return noiseHit(c, res, dest, t, 0.12, 'bandpass', 8000, 0.25 * v, undefined, 2);
    case 'gong': {
      const f = mtof(tonic - 12);
      sweep(c, dest, t, f, f * 0.98, 2.2, 0.35 * v);
      sweep(c, dest, t, f * 2.41, f * 2.38, 1.6, 0.12 * v);
      sweep(c, dest, t, f * 3.77, f * 3.7, 1.1, 0.07 * v);
      return noiseHit(c, res, dest, t, 2.0, 'bandpass', 600, 0.2 * v, 300, 0.7, 0.05);
    }
    case 'timp': {
      const f = mtof(tonic);
      sweep(c, dest, t, f * 1.01, f, 0.7, 0.75 * v);
      return noiseHit(c, res, dest, t, 0.18, 'lowpass', 400, 0.3 * v);
    }
    case 'chime': {
      // Little wind-chime cluster: three inharmonic sines.
      const base = mtof(tonic + 36);
      let end = t;
      [1, 1.5, 2.25].forEach((r, i) => { end = sweep(c, dest, t + i * 0.05, base * r, base * r, 0.7, 0.05 * v); });
      return end;
    }
    case 'wind': return noiseHit(c, res, dest, t, 1.4, 'bandpass', 500, 0.12 * v, 1400, 2.5, 0.6);
  }
}
