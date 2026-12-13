// Town bar vs messages (Todd 2026-12-13: "There's still overlap in the messages"): inside a town the
// blue action bar ("Cinderford / Hamlet: all 4 found", Leave) is painted on the world CANVAS, so the
// DOM-only overlay host could not see it and the "Cinderford / Town · ..." toast landed on it.
// Boots the real game at tall phone sizes (with and without Android insets), walks into the nearest
// town, fires the arrival plus a busy burst of messages, screenshots each, and fails (exit 1) when a
// message overlaps the bar or the Leave button is not the top element under its centre.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/overlay-shot/town-bar.mjs [outdir] [--check]
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const out = args.find(a => !a.startsWith('--') && !a.startsWith('-')) ?? `${homedir()}/if-screenshots/town-bar`;
if (!checkOnly) mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('../..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const failures = [];

const SIZES = [
  ['412x915', { width: 412, height: 915 }, ''],
  ['412x915-insets', { width: 412, height: 915 }, '#game { --sa-top: 32px; --sa-bottom: 48px; }'],
  ['360x800', { width: 360, height: 800 }, ''],
  ['360x800-insets', { width: 360, height: 800 }, '#game { --sa-top: 24px; --sa-bottom: 24px; }'],
  ['412x732', { width: 412, height: 732 }, ''],
];

/** In the page: the bar's screen rect (from the world), every visible message, and what is under Leave. */
const PROBE = () => {
  const r = e => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
  const vis = e => { if (!e || e.hidden) return false; const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 1 && b.height > 1; };
  const dock = document.querySelector('.notice-dock'), notice = document.getElementById('notice');
  const msgs = [];
  if (vis(notice) && dock.dataset.held !== '1') msgs.push(['toast', r(dock), notice.textContent.trim().slice(0, 40)]);   // the dock clips the sliding banner
  const card = document.getElementById('loot-card');
  if (vis(card) && card.dataset.held !== '1') msgs.push(['item-card', r(card), '']);
  for (const b of document.querySelectorAll('.bst-banner')) if (vis(b) && b.dataset.held !== '1') msgs.push(['monster-banner', r(b), '']);
  const hint = document.getElementById('hint');
  if (vis(hint)) msgs.push(['hint', r(hint), hint.textContent.trim().slice(0, 40)]);
  const steer = document.querySelector('.steer');
  if (vis(steer)) msgs.push(['steer', r(steer), '']);
  const hold = document.getElementById('steer-hold');
  if (vis(hold)) msgs.push(['steer-hold', r(hold), '']);
  const tabs = r(document.querySelector('.tabs'));
  const w = window.__idle.world;
  const canvas = document.getElementById('world');
  const bar = window.__idle.barRect?.() ?? null;
  const leave = window.__idle.leaveRect?.() ?? null;
  let leaveTop = null;
  if (leave) { const t = document.elementFromPoint((leave.left + leave.right) / 2, (leave.top + leave.bottom) / 2); leaveTop = t === canvas ? 'canvas' : t ? (t.id || t.className || t.tagName) : null; }
  return { inside: !!w.interior, place: w.interior?.name ?? null, bar, leave, leaveTop, tabs, msgs,
    toastHeld: !notice.hidden && dock.dataset.held === '1', hintHeld: !hint.hidden && hint.dataset.held === '1',
    blockers: window.__idle.overlay.blockers().map(b => `${b.name}@${Math.round(b.rect.top)}-${Math.round(b.rect.bottom)}`) };
};
const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

async function check(page, name) {
  const p = await page.evaluate(PROBE);
  const bad = [];
  if (!p.inside) bad.push('not inside a place');
  if (!p.bar) bad.push('no bar rect exposed');
  for (const [k, rr, txt] of p.msgs) {
    if (p.bar && hit(rr, p.bar)) bad.push(`${k} "${txt}" overlaps the town bar (${[rr.top, rr.bottom].map(Math.round)} vs bar ${[p.bar.top, p.bar.bottom].map(Math.round)})`);
    if (hit(rr, p.tabs) && k !== 'hint' && k !== 'steer') bad.push(`${k} overlaps the tab bar`);
  }
  for (let i = 0; i < p.msgs.length; i++) for (let j = i + 1; j < p.msgs.length; j++) if (hit(p.msgs[i][1], p.msgs[j][1])) bad.push(`${p.msgs[i][0]} overlaps ${p.msgs[j][0]}`);
  if (p.leave && p.leaveTop !== 'canvas') bad.push(`Leave is covered by ${p.leaveTop}`);
  if (p.bar && p.bar.bottom > p.tabs.top + 1) bad.push(`the bar reaches into the tab bar (${Math.round(p.bar.bottom)} > ${Math.round(p.tabs.top)})`);
  const line = `${name}: inside=${p.place} toastHeld=${p.toastHeld} hintHeld=${p.hintHeld} blockers=[${p.blockers.join(' ')}] bar=${p.bar ? [p.bar.top, p.bar.bottom].map(Math.round).join('-') : '-'} msgs=[${p.msgs.map(m => `${m[0]}@${Math.round(m[1].top)}-${Math.round(m[1].bottom)}`).join(', ')}]`;
  console.log((bad.length ? 'FAIL ' : 'ok   ') + line);
  for (const b of bad) { console.log('   - ' + b); failures.push(`${name}: ${b}`); }
}

async function boot(viewport, css) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.error('page error:', e.message); failures.push('page error: ' + e.message); });
  await page.goto(url + '?qa', { timeout: 300000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 120000 });
  await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; window.__idle.save(); });
  await page.reload({ timeout: 300000 });
  await page.waitForFunction(() => window.__idle, null, { timeout: 120000 });
  if (css) await page.addStyleTag({ content: css });
  await page.waitForTimeout(2600);
  await page.mouse.click(viewport.width / 2, viewport.height * 0.45);
  await page.waitForTimeout(1500);
  // Close the away window if one opened.
  await page.evaluate(() => [...document.querySelectorAll('#sheet button')].find(b => /Collect/.test(b.textContent))?.click());
  await page.waitForTimeout(300);
  return { page, ctx };
}

/** Walk into the nearest town (the real enterInterior: its arrival toast included). */
const enterTown = page => page.evaluate(() => {
  const I = window.__idle, w = I.world;
  const towns = I.placesOf(I.game.seed).filter(q => q.kind === 'town');
  const d = q => Math.hypot(q.p[0] - w.pos[0], q.p[1] - w.pos[1], q.p[2] - w.pos[2]);
  towns.sort((a, b) => d(a) - d(b));
  for (const q of towns) {
    w.namedPlace = '';
    w.lastTownVisit = -1e9;
    if (w.enterInterior({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p })) return q.name;
  }
  return null;
});
const fire = (page, n) => page.evaluate(n => window.__idle.showNotice(n), n);

try {
  const only = args.find(a => a.startsWith('--only='))?.slice(7);
  for (const [label, viewport, css] of SIZES) {
    if (only && label !== only) continue;
    const { page, ctx } = await boot(viewport, css);
    const town = await enterTown(page);
    if (!town) { failures.push(`${label}: could not enter a town`); await ctx.close(); continue; }
    // Arrival: the toast rises (or, with the fix, is folded into the bar), then the bar draws.
    await page.waitForTimeout(700);
    if (!checkOnly) await page.screenshot({ path: `${out}/${label}-1-arrive.png` });
    await check(page, `${label} arrive (${town})`);
    // Busy: a quest message, a loot claim, a level-up, an item card and the hint all at once.
    await fire(page, { title: 'Quest complete!', detail: 'Visit The Cloud Arch · ready to claim in Quests', tone: 'level' });
    await fire(page, { title: 'Hushwater Hollow claimed!', detail: '+1 XP · +82 gold · gear salvaged for 4 gold', tone: 'loot' });
    await page.evaluate(() => { const h = document.getElementById('hint'); h.textContent = 'Gear: dress your heroes for the road ahead'; h.hidden = false; });
    await page.evaluate(() => window.__idle.showCard({ kind: 'item', slot: 0, tier: 2, name: 'Mooncleaver', rarity: 'Rare', color: '#6ab4ff', line: 'Sword · +14 attack', blurb: 'It hums in the dark.', upgrade: true }));
    await page.waitForTimeout(600);
    if (!checkOnly) await page.screenshot({ path: `${out}/${label}-2-busy.png` });
    await check(page, `${label} busy`);
    await page.waitForTimeout(1500);
    if (!checkOnly) await page.screenshot({ path: `${out}/${label}-3-busy-next.png` });
    await check(page, `${label} busy next`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
if (!checkOnly) console.log('screenshots in', out);
if (failures.length) { console.log(`\n${failures.length} problem(s)`); process.exit(1); }
console.log('no overlaps');
