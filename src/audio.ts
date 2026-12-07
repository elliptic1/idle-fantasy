// Idle Fantasy: original 16-bit style chiptune soundtrack and SFX, synthesized
// at runtime with WebAudio. No samples, no third-party music. Every melody
// here is composed for this game.
//
// Every public function is a safe no-op when AudioContext is unavailable
// (Node tests, very old browsers) and none of them throw.

export type Track = 'title' | 'overworld' | 'battle' | 'camp' | 'prologue';
export type Sfx =
  | 'hit' | 'crit' | 'spell' | 'heal' | 'coin' | 'xp' | 'levelup'
  | 'loot' | 'chest' | 'select' | 'upgrade' | 'region' | 'victory'
  // per-material / element weapon hits and guard blocks (see gear-fx.ts)
  | 'thunk' | 'clang' | 'chime' | 'sizzle' | 'frost' | 'zap' | 'block';

// ---------------------------------------------------------------------------
// Pattern data
// ---------------------------------------------------------------------------
// Note channels: space-separated tokens. A token is a note (`C4`, `F#5`,
// `Bb3`), a chord (`C4+E4+G4`) or a rest (`.`), optionally followed by
// `:n`, its length in steps (default 1). `|` marks bars and is ignored.
// Drum channels: one character per step: k kick, s snare, h hat,
// o open hat, c crash+kick, . rest.
// A channel shorter than the loop repeats; its length must divide the loop.

type InstName = 'lead25' | 'lead125' | 'square' | 'pad' | 'bass' | 'subbass' | 'bell' | 'flute';

interface NoteChannel {
  inst: InstName;
  notes: string;
  vol?: number;
  pan?: number;
  /** Re-strike held notes every n steps (rhythmic stabs). */
  retrig?: number;
}
interface DrumChannel { drums: string; vol?: number }
type Channel = NoteChannel | DrumChannel;

interface TrackDef {
  bpm: number;
  stepsPerBeat: number;
  channels: Channel[];
}

/** Arpeggio/bass helper. `spec` lists chords as comma-joined notes, with an
 * optional `*n` repeat (`F2,C3*2`). Each chord consumes one copy of `pat`,
 * whose tokens are chord indices with optional `^` (octave up), `_` (octave
 * down) and `:n` length, or `.` for a rest. */
function arp(spec: string, pat: string): string {
  const out: string[] = [];
  const patToks = pat.trim().split(/\s+/);
  for (const entry of spec.trim().split(/\s+/)) {
    const [chordStr, repStr] = entry.split('*');
    const chord = chordStr.split(',').map(noteToMidi);
    const reps = repStr ? Number(repStr) : 1;
    for (let r = 0; r < reps; r++) {
      for (const t of patToks) {
        const m = /^(\.|\d)([\^_]*)(?::(\d+))?$/.exec(t);
        if (!m) throw new Error(`bad arp token ${t}`);
        const dur = m[3] ? `:${m[3]}` : '';
        if (m[1] === '.') { out.push(`.${dur}`); continue; }
        let midi = chord[Number(m[1]) % chord.length];
        for (const c of m[2]) midi += c === '^' ? 12 : -12;
        out.push(midiToName(midi) + dur);
      }
    }
  }
  return out.join(' ');
}

const NOTE_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PC_NAME = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function noteToMidi(n: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
  if (!m) throw new Error(`bad note ${n}`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + NOTE_PC[m[1]] + acc;
}
function midiToName(m: number): string {
  return PC_NAME[((m % 12) + 12) % 12] + String(Math.floor(m / 12) - 1);
}

const TRACKS: Record<Track, TrackDef> = {
  // D major with a Lydian II chord (E over D): bright, hopeful, a little
  // grand. 8 bars at 76 bpm, about 25 s.
  title: {
    bpm: 76,
    stepsPerBeat: 2,
    channels: [
      {
        inst: 'lead25', vol: 0.9, pan: 0.1, notes:
          'A4:2 D5:2 F#5:4 | G#5:2 F#5:2 E5:4 | D5:2 F#5:2 A5:3 F#5:1 | B5:4 G#5:2 E5:2 | ' +
          'F#5:3 E5:1 D5:2 B4:2 | D5:2 G5:2 B5:2 A5:2 | A5:3 G5:1 F#5:2 E5:2 | E5:6 .:2',
      },
      {
        inst: 'pad', vol: 0.5, pan: -0.2, notes:
          'D4+F#4+A4:8 | E4+G#4+B4:8 | D4+F#4+A4:8 | E4+G#4+B4:8 | ' +
          'D4+F#4+B4:8 | D4+G4+B4:8 | C#4+E4+A4:8 | D4+E4+A4:4 C#4+E4+A4:4',
      },
      {
        inst: 'bass', vol: 0.9, notes:
          'D2:4 A2:4 | D2:4 D3:4 | D2:4 A2:4 | D2:4 D3:4 | B1:4 F#2:4 | G1:4 D2:4 | A1:4 E2:4 | A1:4 C#2:4',
      },
      { drums: 'k...h...k...s..h', vol: 0.55 },
    ],
  },

  // F major adventuring march. A section (bars 1-8) states the tune, B section
  // (bars 9-16) moves to the relative minor and climbs back home.
  // 16 bars at 120 bpm = 32 s.
  overworld: {
    bpm: 120,
    stepsPerBeat: 2,
    channels: [
      {
        inst: 'lead25', vol: 0.85, pan: 0.15, notes:
          // A
          'A4:2 C5:2 F5:3 E5:1 | D5:2 C5:2 G4:4 | A4:2 D5:2 F5:2 E5:1 D5:1 | D5:3 C5:1 Bb4:2 F4:2 | ' +
          'A4:2 C5:2 F5:2 G5:1 A5:1 | G5:3 E5:1 C5:4 | D5:2 F5:2 E5:2 G5:2 | F5:6 .:2 | ' +
          // B
          'D5:1 E5:1 F5:2 A5:3 G5:1 | E5:2 C5:2 A4:4 | Bb4:1 C5:1 D5:2 F5:3 D5:1 | C5:2 A4:2 F4:4 | ' +
          'G4:1 A4:1 Bb4:2 D5:3 C5:1 | Bb4:2 G4:2 E4:2 G4:2 | F4:2 Bb4:2 D5:2 F5:2 | E5:3 F5:1 G5:2 .:2',
      },
      {
        inst: 'square', vol: 0.45, pan: -0.3, notes:
          // A
          'F4:4 A4:4 | E4:4 E5:1 D5:1 C5:1 D5:1 | F4:4 A4:4 | F4:4 D4:4 | ' +
          'C4:4 F4:4 | E4:4 G4:2 E4:2 | Bb4:2 D5:2 C5:2 E5:2 | A4:2 C5:2 A4:2 G4:2 | ' +
          // B
          'F4:4 A4:4 | E4:4 A4:4 | D4:4 F4:4 | A4:2 C5:2 F5:4 | ' +
          'D4:4 G4:4 | E4:4 G4:2 C5:2 | D4:4 F4:4 | C4:2 E4:2 G4:2 Bb4:2',
      },
      {
        inst: 'bass', vol: 0.95, notes: arp(
          'F2,C3*2 C2,G2*2 D2,A2*2 Bb1,F2*2 F2,C3*2 C2,G2*2 Bb1,F2 C2,G2 F2,C3*2 ' +
          'D2,A2*2 A1,E2*2 Bb1,F2*2 F2,C3*2 G1,D2*2 C2,G2*2 Bb1,F2*2 C2,G2*2',
          '0 0^ 1 0^'),
      },
      { drums: 'khshkksh' + 'khshkksh' + 'khshkksh' + 'khshksss', vol: 0.6 },
    ],
  },

  // E minor, driving 16th-note bass and a four-on-the-floor-ish kit.
  // 16 bars at 150 bpm = 25.6 s.
  battle: {
    bpm: 150,
    stepsPerBeat: 4,
    channels: [
      {
        inst: 'lead25', vol: 0.8, pan: 0.15, notes:
          'E5:3 B4:1 E5:2 F#5:2 G5:4 F#5:2 E5:2 | D5:2 E5:2 B4:4 .:2 B4:1 D5:1 E5:2 G5:2 | ' +
          'G5:3 F#5:1 E5:2 G5:2 C6:4 B5:2 G5:2 | A5:6 F#5:2 D5:4 E5:2 F#5:2 | ' +
          'E5:3 B4:1 E5:2 F#5:2 G5:4 A5:2 B5:2 | B5:4 A5:2 G5:2 F#5:2 G5:2 E5:4 | ' +
          'E5:2 G5:2 C6:2 B5:2 A5:2 G5:2 E5:2 G5:2 | F#5:6 D#5:2 B4:8 | ' +
          'A4:2 C5:2 E5:4 D5:2 C5:2 B4:4 | C5:2 E5:2 A5:6 G5:2 E5:4 | ' +
          'G5:2 F#5:2 E5:4 B4:2 E5:2 G5:4 | F#5:2 E5:2 D5:2 E5:2 B4:8 | ' +
          'C5:2 E5:2 G5:4 C6:4 B5:2 G5:2 | A5:2 F#5:2 D5:4 F#5:2 A5:2 D6:4 | ' +
          'D#6:4 B5:2 F#5:2 D#5:4 F#5:4 | B5:8 A5:2 G5:2 F#5:2 D#5:2',
      },
      {
        inst: 'square', vol: 0.4, pan: -0.3, retrig: 2, notes:
          'G4:8 B4:8 | G4:8 B4:8 | G4:8 E4:8 | F#4:8 A4:8 | G4:8 B4:8 | G4:8 B4:8 | E4:8 G4:8 | D#4:8 F#4:8 | ' +
          'E4:8 C4:8 | E4:8 A4:8 | G4:8 B4:8 | G4:8 E4:8 | E4:8 G4:8 | F#4:8 A4:8 | D#4:8 F#4:8 | B3:8 D#4:8',
      },
      {
        inst: 'bass', vol: 1, notes: arp(
          'E2,B2*2 C2,G2 D2,A2 E2,B2*2 C2,G2 B1,F#2 A1,E2*2 E2,B2*2 C2,G2 D2,A2 B1,F#2*2',
          '0 0 0^ 0 0 0^ 0 1 0 0 0^ 0 0 0^ 1 0^'),
      },
      {
        drums:
          'c.h.s.hkk.h.s.hh' + 'k.h.s.hkk.h.s.hh' + 'k.h.s.hkk.h.s.hh' + 'k.h.s.hkk.s.ssss',
        vol: 0.7,
      },
    ],
  },

  // G major lullaby: soft flute-like lead over a bell arpeggio.
  // 8 bars at 72 bpm, about 26.7 s.
  camp: {
    bpm: 72,
    stepsPerBeat: 2,
    channels: [
      {
        inst: 'flute', vol: 0.8, pan: 0.1, notes:
          'B4:3 A4:1 G4:2 D4:2 | E4:2 G4:2 B4:4 | C5:3 B4:1 A4:2 G4:2 | A4:6 .:2 | ' +
          'B4:3 C5:1 D5:2 B4:2 | G4:2 B4:2 E5:4 | C5:2 A4:2 F#4:2 A4:2 | G4:6 .:2',
      },
      {
        inst: 'bell', vol: 0.45, pan: -0.25, notes: arp(
          'G3,B3,D4*2 E3,G3,B3*2 G3,C4,E4*2 F#3,A3,D4*2 G3,B3,D4*2 E3,G3,B3*2 A3,C4,E4 F#3,A3,D4 G3,B3,D4*2',
          '0 1 2 1'),
      },
      { inst: 'subbass', vol: 0.8, notes: 'G2:8 | E2:8 | C2:8 | D2:8 | G2:8 | E2:8 | A2:4 D2:4 | G2:8' },
    ],
  },

  // A minor with a harmonic-minor E major turn: slow pads, a drifting
  // arpeggio and a sparse lead entering halfway. 8 bars at 60 bpm = 32 s.
  prologue: {
    bpm: 60,
    stepsPerBeat: 2,
    channels: [
      {
        inst: 'pad', vol: 0.55, notes:
          'A3+C4+E4:8 | A3+C4+F4:8 | B3+D4+G4:8 | B3+E4+G4:8 | A3+C4+E4:8 | A3+D4+F4:8 | A3+C4+F4:8 | G#3+B3+E4:8',
      },
      {
        inst: 'lead125', vol: 0.35, pan: -0.35, notes: arp(
          'A4,C5,E5 F4,A4,C5 G4,B4,D5 E4,G4,B4 A4,C5,E5 D4,F4,A4 F4,A4,C5 E4,G#4,B4',
          '0 1 2 0^ 1^ 0^ 2 1'),
      },
      {
        inst: 'flute', vol: 0.75, pan: 0.2, notes:
          '.:8 | .:8 | .:8 | .:4 B4:2 C5:2 | E5:4 C5:2 D5:2 | F5:6 E5:2 | C5:4 A4:4 | B4:4 G#4:4',
      },
      { inst: 'subbass', vol: 0.8, notes: 'A1:8 | F1:8 | G1:8 | E1:8 | A1:8 | D2:8 | F1:8 | E1:8' },
      { drums: 'k...............', vol: 0.4 },
    ],
  },
};

// ---------------------------------------------------------------------------
// Pattern compiler (pure; no WebAudio needed)
// ---------------------------------------------------------------------------

interface NoteEvent { ch: number; midis: number[]; dur: number }
interface DrumEvent { ch: number; drum: string }
interface CompiledTrack {
  stepDur: number;
  loopSteps: number;
  loopSeconds: number;
  /** Events indexed by step within the loop. */
  steps: Array<Array<NoteEvent | DrumEvent>>;
}

function isDrum(c: Channel): c is DrumChannel { return 'drums' in c; }

function parseNotes(src: string): Array<{ midis: number[] | null; dur: number }> {
  const out: Array<{ midis: number[] | null; dur: number }> = [];
  for (const tok of src.replace(/\|/g, ' ').trim().split(/\s+/)) {
    if (!tok) continue;
    const [body, durStr] = tok.split(':');
    const dur = durStr === undefined ? 1 : Number(durStr);
    if (!Number.isInteger(dur) || dur < 1) throw new Error(`bad duration in ${tok}`);
    out.push({ midis: body === '.' ? null : body.split('+').map(noteToMidi), dur });
  }
  return out;
}

function compileTrack(def: TrackDef): CompiledTrack {
  const stepDur = 60 / def.bpm / def.stepsPerBeat;
  const lens: number[] = [];
  const parsed = def.channels.map((c) => {
    if (isDrum(c)) {
      if (/[^kshoc.]/.test(c.drums)) throw new Error('bad drum char');
      lens.push(c.drums.length);
      return null;
    }
    const p = parseNotes(c.notes);
    lens.push(p.reduce((a, n) => a + n.dur, 0));
    return p;
  });
  const loopSteps = Math.max(...lens);
  for (const l of lens) {
    if (l <= 0 || loopSteps % l !== 0) throw new Error(`channel length ${l} does not divide loop ${loopSteps}`);
  }
  const steps: Array<Array<NoteEvent | DrumEvent>> = Array.from({ length: loopSteps }, () => []);
  def.channels.forEach((c, ch) => {
    const len = lens[ch];
    for (let base = 0; base < loopSteps; base += len) {
      if (isDrum(c)) {
        for (let i = 0; i < len; i++) {
          const d = c.drums[i];
          if (d !== '.') steps[base + i].push({ ch, drum: d });
        }
        continue;
      }
      let pos = base;
      for (const n of parsed[ch]!) {
        if (n.midis) {
          const r = c.retrig;
          if (r && n.dur > r) {
            for (let k = 0; k < n.dur; k += r) {
              steps[pos + k].push({ ch, midis: n.midis, dur: Math.min(r, n.dur - k) });
            }
          } else {
            steps[pos].push({ ch, midis: n.midis, dur: n.dur });
          }
        }
        pos += n.dur;
      }
    }
  });
  return { stepDur, loopSteps, loopSeconds: loopSteps * stepDur, steps };
}

const compiledCache: Partial<Record<Track, CompiledTrack>> = {};
function compiled(t: Track): CompiledTrack {
  return (compiledCache[t] ??= compileTrack(TRACKS[t]));
}

/** Test hook: loop length and max simultaneous tonal notes for each track. */
export function _trackInfo(t: Track): { loopSeconds: number; loopSteps: number; maxPolyphony: number } {
  const c = compiled(t);
  // Polyphony: count notes sounding at each step (ignoring release tails).
  const sounding = new Array<number>(c.loopSteps).fill(0);
  c.steps.forEach((evs, s) => {
    for (const e of evs) {
      if (!('midis' in e)) continue;
      for (let k = 0; k < e.dur; k++) sounding[(s + k) % c.loopSteps] += e.midis.length;
    }
  });
  return { loopSeconds: c.loopSeconds, loopSteps: c.loopSteps, maxPolyphony: Math.max(...sounding) };
}
export const _TRACK_NAMES: readonly Track[] = ['title', 'overworld', 'battle', 'camp', 'prologue'];

// ---------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------

interface Inst {
  wave: 'p125' | 'p25' | 'p50' | 'triangle' | 'sine';
  a: number; d: number; s: number; r: number;
  gain: number;
  gate: number;   // fraction of the step length the note is held
  cutoff: number; // channel lowpass
}

const INSTS: Record<InstName, Inst> = {
  lead25:  { wave: 'p25', a: 0.006, d: 0.18, s: 0.55, r: 0.10, gain: 0.30, gate: 0.92, cutoff: 5200 },
  lead125: { wave: 'p125', a: 0.004, d: 0.10, s: 0.30, r: 0.12, gain: 0.26, gate: 0.6, cutoff: 4200 },
  square:  { wave: 'p50', a: 0.008, d: 0.15, s: 0.50, r: 0.08, gain: 0.24, gate: 0.85, cutoff: 2600 },
  pad:     { wave: 'p50', a: 0.35, d: 0.6, s: 0.75, r: 0.6, gain: 0.12, gate: 1.0, cutoff: 1300 },
  bass:    { wave: 'triangle', a: 0.004, d: 0.12, s: 0.7, r: 0.05, gain: 0.55, gate: 0.7, cutoff: 3000 },
  subbass: { wave: 'sine', a: 0.05, d: 0.4, s: 0.8, r: 0.4, gain: 0.5, gate: 0.95, cutoff: 1200 },
  bell:    { wave: 'sine', a: 0.003, d: 0.5, s: 0.0, r: 0.3, gain: 0.30, gate: 1.0, cutoff: 6000 },
  flute:   { wave: 'triangle', a: 0.06, d: 0.3, s: 0.75, r: 0.18, gain: 0.42, gate: 0.95, cutoff: 3500 },
};

// ---------------------------------------------------------------------------
// Audio graph state
// ---------------------------------------------------------------------------

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let sfxBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
const waves: Partial<Record<Inst['wave'], PeriodicWave>> = {};

let muted = false;
let musicOn = true;
let desired: Track | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let musicVoices = 0;
let sfxVoices = 0;
const lastSfx: Partial<Record<Sfx, number>> = {};

const MUSIC_LEVEL = 0.126; // about -18 dB
const SFX_LEVEL = 0.2;     // about -14 dB
const LOOKAHEAD = 0.15;
const MAX_MUSIC_VOICES = 12; // includes release tails; tracks use <= 6 at once
const MAX_SFX_VOICES = 24;
const FADE = 0.6;

interface Player {
  track: Track;
  data: CompiledTrack;
  out: GainNode;
  chans: Array<{ in: AudioNode; nodes: AudioNode[] } | null>;
  step: number;
  next: number;
  alive: boolean;
}
let player: Player | null = null;

function getCtor(): (new () => Ctx) | null {
  const g = globalThis as unknown as { AudioContext?: new () => Ctx; webkitAudioContext?: new () => Ctx };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

function pulseWave(c: Ctx, duty: number): PeriodicWave {
  const N = 32;
  const real = new Float32Array(N);
  const imag = new Float32Array(N);
  for (let n = 1; n < N; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
  return c.createPeriodicWave(real, imag);
}

function impulse(c: Ctx, seconds: number, decay: number): AudioBuffer {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

function buildGraph(c: Ctx): void {
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 6;
  comp.ratio.value = 12;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  comp.connect(c.destination);

  master = c.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(comp);

  musicBus = c.createGain();
  musicBus.gain.value = musicOn ? MUSIC_LEVEL : 0;
  sfxBus = c.createGain();
  sfxBus.gain.value = SFX_LEVEL;
  musicBus.connect(master);
  sfxBus.connect(master);

  // Light stereo echo: two cross-panned delay lines with ~0.25 feedback.
  const echoSend = c.createGain();
  echoSend.gain.value = 0.16;
  musicBus.connect(echoSend);
  const sfxEcho = c.createGain();
  sfxEcho.gain.value = 0.08;
  sfxBus.connect(sfxEcho);
  for (const [time, pan] of [[0.29, -0.6], [0.43, 0.6]] as const) {
    const dl = c.createDelay(1);
    dl.delayTime.value = time;
    const fb = c.createGain();
    fb.gain.value = 0.25;
    const tone = c.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2400;
    const p = c.createStereoPanner();
    p.pan.value = pan;
    echoSend.connect(dl);
    sfxEcho.connect(dl);
    dl.connect(tone);
    tone.connect(fb);
    fb.connect(dl);
    tone.connect(p);
    p.connect(master);
  }

  // Short generated reverb.
  const verb = c.createConvolver();
  verb.buffer = impulse(c, 1.6, 3);
  const verbSend = c.createGain();
  verbSend.gain.value = 0.22;
  const verbSfx = c.createGain();
  verbSfx.gain.value = 0.15;
  musicBus.connect(verbSend);
  sfxBus.connect(verbSfx);
  verbSend.connect(verb);
  verbSfx.connect(verb);
  verb.connect(master);

  noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  waves.p125 = pulseWave(c, 0.125);
  waves.p25 = pulseWave(c, 0.25);
  waves.p50 = pulseWave(c, 0.5);
}

function running(): boolean {
  return !!ctx && ctx.state === 'running';
}

const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

function makeOsc(c: Ctx, wave: Inst['wave'], freq: number, t: number): OscillatorNode {
  const o = c.createOscillator();
  if (wave === 'triangle' || wave === 'sine') o.type = wave;
  else {
    const w = waves[wave];
    if (w) o.setPeriodicWave(w); else o.type = 'square';
  }
  o.frequency.setValueAtTime(freq, t);
  return o;
}

/** One enveloped voice; cleans itself up when it ends. */
function voice(
  c: Ctx, dest: AudioNode, wave: Inst['wave'], freq: number, t: number, hold: number,
  env: { a: number; d: number; s: number; r: number }, peak: number,
  kind: 'music' | 'sfx', slideTo?: number,
): void {
  if (kind === 'music' ? musicVoices >= MAX_MUSIC_VOICES : sfxVoices >= MAX_SFX_VOICES) return;
  const o = makeOsc(c, wave, freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + hold);
  const g = c.createGain();
  const end = t + Math.max(hold, env.a + 0.005);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + env.a);
  g.gain.setTargetAtTime(peak * env.s, t + env.a, Math.max(0.001, env.d / 3));
  g.gain.setTargetAtTime(0, end, Math.max(0.001, env.r / 3));
  o.connect(g);
  g.connect(dest);
  if (kind === 'music') musicVoices++; else sfxVoices++;
  o.onended = () => {
    o.disconnect();
    g.disconnect();
    if (kind === 'music') musicVoices--; else sfxVoices--;
  };
  o.start(t);
  o.stop(end + env.r * 2 + 0.02);
}

/** Filtered noise burst. */
function noise(
  c: Ctx, dest: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number,
  peak: number, kind: 'music' | 'sfx', freqTo?: number, q = 1,
): void {
  if (!noiseBuf) return;
  if (kind === 'music' ? musicVoices >= MAX_MUSIC_VOICES : sfxVoices >= MAX_SFX_VOICES) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.Q.value = q;
  if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  if (kind === 'music') musicVoices++; else sfxVoices++;
  src.onended = () => {
    src.disconnect();
    f.disconnect();
    g.disconnect();
    if (kind === 'music') musicVoices--; else sfxVoices--;
  };
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

function kick(c: Ctx, dest: AudioNode, t: number, vol: number, kind: 'music' | 'sfx' = 'music'): void {
  voice(c, dest, 'sine', 150, t, 0.13, { a: 0.002, d: 0.12, s: 0.0, r: 0.05 }, 0.9 * vol, kind, 42);
}

function drum(c: Ctx, dest: AudioNode, d: string, t: number, vol: number): void {
  switch (d) {
    case 'k': kick(c, dest, t, vol); break;
    case 's':
      noise(c, dest, t, 0.14, 'bandpass', 1900, 0.7 * vol, 'music', undefined, 0.8);
      voice(c, dest, 'triangle', 190, t, 0.06, { a: 0.001, d: 0.06, s: 0, r: 0.03 }, 0.35 * vol, 'music', 120);
      break;
    case 'h': noise(c, dest, t, 0.045, 'highpass', 7500, 0.28 * vol, 'music'); break;
    case 'o': noise(c, dest, t, 0.2, 'highpass', 6500, 0.25 * vol, 'music'); break;
    case 'c':
      kick(c, dest, t, vol);
      noise(c, dest, t, 0.9, 'highpass', 4200, 0.3 * vol, 'music');
      break;
  }
}

// ---------------------------------------------------------------------------
// Music player / scheduler
// ---------------------------------------------------------------------------

function startPlayer(track: Track): void {
  const c = ctx;
  if (!c || !musicBus) return;
  let data: CompiledTrack;
  try { data = compiled(track); } catch { return; }
  const def = TRACKS[track];
  const now = c.currentTime;
  const out = c.createGain();
  out.gain.setValueAtTime(0, now);
  out.gain.linearRampToValueAtTime(1, now + FADE);
  out.connect(musicBus);
  const chans = def.channels.map((ch) => {
    const vol = c.createGain();
    vol.gain.value = ch.vol ?? 1;
    const nodes: AudioNode[] = [vol];
    let last: AudioNode = vol;
    if (!isDrum(ch)) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = INSTS[ch.inst].cutoff;
      lp.Q.value = 0.5;
      last.connect(lp);
      nodes.push(lp);
      last = lp;
      if (ch.pan) {
        const p = c.createStereoPanner();
        p.pan.value = ch.pan;
        last.connect(p);
        nodes.push(p);
        last = p;
      }
    }
    last.connect(out);
    return { in: vol as AudioNode, nodes };
  });
  player = { track, data, out, chans, step: 0, next: now + 0.06, alive: true };
}

function stopPlayer(p: Player): void {
  const c = ctx;
  p.alive = false;
  if (player === p) player = null;
  if (!c) return;
  const now = c.currentTime;
  try {
    p.out.gain.cancelScheduledValues(now);
    p.out.gain.setValueAtTime(p.out.gain.value, now);
    p.out.gain.linearRampToValueAtTime(0, now + FADE);
  } catch { /* ignore */ }
  setTimeout(() => {
    try {
      for (const ch of p.chans) ch?.nodes.forEach((n) => n.disconnect());
      p.out.disconnect();
    } catch { /* ignore */ }
  }, (FADE + 1.6) * 1000);
}

function tick(): void {
  try {
    const c = ctx;
    const p = player;
    if (!c || !p || !p.alive || c.state !== 'running') return;
    const now = c.currentTime;
    if (p.next < now - 0.1) p.next = now + 0.03; // timer was throttled; resync
    const def = TRACKS[p.track];
    while (p.next < now + LOOKAHEAD) {
      const evs = p.data.steps[p.step];
      for (const e of evs) {
        const ch = def.channels[e.ch];
        const dest = p.chans[e.ch]?.in;
        if (!dest) continue;
        if ('drum' in e) {
          drum(c, dest, e.drum, p.next, 1);
        } else if (!isDrum(ch)) {
          const inst = INSTS[ch.inst];
          const hold = e.dur * p.data.stepDur * inst.gate;
          for (const m of e.midis) {
            voice(c, dest, inst.wave, mtof(m), p.next, hold, inst, inst.gain, 'music');
          }
        }
      }
      p.next += p.data.stepDur;
      p.step = (p.step + 1) % p.data.loopSteps;
    }
  } catch { /* never let the timer throw */ }
}

function ensureTimer(): void {
  if (timer === null && ctx) timer = setInterval(tick, 25);
}

function syncMusic(): void {
  const want = musicOn && !muted ? desired : null;
  if (player && player.track === want) return;
  if (player) stopPlayer(player);
  if (want && ctx) {
    startPlayer(want);
    ensureTimer();
    tick();
  }
}

// ---------------------------------------------------------------------------
// SFX
// ---------------------------------------------------------------------------

type Env = { a: number; d: number; s: number; r: number };
const PLUCK: Env = { a: 0.003, d: 0.08, s: 0.4, r: 0.06 };
const BELL: Env = { a: 0.002, d: 0.35, s: 0.0, r: 0.2 };

function playSfx(c: Ctx, out: AudioNode, name: Sfx): void {
  const t = c.currentTime + 0.005;
  const n = (s: string): number => mtof(noteToMidi(s));
  const tone = (wave: Inst['wave'], note: string | number, at: number, hold: number, peak: number, env: Env = PLUCK, slide?: number) =>
    voice(c, out, wave, typeof note === 'number' ? note : n(note), t + at, hold, env, peak, 'sfx', slide);
  const bell = (note: string, at: number, peak: number, decay = 0.35) => {
    const f = n(note);
    const env = { ...BELL, d: decay };
    voice(c, out, 'sine', f, t + at, 0.02, env, peak, 'sfx');
    voice(c, out, 'sine', f * 2.76, t + at, 0.01, { ...env, d: decay * 0.4 }, peak * 0.25, 'sfx');
  };

  switch (name) {
    case 'hit':
      noise(c, out, t, 0.09, 'bandpass', 1400, 0.9, 'sfx', 350, 1.2);
      tone('p50', 240, 0, 0.07, 0.35, { a: 0.001, d: 0.06, s: 0.2, r: 0.03 }, 70);
      break;
    case 'thunk':   // wood / stone: a dull knock
      noise(c, out, t, 0.07, 'lowpass', 700, 0.9, 'sfx', 250);
      tone('triangle', 150, 0, 0.06, 0.45, { a: 0.001, d: 0.06, s: 0.1, r: 0.03 }, 80);
      break;
    case 'clang':   // iron / steel: short bright ring over the hit
      noise(c, out, t, 0.06, 'bandpass', 2600, 0.6, 'sfx', 1200, 2);
      tone('p50', 1180, 0, 0.03, 0.1, { a: 0.001, d: 0.12, s: 0, r: 0.08 });
      tone('sine', 2470, 0, 0.02, 0.08, { a: 0.001, d: 0.16, s: 0, r: 0.1 });
      break;
    case 'chime':   // precious metals, mithril, crystal, holy
      noise(c, out, t, 0.05, 'highpass', 3000, 0.4, 'sfx');
      bell('E6', 0, 0.16, 0.3);
      bell('B6', 0.03, 0.1, 0.25);
      break;
    case 'sizzle':  // fire / venom
      noise(c, out, t, 0.22, 'bandpass', 3200, 0.45, 'sfx', 1600, 1.5);
      tone('p50', 200, 0, 0.06, 0.25, { a: 0.001, d: 0.06, s: 0.2, r: 0.03 }, 90);
      break;
    case 'frost':   // ice: glassy tinkle
      noise(c, out, t, 0.05, 'highpass', 5000, 0.4, 'sfx');
      ['A6', 'E7', 'C#7'].forEach((m, i) => bell(m, i * 0.03, 0.08, 0.15));
      break;
    case 'zap':     // storm: a falling buzz
      tone('p125', 1400, 0, 0.09, 0.12, { a: 0.001, d: 0.08, s: 0.3, r: 0.03 }, 300);
      noise(c, out, t, 0.1, 'highpass', 4000, 0.4, 'sfx');
      break;
    case 'block':   // shield / plate takes the blow
      noise(c, out, t, 0.05, 'bandpass', 1800, 0.7, 'sfx', 700);
      tone('p50', 620, 0, 0.03, 0.12, { a: 0.001, d: 0.09, s: 0, r: 0.05 });
      break;
    case 'crit':
      noise(c, out, t, 0.14, 'highpass', 2400, 0.8, 'sfx', 900);
      tone('p25', 900, 0, 0.1, 0.35, { a: 0.001, d: 0.08, s: 0.3, r: 0.04 }, 200);
      tone('p125', 'E6', 0.05, 0.05, 0.25);
      tone('p125', 'B6', 0.09, 0.08, 0.2);
      break;
    case 'spell':
      ['D5', 'A5', 'E6', 'F#6', 'C#7'].forEach((m, i) => tone('p125', m, i * 0.045, 0.06, 0.18, PLUCK));
      noise(c, out, t, 0.35, 'bandpass', 2500, 0.15, 'sfx', 9000, 3);
      break;
    case 'heal':
      ['F5', 'A5', 'C6', 'F6'].forEach((m, i) => bell(m, i * 0.07, 0.3, 0.45));
      break;
    case 'coin':
      tone('p25', 'C6', 0, 0.045, 0.22, { a: 0.001, d: 0.05, s: 0.5, r: 0.03 });
      tone('p25', 'G6', 0.05, 0.14, 0.2, { a: 0.001, d: 0.15, s: 0.3, r: 0.08 });
      break;
    case 'xp':
      ['E6', 'B6', 'G#6'].forEach((m, i) => bell(m, i * 0.035, 0.12, 0.18));
      break;
    case 'levelup':
      ['F5', 'G5', 'A5', 'C6'].forEach((m, i) => tone('p25', m, i * 0.06, 0.05, 0.24));
      tone('p25', 'F6', 0.24, 0.32, 0.24, { a: 0.003, d: 0.3, s: 0.6, r: 0.15 });
      tone('p50', 'A5', 0.24, 0.32, 0.12, { a: 0.003, d: 0.3, s: 0.6, r: 0.15 });
      tone('triangle', 'F3', 0.24, 0.3, 0.4);
      break;
    case 'loot':
      ['G5', 'C6', 'E6'].forEach((m, i) => tone('p25', m, i * 0.045, 0.05, 0.2));
      bell('G6', 0.14, 0.18, 0.3);
      break;
    case 'chest':
      noise(c, out, t, 0.12, 'lowpass', 400, 0.6, 'sfx', 1500);
      kick(c, out, t, 0.6, 'sfx');
      ['Bb5', 'D6', 'F6', 'Bb6'].forEach((m, i) => bell(m, 0.1 + i * 0.05, 0.22, 0.5));
      break;
    case 'select':
      tone('p125', 1320, 0, 0.025, 0.16, { a: 0.001, d: 0.02, s: 0.5, r: 0.015 }, 1760);
      break;
    case 'upgrade':
      for (const [at, pk] of [[0, 1], [0.13, 0.55]] as const) {
        for (const [f, g] of [[2210, 0.22], [3180, 0.14], [5470, 0.08]] as const) {
          tone('sine', f, at, 0.01, g * pk, { a: 0.001, d: 0.28, s: 0, r: 0.15 });
        }
        noise(c, out, t + at, 0.03, 'highpass', 5000, 0.4 * pk, 'sfx');
      }
      break;
    case 'region': {
      const sw: Env = { a: 0.25, d: 0.8, s: 0.6, r: 0.5 };
      ['D5', 'F#5', 'A5', 'E6'].forEach((m, i) => tone('p50', m, i * 0.04, 0.8, 0.09, sw));
      tone('triangle', 'D3', 0, 0.9, 0.35, sw);
      bell('A6', 0.3, 0.12, 0.6);
      break;
    }
    case 'victory': {
      ['C5', 'E5', 'A5', 'G5'].forEach((m, i) => tone('p25', m, i * 0.09, 0.07, 0.24));
      const s1: Env = { a: 0.003, d: 0.15, s: 0.6, r: 0.06 };
      ['F5', 'A5', 'C6'].forEach((m, j) => tone(j === 2 ? 'p25' : 'p50', m, 0.36, 0.15, j === 2 ? 0.22 : 0.1, s1));
      ['G5', 'B5', 'D6'].forEach((m, j) => tone(j === 2 ? 'p25' : 'p50', m, 0.54, 0.15, j === 2 ? 0.22 : 0.1, s1));
      const end: Env = { a: 0.004, d: 0.4, s: 0.55, r: 0.25 };
      ['G5', 'C6', 'E6'].forEach((m, j) => tone(j === 2 ? 'p25' : 'p50', m, 0.72, 0.5, j === 2 ? 0.24 : 0.1, end));
      tone('triangle', 'F3', 0.36, 0.15, 0.35);
      tone('triangle', 'G3', 0.54, 0.15, 0.35);
      tone('triangle', 'C3', 0.72, 0.5, 0.4, end);
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function initAudio(): void {
  try {
    if (!ctx) {
      const Ctor = getCtor();
      if (!Ctor) return;
      ctx = new Ctor();
      buildGraph(ctx);
    }
    if (!muted && ctx.state === 'suspended') void ctx.resume().catch(() => {});
    ensureTimer();
    syncMusic();
  } catch {
    /* audio unavailable; stay silent */
  }
}

export function setMuted(m: boolean): void {
  try {
    muted = m;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(m ? 0 : 1, now, 0.02);
    if (m) {
      syncMusic();
      setTimeout(() => { if (muted && ctx) void ctx.suspend().catch(() => {}); }, 120);
    } else {
      void ctx.resume().catch(() => {});
      syncMusic();
    }
  } catch { /* ignore */ }
}

export function setMusicEnabled(on: boolean): void {
  try {
    musicOn = on;
    if (!ctx || !musicBus) return;
    const now = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setTargetAtTime(on ? MUSIC_LEVEL : 0, now, 0.05);
    syncMusic();
  } catch { /* ignore */ }
}

export function setMusic(track: Track | null): void {
  try {
    if (track === desired) return;
    desired = track;
    if (ctx) syncMusic();
  } catch { /* ignore */ }
}

export function sfx(name: Sfx): void {
  try {
    if (muted || !ctx || !sfxBus || !running()) return;
    const now = ctx.currentTime;
    const last = lastSfx[name];
    if (last !== undefined && now - last < 0.04 && now >= last) return;
    lastSfx[name] = now;
    playSfx(ctx, sfxBus, name);
  } catch { /* ignore */ }
}

export function suspendAudio(): void {
  try {
    if (ctx && ctx.state === 'running') void ctx.suspend().catch(() => {});
  } catch { /* ignore */ }
}

export function resumeAudio(): void {
  try {
    if (ctx && !muted && ctx.state !== 'closed') {
      void ctx.resume().catch(() => {});
      syncMusic();
    }
  } catch { /* ignore */ }
}
