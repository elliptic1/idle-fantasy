// Music theory toolkit for the Idle Fantasy soundtrack.
// Pure functions, no Web Audio: used by the composer/compiler at theme load
// and by the tests. Pitch classes are 0..11 (C = 0); MIDI 60 = C4.

export const PC_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Interval patterns (semitones above the tonic) for every mode we use. */
export const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  melodicMinor: [0, 2, 3, 5, 7, 9, 11],
  /** 5th mode of harmonic minor ("Hijaz"/freygish): b2 and an augmented 2nd. */
  phrygianDominant: [0, 1, 4, 5, 7, 8, 10],
  /** 4th mode of melodic minor ("acoustic"/Lydian b7). */
  lydianDominant: [0, 2, 4, 6, 7, 9, 10],
  /** Mixolydian b6 (5th mode of melodic minor), the "Hindu"/Aeolian-dominant colour. */
  mixolydianb6: [0, 2, 4, 5, 7, 8, 10],
  wholeTone: [0, 2, 4, 6, 8, 10],
  /** Half-whole octatonic (diminished) scale. */
  octatonic: [0, 1, 3, 4, 6, 7, 9, 10],
  majorPent: [0, 2, 4, 7, 9],
  minorPent: [0, 3, 5, 7, 10],
} as const satisfies Record<string, readonly number[]>;
export type ModeName = keyof typeof MODES;

export interface Key { tonic: number; mode: ModeName }

export function pcOf(name: string): number {
  const m = /^([A-G])(#|b|)$/.exec(name);
  if (!m) throw new Error(`bad pitch class ${name}`);
  return (LETTER_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
}

export function noteToMidi(n: string): number {
  const m = /^([A-G])(#|b|)(-?\d)$/.exec(n);
  if (!m) throw new Error(`bad note ${n}`);
  return 12 * (Number(m[3]) + 1) + LETTER_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
export function midiToName(m: number): string {
  return PC_NAMES[((m % 12) + 12) % 12] + String(Math.floor(m / 12) - 1);
}
export const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
export const mod = (a: number, n: number): number => ((a % n) + n) % n;

export function key(tonic: string, mode: ModeName): Key { return { tonic: pcOf(tonic), mode }; }
export function keyName(k: Key): string { return `${PC_NAMES[k.tonic]} ${k.mode}`; }

/** Pitch classes of a key's scale, tonic first. */
export function scalePcs(k: Key): number[] { return MODES[k.mode].map(i => (i + k.tonic) % 12); }

/** MIDI note for a (0-based, possibly negative or > len) scale step above the tonic in `octave`. */
export function stepToMidi(k: Key, step: number, octave: number, chroma = 0): number {
  const sc = MODES[k.mode];
  const n = sc.length;
  const o = Math.floor(step / n);
  return 12 * (octave + 1 + o) + k.tonic + sc[mod(step, n)] + chroma;
}

/** The heptatonic scale roman numerals are measured against. */
function numeralScale(k: Key): readonly number[] {
  const s = MODES[k.mode];
  if (s.length === 7) return s;
  if (k.mode === 'majorPent') return MODES.ionian;
  return MODES.aeolian;
}

// ---------------------------------------------------------------------------
// Chords and Roman numerals
// ---------------------------------------------------------------------------

export type ChordTag = 'secondary' | 'borrowed' | 'neapolitan' | 'aug6' | 'chromaticMediant';
export interface Chord {
  symbol: string;
  root: number;
  /** Pitch classes, root first, then 3rd, 5th, 7th, extensions. */
  pcs: number[];
  /** Bass pitch class (differs from root for inversions / aug6 chords). */
  bass: number;
  tags: ChordTag[];
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

function numeralIndex(s: string): number {
  const i = NUMERALS.indexOf(s.toUpperCase());
  if (i < 0) throw new Error(`bad numeral ${s}`);
  return i;
}

/** Parse a Roman numeral in a key. Supported grammar:
 *  [b|#]NUMERAL[°|ø|+][7|maj7|9|6|sus2|sus4|add9][/secondaryTarget][^inversion]
 *  plus the specials N6 (Neapolitan sixth), It6, Fr6, Ger6 (augmented sixths).
 *  Uppercase is major, lowercase minor. In a non-dominant context "V7" is a
 *  dominant seventh; write "maj7" for a major seventh. */
export function parseRoman(sym: string, k: Key): Chord {
  const special = romanSpecial(sym, k);
  if (special) return special;
  const m = /^(b|#)?(i{1,3}|iv|v|vi{0,2}|I{1,3}|IV|V|VI{0,2})(°|ø|\+)?(maj7|7|9|6|sus2|sus4|add9)?(?:\/(.+?))?(?:\^([123]))?$/.exec(sym);
  if (!m) throw new Error(`bad roman numeral ${sym}`);
  const [, acc, num, qual, ext, target, inv] = m;
  let frame: Key = k;
  const tags: ChordTag[] = [];
  if (target) {
    // Tonicize the target: measure the numeral in the target's own key.
    const t = parseRoman(target, k);
    const minorTarget = target.replace(/^[b#]/, '')[0] === target.replace(/^[b#]/, '')[0].toLowerCase();
    frame = { tonic: t.root, mode: minorTarget ? 'harmonicMinor' : 'ionian' };
    tags.push('secondary');
  }
  const sc = numeralScale(frame);
  const deg = numeralIndex(num);
  const root = mod(frame.tonic + sc[deg] + (acc === 'b' ? -1 : acc === '#' ? 1 : 0), 12);
  const upper = num === num.toUpperCase();
  let ivs: number[];
  if (qual === '°') ivs = [0, 3, 6];
  else if (qual === 'ø') ivs = [0, 3, 6];
  else if (qual === '+') ivs = [0, 4, 8];
  else ivs = upper ? [0, 4, 7] : [0, 3, 7];
  switch (ext) {
    case '7':
      if (qual === '°') ivs.push(9);
      else ivs.push(10);
      break;
    case 'maj7': ivs.push(11); break;
    case '9': ivs.push(10, 14); break;
    case '6': ivs.push(9); break;
    case 'sus2': ivs[1] = 2; break;
    case 'sus4': ivs[1] = 5; break;
    case 'add9': ivs.push(14); break;
  }
  if (qual === 'ø' && ext !== '7') ivs.push(10);
  const pcs = ivs.map(i => (root + i) % 12);
  const invN = inv ? Number(inv) : 0;
  const bass = pcs[Math.min(invN, pcs.length - 1)];
  const chord: Chord = { symbol: sym, root, pcs, bass, tags };
  if (!target) {
    // Minor keys own natural, harmonic and melodic forms (6th/7th degrees).
    const inKey = new Set(scalePcs(k));
    if (k.mode === 'aeolian' || k.mode === 'harmonicMinor' || k.mode === 'melodicMinor') {
      for (const i of [8, 9, 10, 11]) inKey.add((k.tonic + i) % 12);
    }
    if (pcs.some(p => !inKey.has(p))) tags.push('borrowed');
    if (acc === 'b' && deg === 1 && upper) tags.push('neapolitan');
    // Chromatic mediant: major/minor triad a third away sharing one common tone.
    const d = mod(root - k.tonic, 12);
    if ((d === 3 || d === 4 || d === 8 || d === 9) && tags.includes('borrowed') && commonTones(pcs, triadOf(k)).length === 1) {
      tags.push('chromaticMediant');
    }
  }
  return chord;
}

function triadOf(k: Key): number[] {
  const sc = numeralScale(k);
  return [0, 2, 4].map(i => (k.tonic + sc[i]) % 12);
}

function romanSpecial(sym: string, k: Key): Chord | null {
  const t = k.tonic;
  const pc = (i: number) => mod(t + i, 12);
  switch (sym) {
    case 'N6': {
      const pcs = [pc(1), pc(5), pc(8)];
      return { symbol: sym, root: pcs[0], pcs, bass: pcs[1], tags: ['neapolitan', 'borrowed'] };
    }
    case 'It6': return { symbol: sym, root: pc(8), pcs: [pc(8), pc(0), pc(6)], bass: pc(8), tags: ['aug6', 'borrowed'] };
    case 'Fr6': return { symbol: sym, root: pc(8), pcs: [pc(8), pc(0), pc(2), pc(6)], bass: pc(8), tags: ['aug6', 'borrowed'] };
    case 'Ger6': return { symbol: sym, root: pc(8), pcs: [pc(8), pc(0), pc(3), pc(6)], bass: pc(8), tags: ['aug6', 'borrowed'] };
  }
  return null;
}

export function commonTones(a: number[], b: number[]): number[] {
  const s = new Set(b);
  return [...new Set(a)].filter(p => s.has(p));
}

/** Triads diatonic to both keys, best pivot first (most common tones with `from`). */
export function pivotChords(a: Key, b: Key): Chord[] {
  const out: Chord[] = [];
  const inA = new Set(scalePcs(a));
  const inB = new Set(scalePcs(b));
  const roots = numeralScale(a).map(i => (a.tonic + i) % 12);
  for (const root of roots) {
    for (const ivs of [[0, 4, 7], [0, 3, 7]]) {
      const pcs = ivs.map(i => (root + i) % 12);
      if (pcs.every(p => inA.has(p) && inB.has(p))) {
        out.push({ symbol: `${PC_NAMES[root]}${ivs[1] === 3 ? 'm' : ''}`, root, pcs, bass: root, tags: [] });
      }
    }
  }
  // Prefer chords that are strong functions in the destination key (ii, IV, vi).
  const score = (c: Chord) => {
    const d = mod(c.root - b.tonic, 12);
    return d === 2 || d === 5 ? 3 : d === 9 ? 2 : d === 0 ? 0 : 1;
  };
  return out.sort((x, y) => score(y) - score(x));
}

/** Dominant seventh of a key (V7, built on the 5th with a major 3rd). */
export function dominantOf(k: Key): Chord {
  const root = (k.tonic + 7) % 12;
  const pcs = [root, (root + 4) % 12, (root + 7) % 12, (root + 10) % 12];
  return { symbol: 'V7', root, pcs, bass: root, tags: [] };
}

// ---------------------------------------------------------------------------
// Voice leading
// ---------------------------------------------------------------------------

/** Parallel perfect fifths/octaves (incl. unisons) between two successive
 *  sonorities given as voices low→high (same count). Returns offending pairs. */
export function parallelPerfects(prev: number[], next: number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < prev.length; i++) {
    for (let j = i + 1; j < prev.length; j++) {
      const a = mod(prev[j] - prev[i], 12);
      const b = mod(next[j] - next[i], 12);
      const mi = next[i] - prev[i];
      const mj = next[j] - prev[j];
      if (mi === 0 && mj === 0) continue;
      if ((a === 7 && b === 7) || (a === 0 && b === 0)) {
        if (Math.sign(mi) === Math.sign(mj) && mi !== 0) out.push([i, j]);
      }
    }
  }
  return out;
}

/** Choose upper voices (sorted low→high) for `chord` over a given bass,
 *  minimizing motion from `prev` and forbidding parallel 5ths/8ves against
 *  every voice including the bass. Pure and deterministic. */
export function voiceChord(
  chord: Chord, n: number, lo: number, hi: number,
  bass: number, prev: number[] | null, prevBass: number | null,
): number[] {
  const pcs = chord.pcs;
  // Which pitch classes must be present: root+3rd (+7th) at least.
  const must = new Set<number>([pcs[0], pcs[1] ?? pcs[0]]);
  if (pcs.length >= 4 && n >= 3) must.add(pcs[3]);
  if (pcs.length === 3 && n >= 3) must.add(pcs[2]);
  const cands: number[] = [];
  for (let m = lo; m <= hi; m++) if (pcs.includes(mod(m, 12))) cands.push(m);
  let best: number[] | null = null;
  let bestCost = Infinity;
  const cur: number[] = [];
  const centre = (lo + hi) / 2;
  const rec = (start: number) => {
    if (cur.length === n) {
      const set = new Set(cur.map(x => mod(x, 12)));
      for (const p of must) if (!set.has(p)) return;
      for (let i = 1; i < n; i++) if (cur[i] - cur[i - 1] > 12) return;
      let cost = 0;
      if (prev && prev.length === n) {
        for (let i = 0; i < n; i++) cost += Math.abs(cur[i] - prev[i]);
        if (prevBass !== null) {
          const par = parallelPerfects([prevBass, ...prev], [bass, ...cur]).length;
          cost += par * 1000;
        }
      } else {
        for (let i = 0; i < n; i++) cost += Math.abs(cur[i] - centre) * 0.5;
      }
      // Gentle preferences: avoid doubling the bass pc in the lowest upper voice
      // when it sits close to the bass (muddy), and avoid unisons.
      for (let i = 1; i < n; i++) if (cur[i] === cur[i - 1]) cost += 50;
      if (cur[0] - bass < 3) cost += 8;
      if (cost < bestCost) { bestCost = cost; best = cur.slice(); }
      return;
    }
    for (let i = start; i < cands.length; i++) {
      cur.push(cands[i]);
      rec(i + 1);
      cur.pop();
    }
  };
  rec(0);
  if (!best) {
    // Fallback: stack chord tones upward from lo.
    best = [];
    for (let m = lo; best.length < n && m <= hi + 24; m++) if (pcs.includes(mod(m, 12))) best.push(m);
  }
  return best;
}

/** Pick the bass MIDI note for pitch class `pc` in [lo, hi] nearest to `prev`. */
export function bassNote(pc: number, lo: number, hi: number, prev: number | null): number {
  let best = -1;
  for (let m = lo; m <= hi; m++) {
    if (mod(m, 12) !== pc) continue;
    if (best < 0 || Math.abs(m - (prev ?? (lo + hi) / 2)) < Math.abs(best - (prev ?? (lo + hi) / 2))) best = m;
  }
  return best < 0 ? lo + mod(pc - lo, 12) : best;
}
