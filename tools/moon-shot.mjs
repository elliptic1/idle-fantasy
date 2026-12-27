// The moon in the night sky (Todd 2026-12-12: "Put the moon lower in the night sky because it's right at
// the top of my screen and it's hard to see."): boots the real game at phone size (412x915, a 48 px top
// safe-area inset like a phone's status bar), forces a clear night at a few hours (moonrise, evening,
// midnight, late night, moonset) with the camera turned to face the moon, then every phase at midnight and today's real one, and saves screenshots. Also the
// sun, an hour before sunset, at sunrise and at sunset. Logs the moon's screen spot against the HUD's bottom edge.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/moon-shot.mjs [outdir] [prefix]
//   ZOOM=-1 (the low chase camera) .. 0 (default close view) .. 1 (wide)
//   ONLY=<regex> takes just the shots whose names match (run two at once to go faster)
//   SPOT=seed:region (default 4242:67, open Sunpetal Downs meadow) so every run stands in the same place
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/moon`;
const prefix = process.argv[3] ?? '';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const INSET = 48, only = new RegExp(process.env.ONLY ?? '');
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(url + '?qa', { timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  const [seed, region] = (process.env.SPOT ?? '4242:67').split(':').map(Number);
  await page.evaluate(async ([seed, region]) => {
    const G = await import('/src/bigworld/gen.ts');
    const S = await import('/src/bigworld/sphere.ts');
    const g = window.__idle.game;
    g.seed = seed;
    const p = G.nearestLand(seed, G.planet(seed).regions[region].p, 400), ahead = G.offset(p, 10, 0);
    g.world = { p, f: S.tangent(p, [ahead[0] - p[0], ahead[1] - p[1], ahead[2] - p[2]]), gen: 7, lmNames: 1 };
    for (const h of g.heroes ?? []) h.level = Math.max(h.level ?? 1, 40);
  }, [seed, region]);
  await page.evaluate(z => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.dragged = true; window.__idle.save(); localStorage.setItem('idle-fantasy.weather-debug', JSON.stringify({ kind: 'clear', hour: 0 })); localStorage.setItem('idle-fantasy.zoom', z); }, process.env.ZOOM ?? '0');
  await page.reload({ timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(i => document.documentElement.style.setProperty('--safe-area-inset-top', `${i}px`), INSET);
  await page.waitForTimeout(2600);
  await page.mouse.click(200, 400);
  await page.waitForTimeout(2000);
  // Stand still (the autopilot would walk off into the woods between shots).
  await page.evaluate(() => { const w = window.__idle.world, p0 = [...w.pos]; window.__hold = setInterval(() => { w.game.world.p = [...p0]; w.enemy = null; w.nextEnemy = 1e12; }, 16); });
  // Times for today's date, and the camera turned onto a compass bearing (held there by hand).
  const hours = await page.evaluate(async () => {
    const { sunTimes } = await import('/src/bigworld/sky.ts');
    const d = new Date(), doy = Math.floor((d - new Date(d.getFullYear(), 0, 1)) / 864e5);
    const { rise, set } = sunTimes(doy);
    const w = window.__idle.world;
    const N = await import('/src/bigworld/north.ts'), S = await import('/src/bigworld/sphere.ts');
    w.cameraUp = function () { return S.turn(this.pos, N.northAt(this.pos, this.planet.spawn), (window.__faceAz ?? 0) * Math.PI / 180); };
    return { rise, set, night: 24 - (set - rise) };
  });
  console.log(`sunset ${hours.set.toFixed(2)} h, sunrise ${hours.rise.toFixed(2)} h`);
  const at = f => (hours.set + f * hours.night) % 24;
  // [name, hour, phase in degrees]: the night's arc under a full moon, then the phases at midnight.
  const moments = [
    ['1-moonrise', at(0.1), 180], ['2-evening', at(0.25), 180], ['3-midnight', at(0.5), 180], ['5-moonset', at(0.9), 180],
    ['p000-new', at(0.5), 0], ['p045-crescent', at(0.5), 45], ['p090-first-quarter', at(0.5), 90], ['p135-gibbous', at(0.5), 135], ['p270-last-quarter', at(0.5), 270], ['p320-old', at(0.5), 320],
    ['today', at(0.5), undefined],
  ];
  const shoot = async (name, hour, body, moon) => {
    const info = await page.evaluate(async ({ hour, body, moon }) => {
      const { moonPosition, sunShown } = await import('/src/bigworld/celestial.ts');
      const R = body === 'sun' ? (await import('/src/bigworld/sun.ts')).SUN_R : (await import('/src/bigworld/moon.ts')).MOON_R;
      const { camAt } = await import('/src/bigworld/view3d.ts');
      localStorage.setItem('idle-fantasy.weather-debug', JSON.stringify({ kind: 'clear', hour, moon }));
      const w = window.__idle.world;
      w.skyAt = 0; w.enemy = null; w.nextEnemy = 1e12;
      await new Promise(r => setTimeout(r, 300));
      const sun = w.sun, m = body === 'sun' ? sunShown(sun) : moonPosition(sun);
      window.__faceAz = m.az;
      await new Promise(r => setTimeout(r, 1500));
      w.enemy = null; w.nextEnemy = 1e12;
      const cam = camAt(w.zoom), canvas = document.getElementById('world').getBoundingClientRect();
      const k = canvas.height / 320;
      const row = cam.hy - cam.f * Math.tan(m.elev * Math.PI / 180);
      // The HUD's lowest edge: every visible box over the top of the view (masthead, destination, quest chip).
      let hudBottom = 0;
      for (const el of document.querySelectorAll('#game *')) {
        if (el.id === 'world' || el.closest('.tabs')) continue;
        const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
        if (r.width < 1 || r.height < 1 || r.top > 400 || r.left > canvas.width / 2 + R * k || r.right < canvas.width / 2 - R * k || r.bottom > 450 || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
        hudBottom = Math.max(hudBottom, r.bottom);
      }
      const hud = { bottom: hudBottom };
      return { hour, elev: m.elev, az: m.az, zoom: w.zoom, row, cssY: canvas.top + row * k, radiusCss: R * k, skyline: canvas.top + Math.max(...Array.from({ length: 180 }, (_, x) => w.g3.skyTop(x))) * k, phase: w.moon, hudBottom: hud.bottom, horizonCss: canvas.top + cam.hy * k };
    }, { hour, body, moon });
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const p = `${out}/${prefix}${name}.png`;
    await page.screenshot({ path: p, timeout: 180000 });
    const top = info.cssY - info.radiusCss;
    console.log(`${p}  hour ${info.hour.toFixed(2)}  ${body} elev ${info.elev.toFixed(1)}° az ${info.az.toFixed(0)}°  centre y ${info.cssY.toFixed(0)} css px (row ${info.row.toFixed(1)}), top ${top.toFixed(0)}, HUD bottom ${info.hudBottom.toFixed(0)}, eye-level ${info.horizonCss.toFixed(0)}; skyline ${info.skyline.toFixed(0)}, phase ${info.phase.toFixed(0)}°  ${top > info.hudBottom ? 'clear of HUD' : 'UNDER HUD'}`);
  };
  for (const [name, h, moon] of moments) if (only.test(name)) await shoot(name, h, 'moon', moon);
  for (const [name, h] of [['6-day-sun', hours.set - 1], ['7-sunrise', hours.rise + 0.35], ['8-sunset', hours.set - 0.3], ['9-dusk', hours.set]]) if (only.test(name)) await shoot(name, h, 'sun');
} finally {
  await browser.close(); await server.close();
}
