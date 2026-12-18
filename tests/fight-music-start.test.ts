// Fight music starts with the fight (Todd 2026-12-11 3:17 PM, dev build on the phone: "The fight music
// is always really late to start. It's like thirty seconds into the fight before the fight music
// starts."). Root cause: the director kept the area theme for the first 9 s of every fight
// (BATTLE_THEME_AFTER = 9), so most fights never got battle music and long ones got it late.
// Now: battle music is requested on the fight's first update (stinger, crossfade), the battle themes
// are compiled under the splash, and a short hold after a fight ENDS keeps chained fights from flapping.
// Uses a stand-in AudioContext (any node or param is a stub) with a hand-driven clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Director, DEFAULT_CONTEXT, BATTLE_THEME_AFTER, BATTLE_HOLD, type MusicContext } from '../src/music/director';
import { scoreReady, PRELOAD_THEMES } from '../src/music/engine';
import { musicContextOf } from '../src/bigworld/music-context';

function stub(): any {
  const f: any = function () { return stub(); };
  return new Proxy(f, {
    get(_t, k) {
      if (k === 'value') return 0;
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'length') return 0;
      return stub();
    },
    set() { return true; },
    apply() { return stub(); },
  });
}

class FakeCtx {
  static last: FakeCtx | null = null;
  state: 'running' | 'suspended' | 'closed' = 'running';
  currentTime = 0;
  sampleRate = 8000;
  baseLatency = 0;
  destination = stub();
  constructor() { FakeCtx.last = this; }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  addEventListener() { /* none */ }
  createBuffer(_ch: number, len: number) { const d = new Float32Array(len); return { getChannelData: () => d, length: len, duration: len / this.sampleRate }; }
  createPeriodicWave() { return stub(); }
}
Object.setPrototypeOf(FakeCtx.prototype, new Proxy({}, { get: () => () => stub() }));
(globalThis as any).AudioContext = FakeCtx;

const world = (o: Partial<MusicContext> = {}): MusicContext => ({ ...DEFAULT_CONTEXT, scene: 'world', area: 0, ...o });

test('no delay threshold on the start: BATTLE_THEME_AFTER is 0 and the hold is only a few seconds', () => {
  assert.equal(BATTLE_THEME_AFTER, 0);
  assert.ok(BATTLE_HOLD >= 2 && BATTLE_HOLD <= 6, `hold ${BATTLE_HOLD} s`);
  const src = readFileSync(new URL('../src/music/director.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /longFight/, 'no "only long fights get battle music" rule');
});

test('director: an ordinary fight (normal kind, one small foe) requests battle music on its first update', () => {
  for (const kind of ['normal', 'elite', 'sea'] as const) {
    const d = new Director();
    d.update(world({ atSea: kind === 'sea' }), 0);
    const r = d.update(world({ inBattle: true, battleKind: kind, atSea: kind === 'sea' }), 0.016);
    assert.equal(r.theme, kind === 'sea' ? 'oceanBattle' : 'meadowBattle', kind);
    assert.equal(r.transition, 'stinger', `${kind}: stinger crossfade, not a wait for the next bar`);
  }
});

test('director: a real world ambience (musicContextOf) for a normal foe goes straight to battle', () => {
  const amb = {
    region: 0, neighbor: 0, biome: 0, neighborBiome: 0, mix: 0, regionMix: 0, danger: 3, power: 3, atSea: false,
    inTown: false, port: false, inDungeon: false, dread: false, inBattle: true, battleKind: 'normal', boss: false,
    foeSize: 1, inCastle: false, interior: null,
  } as unknown as Parameters<typeof musicContextOf>[0];
  const d = new Director();
  d.update(musicContextOf({ ...amb, inBattle: false, battleKind: 'none' } as typeof amb) as unknown as MusicContext, 0);
  assert.equal(d.update(musicContextOf(amb) as unknown as MusicContext, 0.02).theme, 'homelandBattle', 'a new land plays its own tune first, and its fight version');
});

test('director: back-to-back fights stay on the battle theme; only after the hold does exploration resume', () => {
  const d = new Director();
  d.update(world(), 0);
  // Fight 1 (3 s), a 2 s walk to the next foe, fight 2 (3 s), a 1 s gap, fight 3.
  const seq: Array<[number, boolean]> = [];
  for (let t = 0.1; t < 3; t += 0.05) seq.push([t, true]);
  for (let t = 3; t < 5; t += 0.05) seq.push([t, false]);
  for (let t = 5; t < 8; t += 0.05) seq.push([t, true]);
  for (let t = 8; t < 9; t += 0.05) seq.push([t, false]);
  for (let t = 9; t < 11; t += 0.05) seq.push([t, true]);
  const themes = seq.map(([t, f]) => d.update(world({ inBattle: f }), t).theme);
  assert.ok(themes.every(th => th === 'meadowBattle'), `switched away mid-chain: ${[...new Set(themes)]}`);
  // The chain ends at t = 11: battle holds, then meadow resumes and stays.
  assert.equal(d.update(world(), 11).theme, 'meadowBattle');
  assert.equal(d.update(world(), 11 + BATTLE_HOLD - 0.1).theme, 'meadowBattle');
  const back = d.update(world(), 11 + BATTLE_HOLD + 0.05);
  assert.equal(back.theme, 'meadow');
  assert.equal(back.transition, 'resume');
  // Count switches over the whole run: exactly explore -> battle -> explore.
  const d2 = new Director();
  let last = d2.update(world(), 0).theme, switches = 0;
  for (const [t, f] of seq) { const th = d2.update(world({ inBattle: f }), t).theme; if (th !== last) { switches++; last = th; } }
  for (let t = 11; t < 20; t += 0.05) { const th = d2.update(world(), t).theme; if (th !== last) { switches++; last = th; } }
  assert.equal(switches, 2, 'no flapping');
});

test('director: a scene change during the hold (camp, title) is not held back', () => {
  const d = new Director();
  d.update(world(), 0);
  d.update(world({ inBattle: true }), 1);
  assert.equal(d.update({ ...DEFAULT_CONTEXT, scene: 'camp' }, 2).theme, 'camp');
  // Nor a place change: a dungeon boss beaten, the party steps back out into the desert.
  const e = new Director();
  e.update({ ...DEFAULT_CONTEXT, area: 2, scene: 'dungeon' as never }, 0);
  e.update({ ...DEFAULT_CONTEXT, area: 2, scene: 'dungeon' as never, inBattle: true, boss: true }, 1);
  assert.equal(e.update({ ...DEFAULT_CONTEXT, area: 2, scene: 'world' }, 2).theme, 'desert');
});

// Integration through src/audio.ts with the fake context: what the phone's scheduler actually does.
const audio = await import('../src/audio');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

test('battle themes are preloaded when audio starts under the splash (before any fight)', () => {
  assert.ok(PRELOAD_THEMES.includes('battle') && PRELOAD_THEMES.includes('seaBattle'));
  audio.setMusic('title');
  audio.initAudio();   // what boot() -> startTitleMusic does under the splash
  for (const id of PRELOAD_THEMES) assert.ok(scoreReady(id), `${id} compiled at startup`);
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const boot = main.slice(main.indexOf('function boot()'), main.indexOf('showTitle(', main.indexOf('function boot()')));
  assert.match(boot, /startTitleMusic\(\{[^}]*initAudio/, 'boot() starts audio (and with it the preload) under the splash');
});

test('scheduler: the fight start reaches the engine within 0.5 s of audio time, and exploration returns after the hold', async () => {
  const c = FakeCtx.last!;
  assert.ok(c, 'context created');
  try {
  audio.setMusic('overworld');
  audio.setMusicContext({ scene: 'world', area: 0, inBattle: false, boss: false, battleKind: 'normal' });
  c.currentTime = 10;
  await sleep(120);
  assert.equal(audio.musicLab.info()?.theme, 'meadow');
  // Peaceful encounters layer a second player under the same area tune.
  audio.setMusicContext({ peacefulView: true, inBattle: true });
  audio.setMusic('battle');
  assert.equal(audio.musicLab.info()?.theme, 'meadow');
  assert.equal(audio.musicLab.distantTheme(), 'guardian');
  audio.setBattleMusic(false);
  audio.setMusic('battle');
  assert.equal(audio.musicLab.distantTheme(), null);
  audio.setBattleMusic(true);
  audio.setMusic('overworld');
  audio.setMusicContext({ peacefulView: false });
  // The encounter begins.
  const start = c.currentTime;
  audio.setMusicContext({ inBattle: true });
  let t = start;
  while (audio.musicLab.info()?.theme !== 'meadowBattle' && t < start + 2) { t += 0.05; c.currentTime = t; await sleep(55); }
  assert.equal(audio.musicLab.info()?.theme, 'meadowBattle');
  assert.ok(t - start <= 0.5, `battle music after ${(t - start).toFixed(2)} s`);
  assert.match(audio.musicLab.info()!.transition, /stinger/, 'crossfaded in with the battle stinger');
  // A short fight ends; another starts 1.5 s later: no flap.
  c.currentTime = start + 3; audio.setMusicContext({ inBattle: false }); await sleep(60);
  c.currentTime = start + 4.5; audio.setMusicContext({ inBattle: true }); await sleep(60);
  assert.equal(audio.musicLab.info()?.theme, 'meadowBattle');
  // The last fight ends; exploration comes back after the hold.
  c.currentTime = start + 6; audio.setMusicContext({ inBattle: false }); await sleep(60);
  assert.equal(audio.musicLab.info()?.theme, 'meadowBattle', 'held');
  c.currentTime = start + 6 + BATTLE_HOLD + 0.2; await sleep(80);
  assert.equal(audio.musicLab.info()?.theme, 'meadow');
  } finally {
    audio.setAppBackground(true);   // stop the scheduler so the test process can exit (pass or fail)
  }
});
