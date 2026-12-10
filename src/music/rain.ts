// Procedural rain (t390u), Web Audio only, no samples.
//
// The rain itself is a set of long pre-rendered stereo loops (src/music/rainLoops.ts): thousands of
// separate drops, ticks, splats and plinks over a soft wash and a low rumble, rendered off the main
// thread and played as looping buffers. Keeping it going needs no main-thread work at all, so UI lag,
// battles or bursts of sound effects cannot make it stutter. Stems mix by the weather:
//
//   field   steady rain in the open (always under rain)
//   heavy   a downpour layered on top as the rain gets harder, and in storms
//   roof    rain on tiles, shutters and gutters in towns (the field stem drops back)
//   drip    after the rain: eaves and leaves dripping into puddles
//   wind    snow is quiet: only a soft moving wind (also under storms)
//
// Only rare events are scheduled live, well ahead and harmless if a little late: thunder (distant
// rolls in heavy rain, a near strike after each lightning flash) and birds coming back after it.
// Everything goes through one gain into the master bus, so mute and the limiter apply.

import { noiseLoop, type Stem, type StemId } from './rainLoops';
import { syncStems, type StemProvider } from './rainStems';

export interface RainParams {
  precip: 'rain' | 'snow' | null;
  /** 0..1 how hard it falls (0 indoors). */
  wet: number;
  storm: boolean;
  inTown: boolean;
  /** Seconds since the rain stopped (Infinity if it hasn't rained). */
  sinceRain: number;
  /** Lightning counter: each increment rolls one near thunder. */
  bolts: number;
}

export const QUIET: RainParams = { precip: null, wet: 0, storm: false, inTown: false, sinceRain: Infinity, bolts: 0 };
/** Overall ambience level into the master bus (music sits at 0.126, SFX at 0.2). */
export const RAIN_LEVEL = 0.33;
/** Birds and drips last this long after the rain stops. */
export const AFTER_SECS = 45;
const MAX_VOICES = 12;
const STEMS: StemId[] = ['field', 'heavy', 'roof', 'drip', 'wind'];

type Ctx = BaseAudioContext;
type Levels = Record<StemId, number>;

interface Bed { src: AudioBufferSourceNode; gain: GainNode }

const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

export class RainSound {
  readonly out: GainNode;
  private beds: Partial<Record<StemId, Bed>> = {};
  private buffers: Partial<Record<StemId, AudioBuffer>> = {};
  private pending = new Set<StemId>();
  private p: RainParams = { ...QUIET };
  private quietSince = 0;
  private voices = 0;
  private at = { bird: 0, rumble: 0 };
  private bolts = 0;
  /** Last bed targets sent to the graph (-1 = none yet). */
  private sent: Levels = { field: -1, heavy: -1, roof: -1, drip: -1, wind: -1 };
  private brown: AudioBuffer | null = null;
  private pink: AudioBuffer | null = null;

  constructor(private c: Ctx, dest: AudioNode, private rnd: () => number = Math.random, private provide: StemProvider = syncStems) {
    this.out = c.createGain();
    this.out.gain.value = RAIN_LEVEL;
    this.out.connect(dest);
  }

  private r(a: number, b: number) { return a + (b - a) * this.rnd(); }

  /** Stem levels for the weather (0 = that loop is not needed). */
  static levels(p: RainParams): Levels {
    const rain = p.precip === 'rain' ? Math.max(0, p.wet) : 0, snow = p.precip === 'snow' ? Math.max(0, p.wet) : 0;
    const after = rain < 0.25 && Number.isFinite(p.sinceRain) ? Math.max(0, 1 - p.sinceRain / AFTER_SECS) : 0;
    const body = rain > 0 ? Math.pow(rain, 0.6) : 0;
    return {
      field: body * (p.inTown ? 0.3 : 1),
      heavy: Math.min(1.2, smooth((rain - 0.4) / 0.6) * (p.inTown ? 0.45 : 1) + (p.storm ? 0.3 * rain : 0)),
      roof: p.inTown ? body * 1.35 : 0,
      drip: 0.45 * Math.max(after, rain > 0 && rain < 0.3 ? 0.5 * (1 - rain / 0.3) : 0),
      wind: Math.min(1, snow * 0.9 + (p.storm ? rain * 0.5 : 0)),
    };
  }

  private toBuffer(s: Stem): AudioBuffer {
    const b = this.c.createBuffer(2, s.left.length, s.sampleRate);
    b.copyToChannel(s.left as Float32Array<ArrayBuffer>, 0);
    b.copyToChannel(s.right as Float32Array<ArrayBuffer>, 1);
    return b;
  }

  /** Ask for a stem; it starts (silent, then fades to its level) as soon as it is ready. */
  private want(id: StemId) {
    if (this.buffers[id] || this.pending.has(id)) return;
    this.pending.add(id);
    const done = (s: Stem) => {
      if (!this.pending.delete(id)) return; // released meanwhile
      this.buffers[id] = this.toBuffer(s);
      this.startBed(id);
    };
    try {
      const got = this.provide(id);
      if (got instanceof Promise) got.then(done, () => this.pending.delete(id));
      else done(got);
    } catch { this.pending.delete(id); }
  }

  private startBed(id: StemId) {
    const buf = this.buffers[id];
    if (!buf || this.beds[id]) return;
    const c = this.c;
    const src = c.createBufferSource();
    src.buffer = buf; src.loop = true;
    const gain = c.createGain();
    gain.gain.value = 0;
    src.connect(gain); gain.connect(this.out);
    src.start(c.currentTime, this.r(0, buf.duration));
    this.beds[id] = { src, gain };
    this.sent[id] = -1;
    this.apply();
  }

  private stopBeds() {
    for (const id of STEMS) {
      const b = this.beds[id];
      if (!b) continue;
      try { b.src.stop(); } catch { /* already */ }
      b.src.disconnect(); b.gain.disconnect();
    }
    // Free the loops (about 5 MB each); the worker renders them again for the next rain.
    this.beds = {}; this.buffers = {}; this.pending.clear();
    this.sent = { field: -1, heavy: -1, roof: -1, drip: -1, wind: -1 };
  }

  private apply() {
    const lv = RainSound.levels(this.p), now = this.c.currentTime;
    for (const id of STEMS) {
      if (lv[id] > 0.004) this.want(id);
      const b = this.beds[id];
      if (!b) continue;
      if (Math.abs(this.sent[id] - lv[id]) < 0.01 && (lv[id] > 0 || this.sent[id] === 0)) continue;
      this.sent[id] = lv[id];
      b.gain.gain.cancelScheduledValues(now);
      b.gain.gain.setTargetAtTime(lv[id], now, 1.2);
    }
  }

  /** New weather. Cheap to call every frame: only real changes touch the audio graph. */
  set(p: RainParams) {
    this.p = { ...p };
    if (p.bolts !== this.bolts) {
      const n = p.bolts - this.bolts;
      this.bolts = p.bolts;
      // A new flash: thunder follows 0.6-2.5 s later (the strike is near).
      if (n > 0 && n < 4 && p.wet > 0.3) this.thunder(this.c.currentTime + this.r(0.6, 2.5), true);
    }
    this.apply();
  }

  private start(src: AudioScheduledSourceNode, end: number, nodes: AudioNode[]) {
    this.voices++;
    src.onended = () => { this.voices--; for (const n of nodes) n.disconnect(); };
    src.stop(end);
  }

  private filter(type: BiquadFilterType, f: number, q = 0.7) {
    const n = this.c.createBiquadFilter();
    n.type = type; n.frequency.value = f; n.Q.value = q;
    return n;
  }

  private noise(kind: 'pink' | 'brown'): AudioBuffer {
    const have = kind === 'pink' ? this.pink : this.brown;
    if (have) return have;
    const sr = Math.min(this.c.sampleRate, 22050);
    const d = noiseLoop(kind, sr, kind === 'pink' ? 2 : 4, kind === 'pink' ? 0x91 : 0x77);
    const b = this.c.createBuffer(1, d.length, sr);
    b.copyToChannel(d as Float32Array<ArrayBuffer>, 0);
    if (kind === 'pink') this.pink = b; else this.brown = b;
    return b;
  }

  /** A small songbird: 2-5 quick notes sweeping up or down. */
  private bird(t: number, peak: number) {
    const c = this.c;
    const o = c.createOscillator(); o.type = 'sine';
    const g = c.createGain();
    const p = c.createStereoPanner(); p.pan.value = this.r(-0.85, 0.85);
    const base = this.r(2600, 4200), notes = 2 + Math.floor(this.r(0, 4));
    g.gain.setValueAtTime(0, t);
    let at = t;
    for (let i = 0; i < notes; i++) {
      const d = this.r(0.05, 0.11), f = base * this.r(0.85, 1.2), up = this.rnd() < 0.5;
      o.frequency.setValueAtTime(up ? f * 0.8 : f * 1.15, at);
      o.frequency.exponentialRampToValueAtTime(up ? f * 1.15 : f * 0.8, at + d);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(peak, at + 0.01);
      g.gain.linearRampToValueAtTime(0, at + d);
      at += d + this.r(0.02, 0.08);
    }
    o.connect(g); g.connect(p); p.connect(this.out);
    o.start(t);
    this.start(o, at + 0.02, [o, g, p]);
  }

  /** Thunder: an optional crack, then a long low roll made of a few swells. */
  thunder(t: number, near: boolean) {
    const c = this.c;
    if (this.voices >= MAX_VOICES) return;
    const len = near ? this.r(5, 7.5) : this.r(4, 6.5);
    const brown = this.noise('brown');
    const s = c.createBufferSource(); s.buffer = brown; s.loop = true;
    const f = this.filter('lowpass', near ? 320 : 170, 0.8);
    f.frequency.setValueAtTime(near ? 520 : 220, t);
    f.frequency.exponentialRampToValueAtTime(near ? 140 : 90, t + len);
    const g = c.createGain();
    const p = c.createStereoPanner(); p.pan.value = this.r(-0.6, 0.6);
    const N = 64, curve = new Float32Array(N), peak = (near ? 1.6 : 0.8) / RAIN_LEVEL * 0.22;
    const bumps = Array.from({ length: 3 + Math.floor(this.r(0, 3)) }, (_, i) => ({ at: i === 0 ? this.r(0.02, 0.1) : this.r(0.1, 0.75), w: this.r(0.04, 0.14), h: i === 0 ? 1 : this.r(0.35, 0.85) }));
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1);
      let v = 0;
      for (const b of bumps) v = Math.max(v, b.h * Math.exp(-(((x - b.at) / b.w) ** 2)));
      curve[i] = peak * v * (1 - x) * (i === 0 || i === N - 1 ? 0 : 1);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.setValueCurveAtTime(curve, t + 0.01, len);
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.out);
    s.start(t, this.r(0, brown.duration));
    this.start(s, t + len + 0.1, [s, f, g, p]);
    if (near) {
      // The crack: a bright tearing burst right at the start.
      const pink = this.noise('pink');
      const k = c.createBufferSource(); k.buffer = pink; k.loop = true;
      const kf = this.filter('highpass', 1400, 0.7);
      const kg = c.createGain();
      kg.gain.setValueAtTime(0, t);
      kg.gain.linearRampToValueAtTime(0.5 / RAIN_LEVEL * 0.22, t + 0.01);
      kg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      k.connect(kf); kf.connect(kg); kg.connect(p);
      k.start(t, this.r(0, pink.duration));
      this.start(k, t + 0.4, [k, kf, kg]);
    }
  }

  /** Poisson-ish event times: next gap for a rate (per second). */
  private gap(rate: number) { return -Math.log(1 - this.rnd() * 0.999) / rate; }

  /** Schedule rare events up to `until` (AudioContext time) and retire the loops when it is dry. */
  schedule(until: number) {
    const now = this.c.currentTime, p = this.p;
    const lv = RainSound.levels(p);
    const rain = p.precip === 'rain' ? p.wet : 0;
    const after = rain < 0.25 && Number.isFinite(p.sinceRain) ? Math.max(0, 1 - p.sinceRain / AFTER_SECS) : 0;
    // Stop the loops after a few silent seconds (cheap when the sky is clear).
    if (STEMS.every(id => lv[id] <= 0.004)) {
      if (this.quietSince === 0) this.quietSince = now;
      else if (now - this.quietSince > 6 && (Object.keys(this.beds).length || this.pending.size)) this.stopBeds();
    } else this.quietSince = 0;
    const lanes: [keyof RainSound['at'], number, (t: number) => void][] = [
      ['bird', after > 0 && after < 0.97 ? 0.25 + after * 0.6 : 0, t => this.bird(t, this.r(0.07, 0.16) * Math.min(1, after * 2) * 0.22 / RAIN_LEVEL)],
      ['rumble', rain > 0.6 ? 1 / 75 : 0, t => this.thunder(t, false)],
    ];
    for (const [k, rate, fire] of lanes) {
      if (rate <= 0) { this.at[k] = 0; continue; }
      if (this.at[k] < now) this.at[k] = now + this.gap(rate);
      while (this.at[k] < until) {
        if (this.voices < MAX_VOICES) fire(this.at[k]);
        this.at[k] += this.gap(rate);
      }
    }
  }

  /** Live event voices (tests). */
  get active() { return this.voices; }
  /** True while any rain loop is playing (or being rendered). */
  get running() { return Object.keys(this.beds).length > 0 || this.pending.size > 0; }
  /** Loops currently playing (tests). */
  get playing(): StemId[] { return STEMS.filter(id => this.beds[id]); }
}
