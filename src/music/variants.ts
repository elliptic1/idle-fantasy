// Day / night / battle versions of every overworld region theme (Todd 2026-12-13: "a brighter theme in
// the daytime and a darker, sleepier version of the same tune for the nighttime walks, and then a
// faster fighting version of the tune for when you get into a battle in that part of the world").
//
// The day theme is the hand-written ThemeDef. Night and battle are DERIVED from it here, so all three
// share one melody, one chord progression and one form:
//
//   night   ~75% tempo; every section one flat darker (parallel mode: Lydian→Ionian→Mixolydian→
//           Dorian→Aeolian→Phrygian); soft instruments (flute, ocarina, warm pad, sub bass, harp,
//           celesta); held pads, a half-note bass, brushed drums (rim, shaker, kick on the downbeat),
//           half the arpeggio, the melody an octave lower, more reverb.
//   battle  ~140% tempo (floor 132 bpm); the mode kept or tightened (Lydian→Ionian, Aeolian→harmonic
//           minor for a major V); a driving eighth-note bass, brass stabs, full drums with a fill every
//           section, pulse/brass lead.
//
// Parallel-mode rewrite: melody degrees follow the new mode (that IS the parallel mode); chromatic
// notes keep their pitch. Chords that were diatonic become the new mode's diatonic chord on the same
// degree (I–II–vi in Lydian becomes I–ii–vi in Ionian); borrowed, secondary and augmented-sixth chords
// keep their exact pitches. Pentatonic/symmetric sections are left alone.
//
// themes/index.ts builds each variant def on first use, and its score compiles on first play
// (engine.getScore), so none of this costs anything at startup.

import { MODES, mod, parseRoman, type Key, type ModeName } from './theory';
import type { InstId } from './synth';
import type { ChannelDef, Meter, RegionId, SectionDef, ThemeDef, ThemeId, VariantKind } from './types';

export const REGION_IDS: readonly RegionId[] = [
  'meadow', 'forest', 'desert', 'swamp', 'snow', 'volcanic', 'shoals', 'steppe', 'crater', 'veil', 'ocean',
  'homeland', 'wildmarch', 'oldkingdoms', 'fallen', 'strange', 'lastdark', 'isles',
];
const REGIONS = new Set<string>(REGION_IDS);

export const isRegion = (id: string): id is RegionId => REGIONS.has(id);

/** The region's night or battle theme id ('meadow' → 'meadowNight'). */
export function variantId(region: RegionId, kind: VariantKind): ThemeId {
  return `${region}${kind === 'night' ? 'Night' : 'Battle'}` as ThemeId;
}

/** Region and version of any theme id (null region for non-region themes). */
export function splitVariant(id: ThemeId): { region: RegionId | null; kind: 'day' | VariantKind } {
  const m = /^(.+?)(Night|Battle)$/.exec(id);
  if (m && isRegion(m[1])) return { region: m[1], kind: m[2] === 'Night' ? 'night' : 'battle' };
  return { region: isRegion(id) ? id : null, kind: 'day' };
}

/** The day theme behind a variant (identity for everything else). */
export const baseTheme = (id: ThemeId): ThemeId => splitVariant(id).region ?? id;

/** One flat darker: each step lowers exactly one scale degree by a semitone. */
export const NIGHT_MODE: Partial<Record<ModeName, ModeName>> = {
  lydian: 'ionian', ionian: 'mixolydian', mixolydian: 'dorian', dorian: 'aeolian', aeolian: 'phrygian',
  lydianDominant: 'mixolydian', melodicMinor: 'dorian', harmonicMinor: 'aeolian',
  mixolydianb6: 'aeolian', phrygianDominant: 'phrygian',
};
/** Battle keeps the mode, or loses the floating Lydian 4th, or gains the harmonic-minor leading tone. */
export const BATTLE_MODE: Partial<Record<ModeName, ModeName>> = {
  lydian: 'ionian', lydianDominant: 'mixolydian', aeolian: 'harmonicMinor',
};

/** Brightness of a mode: sum of its scale degrees in semitones (Lydian 39 … Phrygian 34). */
export const brightness = (m: ModeName): number => (MODES[m] as readonly number[]).reduce((a, b) => a + b, 0);

export const NIGHT_TEMPO = 0.75;
export const BATTLE_TEMPO = 1.4;
/** Slow themes still fight at a fighting pace (in quarter-note beats). */
export const BATTLE_MIN_QPM = 132;

export interface VariantOverride {
  bpm?: number;
  /** Extra/replacement mode mapping for this region. */
  modes?: Partial<Record<ModeName, ModeName>>;
  /** Instrument per role after the automatic swap. */
  inst?: Partial<Record<ChannelDef['role'], InstId>>;
  /** Final hand edit. */
  patch?: (def: ThemeDef) => void;
}

/** Hand corrections where the automatic result sounded wrong (see docs/music-design.md). */
export const OVERRIDES: Partial<Record<RegionId, { night?: VariantOverride; battle?: VariantOverride }>> = {
  // Sea fights: a shanty brawl. The accordion keeps the tune (brass on the swapped repeats).
  ocean: { battle: { patch: d => { d.channels = d.channels.map(c => c.role === 'lead' ? { ...c, inst: 'accordion', alt: 'brass' } : c); } } },
  // Volcanic is already harmonic minor and brass-led; at night it relaxes to plain Aeolian with
  // strings instead of a flute so the ember glow stays warm rather than pastoral.
  volcanic: { night: { inst: { lead: 'strings' } } },
  // The Mixolydian v7 after vi (F minor to Eb minor, roots a step apart) moved in parallel fifths;
  // in first inversion the bass climbs F–Gb instead and the voices lead cleanly.
  crater: { night: { patch: d => { d.sections.A = { ...d.sections.A, chords: d.sections.A.chords.replace('vi | v7', 'vi | v7^1') }; } } },
};

// ---------------------------------------------------------------------------
// Pitch rewriting
// ---------------------------------------------------------------------------

const seven = (m: ModeName) => MODES[m].length === 7;

/** Rewrite a degree-token line from mode `a` to mode `b` (same tonic): diatonic degrees stay
 *  (and so take the new mode), chromatic tokens keep their exact pitch. */
export function remapLine(src: string, a: ModeName, b: ModeName): string {
  if (a === b || !seven(a) || !seven(b)) return src;
  const sa = MODES[a], sb = MODES[b];
  return src.replace(/(^|[\s|])(b|#)([1-7])([',]*)(?=$|[\s|:])/g, (_all, pre: string, acc: string, deg: string, octs: string) => {
    const i = Number(deg) - 1;
    const want = sa[i] + (acc === '#' ? 1 : -1);
    // Same degree when one accidental reaches it, else the neighbouring degree.
    for (const j of [i, i - 1, i + 1]) {
      const jj = mod(j, 7), o = Math.floor(j / 7);
      const c = want - (sb[jj] + 12 * o);
      if (c >= -1 && c <= 1) {
        let oct = octs;
        if (o > 0) oct = shiftOct(octs, 1);
        if (o < 0) oct = shiftOct(octs, -1);
        return `${pre}${c === 1 ? '#' : c === -1 ? 'b' : ''}${jj + 1}${oct}`;
      }
    }
    return `${pre}${acc}${deg}${octs}`;
  });
}

function shiftOct(octs: string, by: number): string {
  let n = 0;
  for (const c of octs) n += c === "'" ? 1 : -1;
  n += by;
  return n > 0 ? "'".repeat(n) : ",".repeat(-n);
}

const NUM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const ROMAN = /^(b|#)?(i{1,3}|iv|v|vi{0,2}|I{1,3}|IV|V|VI{0,2})(°|ø|\+)?(maj7|7|9|6|sus2|sus4|add9)?(?:\/(.+?))?(?:\^([123]))?$/;

/** Triad quality on scale degree i of a mode: 'M' major, 'm' minor, 'd' diminished, 'A' augmented. */
function triadQ(m: ModeName, i: number): 'M' | 'm' | 'd' | 'A' {
  const s = MODES[m];
  const at = (k: number) => s[mod(i + k, 7)] + 12 * Math.floor((i + k) / 7);
  const third = at(2) - at(0), fifth = at(4) - at(0);
  if (third === 4) return fifth === 8 ? 'A' : 'M';
  return fifth === 6 ? 'd' : 'm';
}
const seventh = (m: ModeName, i: number) => {
  const s = MODES[m];
  return s[mod(i + 6, 7)] + 12 * Math.floor((i + 6) / 7) - s[i];
};

/** Rewrite one chord symbol from key (tonic, a) to (tonic, b). */
export function remapChord(sym: string, tonic: number, a: ModeName, b: ModeName): string {
  const mm = ROMAN.exec(sym);
  if (!mm) return sym; // N6, It6, Fr6, Ger6: spelled from the tonic, unchanged
  const [, acc, num, qual, ext, target, inv] = mm;
  const tail = `${inv ? `^${inv}` : ''}`;
  if (target) return `${acc ?? ''}${num}${qual ?? ''}${ext ?? ''}/${remapChord(target, tonic, a, b)}${tail}`;
  const ka: Key = { tonic, mode: a };
  const chord = parseRoman(sym, ka);
  const inA = new Set(MODES[a].map(x => (x + tonic) % 12));
  const i = NUM.indexOf(num.toUpperCase());
  const diatonic = !acc && chord.pcs.every(p => inA.has(p));
  if (diatonic) {
    const q = triadQ(b, i);
    if (q !== 'A') {
      const upper = q === 'M';
      let n = upper ? num.toUpperCase() : num.toLowerCase();
      let x = ext ?? '';
      let qq = q === 'd' ? '°' : '';
      if (x === '7' || x === 'maj7') {
        const s7 = seventh(b, i);
        if (q === 'd') { qq = s7 === 10 ? 'ø' : '°'; x = '7'; }
        else x = s7 === 11 ? 'maj7' : '7';
        if (qq === 'ø') x = '7';
      }
      // Major-seventh on a major triad written as plain 7 would read as a dominant 7: covered above.
      n = n + qq + x;
      return n + tail;
    }
  }
  // Chromatic (or would-be augmented): keep the exact root, respell against the new scale.
  const off = mod(chord.root - tonic, 12);
  const sb = MODES[b];
  for (const j of [i, i - 1, i + 1]) {
    const jj = mod(j, 7);
    const c = mod(off - sb[jj] + 6, 12) - 6;
    if (c >= -1 && c <= 1) {
      const n = num === num.toUpperCase() ? NUM[jj] : NUM[jj].toLowerCase();
      return `${c === 1 ? '#' : c === -1 ? 'b' : ''}${n}${qual ?? ''}${ext ?? ''}${tail}`;
    }
  }
  return sym;
}

export function remapChords(src: string, tonic: number, a: ModeName, b: ModeName): string {
  if (a === b || !seven(a) || !seven(b)) return src;
  return src.split('|').map(bar => bar.replace(/\S+/g, tok => {
    if (tok === '%') return tok;
    const [s, d] = tok.split(':');
    return remapChord(s, tonic, a, b) + (d ? `:${d}` : '');
  })).join('|');
}

// ---------------------------------------------------------------------------
// Rhythm rewriting
// ---------------------------------------------------------------------------

const stepsPerBar = (m: Meter) => m.beats * m.steps;
/** Accent groups in beats (given, or halves of the bar). */
function groupsOf(m: Meter): number[] {
  if (m.groups) return m.groups;
  if (m.beats === 4) return [2, 2];
  if (m.beats === 6) return [3, 3];
  return Array(m.beats).fill(1);
}
function groupStarts(m: Meter): Set<number> {
  const out = new Set<number>();
  let acc = 0;
  for (const g of groupsOf(m)) { out.add(acc * m.steps); acc += g; }
  return out;
}
const clean = (p: string) => p.replace(/[\s|]/g, '');

/** Brushed night drums: kick only on the downbeat, rim for snare/clap, shaker on the beats. */
export function brushDrums(p: string, m: Meter): string {
  const spb = stepsPerBar(m);
  return [...clean(p)].map((c, t) => {
    const pos = t % spb;
    const beat = pos % m.steps === 0;
    switch (c) {
      case 'k': return pos === 0 ? 'k' : '.';
      case 's': case 'x': return 'r';
      case 'h': case 'o': case 'b': case 'p': return beat ? 'p' : '.';
      case 'c': return 'j';
      case 'l': case 'm': case 'i': return '.';
      default: return c;
    }
  }).join('');
}

/** Driving battle drums: the written groove, a kick on every accent group, hats in every gap. */
export function driveDrums(p: string, m: Meter): string {
  const spb = stepsPerBar(m);
  const starts = groupStarts(m);
  const src = clean(p);
  // Shorter-than-a-bar patterns are tiled to a full bar first.
  const full = src.length < spb ? src.repeat(Math.ceil(spb / src.length)).slice(0, spb) : src;
  return [...full].map((c, t) => {
    const pos = t % spb;
    if (c !== '.' && c !== 'p') return c;
    if (starts.has(pos)) return 'k';
    return 'h';
  }).join('');
}

/** A bare groove for sections written without drums: kick on the downbeat, snare on the other accents. */
export function plainGroove(m: Meter): string {
  const starts = groupStarts(m);
  let out = '';
  for (let t = 0; t < stepsPerBar(m); t++) out += t === 0 ? 'k' : starts.has(t) ? 's' : '.';
  return out;
}

/** A one-bar fill: the groove's first half, then a snare/tom roll down to the next downbeat. */
export function battleFill(p: string, m: Meter): string {
  const spb = stepsPerBar(m);
  const bar = driveDrums(p, m).slice(0, spb).padEnd(spb, 'h');
  const half = Math.floor(spb / 2);
  const roll = ['s', 's', 'i', 'i', 'm', 'm', 'l', 'l'];
  let out = bar.slice(0, half);
  for (let j = 0; j < spb - half; j++) out += roll[Math.floor((j * roll.length) / (spb - half))];
  return out;
}

/** Driving bass: eighth-note roots with an octave kick and a chromatic approach into the next bar. */
export function pulseBass(m: Meter): string {
  const u = Math.max(1, m.steps / 2);
  const n = stepsPerBar(m) / u;
  const toks: string[] = [];
  for (let i = 0; i < n; i++) toks.push(`${i === n - 1 ? 'A' : i % 4 === 2 ? '8' : 'R'}:${u}`);
  return toks.join(' ');
}

/** Short brass stabs on every accent group. */
export function stabPad(m: Meter): string {
  const toks: string[] = [];
  for (const g of groupsOf(m)) {
    const len = g * m.steps;
    toks.push('x:1');
    if (len > 1) toks.push(`.:${len - 1}`);
  }
  return toks.join(' ');
}

/** Night bass: root, then the fifth, in two long notes per bar. */
export function sleepyBass(m: Meter): string {
  const spb = stepsPerBar(m);
  const first = Math.ceil(m.beats / 2) * m.steps;
  return first >= spb ? `R:${spb}` : `R:${first} 5:${spb - first}`;
}

/** Every other arpeggio note becomes a rest (same rhythm, half the notes). */
export function thinArp(p: string): string {
  let i = 0;
  return p.replace(/\S+/g, tok => {
    if (tok === '|') return tok;
    const keep = i++ % 2 === 0;
    if (keep) return tok;
    const d = /:(\d+)$/.exec(tok);
    return d ? `.:${d[1]}` : '.';
  });
}

// ---------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------

const BRIGHT = new Set<InstId>(['pulse12', 'pulse25', 'square', 'tri', 'brass', 'reed', 'accordion', 'strings', 'organ', 'pluck', 'koto', 'marimba', 'squarebass', 'fmbass']);
const SOFT_LEAD = new Set<InstId>(['flute', 'ocarina', 'choir', 'glass', 'celesta', 'harp', 'sine', 'epiano', 'warmpad', 'pad']);

function nightChannel(c: ChannelDef): ChannelDef {
  const o = { ...c };
  const lower = (x: number | undefined, d: number) => (x ?? d) >= 5 ? (x ?? d) - 1 : x;
  switch (c.role) {
    case 'lead': o.inst = BRIGHT.has(c.inst) ? 'flute' : c.inst; o.alt = 'ocarina'; o.octave = lower(c.octave, 5); break;
    case 'counter': o.inst = BRIGHT.has(c.inst) ? 'ocarina' : c.inst; o.octave = lower(c.octave, 4); o.vol = (c.vol ?? 1) * 0.85; break;
    case 'pad': o.inst = c.inst === 'choir' ? 'choir' : 'warmpad'; break;
    case 'bass': o.inst = 'subbass'; break;
    case 'arp': o.inst = BRIGHT.has(c.inst) ? 'harp' : c.inst; o.octave = lower(c.octave, 4); o.vol = (c.vol ?? 1) * 0.8; break;
    case 'drums': o.vol = (c.vol ?? 1) * 0.55; break;
    case 'perc': o.inst = (c.octave ?? 4) <= 2 ? 'subbass' : BRIGHT.has(c.inst) ? 'celesta' : c.inst; o.vol = (c.vol ?? 1) * 0.7; break;
    default: break;
  }
  return o;
}

function battleChannel(c: ChannelDef): ChannelDef {
  const o = { ...c };
  switch (c.role) {
    case 'lead': {
      const hard = c.inst === 'brass' || c.inst.startsWith('pulse') || c.inst === 'square';
      o.inst = hard ? c.inst : 'pulse25';
      // The region's own lead colour comes back on the swapped repeats.
      o.alt = hard ? 'brass' : c.inst;
      if (o.alt === o.inst) o.alt = 'pulse25';
      break;
    }
    case 'counter': o.inst = SOFT_LEAD.has(c.inst) ? 'square' : c.inst; o.vol = Math.min(c.vol ?? 1, 0.5); break;
    case 'pad': o.inst = 'brass'; o.vol = Math.min(c.vol ?? 1, 0.6); break;
    case 'bass': o.inst = 'fmbass'; o.vol = Math.max(c.vol ?? 1, 0.8); break;
    case 'arp': o.inst = 'pulse12'; o.vol = Math.min(c.vol ?? 1, 0.3); break;
    case 'drums': o.vol = Math.max(c.vol ?? 1, 0.55); break;
    default: break;
  }
  return o;
}

// ---------------------------------------------------------------------------
// Variant builders
// ---------------------------------------------------------------------------

const LINE_KEYWORDS = /^(thirds|sixths|guide|canon)/;

function remapSection(s: SectionDef, defTonic: string, defMode: ModeName, map: Partial<Record<ModeName, ModeName>>): SectionDef {
  const a = (s.mode ?? defMode) as ModeName;
  const b = map[a] ?? a;
  const o: SectionDef = { ...s, mode: b };
  if (a === b) return o;
  const tonic = pcOfName(s.tonic ?? defTonic);
  o.chords = remapChords(s.chords, tonic, a, b);
  if (s.lead) o.lead = remapLine(s.lead, a, b);
  if (s.counter && !LINE_KEYWORDS.test(s.counter)) o.counter = remapLine(s.counter, a, b);
  if (s.drone) o.drone = remapLine(s.drone, a, b);
  if (s.extra) o.extra = Object.fromEntries(Object.entries(s.extra).map(([k, v]) => [k, remapLine(v, a, b)]));
  return o;
}

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function pcOfName(n: string): number {
  return mod(LETTER[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0), 12);
}

function applyOverride(def: ThemeDef, ov: VariantOverride | undefined): ThemeDef {
  if (!ov) return def;
  if (ov.bpm) def.bpm = ov.bpm;
  if (ov.inst) def.channels = def.channels.map(c => (ov.inst![c.role] && (c.layer ?? 0) === 0 ? { ...c, inst: ov.inst![c.role]! } : c));
  ov.patch?.(def);
  return def;
}

export function nightOf(day: ThemeDef): ThemeDef {
  const region = day.id as RegionId;
  const ov = OVERRIDES[region]?.night;
  const map = { ...NIGHT_MODE, ...ov?.modes };
  const m = day.meter;
  const sections = Object.fromEntries(Object.entries(day.sections).map(([k, s]) => {
    const o = remapSection(s, day.tonic, day.mode, map);
    if (o.pad && o.pad !== '-') o.pad = 'hold';
    if (o.bass && o.bass !== '-') o.bass = sleepyBass(m);
    if (o.arp) o.arp = thinArp(o.arp);
    if (o.drums) o.drums = brushDrums(o.drums, m);
    delete o.fill;
    if (o.drumsHi) o.drumsHi = brushDrums(o.drumsHi, m);
    return [k, o];
  }));
  const mode = map[day.mode] ?? day.mode;
  const def: ThemeDef = {
    ...day,
    id: variantId(region, 'night'),
    title: `${day.title} · Night`,
    mode,
    bpm: Math.max(48, Math.round(day.bpm * NIGHT_TEMPO)),
    channels: day.channels.map(nightChannel),
    sections,
    verb: Math.min(0.42, (day.verb ?? 0.22) * 1.6),
    echo: Math.min(0.3, (day.echo ?? 0.14) * 1.3),
    gain: undefined,
    mood: `Night: the same tune slower and lower, one shade darker (${day.mode} → ${mode}), soft flute, warm pads and brushed drums`,
    motif: `${day.motif} At night in ${mode}, an octave lower.`,
  };
  return applyOverride(def, ov);
}

export function battleOf(day: ThemeDef): ThemeDef {
  const region = day.id as RegionId;
  const ov = OVERRIDES[region]?.battle;
  const map = { ...BATTLE_MODE, ...ov?.modes };
  const m = day.meter;
  const sections = Object.fromEntries(Object.entries(day.sections).map(([k, s]) => {
    const o = remapSection(s, day.tonic, day.mode, map);
    o.bass = pulseBass(m);
    o.pad = stabPad(m);
    const groove = o.drums ?? plainGroove(m);
    o.drums = driveDrums(groove, m);
    o.fill = s.fill ?? battleFill(groove, m);
    if (o.fill.replace(/[\s|]/g, '').length !== stepsPerBar(m)) o.fill = battleFill(groove, m);
    return [k, o];
  }));
  const mode = map[day.mode] ?? day.mode;
  // Quarter-note tempo floor (x/8 meters count eighths).
  const floor = m.unit === 8 ? BATTLE_MIN_QPM * 2 : BATTLE_MIN_QPM;
  const def: ThemeDef = {
    ...day,
    id: variantId(region, 'battle'),
    title: `${day.title} · Battle`,
    mode,
    bpm: Math.min(320, Math.max(floor, Math.round(day.bpm * BATTLE_TEMPO))),
    channels: day.channels.map(battleChannel),
    sections,
    verb: (day.verb ?? 0.22) * 0.7,
    echo: (day.echo ?? 0.14) * 0.7,
    gain: undefined,
    mood: `Battle: the same tune at a fighting pace${mode !== day.mode ? ` (${day.mode} → ${mode})` : ''}, pulse bass, brass stabs and full drums`,
    motif: `${day.motif} In battle at speed over a driving bass.`,
  };
  return applyOverride(def, ov);
}
