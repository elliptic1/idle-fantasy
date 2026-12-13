// Offline rendering helpers (Node tests and the preview tool). Takes an
// OfflineAudioContext constructor so the game bundle never imports a Node
// dependency; node-web-audio-api supplies one in Node.

import { MusicEngine } from './engine';
import { buildOutput, MUSIC_LEVEL } from './mixer';
import type { ThemeId } from './types';
import { RainSound, type RainParams } from './rain';

/** Raw renders are attenuated by this factor (multiply stats back). */
export const RAW_SCALE = 4;

export type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;

export interface RenderOpts {
  seconds: number;
  sampleRate?: number;
  /** Start offset into the theme in seconds (skips the intro). */
  offset?: number;
  energy?: number;
  /** Scripted context changes: at time t (s) switch to theme with a transition, or set energy. */
  script?: Array<{ t: number; theme?: ThemeId; kind?: 'cut' | 'bar' | 'stinger' | 'resume'; energy?: number }>;
  /** Render the music bus at unity (no -18 dB level, no compressor), for headroom tests. */
  raw?: boolean;
}

export async function renderTheme(Ctor: OfflineCtor, id: ThemeId, o: RenderOpts): Promise<AudioBuffer> {
  const sr = o.sampleRate ?? 44100;
  const ctx = new Ctor(2, Math.ceil(o.seconds * sr), sr);
  let dest: AudioNode;
  let sends: { verb?: GainNode; echo?: GainNode } | undefined;
  if (o.raw) {
    // Measure at -12 dB so the destination's [-1, 1] clamp can't hide overs;
    // stats() callers scale back with RAW_SCALE.
    const g = ctx.createGain();
    g.gain.value = 1 / RAW_SCALE;
    g.connect(ctx.destination);
    dest = g;
  } else {
    const out = buildOutput(ctx, true, false);
    // Previews: lift the music bus back toward full scale (the game mixes it
    // at -18 dB under SFX); the compressor still guards the output.
    out.musicBus.gain.value = MUSIC_LEVEL * 4;
    dest = out.musicBus;
    sends = { verb: out.musicVerb, echo: out.musicEcho };
  }
  const eng = new MusicEngine(ctx, dest, sends);
  eng.setEnergy(o.energy ?? 0);
  eng.play(id, 'cut', o.offset ?? 0);
  const script = (o.script ?? []).slice().sort((a, b) => a.t - b.t);
  // Offline contexts cannot advance time from JS while rendering, so we
  // suspend at each script point, apply it, and schedule the next chunk.
  const chunk = 0.5;
  const points: number[] = [];
  for (let t = chunk; t < o.seconds; t += chunk) points.push(t);
  eng.schedule(chunk + 0.2);
  for (const t of points) {
    void ctx.suspend(t).then(() => {
      for (const s of script) {
        if (s.t > t - chunk && s.t <= t) {
          if (s.energy !== undefined) eng.setEnergy(s.energy);
          if (s.theme) eng.play(s.theme, s.kind ?? 'bar');
        }
      }
      eng.schedule(t + chunk + 0.2);
      void ctx.resume();
    }).catch(() => {
      // Suspend points can be rejected if rendering already passed them;
      // fall back to scheduling ahead so the render is never silent.
      eng.schedule(t + chunk + 0.2);
    });
  }
  return ctx.startRendering();
}

/** What a weather render plays at time t: rain parameters, the theme and the music duck (0..1). */
export type WeatherCue = (t: number) => { rain: RainParams; theme: ThemeId; duck: number };

/**
 * Render rain ambience and music together at the game's real levels (music bus at -18 dB, rain into
 * the master, compressor on), following `cue` every quarter second (t390u tests and demo).
 */
export async function renderWeather(Ctor: OfflineCtor, o: { seconds: number; sampleRate?: number; cue: WeatherCue; rnd?: () => number }): Promise<AudioBuffer> {
  const sr = o.sampleRate ?? 44100;
  const ctx = new Ctor(2, Math.ceil(o.seconds * sr), sr);
  const out = buildOutput(ctx, true, false);
  const duck = ctx.createGain();
  duck.connect(out.musicBus);
  const eng = new MusicEngine(ctx, duck, { verb: out.musicVerb, echo: out.musicEcho });
  const rain = new RainSound(ctx, out.master, o.rnd);
  const step = 0.25;
  let duckTo = -1;
  const apply = (t: number) => {
    const c = o.cue(t);
    if (eng.theme !== c.theme) eng.play(c.theme, eng.theme ? 'bar' : 'cut');
    if (duckTo < 0) duck.gain.value = c.duck;
    else if (c.duck !== duckTo) duck.gain.setTargetAtTime(c.duck, t, c.duck ? 2.2 : 1.6);
    duckTo = c.duck;
    rain.set(c.rain);
    rain.schedule(t + step + 0.2);
    eng.schedule(t + step + 0.2);
  };
  apply(0);
  for (let t = step; t < o.seconds; t += step) {
    const at = t;
    void ctx.suspend(at).then(() => { apply(at); void ctx.resume(); }).catch(() => apply(at));
  }
  return ctx.startRendering();
}

export interface Stats { peak: number; rms: number; rmsDb: number; silentFraction: number }

export function stats(buf: AudioBuffer, skip = 0): Stats {
  let peak = 0;
  let sum = 0;
  let n = 0;
  let silentBlocks = 0;
  let blocks = 0;
  const start = Math.floor(skip * buf.sampleRate);
  const block = Math.floor(buf.sampleRate * 0.5);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let b = start; b < d.length; b += block) {
      let bs = 0;
      const end = Math.min(d.length, b + block);
      for (let i = b; i < end; i++) {
        const v = d[i];
        const a = Math.abs(v);
        if (a > peak) peak = a;
        bs += v * v;
      }
      sum += bs;
      n += end - b;
      blocks++;
      if (Math.sqrt(bs / Math.max(1, end - b)) < 1e-4) silentBlocks++;
    }
  }
  const rms = Math.sqrt(sum / Math.max(1, n));
  return { peak, rms, rmsDb: 20 * Math.log10(rms + 1e-12), silentFraction: silentBlocks / Math.max(1, blocks) };
}

/** 16-bit PCM WAV bytes. */
export function toWav(buf: AudioBuffer, gain = 1): Uint8Array {
  const chs = buf.numberOfChannels;
  const len = buf.length;
  const out = new DataView(new ArrayBuffer(44 + len * chs * 2));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + len * chs * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, chs, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * chs * 2, true);
  out.setUint16(32, chs * 2, true); out.setUint16(34, 16, true);
  w(36, 'data'); out.setUint32(40, len * chs * 2, true);
  const data = Array.from({ length: chs }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < chs; c++) {
      const v = Math.max(-1, Math.min(1, data[c][i] * gain));
      out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  }
  return new Uint8Array(out.buffer);
}
