import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { avatar, camp, item } from './art';
import { REGIONS, SPELLS } from './content';
import {
  attack, bestUpgrade, canLevel, canUpgrade, collect, duration, format, gearCap, gearLevel, gearType, heroNames,
  interval, jobs, KILLS_FOR_BOSS, levelAll, levelCap, levelCost, levelUp, MAX_EFFECTIVE_HOURS, nextSpell, rates,
  readSave, SAVE_KEY, settleAbsence, slots, spells, travel, upgrade, upgradeBest, upgradeCost, type Row,
} from './economy';
import { generate } from './sprite-forge.js';
import { initAudio, musicLabAllowed, openMusicLab, resumeAudio, setMuted, setMusic, setMusicContext, setMusicEnabled, sfx, suspendAudio, type Track } from './audio';
import { playPrologue, showTitle } from './intro';
import { World, type Notice } from './world';
import { Shop } from './iap/billing';
import { combatPace, cycleCombatPace, setWorldVisible } from './party';
import { PRODUCTS } from './iap/catalog';
import { gamesServices, playGamesRow } from './games'; // [play-games]
import { analytics, ANALYTICS_ENABLED } from './analytics'; // [analytics] no backend unless VITE_ANALYTICS=1
/** [play-games] Off unless the build sets VITE_PLAY_GAMES=1 (and games_ids.xml has the real Console project id). */
const PLAY_GAMES_ENABLED = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PLAY_GAMES === '1';
import './style.css';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const root = byId('game');
const canvas = byId<HTMLCanvasElement>('world');
const sheet = byId<HTMLDialogElement>('sheet');
const content = byId('sheet-content');
const close = byId<HTMLButtonElement>('close-sheet');
const notice = byId('notice');
const encounter = byId('encounter');
const scrim = byId('scrim');
const footer = document.querySelector<HTMLElement>('.controls')!;
const hint = byId('hint');
const game = readSave(readStored(), Date.now());
const native = Capacitor.isNativePlatform();
const keys = new Set<string>();
let panel = '';
let active = !document.hidden;
let androidActive = true;
let playing = false;           // false while title/prologue overlays are up
let noticeTime = 0;
let hudTime = 0;
let lastSave = 0;
let dragging: { id: number; x: number } | undefined;
let steer = 0;
let storageError = false;
let track: Track = 'title';
let hintTimer = 0;
const HINTS_KEY = 'idle-fantasy.hints';
// Tabs and the page each one selects. The world view is selected whenever no sheet is open.
const TABS: Record<string, string> = { world: 'world-tab', heroes: 'heroes', gear: 'gear', map: 'map', shop: 'shop', settings: 'settings' };
const SUBTITLES: Record<string, string> = {
  heroes: 'Spend XP to level up your party',
  gear: 'Spend gold to upgrade each item',
  map: 'Send the party to any unlocked region',
  shop: 'Optional boosts',
  settings: '',
  away: '',
};
const queue: Notice[] = [];

function readStored() {
  try { return localStorage.getItem(SAVE_KEY); } catch { return null; }
}

function save() {
  game.stamp = Math.max(game.stamp, Date.now());
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(game));
    lastSave = performance.now();
    return true;
  } catch {
    if (!storageError) {
      storageError = true;
      showNotice({ title: 'Progress could not be saved', detail: 'Allow site storage to keep this journey.' });
    }
    return false;
  }
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function button(label: string, className: string, onClick: () => void) {
  const b = node('button', className, label);
  b.addEventListener('click', onClick);
  return b;
}

function music(t: Track) {
  track = t;
  setMusic(t);
}

function gearName(i: number, row: Row = game.gear[i]) {
  return generate(`${game.seed}:${i}`, gearType(game, i), gearLevel(row), row.tier).name;
}

function gearPicture(i: number, row?: Row) {
  const c = node('canvas', 'gear');
  c.width = c.height = 24;
  c.getContext('2d')!.drawImage(item(game, i, row), 0, 0);
  return c;
}

function portrait(job: number) {
  const c = node('canvas', 'portrait');
  c.width = c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(16, 29);
  avatar(ctx, job, 0);
  return c;
}

function showNotice(n: Notice) {
  if (!notice.hidden && performance.now() < noticeTime - 1200) { queue.push(n); return; }
  const copy = node('div');
  copy.append(node('strong', '', n.title));
  if (n.gear !== undefined) copy.append(node('small', '', `${heroNames[Math.floor(n.gear / 3)]} · ${gearName(n.gear)}`));
  copy.append(node('small', '', n.detail));
  notice.replaceChildren(...(n.gear === undefined ? [] : [gearPicture(n.gear)]), copy);
  notice.className = `notice ${n.tone ?? ''}`;
  notice.hidden = false;
  noticeTime = performance.now() + (n.gear !== undefined || n.tone ? 4200 : 2400);
}

const world = new World(canvas, game, {
  toast: showNotice,
  anchor: kind => {
    // Where a chest prize flies: the Gear tab or the gold counter, in canvas pixels.
    const el = byId(kind === 'gear' ? 'gear' : 'gold');
    const c = canvas.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (!c.width || !r.width) return null;
    return { x: (r.left + r.width / 2 - c.left) / c.width * canvas.width, y: (r.top + r.height / 2 - c.top) / c.height * canvas.height };
  },
  collected: kind => {
    const el = byId(kind === 'gear' ? 'gear' : 'gold').closest('.stat, .tab') ?? byId(kind);
    el.classList.remove('got');
    void (el as HTMLElement).offsetWidth;  // restart the pulse
    el.classList.add('got');
    setTimeout(() => el.classList.remove('got'), 700);
  },
  sound: sfx,
  music,
  save,
  region: () => { refreshHud(); if (panel === 'map') showMap(); },
});

const shop = new Shop(game, {
  granted: (p, r) => {
    sfx('loot');
    const extra = r.loot.find(l => l.equipped);
    showNotice({ title: `${p.name} received!`, detail: `+${format(r.xp)} XP · +${format(r.gold)} gold added to your pools`, gear: extra?.slot, tone: 'loot' });
    refreshHud();
    if (panel === 'shop') showShop();
  },
  pending: p => { if (panel === 'shop') showShop(); void p; },
  canceled: () => { if (panel === 'shop') showShop(); },
  error: message => showNotice({ title: 'Store', detail: message }),
  changed: () => { if (panel === 'shop') showShop(); },
  save,
});

// ---- HUD --------------------------------------------------------------------
function refreshHud() {
  analytics.observe(game);
  byId('xp').textContent = format(game.xp);
  byId('gold').textContent = format(game.gold);
  byId('xp-rate').textContent = `+${format(rates(game).xp * 60)} XP/min`;
  byId('biome').textContent = REGIONS[game.region].name;
  const k = game.kills[game.region];
  const last = game.unlocked >= REGIONS.length - 1 && game.region === game.unlocked;
  byId('gate').textContent = game.region < game.unlocked ? 'Cleared' : last ? 'The far edge' : k >= KILLS_FOR_BOSS ? 'Guardian awaits' : `${k} / ${KILLS_FOR_BOSS} battles`;
  byId<HTMLProgressElement>('journey').value = game.region < game.unlocked || last ? 1 : k / KILLS_FOR_BOSS;
  const s = world.status;
  encounter.hidden = !s.label || !playing;
  encounter.textContent = s.boss && s.battle ? `${s.label} · ${s.timer === 1 ? 'last round' : `${s.timer} rounds left`}` : s.label;
  encounter.classList.toggle('battle', s.battle);
  encounter.classList.toggle('boss', s.boss);
  const levelReady = game.heroes.some((_, i) => canLevel(game, i));
  const gearReady = game.gear.some((_, i) => canUpgrade(game, i));
  byId('heroes-ready').hidden = !levelReady;
  byId('gear-ready').hidden = !gearReady;
  byId('heroes').setAttribute('aria-label', levelReady ? 'Heroes, level up available' : 'Heroes');
  byId('gear').setAttribute('aria-label', gearReady ? 'Gear, upgrade available' : 'Gear');
  if (levelReady) maybeHint('xp', 'heroes', 'You have XP to spend! Tap Heroes to level up.');
  else if (gearReady) maybeHint('gold', 'gear', 'Enough gold for an upgrade! Tap Gear.');
  if (hintTimer && performance.now() > hintTimer) hideHint();
  if (panel === 'heroes') updateHeroes();
  if (panel === 'gear') updateGear();
  if (panel === 'shop') setPool('pool-shop', game.gold);
}

function selectTab(name: string) {
  for (const [tab, id] of Object.entries(TABS)) {
    const el = byId(id);
    const on = tab === name;
    el.classList.toggle('selected', on);
    if (on) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
  root.dataset.panel = name;
}

/** Keep the sheet between the masthead and the tab bar so the tabs stay visible and tappable. */
function measureChrome() {
  const box = root.getBoundingClientRect();
  const nav = document.querySelector('.tabs')!.getBoundingClientRect();
  const mast = document.querySelector('.masthead')!.getBoundingClientRect();
  root.style.setProperty('--nav-h', `${Math.round(box.bottom - nav.top + 8)}px`);
  root.style.setProperty('--top-h', `${Math.round(mast.bottom - box.top + 8)}px`);
}

function showSheet(name: string, title: string) {
  // Re-rendering the open panel (pick a job, upgrade, buy...) keeps the scroll position; only
  // opening a different panel starts at the top. Callers fill `content` synchronously after
  // this returns, so the restore runs once the new rows are in.
  const keep = sheet.open && panel === name ? content.scrollTop : 0;
  panel = name;
  analytics.screen(name);
  byId('sheet-title').textContent = title;
  byId('sheet-sub').textContent = SUBTITLES[name] ?? '';
  close.hidden = name === 'away';
  content.replaceChildren();
  content.scrollTop = 0;
  if (keep) queueMicrotask(() => { content.scrollTop = keep; });
  sheet.dataset.panel = name;
  selectTab(name);
  hideHint();
  measureChrome();
  footer.inert = name === 'away';
  scrim.hidden = false;
  if (!sheet.open) sheet.show();
}

function closeSheet() {
  if (sheet.open && panel !== 'away') sheet.close();
}

// ---- one-time hints pointing at a tab ----------------------------------------------------
function hintsSeen(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(HINTS_KEY) ?? '{}') ?? {}; } catch { return {}; }
}

function hideHint() {
  hint.hidden = true;
  hintTimer = 0;
}

function maybeHint(key: string, tabId: string, text: string) {
  if (!playing || sheet.open || !hint.hidden) return;
  const seen = hintsSeen();
  if (seen[key]) return;
  seen[key] = true;
  try { localStorage.setItem(HINTS_KEY, JSON.stringify(seen)); } catch { /* hint may repeat next session */ }
  const tab = byId(tabId).getBoundingClientRect();
  const foot = footer.getBoundingClientRect();
  hint.textContent = text;
  hint.style.setProperty('--arrow-x', `${Math.round(tab.left + tab.width / 2 - foot.left)}px`);
  hint.hidden = false;
  hintTimer = performance.now() + 7000;
}

/**
 * Pinned pool header (sticky at the top of the sheet while its list scrolls): icon + abbreviated
 * number + label, styled like the slim HUD. Returns the bar; the number lives in #<id>.
 */
function poolBar(id: string, kind: 'xp' | 'gold', label: string) {
  const top = node('div', 'pool-bar');
  const pool = node('div', `pool ${kind === 'xp' ? 'xp-pool' : ''}`);
  const num = node('strong', '', format(kind === 'xp' ? game.xp : game.gold));
  num.id = id;
  pool.append(node('span', kind === 'xp' ? 'xp-gem' : 'coin'), num, node('small', '', label));
  pool.setAttribute('aria-live', 'polite');
  top.append(pool);
  return top;
}

function setPool(id: string, value: number) {
  const el = document.getElementById(id);
  if (!el) return;
  const text = format(value);
  if (el.textContent !== text) el.textContent = text;
}

// ---- Heroes (spend XP) ----------------------------------------------------------
function heroRow(i: number) {
  const h = game.heroes[i];
  const row = node('div', 'party-row');
  row.id = `hero-${i}`;
  const info = node('div', 'row-info');
  const known = spells(h);
  const next = nextSpell(h);
  info.append(
    node('strong', '', `${heroNames[i]} · ${jobs[h.job].name} · Lv ${h.level}`),
    node('small', '', `ATK ${format(attack(game, i))} · SPD ${(1 / interval(game, i)).toFixed(2)}/s`),
    node('small', 'spells', known.length ? `Spells: ${known.map(s => s.name).join(', ')}` : 'No spells yet'),
  );
  if (next) info.append(node('small', 'next', `Learns ${next.name} at Lv ${next.level}`));
  const capped = h.level >= levelCap(game);
  const b = button(capped ? 'Max' : `${format(levelCost(h.level))} XP`, 'buy xp-buy', () => {
    const before = game.heroes.map(x => x.level), xp0 = game.xp;
    if (!levelUp(game, i)) return;
    analytics.levelUps(before, game, xp0 - game.xp, 'single', j => jobs[j].name);
    const learned = SPELLS[h.job].find(s => s.level === h.level);
    sfx('levelup');
    if (learned) showNotice({ title: `${heroNames[i]} learned ${learned.name}!`, detail: 'Cast automatically in battle.', tone: 'level' });
    save();
    const fresh = heroRow(i);
    fresh.classList.add('just-forged');
    row.replaceWith(fresh);
    refreshHud();
  });
  b.id = `level-${i}`;
  b.setAttribute('aria-label', capped ? `${heroNames[i]} is at the level cap` : `Level up ${heroNames[i]} for ${levelCost(h.level)} XP`);
  row.append(portrait(h.job), info, b);
  return row;
}

function updateHeroes() {
  if (!document.getElementById('pool-xp')) return;
  setPool('pool-xp', game.xp);
  game.heroes.forEach((_, i) => {
    const b = document.getElementById(`level-${i}`) as HTMLButtonElement | null;
    if (b) b.disabled = !canLevel(game, i);
  });
  byId<HTMLButtonElement>('level-all').disabled = !game.heroes.some((_, i) => canLevel(game, i));
}

function showHeroes() {
  showSheet('heroes', 'Heroes');
  const top = poolBar('pool-xp', 'xp', 'XP to spend');
  const all = button('Level all', 'gold-button small', () => {
    const before = game.heroes.map(h => h.level), xp0 = game.xp;
    const n = levelAll(game);
    if (!n) return;
    analytics.levelUps(before, game, xp0 - game.xp, 'all', j => jobs[j].name);
    sfx('levelup');
    const learned = game.heroes.flatMap((h, i) => SPELLS[h.job].filter(s => s.level > before[i] && s.level <= h.level).map(s => `${heroNames[i]}: ${s.name}`));
    showNotice({ title: `${n} level${n > 1 ? 's' : ''} gained!`, detail: learned.length ? `New: ${learned.join(', ')}` : 'Your party grows stronger.', tone: 'level' });
    save();
    showHeroes();
  });
  all.id = 'level-all';
  top.append(all);
  content.append(top, node('p', 'panel-meta', `Experience levels your heroes and teaches spells. Level cap ${levelCap(game)} rises as you relight Waystones.`));
  game.heroes.forEach((_, i) => content.append(heroRow(i)));
  content.append(node('h2', 'hero-label', 'Jobs'));
  game.heroes.forEach((h, i) => {
    const r = node('div', 'job-row');
    const select = node('select');
    select.setAttribute('aria-label', `${heroNames[i]}’s job`);
    jobs.forEach((job, j) => {
      const o = node('option', '', job.name);
      o.value = String(j);
      select.append(o);
    });
    select.value = String(h.job);
    select.addEventListener('change', () => {
      h.job = Number(select.value);
      analytics.jobChange(i, jobs[h.job].name);
      sfx('select');
      save();
      showHeroes();
    });
    r.append(node('span', '', `${heroNames[i]} · ${jobs[h.job].perk}`), select);
    content.append(r);
  });
  updateHeroes();
  close.focus();
}

// ---- Gear (spend gold) -------------------------------------------------------------
function gearRow(i: number) {
  const row = game.gear[i];
  const holder = node('div', 'forge-row');
  holder.id = `row-${i}`;
  const info = node('div', 'row-info');
  const effect = i % 3 === 0 ? 'attack' : i % 3 === 1 ? 'speed' : 'XP & gold';
  info.append(node('strong', '', gearName(i)), node('small', '', `${slots[i % 3]} · Lv ${row.level} · Tier ${row.tier} · +${effect}`));
  const capped = row.level >= gearCap(game);
  const b = button(capped ? 'Max' : `${format(upgradeCost(i, row))} G`, 'buy', () => {
    const look = gearLevel(row), from = { ...row }, cost = upgradeCost(i, row);
    if (!upgrade(game, i)) return;
    analytics.gearUpgrade({ slot: i, item: slots[i % 3].toLowerCase(), level_from: from.level, level_to: row.level, tier_from: from.tier, tier_to: row.tier, cost, method: 'single' });
    sfx('upgrade');
    if (Math.floor(gearLevel(row) / 5) !== Math.floor(look / 5)) showNotice({ title: 'Reforged!', detail: 'A new look for a stronger item.', gear: i, tone: 'loot' });
    save();
    const fresh = gearRow(i);
    fresh.classList.add('just-forged');
    holder.replaceWith(fresh);
    refreshHud();
  });
  b.id = `buy-${i}`;
  b.setAttribute('aria-label', `Upgrade ${heroNames[Math.floor(i / 3)]}’s ${slots[i % 3].toLowerCase()}`);
  holder.append(gearPicture(i), info, b);
  return holder;
}

function updateGear() {
  if (!document.getElementById('pool-gold')) return;
  setPool('pool-gold', game.gold);
  const best = bestUpgrade(game);
  game.gear.forEach((_, i) => {
    const b = document.getElementById(`buy-${i}`) as HTMLButtonElement | null;
    if (b) b.disabled = !canUpgrade(game, i);
    document.getElementById(`row-${i}`)?.classList.toggle('best', i === best);
  });
  byId<HTMLButtonElement>('upgrade-best').disabled = best < 0;
}

function showGear() {
  showSheet('gear', 'Gear');
  const top = poolBar('pool-gold', 'gold', 'gold to spend');
  const best = button('Upgrade best', 'gold-button small', () => {
    const gold0 = game.gold;
    const n = upgradeBest(game);
    if (!n) return;
    analytics.gearUpgrade({ slot: 'multiple', cost: gold0 - game.gold, upgrades: n, method: 'best' });
    sfx('upgrade');
    showNotice({ title: `${n} upgrade${n > 1 ? 's' : ''} forged`, detail: 'Gold spent on the best-value gear.' });
    save();
    showGear();
  });
  best.id = 'upgrade-best';
  top.append(best);
  // No look gallery or 'new shape every N levels' explainer: new looks are a surprise when reached.
  content.append(top);
  game.heroes.forEach((h, idx) => {
    const label = node('h2', 'hero-label', heroNames[idx]);
    label.append(node('span', '', jobs[h.job].name));
    content.append(label);
    for (let s = 0; s < 3; s++) content.append(gearRow(idx * 3 + s));
  });
  content.append(node('p', 'panel-meta', `Found loot is equipped automatically when it is a higher tier. Upgrade cap Lv ${gearCap(game)}.`));
  updateGear();
  close.focus();
}

// ---- Map ---------------------------------------------------------------------------
const MAP_COLORS = ['#7cc66a', '#3f8a5a', '#e0b063', '#5a7f86', '#e6f2f6', '#b25a3a', '#5fd0c4', '#9a7ad0', '#e070c8', '#6a5a9a'];
function showMap() {
  showSheet('map', 'World Map');
  const planet = node('canvas', 'planet');
  planet.width = planet.height = 160;
  const ctx = planet.getContext('2d')!;
  const cx = 80, cy = 80, r = 64;
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y));
    ctx.fillStyle = y < -r * 0.45 ? '#5a8fca' : y < r * 0.35 ? '#46719f' : '#355a86';
    ctx.fillRect(cx - w, cy + y, w * 2, 1);
  }
  REGIONS.forEach((_, i) => {
    const a = -Math.PI / 2 + i * (Math.PI * 2 / REGIONS.length);
    const x = Math.round(cx + Math.cos(a) * r * 0.66);
    const y = Math.round(cy + Math.sin(a) * r * 0.66);
    const open = i <= game.unlocked;
    ctx.fillStyle = '#1e2433';
    ctx.fillRect(x - 8, y - 6, 16, 12);
    ctx.fillRect(x - 6, y - 8, 12, 16);
    ctx.fillStyle = open ? MAP_COLORS[i] : '#9aa0b4';
    ctx.fillRect(x - 7, y - 5, 14, 10);
    ctx.fillRect(x - 5, y - 7, 10, 14);
    if (!open) { ctx.fillStyle = '#ffffff66'; ctx.fillRect(x - 6, y - 3, 12, 2); ctx.fillRect(x - 4, y + 1, 9, 2); }
    if (i === game.region) { ctx.fillStyle = '#1e2433'; ctx.fillRect(x - 3, y - 3, 6, 6); ctx.fillStyle = '#ffe066'; ctx.fillRect(x - 2, y - 2, 4, 4); }
  });
  content.append(planet, node('p', 'panel-meta', 'Your party roams on its own. Send them to any unlocked region. Defeat each guardian to relight its Waystone and lift the mist from the next region.'));
  REGIONS.forEach((reg, i) => {
    const open = i <= game.unlocked;
    const row = node('div', `map-row${i === game.region ? ' here' : ''}`);
    const info = node('div', 'row-info');
    info.append(node('strong', '', open ? reg.name : '??? Misty region'), node('small', '', open ? `${reg.lore}${i < game.unlocked ? ' · Waystone lit' : ''}` : 'Defeat the previous guardian to reveal it.'));
    const b = button(i === game.region ? 'Here' : open ? 'Travel' : 'Locked', 'buy', () => {
      const from = game.region;
      if (!travel(game, i)) return;
      analytics.fastTravel(from, i);
      world.reset();
      sfx('region');
      save();
      sheet.close();
      refreshHud();
    });
    b.disabled = !open || i === game.region;
    row.append(node('span', 'map-index', String(i + 1)), info, b);
    content.append(row);
  });
  close.focus();
}

// ---- Shop (Google Play in-app purchases; unavailable on the web build) -------------------
function showShop() {
  showSheet('shop', 'Shop');
  const r = rates(game);
  const intro = shop.state === 'web'
    ? 'Purchases are only available in the Android app from Google Play. The web version is the full game — nothing here is required.'
    : shop.state === 'connecting' ? 'Connecting to Google Play…'
    : shop.state === 'unavailable' ? 'Google Play is not available right now. Try again later.'
    : 'Optional boosts if you would rather not wait. Packs scale with your current region, go into your XP and gold pools, and never skip a guardian.';
  content.append(poolBar('pool-shop', 'gold', 'gold'), node('p', 'panel-meta shop-intro', intro));
  for (const p of PRODUCTS) {
    const row = node('div', 'shop-row');
    const info = node('div', 'row-info');
    const xp = Math.floor(((p.grant.xpHours ?? 0) + (p.grant.skipHours ?? 0)) * 3600 * r.xp);
    const gold = Math.floor(((p.grant.goldHours ?? 0) + (p.grant.skipHours ?? 0)) * 3600 * r.gold);
    const now = [xp ? `≈${format(xp)} XP` : '', gold ? `≈${format(gold)} gold` : ''].filter(Boolean).join(' · ');
    info.append(node('strong', '', p.name), node('small', '', p.blurb), node('small', 'shop-now', `Right now: ${now}`));
    const owned = !p.consumable && shop.owned(p.id);
    const pending = shop.pendingIds.has(p.id);
    const price = shop.prices.get(p.id) ?? (import.meta.env.DEV ? `${p.placeholderUsd}*` : '—');
    const label = owned ? 'Owned' : pending ? 'Pending' : shop.available ? price : 'Unavailable';
    const b = button(label, 'buy shop-buy', () => { sfx('select'); analytics.selectItem(p, PRODUCTS.indexOf(p)); void shop.buy(p.id); });
    b.disabled = owned || pending || !shop.available || !shop.prices.has(p.id);
    row.append(node('span', `shop-icon ${p.id.split('.')[3]}`, ''), info, b);
    content.append(row);
  }
  if (shop.pendingIds.size) content.append(node('p', 'panel-meta', 'Pending purchases are granted automatically once Google Play confirms them.'));
  content.append(node('p', 'panel-meta', 'No loot boxes or random paid rewards. Everything in Idle Fantasy can be earned by playing.'));
  close.focus();
}

// ---- Settings ---------------------------------------------------------------------
function showSettings() {
  showSheet('settings', 'Settings');
  const body = node('div', 'settings-body');
  const toggle = (label: () => string, act: () => void) => {
    const b = button(label(), 'nav-action', () => { act(); b.textContent = label(); save(); });
    return b;
  };
  body.append(
    toggle(() => game.muted ? 'Sound: off' : 'Sound: on', () => { game.muted = !game.muted; setMuted(game.muted); initAudio(); sfx('select'); analytics.settingChange('sfx', !game.muted); }),
    toggle(() => game.music ? 'Music: on' : 'Music: off', () => { game.music = !game.music; setMusicEnabled(game.music); analytics.settingChange('music', game.music); }),
    toggle(() => `Battle speed: ${combatPace()}`, () => { cycleCombatPace(); sfx('select'); analytics.settingChange('battle_speed', combatPace().toLowerCase()); }),
    ...(ANALYTICS_ENABLED ? [toggle(() => analytics.collectionEnabled ? 'Anonymous usage stats: on' : 'Anonymous usage stats: off', () => analytics.setCollectionEnabled(!analytics.collectionEnabled))] : []),
    button('Replay the prologue', 'nav-action', () => { sheet.close(); analytics.prologueReplay(); startPrologue(); }),
    ...(PLAY_GAMES_ENABLED ? [playGamesRow()] : []),
    node('p', 'panel-meta', 'Your party explores, fights and loots on its own. Drag or use ← / → to nudge them. Spend XP on heroes and gold on gear whenever you like. Change jobs on the Heroes screen.'),
    node('p', 'panel-meta', `While you're away, the party earns at full rate for 8 hours, then less, up to ${MAX_EFFECTIVE_HOURS.toFixed(1)} hours' worth within 48 hours. Guardians only fall while you watch.`),
  );
  const privacy = node('a', '', 'Privacy policy ↗');
  privacy.href = 'https://elliptic1.github.io/idle-fantasy/privacy.html';
  privacy.target = '_blank';
  privacy.rel = 'noopener noreferrer';
  body.append(privacy, node('p', 'panel-meta', 'Idle Fantasy v1.0 · free to play, no ads, no accounts. Optional purchases on Android only.' + (ANALYTICS_ENABLED ? ' Anonymous usage stats (Google Analytics for Firebase) help improve the game and never include personal info.' : '')));
  // music-themes: audition overlay, debug builds / ?music-debug only.
  void musicLabAllowed().then(ok => { if (ok) body.append(button('Music lab', 'nav-action', () => { sheet.close(); openMusicLab(); })); });
  content.append(body);
  close.focus();
}

// ---- While you were away -----------------------------------------------------------
function showAway() {
  const p = game.pending;
  if (!p) return;
  showSheet('away', 'While you were away');
  music('camp');
  const body = node('div', 'offline');
  const scene = node('canvas');
  scene.width = 80;
  scene.height = 37;
  const ctx = scene.getContext('2d')!;
  ctx.save();
  ctx.translate(16, 6);
  camp(ctx);
  ctx.restore();
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(i < 2 ? 9 + i * 13 : 58 + (i - 2) * 13, i % 2 ? 36 : 33);
    ctx.scale(0.8, 0.8);
    avatar(ctx, game.heroes[i].job, 0);
    ctx.restore();
  }
  const lines = node('div', 'away-lines');
  const line = (label: string, value: string, cls = '') => {
    const d = node('div', `away-line ${cls}`);
    d.append(node('span', '', label), node('strong', '', value));
    lines.append(d);
  };
  line('Experience', `+${format(p.xp)} XP`, 'xp');
  line('Gold', `+${format(p.gold)} G`, 'gold');
  line('Foes defeated', format(p.kills));
  line('Explored', REGIONS[p.region].name);
  if (p.loot.length) line('Treasure found', `${p.loot.length} item${p.loot.length > 1 ? 's' : ''}`);
  const note = p.effective < p.seconds - 60
    ? `Away ${duration(p.seconds)} · counted as ${duration(p.effective)} of travel${p.capped ? ' (limit reached)' : ''}.`
    : `Away ${duration(p.seconds)}.`;
  const go = button('Collect', 'gold-button', () => {
    const found = collect(game) ?? [];
    analytics.sessionReturn({ seconds: p.seconds, effective: p.effective, xp: p.xp, gold: p.gold, kills: p.kills, loot: p.loot.length, capped: p.capped, region_id: p.region });
    sfx('coin');
    save();
    sheet.close();
    music('overworld');
    const best = found.find(f => f.equipped);
    if (best) showNotice({ title: 'New gear equipped!', detail: `Found while away · Tier ${best.tier}`, gear: best.slot, tone: 'loot' });
    else showNotice({ title: 'Pools refilled', detail: 'Spend XP on Heroes and gold on Gear.' });
    refreshHud();
  });
  body.append(scene, node('p', 'panel-meta', note), lines, node('p', 'panel-meta', 'Added to your pools, ready to spend.'), go);
  content.append(body);
  go.focus();
}

// ---- intro flow ---------------------------------------------------------------------
function startGame() {
  playing = true;
  music(game.pending ? 'camp' : 'overworld');
  refreshHud();
  analytics.screen('world');
  if (game.pending) showAway();
}

function startPrologue() {
  playing = false;
  music('prologue');
  analytics.screen('prologue');
  if (!game.introSeen) analytics.tutorialBegin();
  playPrologue(root, {
    onDone: () => {
      if (!game.introSeen) analytics.tutorialComplete();
      game.introSeen = true;
      save();
      startGame();
    },
  });
}

function boot() {
  setMuted(game.muted);
  setMusicEnabled(game.music);
  music('title');
  analytics.screen('title');
  showTitle(root, {
    continuing: game.introSeen,
    onStart: () => {
      analytics.gameStart(game.introSeen, game);
      initAudio();
      sfx('select');
      if (!game.introSeen) startPrologue();
      else startGame();
    },
  });
}

// ---- input --------------------------------------------------------------------------
byId('heroes').addEventListener('click', () => { sfx('select'); showHeroes(); });
byId('gear').addEventListener('click', () => { sfx('select'); showGear(); });
byId('map').addEventListener('click', () => { sfx('select'); showMap(); });
byId('shop').addEventListener('click', () => { sfx('select'); showShop(); analytics.viewItemList(PRODUCTS, shop.state); void shop.restore(); });
byId('settings').addEventListener('click', () => { sfx('select'); showSettings(); });
byId('world-tab').addEventListener('click', () => { if (sheet.open) { sfx('select'); closeSheet(); } });
close.addEventListener('click', () => sheet.close());
scrim.addEventListener('click', closeSheet);
hint.addEventListener('click', hideHint);
window.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet.open) { e.preventDefault(); closeSheet(); } });
window.addEventListener('resize', () => { if (sheet.open) measureChrome(); });
sheet.addEventListener('close', () => {
  if (sheet.open) return;
  panel = '';
  scrim.hidden = true;
  footer.inert = false;
  delete sheet.dataset.panel;
  selectTab('world');
  analytics.screen('world');
});
document.addEventListener('pointerdown', () => initAudio());
document.addEventListener('keydown', () => initAudio());

// A quick tap on the world skips a chest reveal (the reward is already granted).
let tapAt = { t: 0, x: 0, y: 0 };
canvas.addEventListener('pointerdown', e => { tapAt = { t: e.timeStamp, x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', e => {
  if (world.revealing && e.timeStamp - tapAt.t < 400 && Math.hypot(e.clientX - tapAt.x, e.clientY - tapAt.y) < 12) world.skipReveal();
});
canvas.addEventListener('pointerdown', e => {
  if (dragging || !e.isPrimary) return;
  canvas.setPointerCapture(e.pointerId);
  dragging = { id: e.pointerId, x: e.clientX };
});
canvas.addEventListener('pointermove', e => {
  if (dragging?.id === e.pointerId) steer = Math.max(-1, Math.min(1, (e.clientX - dragging.x) / 45));
});
function release(e: PointerEvent) {
  if (e.pointerId !== dragging?.id) return;
  dragging = undefined;
  steer = 0;
}
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(name, release);
const steering = ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'];
window.addEventListener('keydown', e => {
  if (playing && !sheet.open && steering.includes(e.code)) {
    e.preventDefault();
    keys.add(e.code);
  }
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); steer = 0; dragging = undefined; });

let previous = performance.now();
function updateActivity() {
  const open = androidActive && !document.hidden;
  if (open === active) return;
  active = open;
  if (open) {
    settleAbsence(game, Date.now());
    previous = performance.now();
    if (!game.muted) resumeAudio();
    if (playing && game.pending) showAway();
  } else {
    keys.clear();
    steer = 0;
    dragging = undefined;
    suspendAudio();
    analytics.flush();
  }
  save();
}
document.addEventListener('visibilitychange', updateActivity);
window.addEventListener('pagehide', () => { if (active) save(); analytics.flush(); });
if (native) {
  void App.addListener('appStateChange', state => {
    androidActive = state.isActive;
    if (state.isActive) void shop.restore();
    updateActivity();
  });
  void App.addListener('backButton', () => {
    if (sheet.open) {
      if (panel !== 'away') sheet.close();
    } else {
      save();
      void App.minimizeApp();
    }
  });
}

if (matchMedia('(pointer: coarse)').matches) byId('control-label').textContent = 'Auto-exploring · slide to nudge';
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - previous) / 1000));
  previous = now;
  if (!active) return;
  if (panel !== 'away') {
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    world.update(dt, playing && !sheet.open ? steer || Number(right) - Number(left) : 0);
  }
  setWorldVisible(!sheet.open);   // gear shine waits until the Gear panel is closed
  world.draw();
  canvas.classList.toggle('battle-zoom', world.fighting && panel === '');
  if (playing && track !== 'camp') {
    const want: Track = world.status.boss && world.fighting ? 'battle' : 'overworld';
    if (want !== track) music(want);
  }
  // music-themes: interim 1.0 wiring. On merge with big-world, DROP this line and keep musicContextOf(world.ambience).
  if (playing) setMusicContext({ area: game.region, inBattle: world.fighting, boss: world.status.boss && world.fighting });
  if (now >= hudTime) {
    refreshHud();
    if (noticeTime <= now) {
      notice.hidden = true;
      const next = queue.shift();
      if (next) showNotice(next);
    }
    if (now - lastSave > 5_000) save();
    hudTime = now + 150;
  }
}
world.draw();
save();
selectTab('world');
refreshHud();
boot();
void shop.start();
if (PLAY_GAMES_ENABLED) gamesServices.start({ game, save, toast: showNotice });
requestAnimationFrame(frame);
