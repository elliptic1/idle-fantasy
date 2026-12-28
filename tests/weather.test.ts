// t389u/t390u: day/night from the clock, seeded regional weather, pooled particles, rain audio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayLight, moonlight, sceneTint, skyGradient, sunTimes } from '../src/bigworld/sky.ts';
import { BUCKET_MS, CLIMATE, RAINBOW_MS, SNOW_LINE, WeatherState, rainbowAt, rollWeather } from '../src/bigworld/weather.ts';
import { Precip, RAIN_CAP, SNOW_CAP } from '../src/bigworld/precip.ts';
import { Director, DEFAULT_CONTEXT, exploreTheme } from '../src/music/director.ts';
import { RainSound } from '../src/music/rain.ts';

const DEC = 343, JUN = 172;

test('day and night follow the clock, with longer summer days', () => {
  assert.ok(dayLight(12.5, DEC).day > 0.99 && dayLight(12.5, DEC).night === 0);
  const deep = dayLight(2, DEC);
  assert.ok(deep.night > 0.99 && deep.stars > 0.99 && deep.day === 0);
  const dec = sunTimes(DEC), jun = sunTimes(JUN);
  assert.ok(dec.rise > jun.rise + 2 && dec.set < jun.set - 2, 'December days are shorter');
  assert.ok(dec.rise > 7 && dec.rise < 8.2 && dec.set > 16.8 && dec.set < 18, `Dec sun ${dec.rise}-${dec.set}`);
  // Warm glow around sunrise and sunset, none at noon or midnight.
  assert.ok(dayLight(dec.rise, DEC).warm > 0.6 && dayLight(dec.rise, DEC).morning);
  assert.ok(dayLight(dec.set, DEC).warm > 0.6 && !dayLight(dec.set, DEC).morning);
  assert.equal(dayLight(12.5, DEC).warm, 0);
  assert.equal(dayLight(0, DEC).warm, 0);
});

test('sky and light: nights dark, sunsets warm, rain grey', () => {
  const base = [[96, 160, 230], [150, 200, 240], [210, 230, 250]];
  const lum = (c: number[]) => c[0] + c[1] + c[2];
  const noon = skyGradient(base, dayLight(12.5, DEC), 0), night = skyGradient(base, dayLight(23, DEC), 0);
  const dusk = skyGradient(base, dayLight(sunTimes(DEC).set, DEC), 0), rain = skyGradient(base, dayLight(12.5, DEC), 0.9);
  assert.deepEqual(noon, base);
  for (let i = 0; i < 3; i++) assert.ok(lum(night[i]) < lum(noon[i]) * 0.4, 'night sky is dark');
  assert.ok(dusk[2][0] > dusk[2][2] + 60, 'sunset horizon glows orange');
  const dawn = skyGradient(base, dayLight(sunTimes(DEC).rise, DEC), 0);
  assert.ok(dawn[1][2] > dawn[1][0] && dusk[1][0] > dusk[1][2], 'lilac dawn and magenta dusk');
  assert.ok(dawn[2][1] > dusk[2][1] + 60, 'dawn has a pale gold horizon');
  assert.ok(Math.abs(rain[1][0] - rain[1][2]) < 40, 'rain sky is grey (base differs by 90)');
  assert.deepEqual(sceneTint(dayLight(12.5, DEC), 0), [255, 255, 255]);
  assert.ok(lum(sceneTint(dayLight(23, DEC), 0)) < 400, 'night darkens the scene');
});

test('from high up, night land is moonlit while the sky stays dark', () => {
  const L = dayLight(23, DEC), sky = [[6, 8, 28], [16, 22, 56], [36, 42, 84]], haze = [60, 70, 110];
  const lum = (c: number[]) => c[0] + c[1] + c[2], seen = (c: number[], t: number[]) => lum(c.map((v, i) => v * t[i] / 255));
  const low = sceneTint(L, 0), high = sceneTint(L, 0, 1), m = moonlight(sky, haze, L, 1);
  assert.ok(lum(high) > lum(low) * 1.4 && lum(high) < 600 && high[2] > high[0] + 40, 'brighter, still blue and dim');
  for (let i = 0; i < 3; i++) assert.ok(seen(m.sky[i], high) < seen(sky[i], low) * 1.15, 'the sky is no brighter');
  assert.ok(seen(m.haze, high) > seen(m.sky[2], high) * 2, 'the far land stands out from the sky');
  const noon = dayLight(12.5, DEC);
  assert.deepEqual(sceneTint(noon, 0, 1), [255, 255, 255]);
  assert.deepEqual(moonlight(sky, haze, noon, 1), { sky, haze });
});

test('weather rolls are deterministic and follow the climate', () => {
  assert.deepEqual(rollWeather(5, 3, 1, 1000), rollWeather(5, 3, 1, 1000));
  const share = (pal: number, alt = 0) => {
    let wet = 0, snow = 0;
    for (let b = 0; b < 4000; b++) { const r = rollWeather(42, 7, pal, b, alt); if (r.precip) wet++; if (r.precip === 'snow') snow++; }
    return { wet: wet / 4000, snow: snow / 4000 };
  };
  const desert = share(2), forest = share(1), plains = share(0), snowy = share(4), peak = share(0, SNOW_LINE + 1);
  assert.ok(desert.wet < 0.06, `desert mostly clear (${desert.wet})`);
  assert.ok(forest.wet > 0.25 && plains.wet > 0.18, 'rain in forest and plains');
  assert.equal(forest.snow, 0);
  assert.ok(snowy.snow > 0.35 && snowy.snow === snowy.wet, 'Rimecrest snows');
  assert.ok(peak.snow > 0.18 && peak.snow === peak.wet, 'snow at altitude');
  assert.equal(CLIMATE.length, 15);   // one per look (palettes.ts BIOMES)
  // Different regions roll differently.
  let same = 0;
  for (let b = 0; b < 500; b++) if (!!rollWeather(42, 1, 1, b).precip === !!rollWeather(42, 2, 1, b).precip) same++;
  assert.ok(same < 480);
});

test('rainbows only follow daytime-able rain, early in the dry spell', () => {
  let found = 0;
  for (let b = 1; b < 3000; b++) {
    const ms = b * BUCKET_MS + 60_000;
    if (rainbowAt(42, 4, 1, ms)) {
      found++;
      assert.equal(rollWeather(42, 4, 1, b - 1).precip, 'rain');
      assert.equal(rollWeather(42, 4, 1, b).precip, null);
      assert.ok(!rainbowAt(42, 4, 1, b * BUCKET_MS + RAINBOW_MS + 1000), 'fades after a few minutes');
    }
  }
  assert.ok(found > 50, `rainbows happen (${found})`);
});

test('WeatherState eases rain in and out, then counts the dry time; storms flash', () => {
  const w = new WeatherState();
  const at = (kind: 'rain' | 'clear' | 'storm') => ({ seed: 1, region: 0, palette: 2, alt: 0, ms: 0, forced: { kind } });
  w.update(0.016, at('clear'));
  assert.equal(w.wet, 0);
  for (let i = 0; i < 5 * 60; i++) w.update(1 / 60, at('rain'));
  assert.ok(w.wet > 0.1 && w.wet < 0.5, `builds gradually (${w.wet})`);
  for (let i = 0; i < 60 * 60; i++) w.update(1 / 60, at('rain'));
  assert.ok(w.wet > 0.7 && w.precip === 'rain' && w.sinceRain === 0);
  for (let i = 0; i < 90 * 60; i++) w.update(1 / 60, at('clear'));
  assert.ok(w.wet === 0 && w.precip === null, 'clears');
  assert.ok(w.sinceRain > 20 && w.sinceRain < 90, `dry time counted (${w.sinceRain})`);
  const s = new WeatherState();
  for (let i = 0; i < 600 * 60; i++) s.update(1 / 60, at('storm'));
  assert.ok(s.bolts > 8 && s.bolts < 60, `lightning every ~half minute (${s.bolts})`);
});

test('particles are pooled and capped', () => {
  const calls = { n: 0 };
  const ctx = new Proxy({}, { get: (_, k) => (k === 'fillRect' ? () => calls.n++ : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D;
  const p = new Precip(180, 320);
  for (let i = 0; i < 600; i++) p.draw(ctx, 1 / 60, 'rain', 1, 20, 0);
  assert.equal(p.count, RAIN_CAP);
  p.draw(ctx, 1 / 60, 'snow', 1, 0, 0);
  assert.equal(p.count, SNOW_CAP);
  p.draw(ctx, 1 / 60, 'rain', 0.5, 0, 0);
  assert.equal(p.count, Math.round(RAIN_CAP / 2));
  p.draw(ctx, 1 / 60, null, 0, 0, 0);
  assert.equal(p.count, 0);
  assert.ok(calls.n > 0);
});

test('music: rainy days with the rain theme play it outdoors; dungeons keep theirs', () => {
  const c = { ...DEFAULT_CONTEXT, scene: 'world' as const, area: 'forest' };
  assert.equal(exploreTheme({ ...c, weather: 'rain', rainTheme: true }), 'rain');
  assert.equal(exploreTheme({ ...c, weather: 'rain', rainTheme: false }), 'forest');
  assert.equal(exploreTheme({ ...c, weather: 'clear', rainTheme: true }), 'forest');
  assert.equal(exploreTheme({ ...c, weather: 'rain', rainTheme: true, inDungeon: true }), 'dungeon');
  const d = new Director();
  assert.equal(d.update({ ...c }, 0).theme, 'forest');
  assert.equal(d.update({ ...c, weather: 'rain', rainTheme: true }, 1).theme, 'forest', 'settles first');
  assert.equal(d.update({ ...c, weather: 'rain', rainTheme: true }, 4).theme, 'rain');
  assert.equal(d.update({ ...c }, 5).theme, 'forest', 'back at once when it clears');
});

test('rain stems: levels follow the weather (roof patter only in town, snow is only wind)', () => {
  const base = { precip: 'rain' as const, wet: 0.8, storm: false, inTown: false, sinceRain: 0, bolts: 0 };
  const field = RainSound.levels(base), town = RainSound.levels({ ...base, inTown: true }), snow = RainSound.levels({ ...base, precip: 'snow' });
  assert.ok(field.field > 0 && field.heavy > 0 && field.roof === 0 && field.wind === 0);
  assert.ok(town.roof > 0 && town.field < field.field);
  assert.ok(snow.field === 0 && snow.heavy === 0 && snow.wind > 0);
  const dry = RainSound.levels({ ...base, precip: null, wet: 0, sinceRain: Infinity });
  assert.ok(Object.values(dry).every(v => v === 0));
  const after = RainSound.levels({ ...base, precip: null, wet: 0, sinceRain: 10 });
  assert.ok(after.drip > 0 && after.field === 0, 'eaves keep dripping after the rain');
  const light = RainSound.levels({ ...base, wet: 0.2 }), hard = RainSound.levels({ ...base, wet: 1 });
  assert.ok(light.heavy === 0 && hard.heavy > light.heavy && hard.field > light.field, 'a downpour layers on as it gets harder');
});

test('snap: back after time away, the weather is the new weather at once, also through the frozen splash frames', () => {
  const at = (kind: 'rain' | 'clear' | 'snow') => ({ seed: 1, region: 0, palette: 2, alt: 0, ms: 0, forced: { kind } });
  const w = new WeatherState();
  for (let i = 0; i < 120 * 60; i++) w.update(1 / 60, at('rain'));
  assert.ok(w.precip === 'rain' && w.wet > 0.7, 'raining when the app went away');
  w.snap();
  // The title splash: the world draws but its clock stands still (dt 0) until the tap.
  for (let i = 0; i < 30; i++) w.update(0, at('clear'));
  assert.equal(w.wet, 0, 'the splash shows the weather now, not the old rain');
  // After the tap the party is somewhere snowy: the first frame that plays is snow, not an ease from clear.
  w.update(1 / 60, at('snow'));
  assert.equal(w.precip, 'snow');
  assert.ok(w.wet > 0.4, `snow at once (${w.wet})`);
  // From then on changes ease again.
  w.update(1 / 60, at('clear'));
  assert.ok(w.wet > 0.4, 'eases out, no jump');
});
