// Loose camera (Todd 2026-12-12): boots the real game at phone size, turns the party on the overworld
// (a 90° turn held, then an about-face held) and saves screenshots while the camera lags behind: the
// heroes should show their side view, then their front, then their back again once the camera has swept
// round. Each shot's name carries the party's body angle from the camera and the sprite facing chosen.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/loose-camera-shot.mjs [outdir] [prefix]
import { createServer } from 'vite';
import { mkdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const out = process.argv[2] ?? `${homedir()}/if-screenshots/loose-camera`;
const prefix = process.argv[3] ?? 'after';
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let failed = false;
const log = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.error('page error:', e.message); failed = true; });
  await page.goto(url + '?qa&hour=13&weather=clear', { timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; g.dragged = true; window.__idle.save(); });
  await page.reload({ timeout: 240000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 240000 });
  await page.waitForTimeout(2600);
  await page.mouse.click(200, 400);
  await page.waitForTimeout(3000);
  // No fights, chests or wandering in the way of the pictures.
  const calm = () => page.evaluate(() => { const w = window.__idle.world; w.enemy = null; w.nextEnemy = 1e12; w.treasure = null; w.nextChest = 1e12; w.wander = null; w.manualUntil = 0; });
  await calm();
  await page.waitForTimeout(2500);
  // The world clock is frozen and stepped by hand in game time (the machine may be slow: wall-clock
  // timing would skip whole turns between frames), calm before every step. Drawing still runs per frame.
  await page.evaluate(() => {
    const w = window.__idle.world, orig = w.update.bind(w);
    w.update = () => {};
    w.clearDestination();
    // A steering hold keeps the party on the heading the shots give it (steerhold.ts): nothing else turns it.
    w.hold = { pole: [...w.pole], left: 600, total: 600 };
    window.__step = secs => { for (let i = 0; i < Math.round(secs * 30); i++) { w.talk = null; w.talker = null; w.chat = null; w.enemy = null; w.nextEnemy = 1e12; w.treasure = null; w.nextChest = 1e12; w.wander = null; orig(1 / 30, 0); } };
  });
  const step = secs => page.evaluate(s => window.__step(s), secs);
  await step(1);
  // Turn the party (and its intended great circle) by `deg` to the right: the autopilot then keeps it.
  const turnBy = deg => page.evaluate(d => {
    const w = window.__idle.world, wd = w.game.world, p = wd.p, f = wd.f, a = d * Math.PI / 180;
    const r = [f[1] * p[2] - f[2] * p[1], f[2] * p[0] - f[0] * p[2], f[0] * p[1] - f[1] * p[0]];
    const n = Math.hypot(...r); for (let i = 0; i < 3; i++) r[i] /= n;
    const nf = [0, 1, 2].map(i => f[i] * Math.cos(a) + r[i] * Math.sin(a));
    wd.f = nf;
    const pole = [p[1] * nf[2] - p[2] * nf[1], p[2] * nf[0] - p[0] * nf[2], p[0] * nf[1] - p[1] * nf[0]];
    const m = Math.hypot(...pole); w.pole = pole.map(v => v / m); wd.pole = w.pole; if (w.hold) w.hold.pole = [...w.pole];
  }, deg);
  const state = () => page.evaluate(() => { const w = window.__idle.world; return { rel: (w.bodyRel ?? 0) * 180 / Math.PI, face: w.partyFace ?? 'up', moving: w.moving }; });
  let n = 0;
  const shot = async what => {
    await calm();
    // The game keeps running while the screenshot is taken: read the facing just before and just after.
    const s = await state();
    const tmp = `${out}/.shot.png`;
    await page.screenshot({ path: tmp, timeout: 120000 });
    const s2 = await state();
    const tag = s.face === s2.face ? s.face : `${s.face}-to-${s2.face}`;
    const name = `${prefix}-${String(++n).padStart(2, '0')}-${what}-body${Math.round(s.rel)}to${Math.round(s2.rel)}-${tag}`;
    renameSync(tmp, `${out}/${name}.png`);
    log.push({ name, ...s, after: s2 });
    console.log(name, s.moving ? 'walking' : 'still');
  };
  await shot('straight-on');
  await turnBy(90);
  for (const [secs, what] of [[0.35, 'turn90-0.35s'], [0.45, 'turn90-0.8s'], [0.7, 'turn90-1.5s'], [1, 'turn90-2.5s'], [2.5, 'turn90-5s']]) { await step(secs); await shot(what); }
  await turnBy(180);
  for (const [secs, what] of [[0.35, 'about-face-0.35s'], [0.45, 'about-face-0.8s'], [0.7, 'about-face-1.5s'], [0.7, 'about-face-2.2s'], [0.8, 'about-face-3s'], [3, 'about-face-6s']]) { await step(secs); await shot(what); }
} finally {
  await browser.close();
  await server.close();
}
console.log(JSON.stringify(log));
process.exit(failed ? 1 : 0);
