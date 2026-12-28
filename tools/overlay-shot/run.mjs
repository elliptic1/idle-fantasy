// Overlay audit (Todd 2026-12-12, "pop-up messages are always covering up something"): boots the
// real game at phone size, opens panels, fires toasts / item cards / banners / modal windows and
// checks that no message covers a panel, a button, the tab bar, the hint or another message.
// Saves a screenshot of every scene (default ~/if-screenshots/no-overlap) and exits 1 on any overlap.
//   PLAYWRIGHT=/path/to/node_modules/playwright node tools/overlay-shot/run.mjs [outdir] [--check]
//   (--check: no screenshots, quieter; used by tests/overlay-dom.test.ts)
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createRequire } from 'node:module';
const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const out = args.find(a => !a.startsWith('--')) ?? `${homedir()}/if-screenshots/no-overlap`;
if (!checkOnly) mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? 'playwright');
const server = await createServer({ root: new URL('../..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1', fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const failures = [];

/** In the page: every thing a message must not cover, and the toast / card / banner rects. */
const AUDIT = () => {
  const rect = e => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
  const vis = e => { const cs = getComputedStyle(e); const b = e.getBoundingClientRect(); return !e.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && b.width > 1 && b.height > 1; };
  const dock = document.querySelector('.notice-dock');
  const notice = document.getElementById('notice');
  const card = document.getElementById('loot-card');
  const messages = [];
  if (vis(notice) && dock.dataset.held !== '1') messages.push(['toast', dock]);
  if (vis(card)) messages.push(['item-card', card]);
  for (const b of document.querySelectorAll('.bst-banner')) if (vis(b)) messages.push(['monster-banner', b]);
  const msgSet = new Set(messages.map(m => m[1]));
  const inMessage = e => [...msgSet].some(m => m.contains(e));
  // What is really on top without the messages: hide them for the hit test.
  const saved = messages.map(([, e]) => [e, e.style.visibility]);
  for (const [e] of saved) e.style.visibility = 'hidden';
  const protectedSel = 'button, [role=button], a, input, select, .tabs, #hint, #sheet, .app-update, .camp-btn, .rally-btn, .encounter, .px-modal, .hero-view, .masthead, .journey, .steer';
  const protectedEls = [];
  for (const e of document.querySelectorAll(protectedSel)) {
    if (inMessage(e) || !vis(e)) continue;
    if (e.id === 'sheet' && document.body.classList.contains('map-full')) continue;
    if (e.querySelector('.hv-scene')) continue;   // the hero screen's own window and framed picture: the toast may sit on the picture
    const b = e.getBoundingClientRect();
    const pts = [[.5, .5], [.15, .5], [.85, .5], [.5, .15], [.5, .85]];
    const exposed = pts.some(([x, y]) => { const px = b.left + b.width * x, py = b.top + b.height * y; if (px < 0 || py < 0 || px > innerWidth || py > innerHeight) return false; const t = document.elementFromPoint(px, py); return !!t && (e.contains(t) || t.contains(e)); });
    // A reply to a tall panel's own button may sit on the dimmed top bar for its few seconds (Todd 2026-12-27: the panel never shrinks).
    if (document.getElementById('sheet').open && e.closest('.masthead')) continue;
    if (exposed) protectedEls.push([e.id ? '#' + e.id : e.className ? '.' + String(e.className).split(' ')[0] : e.tagName.toLowerCase(), e.textContent.trim().slice(0, 18), rect(e)]);
  }
  for (const [e, v] of saved) e.style.visibility = v;
  const safe = (() => { const p = document.createElement('div'); p.style.cssText = 'position:absolute;visibility:hidden;padding:var(--sa-top,0px) 0 var(--sa-bottom,0px) 0'; document.getElementById('game').append(p); const c = getComputedStyle(p); const r = { top: parseFloat(c.paddingTop), bottom: parseFloat(c.paddingBottom) }; p.remove(); return r; })();
  return { messages: messages.map(([k, e]) => [k, rect(e)]), protectedEls, safe, vw: innerWidth, vh: innerHeight, game: rect(document.getElementById('game')),
    modals: document.querySelectorAll('.px-modal-back').length };
};
const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

async function audit(page, name) {
  const a = await page.evaluate(AUDIT);
  const bad = [];
  for (const [kind, r] of a.messages) {
    for (const [pname, ptext, pr] of a.protectedEls) {
      // A message's own panel row is not a conflict when it is a wide container the message sits inside of? No: never.
      if (hit(r, pr)) bad.push(`${kind} covers ${pname} "${ptext}" (${Math.round(pr.left)},${Math.round(pr.top)},${Math.round(pr.right)},${Math.round(pr.bottom)}) with ${kind} (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`);
    }
    if (r.bottom > a.game.bottom - a.safe.bottom + 1 && kind !== 'x') bad.push(`${kind} reaches into the bottom inset (${Math.round(r.bottom)} > ${Math.round(a.game.bottom - a.safe.bottom)})`);
    if (r.top < a.game.top + a.safe.top - 1) bad.push(`${kind} reaches into the top inset`);
    if (r.left < -1 || r.right > a.vw + 1) bad.push(`${kind} sticks out sideways`);
  }
  for (let i = 0; i < a.messages.length; i++) for (let j = i + 1; j < a.messages.length; j++) if (hit(a.messages[i][1], a.messages[j][1])) bad.push(`${a.messages[i][0]} overlaps ${a.messages[j][0]}`);
  if (a.modals > 1) bad.push(`${a.modals} modal windows stacked`);
  return { bad, a };
}

async function boot(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 412, height: 915 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.error('page error:', e.message); failures.push('page error: ' + e.message); });
  await page.goto(url + '?qa');
  await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
  await page.evaluate(() => { const g = window.__idle.game; g.introSeen = true; g.hometown = true; window.__idle.save(); });
  await page.reload();
  await page.waitForFunction(() => window.__idle, null, { timeout: 60000 });
  if (opts.css) await page.addStyleTag({ content: opts.css });
  await page.waitForTimeout(2600);
  await page.mouse.click(200, 400);
  await page.waitForTimeout(1200);
  return { page, ctx };
}

const toast = (title, detail, tone) => ({ title, detail, tone });
const claim = toast('Hushwater Hollow claimed!', '+1 XP · +82 gold · gear salvaged for 4 gold', 'loot');
const levelUp = { title: 'Level up!', detail: ['Mira Lv 7', 'New ability: Shield Bash (Mira)', 'New spell: Spark (Mira)'].join(String.fromCharCode(10)), tone: 'level', world: true };   // news from the world: waits behind any panel
const fire = (page, n) => page.evaluate(n => window.__idle.showNotice(n), n);
const tab = (page, id) => page.click('#' + id);
const settle = (page, ms = 520) => page.waitForTimeout(ms);

const WANT = {
  '09-world-item-card-and-toast': { want: ['toast', 'item-card'] },
  '12-modal-queue-and-toast': { want: [], forbid: ['toast'] },
  '10-item-card-held-behind-panel': { want: [], forbid: ['item-card'] },
  '11-update-pill-card-toast': { want: ['toast', 'item-card'] },
  '05-heroes-levelup-toast': { want: [], forbid: ['toast'] },
  '21-small-phone-heroes-levelup': { want: [], forbid: ['toast'] },
  '14-hero-view-levelup': { want: [], forbid: ['toast'] },
  '23-away-window-quest-complete': { want: [], forbid: ['toast'] },
  '24-away-window-cold-start-quest-complete': { want: [], forbid: ['toast'] },
  '25-hero-view-quest-complete': { want: [], forbid: ['toast'] },
  '26-generic-dialog-window-quest-complete': { want: [], forbid: ['toast'] },
  '27-pixelmodal-gear-detail-quest-complete': { want: [], forbid: ['toast'] },
  '16-world-monster-banner-card-toast': { want: ['toast', 'item-card', 'monster-banner'] },
  '22-small-phone-world-card-toast': { want: ['toast', 'item-card'] },
};
const monster = page => page.evaluate(() => { const s = window.__idle.species[0]; window.__idle.world.events.emit('monster_seen', { id: s.id, name: s.name, home: s.home, rank: s.rank, first: true }); });
const QUEST = { title: 'Quest complete!', detail: 'Visit The Cloud Arch \u00b7 ready to claim in Quests', tone: 'level' };
const SCENES = [
  ['01-world-toast', async page => { await fire(page, claim); }],
  ['02-world-hint-and-toast', async page => {
    await page.evaluate(() => { const h = document.getElementById('hint'); h.textContent = 'Gear: dress your heroes for the road ahead'; h.hidden = false; });
    await fire(page, claim);
  }],
  ['03-quests-claim-toast', async page => { await tab(page, 'quests-tab'); await settle(page, 400); await fire(page, claim); }],
  ['04-quests-three-toasts', async page => {
    await tab(page, 'quests-tab'); await settle(page, 400);
    await fire(page, claim); await fire(page, toast('Title earned: Hollow Warden', 'Wear it from the Quests tab.', 'level')); await fire(page, toast('Quest accepted', 'The Lost Picnic'));
    await settle(page, 400);
    return async (p, shot) => { await shot('04b-quests-second-toast', 1500); await shot('04c-quests-third-toast', 1400); };
  }],
  ['05-heroes-levelup-toast', async page => { await tab(page, 'heroes'); await settle(page, 400); await fire(page, levelUp); return async (p, shot) => { await p.click('#close-sheet'); await shot('05b-panel-closed-levelup-toast-shows', 700, ['toast']); }; }],
  ['06-gear-claim-toast', async page => { await tab(page, 'heroes'); await settle(page, 400); await fire(page, claim); }],
  ['07-settings-toast', async page => { await page.click('#settings'); await settle(page, 400); await fire(page, claim); }],
  ['08-shop-toast', async page => { await page.click('#shop'); await settle(page, 400); await fire(page, claim); }],
  ['09-world-item-card-and-toast', async page => {
    await page.evaluate(() => window.__idle.showCard({ kind: 'item', slot: 0, tier: 2, name: 'Mooncleaver', rarity: 'Rare', color: '#6ab4ff', line: 'Sword · +14 attack', blurb: 'It hums in the dark.', upgrade: true }));
    await fire(page, claim);
  }],
  ['10-item-card-held-behind-panel', async page => {
    await tab(page, 'quests-tab'); await settle(page, 300);
    await page.evaluate(() => window.__idle.showCard({ kind: 'item', slot: 0, tier: 2, name: 'Mooncleaver', rarity: 'Rare', color: '#6ab4ff', line: 'Sword · +14 attack', blurb: 'It hums in the dark.', upgrade: true }));
    await settle(page, 400);
    return async (p, shot) => { await p.click('#close-sheet'); await shot('10b-item-card-after-panel-closed', 600, ['item-card']); };
  }],
  ['11-update-pill-card-toast', async page => {
    await page.evaluate(() => { let p = document.getElementById('app-update'); if (!p) { p = document.createElement('button'); p.id = 'app-update'; p.className = 'app-update px-btn px-btn--gold'; p.innerHTML = '<span class="app-update-label">Update</span>'; document.querySelector('.hud').append(p); } p.hidden = false; });
    await page.evaluate(() => window.__idle.showCard({ kind: 'item', slot: 1, tier: 1, name: 'Oak Shield', rarity: 'Common', color: '#e8e0d0', line: 'Shield · +6 defense', blurb: 'Sturdy.', upgrade: false }));
    await fire(page, claim);
  }],
  ['12-modal-queue-and-toast', async page => {
    await tab(page, 'heroes'); await settle(page, 300);
    await page.evaluate(() => { const m = window.__idle.PixelModal; const a = m('First window', {}); a.body.textContent = 'The first window.'; const b = m('Second window', {}); b.body.textContent = 'Queued: opens when the first closes.'; window.__modals = [a, b]; });
    await fire(page, claim); await settle(page, 400);
    return async (p, shot) => { await p.evaluate(() => window.__modals[0].close()); await shot('12b-second-modal-opens-after-first-closed', 700, [], ['toast']); await p.evaluate(() => window.__modals[1].close()); await shot('12c-toast-returns-after-modals-closed', 500, ['toast']); };
  }],
  ['13-map-full-toast', async page => {
    await tab(page, 'map'); await settle(page, 700);
    await page.click('.map-full-btn'); await settle(page, 1200); await fire(page, claim);
  }],
  ['14-hero-view-levelup', async page => {
    await tab(page, 'heroes'); await settle(page, 500);
    await page.click('.hero-card');
    await settle(page, 700); await fire(page, levelUp);
    // The level-up toast waits behind the hero screen and the Heroes panel, and shows once both are closed.
    return async (p, shot) => { await p.keyboard.press('Escape'); await shot('14b-hero-view-closed-panel-still-open', 800, [], ['toast']); await p.click('#close-sheet'); await shot('14c-panel-closed-levelup-toast-shows', 700, ['toast']); };
  }],
  ['23-away-window-quest-complete', async page => {
    await page.evaluate(() => { const g = window.__idle.game; g.pending = { seconds: 120, effective: 120, xp: 0, gold: 0, kills: 36, loot: [], level: 13, capped: false, chests: 0 }; window.__idle.showAway(); });
    await settle(page, 500);
    await fire(page, QUEST);
    return async (p, shot) => {
      await p.evaluate(() => [...document.querySelectorAll('#sheet button')].find(b => /Collect/.test(b.textContent))?.click());
      await shot('23b-away-collected-quest-complete-toast-shows', 800, ['toast']);
    };
  }],
  ['24-away-window-cold-start-quest-complete', async page => {
    // The real return-to-game flow: the summary opens by itself after the title tap; the toast arrives while it is up.
    await page.evaluate(() => { const g = window.__idle.game; g.pending = { seconds: 120, effective: 120, xp: 0, gold: 0, kills: 36, loot: [], level: 13, capped: false, chests: 0 }; window.__idle.save(); });
    await page.reload(); await page.waitForFunction(() => window.__idle); await page.waitForTimeout(2600); await page.mouse.click(200, 400); await page.waitForTimeout(1500);
    if (!(await page.evaluate(() => document.getElementById('sheet').open && document.getElementById('sheet').dataset.panel === 'away'))) throw new Error('away window did not open on cold start');
    await fire(page, QUEST);
    await settle(page, 300);
  }],
  ['25-hero-view-quest-complete', async page => {
    await tab(page, 'heroes'); await settle(page, 500);
    await page.click('.hero-card'); await settle(page, 700);
    await fire(page, QUEST);
  }],
  ['26-generic-dialog-window-quest-complete', async page => {
    // A window that is neither the sheet nor a PixelModal: a plain role=dialog panel over the game.
    await page.evaluate(() => { const d = document.createElement('div'); d.id = 'qa-window'; d.setAttribute('role', 'dialog'); d.style.cssText = 'position:absolute;left:16px;right:16px;bottom:90px;height:300px;z-index:9;background:#223;border:3px solid #88a'; d.innerHTML = '<button style="position:absolute;left:20px;right:20px;bottom:12px;height:48px">OK</button>'; document.getElementById('game').append(d); });
    await settle(page, 300);
    await fire(page, QUEST);
    return async (p, shot) => { await p.evaluate(() => document.getElementById('qa-window').remove()); await shot('26b-generic-window-closed-toast-shows', 700, ['toast']); };
  }],
  ['27-pixelmodal-gear-detail-quest-complete', async page => {
    await tab(page, 'heroes'); await settle(page, 500);
    await page.evaluate(() => { const m = window.__idle.PixelModal('Iron Sword', {}); m.body.textContent = 'Gear detail'; });
    await settle(page, 300);
    await fire(page, QUEST);
  }],
  ['15-monster-banner-quests', async page => {
    await tab(page, 'quests-tab'); await settle(page, 300);
    await monster(page);
    await settle(page, 500); await fire(page, claim);
  }],
  ['16-world-monster-banner-card-toast', async page => {
    await monster(page);
    await page.evaluate(() => window.__idle.showCard({ kind: 'item', slot: 0, tier: 2, name: 'Mooncleaver', rarity: 'Rare', color: '#6ab4ff', line: 'Sword · +14 attack', blurb: 'It hums in the dark.', upgrade: true }));
    await fire(page, claim);
  }],
];

const EXTRA = [
  // Android gesture bar and a camera cut-out: the safe-area insets are 48 / 34 px.
  ['20-insets-quests-toast', { css: '#game { --sa-top: 48px; --sa-bottom: 34px; }' }, async page => { await tab(page, 'quests-tab'); await settle(page, 400); await fire(page, claim); }],
  ['21-small-phone-heroes-levelup', { viewport: { width: 360, height: 640 } }, async page => { await tab(page, 'heroes'); await settle(page, 400); await fire(page, levelUp); }],
  ['22-small-phone-world-card-toast', { viewport: { width: 360, height: 640 } }, async page => {
    await page.evaluate(() => window.__idle.showCard({ kind: 'item', slot: 0, tier: 2, name: 'Mooncleaver', rarity: 'Rare', color: '#6ab4ff', line: 'Sword · +14 attack', blurb: 'It hums in the dark.', upgrade: true }));
    await fire(page, claim);
  }],
];

async function runScene(name, opts, fn) {
  opts = { ...opts, ...(WANT[name] ?? {}) };
  const { page, ctx } = await boot(opts);
  try {
    const shot = async (n, wait = 500, want = ['toast'], forbid = []) => {
      await page.waitForTimeout(wait);
      const { bad, a } = await audit(page, n);
      const kinds = a.messages.map(m => m[0]);
      for (const k of want) if (!kinds.includes(k)) bad.push(`expected a visible ${k}, saw [${kinds}]`);
      for (const k of forbid) if (kinds.includes(k)) bad.push(`${k} should be waiting, but is on screen`);
      if (!checkOnly) await page.screenshot({ path: `${out}/${n}.png` });
      if (bad.length) { failures.push(`${n}: ${bad.join('; ')}`); console.log('FAIL', n, bad.join(' | ')); } else console.log('ok  ', n);
    };
    const after = await fn(page);
    await shot(name, 450, opts.want ?? ['toast'], opts.forbid ?? []);
    if (typeof after === 'function') await after(page, shot);
  } catch (e) { failures.push(`${name}: ${e.message.split('\n')[0]}`); console.log('ERROR', name, e.message.split(String.fromCharCode(10))[0]); }
  finally { await ctx.close(); }
}

// Negative control: with the host switched off the old layout must be caught by the audit.
async function negativeControl() {
  const { page, ctx } = await boot({});
  try {
    await page.click('#quests-tab'); await page.waitForTimeout(400);
    await page.evaluate(() => { window.__idle.overlay.destroy(); window.__idle.showNotice({ title: 'Hushwater Hollow claimed!', detail: '+1 XP', tone: 'loot' }); });
    await page.waitForTimeout(700);
    const { bad } = await audit(page, 'negative');
    if (!bad.length) { failures.push('negative control: the audit did not notice a toast over the Quests panel with the overlay host off'); console.log('FAIL negative control'); } else console.log('ok   negative control (host off: ' + bad.length + ' overlaps seen)');
  } finally { await ctx.close(); }
}

// A message must never move or resize an open panel (Todd 2026-12-27). News from the world waits behind it;
// a reply to its own button shows above it. Its top edge is sampled every frame from before the messages.
async function panelsHoldStill() {
  for (const [id, name] of [['heroes', 'heroes'], ['quests-tab', 'quests']]) {
    const { page, ctx } = await boot({});
    try {
      await tab(page, id); await settle(page, 500);
      const tops = await page.evaluate(() => new Promise(res => { const s = document.getElementById('sheet'); const out = []; const t0 = performance.now(); window.__idle.showNotice({ title: 'Discovered The Giant\'s Chair', detail: 'Landmark', tone: 'region', world: true }); setTimeout(() => { out.push(document.getElementById('notice').hidden ? out[0] : -1); window.__idle.showNotice({ title: 'Upgraded!', detail: 'Drakecall of the Quiet Wood is now Lv 42', tone: 'loot' }); }, 700); const f = () => { out.push(Math.round(s.getBoundingClientRect().top)); if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(out); }; f(); }));
      const moves = tops.filter((v, i) => i && v !== tops[i - 1]).length;
      if (!checkOnly) await page.screenshot({ path: `${out}/30-${name}-panel-reply.png` });
      if (moves) { failures.push(`30-${name}-panel-steady-under-toast: panel top moved ${moves} times in 2 s (${[...new Set(tops)].join(', ')})`); console.log('FAIL', `30-${name}-panel-steady-under-toast`); }
      else console.log('ok  ', `30-${name}-panel-steady-under-toast`);
    } finally { await ctx.close(); }
  }
}

try {
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
  if (!only || only.test('negative-control')) await negativeControl();
  if (!only || only.test('30-panel-steady')) await panelsHoldStill();
for (const [name, fn] of SCENES) if (!only || only.test(name)) await runScene(name, {}, fn);
  for (const [name, opts, fn] of EXTRA) if (!only || only.test(name)) await runScene(name, opts, fn);
} finally { await browser.close(); await server.close(); }
if (failures.length) { console.log(`\n${failures.length} problem(s):`); for (const f of failures) console.log(' -', f); process.exit(1); }
console.log('no overlaps');

