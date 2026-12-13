// The sky turns as one (Todd, 2026-12-10: "The moon in the sky doesn't move with the sky.").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bearingStep, MOON_LOW, moonPosition, SKY_STARS, skyPoint, type SkyView } from '../src/bigworld/celestial.ts';
import { bowView, sunPosition } from '../src/bigworld/rainbow.ts';
import { sunTimes } from '../src/bigworld/sky.ts';
import { camAt, CLOSE, CX, VH, VW } from '../src/bigworld/view3d.ts';

const DEC10 = 343;
const view = (az: number): SkyView => ({ az, f: CLOSE.f, hy: CLOSE.hy, cx: CX });

test('the moon and every star shift by the same amount when the view turns', () => {
  const moon = moonPosition(sunPosition(0, DEC10));
  const a = view(moon.az), b = view(moon.az + 5);
  const m0 = skyPoint(moon.az, moon.elev, a)!, m1 = skyPoint(moon.az, moon.elev, b)!;
  assert.ok(m1.x < m0.x - 10, `turning right slides the moon left (${m0.x} -> ${m1.x})`);
  // A star at the moon's height next to it moves with it, pixel for pixel near the centre.
  const s0 = skyPoint(moon.az + 2, moon.elev, a)!, s1 = skyPoint(moon.az + 2, moon.elev, b)!;
  assert.ok(Math.abs((m1.x - m0.x) - (s1.x - s0.x)) < 1, 'star and moon keep their spacing');
  assert.ok(Math.abs(m0.y - m1.y) < 0.5, 'a pure turn does not lift the moon');
});

test('the moon and the rainbow use the same projection as the stars', () => {
  const sun = sunPosition(16, DEC10), v = view(sun.az + 180);
  const bow = bowView(sun, v.az, v.f, v.hy, VW, CX)!;
  const anti = skyPoint(sun.az + 180, 0, v)!;
  assert.ok(Math.abs(bow.cx - anti.x) < 0.5, 'the rainbow centre sits on the antisolar bearing');
});

test('the moon rides an arc opposite the sun: rises at dusk, highest at midnight, sets at dawn', () => {
  const dusk = moonPosition(sunPosition(17.5, DEC10)), mid = moonPosition(sunPosition(0.5, DEC10)), dawn = moonPosition(sunPosition(7.2, DEC10));
  assert.ok(mid.elev > dusk.elev && mid.elev > dawn.elev, `midnight ${mid.elev}, dusk ${dusk.elev}, dawn ${dawn.elev}`);
  assert.ok(dusk.az > 45 && dusk.az < 135, `rises in the east (${dusk.az})`);
  assert.ok(mid.az > 135 && mid.az < 225, `south at midnight (${mid.az})`);
  assert.ok(skyPoint(mid.az, mid.elev, view(mid.az))!.y > 0, 'inside the frame when faced');
});

// Todd, 2026-12-12: "Put the moon lower in the night sky because it's right at the top of my screen and
// it's hard to see." The 180x320 view is stretched over the phone's screen; the HUD (resource bar +
// Shop, the destination strip and the quest chip, under a status-bar inset) reaches ~162 css px down
// on a 412x915 phone (tools/moon-shot.mjs measures it). Taller phones give the HUD fewer view rows.
test('the moon stays below the HUD and above the horizon all night, at every zoom, on tall phones', () => {
  const MOON_R = 6;   // precip.ts drawSkyLayer: the crescent's radius in view rows
  const HUD_CSS = 170;   // HUD bottom with a little margin
  for (const doy of [DEC10, 80, 172]) {
    const { rise, set } = sunTimes(doy), night = 24 - (set - rise);
    for (const cssH of [915, 960, 1000]) {
      const hudRow = HUD_CSS * VH / cssH;
      for (const zoom of [-1, -0.5, 0, 0.5, 1]) {
        const cam = camAt(zoom), v: SkyView = { az: 0, f: cam.f, hy: cam.hy, cx: CX };
        let peak = Infinity;
        for (let i = 1; i < 40; i++) {
          const nt = i / 40, m = moonPosition(sunPosition((set + nt * night) % 24, doy));
          const q = skyPoint(m.az, m.elev, { ...v, az: m.az })!;
          peak = Math.min(peak, q.y);
          assert.ok(q.y - MOON_R > hudRow, `day ${doy}, ${cssH} px tall, zoom ${zoom}, ${(nt * 100).toFixed(0)}% through the night: top row ${(q.y - MOON_R).toFixed(1)} under the HUD (${hudRow.toFixed(1)})`);
          if (nt > 0.3 && nt < 0.7) assert.ok(q.y < cam.hy, `day ${doy}, zoom ${zoom}: moon centre ${q.y.toFixed(1)} below eye level ${cam.hy} in the middle of the night`);
        }
        assert.ok(peak + MOON_R < cam.hy, `day ${doy}, zoom ${zoom}: at its highest the whole moon stands above eye level (${peak.toFixed(1)})`);
        assert.ok(cam.hy - peak > 7, `day ${doy}, zoom ${zoom}: the moon climbs clear of the hills, not just along them (${peak.toFixed(1)} vs eye level ${cam.hy})`);
      }
    }
  }
});

test('in the daytime the moon is well below the hills', () => {
  for (const doy of [DEC10, 172]) {
    const { rise, set } = sunTimes(doy);
    for (let h = rise + 0.5; h < set - 0.5; h += 0.5) {
      const m = moonPosition(sunPosition(h, doy));
      assert.ok(m.elev < MOON_LOW, `day ${doy} ${h.toFixed(1)} h: ${m.elev.toFixed(1)}°`);
    }
  }
});

test('stars cover the whole sky round, so turning never empties it', () => {
  for (let az = 0; az < 360; az += 15) {
    const v = view(az);
    const seen = SKY_STARS.filter(s => { const q = skyPoint(s.az, s.elev, v, 40); return q && q.x >= 0 && q.x < VW && q.y >= 0 && q.y < CLOSE.hy; }).length;
    assert.ok(seen >= 12, `bearing ${az}: ${seen} stars`);
  }
});

test('bearingStep takes the short way round', () => {
  assert.equal(bearingStep(350, 10), 20);
  assert.equal(bearingStep(10, 350), -20);
});
