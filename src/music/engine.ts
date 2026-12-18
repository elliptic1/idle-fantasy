// Music engine: plays compiled theme scores on any BaseAudioContext (live
// AudioContext or OfflineAudioContext), with lookahead scheduling, danger
// layers and musically-bridged transitions between themes.

import { compileTheme } from './compose';
import { INSTS, makeRes, playDrum, playNote, type InstDef, type SynthRes } from './synth';
import { MODES, PC_NAMES, bassNote, pcOf, pivotChords, commonTones, voiceChord, mtof, type Chord, type Key, type ModeName } from './theory';
import { THEMES } from './themes';
import { LEVELS } from './levels';
import type { Role, Score, ThemeDef, ThemeId } from './types';

/** 'fade': the same tune in another version (day <-> night): a long crossfade from the next bar line,
 *  the new version picking up at the same bar of the form. */
export type TransitionKind = 'cut' | 'bar' | 'stinger' | 'resume' | 'fade';

const FADE_SEC = 2.5;

interface Chan {
  input: GainNode;
  nodes: AudioNode[];
  lfo: OscillatorNode | null;
  vib: GainNode | null;
  inst: InstDef;
  alt: InstDef | null;
  role: Role;
  low: boolean;
  vol: number;
}

interface Player {
  id: ThemeId;
  def: ThemeDef;
  score: Score;
  out: GainNode;
  layers: GainNode[];
  chans: Chan[];
  /** Context time of step 0 of the current loop pass. */
  start: number;
  idx: number;
  /** No events at or after this time (fading out). */
  stopAt: number | null;
  disposeAt: number | null;
  tonicMidi: number;
}

export interface EngineInfo {
  theme: ThemeId | null;
  title: string;
  mood: string;
  motif: string;
  key: string;
  bpm: number;
  meter: string;
  section: string;
  chord: string;
  bar: number;
  bars: number;
  loopSeconds: number;
  energy: number;
  transition: string;
}

const scoreCache = new Map<ThemeId, Score>();
export function getScore(id: ThemeId): Score {
  let s = scoreCache.get(id);
  if (!s) { s = compileTheme(THEMES[id]); scoreCache.set(id, s); }
  return s;
}

/** True once a theme's score is compiled (preloaded or played). */
export function scoreReady(id: ThemeId): boolean { return scoreCache.has(id); }

/** Themes compiled during the title splash so a fight's first note is never held up by
 *  composition (10-20 ms each on a desktop, several times that on a phone's main thread). */
export const PRELOAD_THEMES: readonly ThemeId[] = ['battle', 'seaBattle', 'guardian', 'seaGuardian'];

/** Compile the given themes now (idempotent; never throws). */
export function preloadScores(ids: readonly ThemeId[] = PRELOAD_THEMES): void {
  for (const id of ids) { try { getScore(id); } catch { /* compiled lazily on first play instead */ } }
}

const MAX_VOICES = 30;
const SOFT_VOICES = 22;
const LOW_PRIORITY: Role[] = ['arp', 'counter', 'perc'];

function parseKeyName(name: string): Key {
  const [t, m] = name.split(' ');
  return { tonic: pcOf(t), mode: m as ModeName };
}

export class MusicEngine {
  readonly ctx: BaseAudioContext;
  readonly res: SynthRes;
  private dest: AudioNode;
  private verbSend: GainNode | null;
  private echoSend: GainNode | null;
  private players: Player[] = [];
  private current: Player | null = null;
  private voiceEnds: number[] = [];
  private energy = 0;
  private presence = 1;
  private lastTransition = '';
  /** Remembered section start (steps) per theme, for resuming after battles. */
  private memory = new Map<ThemeId, { step: number; when: number }>();

  constructor(ctx: BaseAudioContext, dest: AudioNode, sends?: { verb?: GainNode; echo?: GainNode }) {
    this.ctx = ctx;
    this.dest = dest;
    this.res = makeRes(ctx);
    this.verbSend = sends?.verb ?? null;
    this.echoSend = sends?.echo ?? null;
  }

  get theme(): ThemeId | null { return this.current?.id ?? null; }

  /** Switch to a theme with the given transition. Safe to call repeatedly. */
  play(id: ThemeId, kind: TransitionKind = 'bar', fromSec = 0): void {
    if (this.current?.id === id && this.current.stopAt === null) return;
    const c = this.ctx;
    const now = c.currentTime;
    const old = this.current;
    if (old) this.remember(old, now);
    if (!old || kind === 'cut') {
      if (old) this.fadeOut(old, now + 0.02, 0.8);
      const from = fromSec > 0 ? Math.floor(fromSec / getScore(id).stepSec) : null;
      this.current = this.startPlayer(id, now + 0.06, from ? 0.05 : 0.35, from);
      this.lastTransition = old ? 'cut' : 'start';
      return;
    }
    if (kind === 'stinger') {
      const t = now + 0.03;
      this.fadeOut(old, t, 0.35);
      const def = THEMES[id];
      const k: Key = { tonic: pcOf(def.tonic), mode: def.mode };
      const len = this.stinger(k, t);
      this.current = this.startPlayer(id, t + len, 0.15, null);
      this.lastTransition = 'stinger (dim7 → V run)';
      return;
    }
    if (kind === 'fade') {
      const sec = old.score.stepSec;
      const spb = old.score.stepsPerBar;
      const pos = Math.max(0, (now - old.start) / sec);
      let bar = Math.ceil((pos + 0.01) / spb);
      let tb = old.start + bar * spb * sec;
      // Very slow bars: start now, from the bar already under way.
      if (tb - now > 3) { bar = Math.floor(pos / spb); tb = now; }
      tb = Math.max(tb, now + 0.05);
      const to = getScore(id);
      const bars = to.totalSteps / to.stepsPerBar;
      const fromStep = (bar % bars) * to.stepsPerBar;
      // The old version keeps playing under its fade (a true crossfade, not a gap), but stops adding
      // notes before the tail so the two modes overlap only briefly.
      this.fadeOut(old, tb, FADE_SEC);
      old.stopAt = tb + FADE_SEC * 0.6;
      this.current = this.startPlayer(id, tb, FADE_SEC, fromStep);
      this.lastTransition = `crossfade at bar ${(bar % bars) + 1}`;
      return;
    }
    if (kind === 'resume') {
      const mem = this.memory.get(id);
      const t = now + 0.08;
      this.fadeOut(old, t, 1.2);
      const fromStep = mem && now - mem.when < 180 ? mem.step : null;
      this.current = this.startPlayer(id, t, 1.6, fromStep);
      this.lastTransition = fromStep !== null ? 'resume from saved section' : 'resume (fresh)';
      return;
    }
    // 'bar': wait for the next bar line, bridge with a pivot chord.
    const sec = old.score.stepSec;
    const barSec = old.score.stepsPerBar * sec;
    const pos = (now - old.start) / sec;
    let nextBar = old.start + Math.ceil((pos + 0.01) / old.score.stepsPerBar) * barSec;
    if (nextBar - now > 2.4) {
      // Very slow bars: use the next beat instead.
      const beat = sec * (THEMES[old.id].meter.steps);
      nextBar = old.start + Math.ceil((pos + 0.01) * sec / beat) * beat;
    }
    const tb = Math.max(nextBar, now + 0.05);
    const fromKey = this.keyAt(old, tb);
    const def = THEMES[id];
    const toScore = getScore(id);
    const toKey = parseKeyName(toScore.sections[0].key);
    const bridgeLen = Math.min(2.6, Math.max(1.3, barSec));
    const how = this.bridge(fromKey, toKey, tb, bridgeLen, def);
    this.fadeOut(old, tb, bridgeLen * 0.9);
    this.current = this.startPlayer(id, tb + bridgeLen * 0.55, 0.9, null);
    this.lastTransition = how;
  }

  /** Stop all music with a fade. */
  stop(fade = 0.6): void {
    const now = this.ctx.currentTime;
    if (this.current) this.remember(this.current, now);
    for (const p of this.players) if (p.stopAt === null) this.fadeOut(p, now, fade);
    this.current = null;
  }

  /** 0..1: danger/combat intensity. Layers ramp in smoothly. */
  setEnergy(e: number): void {
    this.energy = Math.max(0, Math.min(1, e));
    if (this.current) this.applyEnergy(this.current, this.ctx.currentTime, 1.4);
  }

  /** 0.4..1: texture fullness. Near a border handover the melody, counter,
   *  arpeggio and danger layers recede so the change of theme is gentle. */
  setPresence(p: number): void {
    this.presence = Math.max(0.4, Math.min(1, p));
    if (this.current) this.applyPresence(this.current, this.ctx.currentTime, 1.0);
  }

  private applyPresence(p: Player, t: number, tau: number): void {
    const pr = this.presence;
    for (const ch of p.chans) {
      const thin = ch.role === 'lead' || ch.role === 'counter' || ch.role === 'arp' || ch.role === 'perc';
      ch.input.gain.cancelScheduledValues(t);
      ch.input.gain.setTargetAtTime(ch.vol * (thin ? pr : 0.8 + 0.2 * pr), t, tau);
    }
  }

  /** Schedule every event up to `until` (context time). */
  schedule(until: number): void {
    const c = this.ctx;
    const now = c.currentTime;
    for (const p of this.players) {
      if (p.disposeAt !== null) continue;
      const evs = p.score.events;
      const sec = p.score.stepSec;
      if (!evs.length) continue;
      for (let guard = 0; guard < 20000; guard++) {
        if (p.idx >= evs.length) {
          p.start += p.score.totalSteps * sec;
          p.idx = 0;
        }
        const ev = evs[p.idx];
        const t = p.start + ev.t * sec;
        if (t >= until) break;
        if (p.stopAt !== null && t >= p.stopAt) break;
        p.idx++;
        if (t < now - 0.02) continue; // stale (throttled timer): skip
        const ch = p.chans[ev.ch];
        if (!ch) continue;
        if (!this.budget(t, ch.low)) continue;
        if ('drum' in ev) {
          this.voiceEnds.push(playDrum(c, this.res, ch.input, ev.drum, t, ev.vel, p.tonicMidi));
        } else {
          const inst = ev.alt && ch.alt ? ch.alt : ch.inst;
          this.voiceEnds.push(playNote(c, this.res, ch.input, inst, ev.midi, t, ev.d * sec, ev.vel, ch.vib));
        }
      }
    }
    // Dispose finished players.
    for (const p of this.players) {
      if (p.stopAt !== null && p.disposeAt === null && now > p.stopAt + 4) {
        p.disposeAt = now;
        try {
          for (const ch of p.chans) { ch.lfo?.stop(); for (const n of ch.nodes) n.disconnect(); }
          for (const l of p.layers) l.disconnect();
          p.out.disconnect();
        } catch { /* ignore */ }
      }
    }
    this.players = this.players.filter(p => p.disposeAt === null);
    if (this.voiceEnds.length > 256) this.voiceEnds = this.voiceEnds.filter(e => e > now);
  }

  info(): EngineInfo {
    const p = this.current;
    if (!p) {
      return { theme: null, title: '', mood: '', motif: '', key: '', bpm: 0, meter: '', section: '', chord: '', bar: 0, bars: 0, loopSeconds: 0, energy: this.energy, transition: this.lastTransition };
    }
    const now = this.ctx.currentTime;
    const s = p.score;
    const step = Math.max(0, ((now - p.start) / s.stepSec) % s.totalSteps);
    const sec = s.sections.find(x => step >= x.t && step < x.t + x.d) ?? s.sections[0];
    const ch = s.chords.find(x => step >= x.t && step < x.t + x.d);
    const m = p.def.meter;
    return {
      theme: p.id, title: p.def.title, mood: p.def.mood, motif: p.def.motif,
      key: sec.key, bpm: p.def.bpm, meter: `${m.beats}/${m.unit}${m.groups ? ` (${m.groups.join('+')})` : ''}${p.def.swing ? ' swing' : ''}`,
      section: `${sec.name}${sec.ops.length ? ` [${sec.ops.join(',')}]` : ''}`,
      chord: ch?.symbol ?? '', bar: Math.floor(step / s.stepsPerBar) + 1, bars: s.totalSteps / s.stepsPerBar,
      loopSeconds: s.totalSteps * s.stepSec, energy: this.energy, transition: this.lastTransition,
    };
  }

  // -------------------------------------------------------------------------

  private budget(t: number, low: boolean): boolean {
    let n = 0;
    for (const e of this.voiceEnds) if (e > t) n++;
    if (n >= MAX_VOICES) return false;
    if (low && n >= SOFT_VOICES) return false;
    return true;
  }

  private remember(p: Player, now: number): void {
    const s = p.score;
    const step = ((now - p.start) / s.stepSec) % s.totalSteps;
    const sec = s.sections.find(x => step >= x.t && step < x.t + x.d);
    if (sec) this.memory.set(p.id, { step: sec.t, when: now });
  }

  private keyAt(p: Player, t: number): Key {
    const s = p.score;
    const step = ((t - p.start) / s.stepSec) % s.totalSteps;
    const sec = s.sections.find(x => step >= x.t && step < x.t + x.d) ?? s.sections[0];
    return parseKeyName(sec.key);
  }

  private startPlayer(id: ThemeId, t: number, fadeIn: number, fromStep: number | null): Player {
    const c = this.ctx;
    const def = THEMES[id];
    const score = getScore(id);
    const out = c.createGain();
    const trim = (def.gain ?? 1) * (LEVELS[id] ?? 1);
    out.gain.setValueAtTime(0, c.currentTime);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(trim, t + fadeIn);
    out.connect(this.dest);
    const layers = [0, 1, 2].map(() => { const g = c.createGain(); g.connect(out); return g; });
    const chans: Chan[] = def.channels.map(cd => {
      const inst = INSTS[cd.inst];
      const vol = c.createGain();
      vol.gain.value = cd.vol ?? 1;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cd.role === 'drums' ? 16000 : inst.cutoff;
      lp.Q.value = inst.q ?? 0.5;
      vol.connect(lp);
      const nodes: AudioNode[] = [vol, lp];
      let last: AudioNode = lp;
      if (cd.pan) {
        const pn = c.createStereoPanner();
        pn.pan.value = cd.pan;
        last.connect(pn);
        nodes.push(pn);
        last = pn;
      }
      last.connect(layers[cd.layer ?? 0]);
      let lfo: OscillatorNode | null = null;
      let vib: GainNode | null = null;
      if (inst.vib) {
        lfo = c.createOscillator();
        lfo.frequency.value = inst.vib.rate;
        vib = c.createGain();
        vib.gain.value = inst.vib.depth;
        lfo.connect(vib);
        lfo.start(t);
        nodes.push(lfo, vib);
      }
      return { input: vol, nodes, lfo, vib, inst, alt: cd.alt ? INSTS[cd.alt] : null, role: cd.role, low: LOW_PRIORITY.includes(cd.role) || (cd.layer ?? 0) > 0, vol: cd.vol ?? 1 };
    });
    let start = t;
    let idx = 0;
    if (fromStep !== null && fromStep > 0) {
      start = t - fromStep * score.stepSec;
      idx = score.events.findIndex(e => e.t >= fromStep);
      if (idx < 0) idx = 0;
    }
    const p: Player = {
      id, def, score, out, layers, chans, start, idx, stopAt: null, disposeAt: null,
      tonicMidi: 36 + pcOf(def.tonic),
    };
    this.applyEnergy(p, t, 0.01);
    this.applyPresence(p, t, 0.01);
    if (this.verbSend) this.verbSend.gain.setTargetAtTime(def.verb ?? 0.22, t, 0.5);
    if (this.echoSend) this.echoSend.gain.setTargetAtTime(def.echo ?? 0.14, t, 0.5);
    this.players.push(p);
    return p;
  }

  private applyEnergy(p: Player, t: number, tau: number): void {
    const e = this.energy;
    const l1 = Math.max(0, Math.min(1, (e - 0.25) / 0.3));
    const l2 = Math.max(0, Math.min(1, (e - 0.62) / 0.3));
    const set = (g: GainNode, v: number) => {
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(v, t, tau);
    };
    set(p.layers[0], 1);
    set(p.layers[1], l1);
    set(p.layers[2], l2);
  }

  private fadeOut(p: Player, t: number, dur: number): void {
    p.stopAt = t;
    const g = p.out.gain;
    const now = this.ctx.currentTime;
    try {
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.setValueAtTime(g.value, Math.max(now, t));
      g.linearRampToValueAtTime(0, Math.max(now, t) + dur);
    } catch { /* ignore */ }
  }

  /** Pivot-chord / common-tone bridge from key a to key b. Returns a description. */
  private bridge(a: Key, b: Key, t: number, len: number, to: ThemeDef): string {
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0.9 * (to.gain ?? 1) * (LEVELS[to.id] ?? 1);
    out.connect(this.dest);
    const pad = INSTS.warmpad;
    const bass = INSTS.subbass;
    const pivots = MODES[a.mode].length === 7 && MODES[b.mode].length === 7 ? pivotChords(a, b) : [];
    const name = (k: Key) => `${PC_NAMES[k.tonic]} ${k.mode}`;
    let desc: string;
    let chord: Chord;
    if (a.tonic === b.tonic && a.mode === b.mode) {
      chord = { symbol: 'I', root: b.tonic, pcs: tonicTriad(b), bass: b.tonic, tags: [] };
      desc = `same key (${name(b)}): held tonic`;
    } else if (pivots.length) {
      chord = pivots[0];
      desc = `pivot chord ${chord.symbol} (${name(a)} → ${name(b)})`;
    } else {
      const ct = commonTones(tonicTriad(a), tonicTriad(b));
      if (ct.length) {
        chord = { symbol: `${PC_NAMES[ct[0]]} (common tone)`, root: ct[0], pcs: [ct[0], (ct[0] + 7) % 12, ct[0]], bass: ct[0], tags: [] };
        desc = `common-tone ${PC_NAMES[ct[0]]} (${name(a)} → ${name(b)})`;
      } else {
        chord = { symbol: 'V', root: (b.tonic + 7) % 12, pcs: [(b.tonic + 7) % 12, (b.tonic + 11) % 12, (b.tonic + 2) % 12], bass: (b.tonic + 7) % 12, tags: [] };
        desc = `dominant of the new key (${name(a)} → ${name(b)})`;
      }
    }
    const bassM = bassNote(chord.bass, 33, 45, null);
    const voices = voiceChord(chord, 3, 55, 74, bassM, null, null);
    for (const m of voices) this.voiceEnds.push(playNote(c, this.res, out, pad, m, t, len, 0.85));
    this.voiceEnds.push(playNote(c, this.res, out, bass, bassM, t, len, 0.7));
    // A soft bell on the top voice marks the pivot.
    this.voiceEnds.push(playNote(c, this.res, out, INSTS.glass, voices[voices.length - 1] + 12, t, 0.3, 0.5));
    setTimeoutSafe(() => out.disconnect(), (t - c.currentTime + len + 4) * 1000, c);
    return desc;
  }

  /** Battle stinger: fast diminished-seventh run resolving to V of the new key. */
  private stinger(k: Key, t: number): number {
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0.8;
    out.connect(this.dest);
    const lt = 12 * 5 + ((k.tonic + 11) % 12); // leading tone, octave 4
    const dim = [0, 3, 6, 9, 12, 15].map(i => lt - 12 + i);
    const step = 0.055;
    dim.forEach((m, i) => this.voiceEnds.push(playNote(c, this.res, out, INSTS.pulse25, m, t + i * step, step * 0.9, 0.7)));
    const vt = t + dim.length * step;
    const five = 12 * 4 + ((k.tonic + 7) % 12);
    for (const m of [five, five + 4, five + 7]) this.voiceEnds.push(playNote(c, this.res, out, INSTS.brass, m, vt, 0.18, 0.8));
    this.voiceEnds.push(playDrum(c, this.res, out, 'crash', vt, 0.7, 36 + k.tonic));
    void mtof;
    setTimeoutSafe(() => out.disconnect(), 3000, c);
    return dim.length * step + 0.2;
  }
}

function tonicTriad(k: Key): number[] {
  const s = MODES[k.mode];
  if (s.length === 7) return [0, 2, 4].map(i => (k.tonic + s[i]) % 12);
  return [k.tonic, (k.tonic + s[Math.min(2, s.length - 1)]) % 12, (k.tonic + 7) % 12];
}

function setTimeoutSafe(fn: () => void, ms: number, c: BaseAudioContext): void {
  // Offline contexts render faster than real time; skip timer cleanup there
  // (the graph is discarded with the context).
  if (typeof (c as AudioContext).resume !== 'function' || !('baseLatency' in c)) return;
  try { setTimeout(() => { try { fn(); } catch { /* ignore */ } }, Math.max(0, ms)); } catch { /* ignore */ }
}
