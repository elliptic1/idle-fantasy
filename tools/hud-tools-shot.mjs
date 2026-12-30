// The HUD tools (Todd 2026-12-27): the ⋯ menu, looking around and the zoom slider in the real game, with real
// pointer drags. Checks that the menu starts closed, every tool can be tapped, nothing overlaps or leaves the
// screen (safe-area insets too), a look keeps between drags and does not steer, a fight ends it except in Peaceful
// View, and the slider reaches the high view and never the map. Saves shots; exit 1 on any failure.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/hud-tools-shot.mjs [outdir] [--check]   (--check: no shots)
//   GL=gl-egl uses the real GPU (much faster); the whole flow runs at 412x915, the layout checks at every size
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createRequire } from 'node:module';
const args = process.argv.slice(2), check = args.includes('--check');
const out = args.find(a => !a.startsWith('--')) ?? `${homedir()}/if-screenshots/hud-tools`;
if (!check) mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('..', import.meta.url).pathname, cacheDir: `${tmpdir()}/hud-tools-vite`, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: process.env.GL ? [`--use-angle=${process.env.GL}`, '--ignore-gpu-blocklist'] : [] });
let bad = 0;
const t0 = Date.now();
const TOOLS = ['talk-log', 'zoom-tool', 'look-around', 'peaceful-view', 'share-x', 'audio-mix'];

async function run([width, height, insets]) {
  const whole = width === 412;
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  page.setDefaultTimeout(10000);
  const ok = (pass, what) => { if (!pass) bad++; console.log(`${width}x${height} ${((Date.now() - t0) / 1000).toFixed(0)}s`, pass ? 'ok  ' : 'FAIL', what); };
  page.on('pageerror', e => ok(false, 'page error: ' + e.message));
  await page.goto(server.resolvedUrls.local[0] + '?qa&hour=11&weather=clear', { timeout: 60000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
  await page.evaluate(() => { const g = window.__idle.game; g.introSeen = g.hometown = true; window.__idle.save(); });
  await page.reload({ timeout: 60000 }); await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
  if (insets) await page.addStyleTag({ content: ':root { --sa-top: 32px !important; --sa-bottom: 24px !important; --sa-left: 12px !important; --sa-right: 12px !important; }' });
  await page.waitForTimeout(2600); await page.mouse.click(width / 2, height / 2); await page.waitForTimeout(1500);
  // Quiet country: no fight, folk or place cuts in unless asked.
  await page.evaluate(() => {
    const w = window.__idle.world, orig = w.update.bind(w);
    const calm = () => { w.wander = w.talk = w.chat = w.arrival = w.lookout = null; };
    w.enterInterior = () => false;
    w.update = (dt, steer) => { window.__steer = Math.max(window.__steer ?? 0, Math.abs(steer)); if (!window.__fight) { w.enemy = null; w.nextEnemy = 1e12; } w.treasure = null; w.nextChest = 1e12; calm(); orig(dt, steer); calm(); };
    // Painting the world is most of the work and only the shots need it: the frames between them just move the camera.
    const draw = w.draw.bind(w);
    w.draw = () => { if (window.__paint > 0) { window.__paint--; draw(); return; } w.stepLook(Math.max(0, w.clock - w.drawClock)); w.drawClock = w.clock; w.zoom = w.zoomGoal; };
  });
  const game = async s => { const t = await page.evaluate(() => window.__idle.world.clock); await page.waitForFunction(t => window.__idle.world.clock > t, t + s, { timeout: 60000 }); };
  const shot = async name => {
    if (check) return;
    await page.evaluate(() => { window.__paint = 4; }); await page.waitForFunction(() => window.__paint === 0, null, { timeout: 60000 });
    await page.screenshot({ path: `${out}/${name}-${width}x${height}.png` });
  };
  const shown = id => page.locator('#' + id).isVisible();
  const box = async sel => { const b = await page.locator(sel).boundingBox(); return b && { l: b.x, t: b.y, r: b.x + b.width, b: b.y + b.height }; };
  const look = () => page.evaluate(() => { const l = window.__idle.world.look; return { yaw: l.yaw * 180 / Math.PI, pitch: l.pitch * 180 / Math.PI, on: l.on }; });
  const pick = async id => { await page.click('#tools-toggle'); await page.click('#' + id); };
  const back = () => page.evaluate(async () => (await import('/src/ui/backstack.ts')).handleBack());
  /** What has the camera, if the look ended by itself. */
  const why = () => page.evaluate(() => { const w = window.__idle.world; return w.mayLook && !w.fighting ? '' : ' taken by ' + JSON.stringify({ fight: w.fighting, inside: !!w.interior, arrival: !!w.arrival, chat: !!w.chat, defeat: !!w.defeat, camp: w.campScene.on || w.campScene.shown, lookout: !!w.lookout, vehicle: !!w.vscene, level: w.scout.level }); });
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 10 }); await page.mouse.up(); };
  const inset = insets ? 12 : 0;
  // On the screen, and clear of the other things on it.
  const clear = async (sel, name) => {
    const a = await box(sel);
    ok(a && a.l >= inset && a.t >= 0 && a.r <= width - inset && a.b <= height, `${name} is on the screen ${JSON.stringify(a)}`);
    for (const o of ['.masthead', '#dest', '#hurry', '#encounter', '#tools-toggle', '.tabs', '#tool-bar', '#zoom-slider', '#steer-hold', '#town-door']) {
      if (o === sel || !await page.locator(o).isVisible()) continue;
      const b = await box(o);
      if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) ok(false, `${name} overlaps ${o}`);
    }
  };

  // The menu.
  ok(!await shown('tools-list') && await shown('tools-toggle'), 'the menu starts closed');
  await page.addStyleTag({ content: '#hurry, #dest { display: inline-flex !important; } #encounter { display: block !important; }' });   // the longest HUD
  await page.evaluate(() => { document.getElementById('dest').querySelector('span').textContent = '→ Hearthstead armory'; });
  await clear('#tools-toggle', 'the ⋯ button');
  await shot('1-collapsed');
  await page.click('#tools-toggle'); await page.waitForTimeout(200);
  const list = await box('#tools-list');
  ok(list.l >= inset && list.r <= width - inset && list.b <= height, `the list is on the screen ${JSON.stringify(list)}`);
  ok(await page.evaluate(ids => ids.every(id => { const e = document.getElementById(id), b = e.getBoundingClientRect(); return b.height >= 44 && e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); }), TOOLS), 'every tool can be tapped');
  await shot('2-menu-open');
  await page.click('#tools-toggle'); ok(!await shown('tools-list'), '⋯ closes it');
  await page.click('#tools-toggle'); await page.mouse.click(40, height / 2); ok(!await shown('tools-list') && await page.evaluate(() => !window.__idle.world.hold), 'a tap outside closes it and sends the party nowhere');
  await pick('audio-mix'); ok(await shown('audio-mixer') && !await shown('tools-list'), 'Volume opens the sliders');
  const mix = await box('#audio-mixer'); ok(mix.l >= inset && mix.b <= height, 'the sliders are on the screen');
  await page.click('#tools-toggle'); ok(!await shown('audio-mixer') && await shown('tools-list'), '⋯ puts the sliders away');
  await page.click('#talk-log'); ok(await page.locator('.talk-log').isVisible(), 'Journal opens'); await back(); await page.waitForTimeout(400);
  for (const on of [true, false]) { await pick('peaceful-view'); ok(await page.evaluate(() => !!window.__idle.game.peacefulView) === on, `Peaceful view ${on ? 'on' : 'off'}`); }

  if (!whole) {
    await pick('look-around'); await clear('#tool-bar', 'the look-around bar'); await shot('3-look-around');
    await pick('zoom-tool');
    // The fullest screen: steered (the heading chip), beside a town (Enter), and a message.
    await drag(width * 0.25, height * 0.5, width * 0.6, height * 0.5);
    await page.addStyleTag({ content: '#town-door { display: flex !important; }' });
    await page.evaluate(() => window.__idle.showNotice({ title: 'Quest complete!', detail: 'Visit The Cloud Arch, ready to claim in Quests' }));
    await page.waitForFunction(() => document.getElementById('notice').textContent.includes('Quest complete') && document.querySelector('.notice-dock').getBoundingClientRect().height > 20, null, { timeout: 20000 }).catch(() => {});
    ok(await shown('steer-hold') && await shown('town-door'), 'the heading chip and Enter show');
    ok(await shown('notice'), 'a message shows beside the slider'); await clear('.notice-dock', 'the message');
    await clear('#zoom-slider', 'the zoom slider'); await clear('#tool-bar', 'the zoom bar'); await shot('4-zoom');
    await page.close(); return;
  }

  // Looking around.
  await pick('look-around'); await game(0.3);
  ok(!await shown('tools-list') && await shown('tool-done') && !await page.locator('.steer').isVisible(), 'Look around: the menu closes, Done shows, no steering hint');
  await clear('#tool-bar', 'the look-around bar');
  await page.evaluate(() => { window.__steer = 0; });
  const y = height * 0.5, from = width * 0.25, to = width - 4, step = (to - from) * 0.8;
  await drag(from, y, to, y); await game(1);
  const a = await look(); ok(Math.abs(a.yaw - step) < 3, `one drag to the right turns ${a.yaw.toFixed(0)}°`);
  await game(2); ok(Math.abs((await look()).yaw - a.yaw) < 0.5, 'finger up: the view stays' + await why());
  await shot('3-look-around');
  await drag(from, y, to, y - 40); await game(1);
  const b = await look(); ok(Math.abs(b.yaw - 2 * step) < 4 && b.pitch > 20, `the next drag goes on: ${b.yaw.toFixed(0)}°, up ${b.pitch.toFixed(0)}°`);
  await shot('3-look-around-second-drag');
  await page.mouse.click(from, y);
  ok(await page.evaluate(() => window.__steer === 0 && !window.__idle.world.hold), 'the drags and a tap did not steer');
  await page.click('#tool-done'); await game(0.8); ok(!(await look()).on && !await shown('tool-bar'), 'Done: back behind the party');
  // A place in view tapped sends the party there and ends the look (Todd 2026-12-29).
  await pick('look-around'); await drag(from, y, to, y); await game(1);
  await page.evaluate(() => { window.__paint = 4; }); await page.waitForFunction(() => window.__paint === 0, null, { timeout: 60000 });
  await page.evaluate(() => { const w = window.__idle.world, d = w.ahead(40, 0); w.tapBoxes = []; w.marks = [{ lm: { id: 'qa:place', kind: 'landmark', name: 'QA', p: d }, d: 40, box: { x: 70, y: 120, w: 40, h: 40 } }]; });
  await page.mouse.click(width / 2, height * 140 / 320); await game(0.2);
  ok(await page.evaluate(() => window.__idle.world.destination?.id === 'qa:place') && !await shown('tool-bar'), 'looking around, a tapped place is walked to and the look ends');
  await shot('3-look-around-tapped');
  await page.evaluate(() => { window.__idle.world.clearDestination(); }); await game(0.8);
  await pick('look-around'); await drag(from, y, to, y); await back(); await game(0.8); ok(!(await look()).on && !await shown('tool-bar'), 'Back: the same');
  await page.evaluate(() => { window.__steer = 0; }); await drag(from, y, to, y); await game(0.1); ok(await page.evaluate(() => window.__steer) > 0, 'then a drag steers again');

  // Zoom.
  await pick('zoom-tool'); await page.waitForTimeout(200);
  ok(await shown('zoom-slider') && await shown('tool-done'), 'Zoom: the slider and Done show');
  await clear('#zoom-slider', 'the zoom slider'); await clear('#tool-bar', 'the zoom bar');
  const t = await box('#zoom-track'), x = (t.l + t.r) / 2, cam = () => page.evaluate(() => { const w = window.__idle.world; return { level: w.scout.goal, zoom: w.zoomLevel, place: w.zoomPlace, map: document.getElementById('sheet').open }; });
  await drag(x, t.b, x, t.t - 200); await game(3);
  let c = await cam(); ok(c.level === 4 && !c.map, `dragged past the top: the high view, no map ${JSON.stringify(c)}`);
  await shot('4-zoom-high');
  await page.click('#zoom-out'); await game(1); c = await cam(); ok(c.level === 4 && !c.map, '− at the top stays there');
  for (let i = 0; i < 6; i++) await page.click('#zoom-in');
  await game(0.5); c = await cam(); ok(c.level === 0 && c.zoom === -1, `+ six times: the low camera ${JSON.stringify(c)}`);
  await page.click('#zoom-out'); await page.click('#zoom-out'); await game(1.5); c = await cam(); ok(c.level === 0 && c.zoom === 1, '− twice: the wide view');
  await shot('4-zoom');
  await page.evaluate(() => { window.__steer = 0; }); await drag(from, y, width * 0.6, y); await game(0.1); ok(await page.evaluate(() => window.__steer) > 0 && await shown('zoom-slider'), 'steering still works and the slider stays');
  await page.click('#tool-done'); ok(!await shown('zoom-slider') && !await shown('tool-bar'), 'Done puts it away');

  // A fight takes the camera from the look; Peaceful View keeps it.
  for (const peaceful of [false, true]) {
    await page.evaluate(p => { window.__idle.game.peacefulView = p; window.__fight = false; const w = window.__idle.world; w.battle = w.enemy = null; }, peaceful);
    await game(1);
    await pick('look-around'); await drag(from, y, to, y); await game(0.5);
    await page.evaluate(() => { window.__fight = true; const w = window.__idle.world; w.enemy = { p: w.ahead(3, 0), look: { archetype: 8, hue: 80, size: 1, seed: 1 }, name: 'Foe', boss: false, level: 5 }; w.startBattle ? w.startBattle(w.enemy) : null; });
    try { await page.waitForFunction(() => window.__idle.world.fighting, null, { timeout: 60000 }); await game(0.2); ok(await shown('tool-bar') === peaceful, peaceful ? 'Peaceful View: a fight leaves the look on' : 'a fight ends the look'); }
    catch { ok(false, 'no fight began'); }
    if (!peaceful) { await pick('look-around'); await game(0.5); ok(await page.evaluate(() => !window.__idle.world.fighting) || await shown('tool-bar'), 'picked during a fight it stays'); await back(); }
  }
  await page.close();
}
try {
  // One page first: Vite's first run bundles the packages, which would reload every page under way.
  const warm = await browser.newPage();
  for (let i = 0; i < 3; i++) { await warm.goto(server.resolvedUrls.local[0] + '?qa'); if (await warm.waitForFunction(() => window.__idle, null, { timeout: 30000 }).catch(() => null)) break; }
  await warm.close();
  await Promise.all([[412, 915], [320, 568], [360, 740, true]].filter(([w]) => (process.env.SIZES ?? '412,320,360').split(',').includes(String(w))).map(a => run(a).catch(e => { bad++; console.error(a[0], 'stopped:', e.message.slice(0, 1500)); })));
} finally { await browser.close(); await server.close(); }
process.exit(bad ? 1 : 0);
