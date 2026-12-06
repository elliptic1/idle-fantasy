// Theme compiler: ThemeDef (hand-written sections + form) → flat Score.
// Pure and deterministic; runs once when a theme is first played (~ms).
//
// Degree tokens (lead, counter, drone, extra lines):
//   [b|#]<degree 1..8>[' or , per octave][:steps]   r[:steps] rest   -[:steps] tie
//   Degrees count within the section's mode scale; b/# alter by a semitone.
//   `|` marks a bar and is checked: every bar must sum to the meter.
// Bass tokens, per bar (pattern repeats each bar):
//   R chord bass   3 5 7 chord tones above it   8 octave   A chromatic approach
//   to the next chord's bass   P tonic pedal   . rest   - tie;  ' and , shift
//   an octave;  :steps duration.
// Arp tokens: chord-tone index 0.. into the voiced chord (^ up, _ down an octave).
// Pad: 'hold' (one stroke per chord) or x/. tokens with :steps.
// Drums: one char per step, see synth.ts DRUM_CHARS.

import {
  MODES, mod, parseRoman, voiceChord, bassNote, dominantOf, keyName, pcOf,
  type Chord, type Key, type ModeName,
} from './theory';
import { DRUM_CHARS, type DrumId } from './synth';
import type {
  ThemeDef, SectionDef, FormEntry, Score, ScoreEv, ChordSpan, SectionSpan, Role,
} from './types';

interface LineNote { t: number; d: number; step: number | null; chroma: number }

export function parseForm(src: string): FormEntry[] {
  return src.trim().split(/\s+/).map(tok => {
    const [section, ops] = tok.split(':');
    return { section, ops: ops ? ops.split(',') : [] };
  });
}

function err(theme: string, where: string, msg: string): Error {
  return new Error(`[${theme}/${where}] ${msg}`);
}

/** Parse degree tokens into notes relative to the scale (step index from tonic). */
export function parseLine(src: string, scaleLen: number, stepsPerBar: number, where: string): LineNote[] {
  const out: LineNote[] = [];
  let t = 0;
  let barStart = 0;
  const bars = src.split('|');
  bars.forEach((bar, bi) => {
    for (const tok of bar.trim().split(/\s+/)) {
      if (!tok) continue;
      const m = /^(?:(r)|(-)|(b|#)?([1-9])([',]*))(?::(\d+))?$/.exec(tok);
      if (!m) throw new Error(`${where}: bad token "${tok}"`);
      const d = m[6] ? Number(m[6]) : 1;
      if (m[1]) out.push({ t, d, step: null, chroma: 0 });
      else if (m[2]) {
        const last = out[out.length - 1];
        if (!last) throw new Error(`${where}: tie with nothing to tie`);
        last.d += d;
      } else {
        const deg = Number(m[4]);
        if (deg > scaleLen) throw new Error(`${where}: degree ${deg} outside a ${scaleLen}-note scale`);
        let oct = 0;
        for (const c of m[5]) oct += c === "'" ? 1 : -1;
        out.push({ t, d, step: deg - 1 + oct * scaleLen, chroma: m[3] === '#' ? 1 : m[3] === 'b' ? -1 : 0 });
      }
      t += d;
    }
    // Validate bar lengths when bars are marked (ignore a trailing empty piece).
    if (bars.length > 1 && (bar.trim() || bi < bars.length - 1)) {
      const len = t - barStart;
      // A piece between bar lines may hold several whole bars (e.g. a quoted motif).
      if (bar.trim() && (len === 0 || len % stepsPerBar !== 0)) throw new Error(`${where}: bar ${bi + 1} has ${len} steps, meter needs ${stepsPerBar}`);
    }
    barStart = t;
  });
  return out;
}

function lineLength(notes: LineNote[]): number {
  return notes.reduce((a, n) => Math.max(a, n.t + n.d), 0);
}

function stepMidi(k: Key, step: number, chroma: number, octave: number): number {
  const sc = MODES[k.mode];
  const n = sc.length;
  return 12 * (octave + 1 + Math.floor(step / n)) + k.tonic + sc[mod(step, n)] + chroma;
}

interface ChordAt { t: number; d: number; chord: Chord }

export function parseProgression(src: string, k: Key, bars: number, stepsPerBar: number, where: string): ChordAt[] {
  const barStrs = src.split('|').map(s => s.trim()).filter(s => s.length);
  if (barStrs.length !== bars) throw new Error(`${where}: ${barStrs.length} chord bars, section has ${bars}`);
  const out: ChordAt[] = [];
  barStrs.forEach((b, bi) => {
    const toks = b.split(/\s+/);
    if (toks.length === 1 && toks[0] === '%') {
      const last = out[out.length - 1];
      if (!last) throw new Error(`${where}: % with no previous chord`);
      out.push({ t: bi * stepsPerBar, d: stepsPerBar, chord: last.chord });
      return;
    }
    const explicit = toks.map(x => { const m = /:(\d+)$/.exec(x); return m ? Number(m[1]) : 0; });
    const used = explicit.reduce((a, x) => a + x, 0);
    const free = toks.length - explicit.filter(x => x).length;
    const each = free ? (stepsPerBar - used) / free : 0;
    if (free && (each <= 0 || !Number.isInteger(each))) throw new Error(`${where}: bar ${bi + 1} cannot split ${stepsPerBar} steps evenly`);
    let t = bi * stepsPerBar;
    toks.forEach((tok, i) => {
      const sym = tok.replace(/:\d+$/, '');
      const d = explicit[i] || each;
      let chord: Chord;
      try { chord = parseRoman(sym, k); } catch (e) { throw new Error(`${where}: ${(e as Error).message}`); }
      out.push({ t, d, chord });
      t += d;
    });
    if (t !== (bi + 1) * stepsPerBar) throw new Error(`${where}: bar ${bi + 1} chords sum to ${t - bi * stepsPerBar}`);
  });
  return out;
}

function transposeOps(ops: string[]): number {
  let s = 0;
  for (const o of ops) {
    const m = /^(up|dn)(\d+)$/.exec(o);
    if (m) s += (m[1] === 'up' ? 1 : -1) * Number(m[2]);
  }
  return s;
}

const VEL_STRONG = 1;
const VEL_WEAK = 0.82;

export function compileTheme(def: ThemeDef): Score {
  const id = def.id;
  const spb = def.meter.beats * def.meter.steps;
  const stepSec = 60 / def.bpm / def.meter.steps;
  const form = parseForm(def.form);
  const events: ScoreEv[] = [];
  const chordsOut: ChordSpan[] = [];
  const sectionsOut: SectionSpan[] = [];

  // Accent map from meter grouping.
  const groups = def.meter.groups ?? Array(def.meter.beats).fill(1);
  if (groups.reduce((a, b) => a + b, 0) !== def.meter.beats) throw err(id, 'meter', 'groups do not sum to beats');
  const strong = new Set<number>();
  { let acc = 0; for (const g of groups) { strong.add(acc * def.meter.steps); acc += g; } }
  const velAt = (t: number) => {
    const p = mod(Math.round(t), spb);
    return p === 0 ? VEL_STRONG : strong.has(p) ? 0.92 : VEL_WEAK;
  };
  const swingT = (t: number) => {
    if (!def.swing) return t;
    const half = def.meter.steps / 2;
    if (half >= 1 && Number.isInteger(t) && mod(t, def.meter.steps) === half) return t + def.swing * half;
    return t;
  };

  const chanIdx = (role: Role, layer = 0): number =>
    def.channels.findIndex(c => c.role === role && (c.layer ?? 0) === layer);
  const anyChan = (role: Role): number => def.channels.findIndex(c => c.role === role);

  // Resolve keys for every entry first (for dominant preparation).
  const entryKeys: Key[] = form.map(e => {
    const s = def.sections[e.section];
    if (!s) throw err(id, 'form', `unknown section ${e.section}`);
    const tonic = pcOf(s.tonic ?? def.tonic);
    return { tonic: mod(tonic + transposeOps(e.ops), 12), mode: (s.mode ?? def.mode) as ModeName };
  });

  let prevVoices: number[] | null = null;
  let prevBass: number | null = null;
  let base = 0;

  form.forEach((entry, ei) => {
    const s: SectionDef = def.sections[entry.section];
    const where = `${entry.section}#${ei}`;
    const k = entryKeys[ei];
    const ops = new Set(entry.ops);
    const len = s.bars * spb;
    const scaleLen = MODES[k.mode].length;
    sectionsOut.push({ t: base, d: len, name: entry.section, key: keyName(k), ops: entry.ops });

    // ---- harmony
    const prog = parseProgression(s.chords, k, s.bars, spb, `${id}/${where} chords`);
    const next = form[ei + 1];
    if (next && next.ops.includes('prep')) {
      // Dominant preparation: last chord becomes V7 of the next entry's key.
      const last = prog[prog.length - 1];
      last.chord = dominantOf(entryKeys[ei + 1]);
      last.chord = { ...last.chord, symbol: `V7→${keyName(entryKeys[ei + 1])}`, tags: ['secondary'] };
    }
    const padCh = anyChan('pad');
    const nVoices = padCh >= 0 ? def.channels[padCh].voices ?? 3 : 3;
    const padOct = padCh >= 0 ? def.channels[padCh].octave ?? 4 : 4;
    const lo = 12 * (padOct + 1) - 5; // G below C(oct)
    const hi = lo + 19;
    const voiced = prog.map(c => {
      const bass = bassNote(c.chord.bass, 31, 50, prevBass);
      const voices = voiceChord(c.chord, nVoices, lo, hi, bass, prevVoices, prevBass);
      prevVoices = voices;
      prevBass = bass;
      const span: ChordSpan = {
        t: base + c.t, d: c.d, symbol: c.chord.symbol, key: keyName(k), bass, voices, tags: c.chord.tags,
      };
      chordsOut.push(span);
      return { ...c, bass, voices };
    });
    const chordAt = (t: number) => {
      for (let i = voiced.length - 1; i >= 0; i--) if (voiced[i].t <= t) return { c: voiced[i], i };
      return { c: voiced[0], i: 0 };
    };

    const thin = ops.has('thin');
    const push = (ch: number, t: number, d: number, midi: number, vel: number, alt = false) => {
      if (ch < 0 || t >= len) return;
      const dd = Math.min(d, len - t);
      events.push(alt ? { t: base + swingT(t), d: dd, ch, midi, vel, alt } : { t: base + swingT(t), d: dd, ch, midi, vel });
    };

    /** Extend a note on `ch` with this pitch that ends exactly at `t` (within
     *  this section or carried over from the previous one). */
    const tie = (ch: number, t: number, d: number, midi: number): boolean => {
      const at = base + t;
      for (let i = events.length - 1; i >= 0 && i >= events.length - 1500; i--) {
        const e = events[i];
        if (e.ch !== ch || !('midi' in e)) continue;
        if (e.midi === midi && Math.abs(e.t + e.d - at) < 1e-6) {
          e.d += Math.min(d, len - t);
          return true;
        }
      }
      return false;
    };

    // ---- pad
    if (padCh >= 0 && s.pad !== '-') {
      const pat = s.pad ?? 'hold';
      if (pat === 'hold') {
        // Common tones between successive chords are tied, not re-struck.
        for (const c of voiced) for (const m of c.voices) {
          if (!tie(padCh, c.t, c.d, m)) push(padCh, c.t, c.d, m, 0.9);
        }
      } else {
        forEachBarToken(pat, s.bars, spb, `${id}/${where} pad`, (t, d, tok) => {
          if (tok === '.') return;
          const { c } = chordAt(t);
          const end = Math.min(t + d, c.t + c.d);
          for (const m of c.voices) push(padCh, t, end - t, m, velAt(t));
        });
      }
    }

    // ---- bass
    const bassCh = anyChan('bass');
    if (bassCh >= 0 && s.bass && s.bass !== '-' && !ops.has('motifbass')) {
      const pedal = bassNote(k.tonic, 31, 45, null);
      let lastBass: ScoreEv | null = null;
      forEachBarToken(s.bass, s.bars, spb, `${id}/${where} bass`, (t, d, tok, ext) => {
        if (tok === '.') { lastBass = null; return; }
        // A held pedal ('P' or 'R' filling whole bars) continues instead of re-striking.
        if ((tok === 'P' || tok === 'R') && d >= spb) {
          const { c } = chordAt(t);
          const m0 = tok === 'P' ? pedal : c.bass;
          if (tie(bassCh, t, d, m0)) { lastBass = null; return; }
        }
        if (tok === '-') {
          // Tie: lengthen the previous bass note.
          if (lastBass && 'd' in lastBass) lastBass.d = Math.min(lastBass.d + d, len - (lastBass.t - base));
          void ext;
          return;
        }
        const { c, i } = chordAt(t);
        let oct = 0;
        for (const ch of tok.slice(1)) oct += ch === "'" ? 12 : ch === ',' ? -12 : 0;
        const nextC = voiced[i + 1] ?? null;
        let m: number;
        switch (tok[0]) {
          case 'R': m = c.bass; break;
          case 'P': m = pedal; break;
          case '8': m = c.bass + 12; break;
          case '3': m = above(c.bass, c.chord.pcs[1]); break;
          case '5': m = above(c.bass, c.chord.pcs[2] ?? c.chord.pcs[0]); break;
          case '7': m = above(c.bass, c.chord.pcs[3] ?? c.chord.pcs[2]); break;
          case 'A': {
            const target = nextC ? nextC.bass : voiced[0].bass;
            m = target + (target > c.bass ? -1 : 1);
            break;
          }
          default: throw err(id, where, `bad bass token ${tok}`);
        }
        push(bassCh, t, d, m + oct, velAt(t));
        lastBass = events[events.length - 1];
      });
    }

    // ---- arp
    const arpCh = anyChan('arp');
    if (arpCh >= 0 && s.arp && !thin) {
      const aOct = def.channels[arpCh].octave ?? 4;
      forEachBarToken(s.arp, s.bars, spb, `${id}/${where} arp`, (t, d, tok) => {
        if (tok === '.') return;
        const mm = /^(\d)([\^_]*)$/.exec(tok);
        if (!mm) throw err(id, where, `bad arp token ${tok}`);
        const { c } = chordAt(t);
        const vs = c.voices;
        const shift = 12 * Math.round((12 * (aOct + 1) - vs[0]) / 12);
        const idx = Number(mm[1]);
        let m = vs[idx % vs.length] + 12 * Math.floor(idx / vs.length) + shift;
        for (const ch of mm[2]) m += ch === '^' ? 12 : -12;
        push(arpCh, t, d, m, velAt(t) * 0.9);
      });
    }

    // ---- lead
    const leadCh = chanIdx('lead');
    const leadOct = leadCh >= 0 ? def.channels[leadCh].octave ?? 5 : 5;
    let lead: LineNote[] = [];
    if (s.lead) {
      lead = parseLine(s.lead, scaleLen, spb, `${id}/${where} lead`);
      if (lineLength(lead) > len) throw err(id, where, `lead is ${lineLength(lead)} steps, section is ${len}`);
      if (ops.has('orn')) lead = ornament(lead, scaleLen);
    }
    const leadOctShift = ops.has('oct') ? 1 : 0;
    if (leadCh >= 0 && !ops.has('nolead') && !thin) {
      for (const n of lead) {
        if (n.step === null) continue;
        push(leadCh, n.t, n.d, stepMidi(k, n.step, n.chroma, leadOct + leadOctShift), velAt(n.t), ops.has('swap'));
      }
    }
    if (ops.has('motifbass') && bassCh >= 0) {
      for (const n of lead) if (n.step !== null) push(bassCh, n.t, n.d, stepMidi(k, n.step, n.chroma, 2), velAt(n.t));
    }

    // ---- counter
    const ctrCh = anyChan('counter');
    if (ctrCh >= 0 && !thin) {
      const cOct = def.channels[ctrCh].octave ?? 4;
      let spec = s.counter;
      if (ops.has('thirds')) spec = 'thirds';
      if (ops.has('sixths')) spec = 'sixths';
      if (ops.has('canon')) spec = spec?.startsWith('canon') ? spec : `canon:${spb}:-7`;
      if (spec === 'guide') {
        let prev: number | null = null;
        for (const c of voiced) {
          const pc = c.chord.pcs[3] ?? c.chord.pcs[1];
          const m = bassNote(pc, 12 * (cOct + 1) - 2, 12 * (cOct + 1) + 10, prev);
          prev = m;
          push(ctrCh, c.t, c.d, m, 0.85);
        }
      } else if (spec === 'thirds' || spec === 'sixths' || spec?.startsWith('canon')) {
        let shift = spec === 'thirds' ? -2 : spec === 'sixths' ? -5 : 0;
        let delay = 0;
        if (spec.startsWith('canon')) {
          const [, dl, sh] = spec.split(':');
          delay = Number(dl);
          shift = Number(sh);
        }
        const srcOct = leadOct + leadOctShift;
        for (const n of lead) {
          if (n.step === null) continue;
          const tt = n.t + delay;
          if (tt >= len) continue;
          // Derived lines stay diatonic (chromatic notes keep their alteration).
          push(ctrCh, tt, n.d, stepMidi(k, n.step + shift, n.chroma, srcOct), velAt(tt) * 0.85);
        }
      } else if (spec) {
        const ctr = parseLine(spec, scaleLen, spb, `${id}/${where} counter`);
        if (lineLength(ctr) > len) throw err(id, where, 'counter longer than section');
        for (const n of ctr) if (n.step !== null) push(ctrCh, n.t, n.d, stepMidi(k, n.step, n.chroma, cOct), velAt(n.t) * 0.9);
      }
    }

    // ---- drone
    const droneCh = anyChan('drone');
    if (droneCh >= 0 && s.drone) {
      const dOct = def.channels[droneCh].octave ?? 3;
      const line = parseLine(s.drone, scaleLen, spb, `${id}/${where} drone`);
      const ll = lineLength(line);
      for (let off = 0; off < len; off += ll) {
        for (const n of line) {
          if (n.step === null) continue;
          const m = stepMidi(k, n.step, n.chroma, dOct);
          if (!tie(droneCh, off + n.t, n.d, m)) push(droneCh, off + n.t, n.d, m, 0.9);
        }
      }
    }

    // ---- extra lines by channel id
    if (s.extra && !thin) {
      for (const [cid, src] of Object.entries(s.extra)) {
        const ch = def.channels.findIndex(c => c.id === cid);
        if (ch < 0) throw err(id, where, `extra line for unknown channel ${cid}`);
        const eo = def.channels[ch].octave ?? 4;
        const line = parseLine(src, scaleLen, spb, `${id}/${where} extra ${cid}`);
        const ll = lineLength(line);
        for (let off = 0; off < len; off += ll) {
          for (const n of line) if (n.step !== null) push(ch, off + n.t, n.d, stepMidi(k, n.step, n.chroma, eo), velAt(n.t) * 0.9);
        }
      }
    }

    // ---- drums
    const drumCh = chanIdx('drums', 0);
    if (drumCh >= 0 && s.drums && !ops.has('nodrums') && !thin) {
      emitDrums(s.drums, s.fill, len, spb, (t, c) => {
        if (ops.has('halfdrums') && !'kscTg'.includes(c)) return;
        events.push({ t: base + swingT(t), ch: drumCh, drum: DRUM_CHARS[c], vel: velAt(t) });
      }, `${id}/${where} drums`);
    }
    const hiCh = chanIdx('drums', 1) >= 0 ? chanIdx('drums', 1) : chanIdx('perc', 1);
    if (hiCh >= 0 && s.drumsHi && !ops.has('nodrums')) {
      emitDrums(s.drumsHi, undefined, len, spb, (t, c) => {
        events.push({ t: base + swingT(t), ch: hiCh, drum: DRUM_CHARS[c], vel: velAt(t) });
      }, `${id}/${where} drumsHi`);
    }

    base += len;
  });

  events.sort((a, b) => a.t - b.t);
  return { id, stepSec, stepsPerBar: spb, totalSteps: base, events, chords: chordsOut, sections: sectionsOut };
}

function above(bass: number, pc: number): number {
  let m = bass + mod(pc - bass, 12);
  if (m === bass) m += 12;
  return m;
}

/** Iterate a per-bar pattern over every bar of a section. `ext` lengthens the
 *  previous note (for '-' ties). */
function forEachBarToken(
  pat: string, bars: number, spb: number, where: string,
  fn: (t: number, d: number, tok: string, ext: () => void) => void,
): void {
  const toks = pat.replace(/\|/g, ' ').trim().split(/\s+/).map(x => {
    const m = /^(.+?)(?::(\d+))?$/.exec(x)!;
    return { tok: m[1], d: m[2] ? Number(m[2]) : 1 };
  });
  const plen = toks.reduce((a, x) => a + x.d, 0);
  if (plen % spb !== 0 && spb % plen !== 0) throw new Error(`${where}: pattern of ${plen} steps does not fit a ${spb}-step bar`);
  const total = bars * spb;
  for (let off = 0; off < total; off += plen) {
    let t = off;
    for (const x of toks) {
      if (t >= total) break;
      fn(t, x.d, x.tok, () => { /* ties handled by longer durations */ });
      t += x.d;
    }
  }
}

function emitDrums(pat: string, fill: string | undefined, len: number, spb: number, fn: (t: number, c: string) => void, where: string) {
  const clean = pat.replace(/[\s|]/g, '');
  const f = fill?.replace(/[\s|]/g, '');
  if (clean.length % spb !== 0 && spb % clean.length !== 0) throw new Error(`${where}: drum pattern length ${clean.length} vs bar ${spb}`);
  if (f && f.length !== spb) throw new Error(`${where}: fill must be one bar (${spb})`);
  for (const ch of clean + (f ?? '')) if (ch !== '.' && !(ch in DRUM_CHARS)) throw new Error(`${where}: bad drum char ${ch}`);
  for (let t = 0; t < len; t++) {
    const inFill = f && t >= len - spb;
    const c = inFill ? f[t - (len - spb)] : clean[t % clean.length];
    if (c !== '.') fn(t, c);
  }
}

/** Ornamentation variation: fill melodic thirds with a passing tone and add
 *  upper-neighbour turns on long notes. Deterministic. */
function ornament(line: LineNote[], n: number): LineNote[] {
  const out: LineNote[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    if (a.step !== null && b && b.step !== null && b.t === a.t + a.d && a.d >= 2 && a.d % 2 === 0) {
      const gap = b.step - a.step;
      if (Math.abs(gap) === 2) {
        out.push({ ...a, d: a.d / 2 });
        out.push({ t: a.t + a.d / 2, d: a.d / 2, step: a.step + Math.sign(gap), chroma: 0 });
        continue;
      }
      if (a.d >= 4 && gap === 0) {
        out.push({ ...a, d: a.d / 2 });
        out.push({ t: a.t + a.d / 2, d: a.d / 4, step: a.step + 1, chroma: 0 });
        out.push({ t: a.t + (3 * a.d) / 4, d: a.d / 4, step: a.step, chroma: a.chroma });
        continue;
      }
    }
    out.push(a);
  }
  void n;
  return out;
}

/** Steps where the pad/bass structural voices move (for tests): bass + voices per chord. */
export function structuralVoices(score: Score): number[][] {
  return score.chords.map(c => [c.bass, ...c.voices]);
}
