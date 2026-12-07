import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { avatar, camp, item } from './art';
import {
  attack, bestUpgrade, collect, duration, format, gearCap, gearLevel, gearType, heroNames,
  ACTIVE_BONUS, EARLY_MAX_HOURS, EARLY_RENOWN, armoryHas, buyTier, moduleState, tierPrice, equipFound, interval, jobs, levelAll, rowCap, skillList, stashed, levelCap, levelCost, levelUp, loadSave, MAX_EFFECTIVE_HOURS, nextSpell, rates,
  SAVE_KEY, settleAbsence, slots, spells, upgrade, upgradeBest, upgradeCost, type Row,
} from './economy';
import { generate } from './sprite-forge.js';
import { initAudio, musicLabAllowed, openMusicLab, resumeAudio, setMuted, setMusic, setMusicContext, setMusicEnabled, sfx, suspendAudio, type Track } from './audio';
import { musicContextOf } from './bigworld/music-context';
import { playPrologue, showTitle } from './intro';
import { World, type Notice } from './world';
import { hitGlobe, KIND_COLOR, MAP_PX, renderGlobe, rotateGlobe, type GlobeView } from './bigworld/mapview';
import type { JournalEntry } from './bigworld/explore';
import { angle, RADIUS } from './bigworld/sphere';
import { placeForRegion } from './bigworld/place';
import { Shop } from './iap/billing';
import { combatPace, cycleCombatPace, rushCast, setWorldVisible } from './party';
import { PRODUCTS } from './iap/catalog';
import { installQuests } from './quests'; // [quests]
import { analytics, ANALYTICS_ENABLED, bridgeWorldEvents } from './analytics'; // [analytics] off unless VITE_ANALYTICS=1
import { setTrackSink } from './bigworld/track';
import { gamesServices, playGamesRow } from './games'; // [play-games]
/** [play-games] Off unless the build sets VITE_PLAY_GAMES=1 (and games_ids.xml has the real Console project id). */
const PLAY_GAMES_ENABLED = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PLAY_GAMES === '1';
import { jobsSection, openJobPicker, type JobsUi } from './jobs/ui';
import { openHeroView } from './ui/heroView';
import { classChange, noteTown, refreshUnlocks, sageLine } from './jobs/progression';
import { affordable, badgeText } from './afford';
import { JOB_INDEX, jobOf } from './jobs/data';
import { isPromoted, jobLevel, jobsState } from './jobs/state';
import { playClassChange } from './jobs/cutscene';
import { setVfxReduced, vfxReduced } from './jobs/vfx/settings';
/** [jobs] dev tools (spell gallery): dev builds, or ?vfx for QA. */
const DEV_TOOLS = !!(import.meta as any).env?.DEV || location.search.includes('vfx');
if (location.search.includes('vfx')) setTimeout(() => void import('./jobs/vfx/gallery').then(m => m.openSpellGallery()), 300);
import { installPixelTheme, pixelButtonFor, PixelIcon } from './ui/pixel';
import { TRAVEL, travelLabel, warpable, type TravelKind } from './ui/travel';
import { foundSummary } from './ui/away';
import './style.css';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const root = byId('game');
installPixelTheme(root);
const canvas = byId<HTMLCanvasElement>('world');
const sheet = byId<HTMLDialogElement>('sheet');
const content = byId('sheet-content');
const close = byId<HTMLButtonElement>('close-sheet');
const notice = byId('notice');
const encounter = byId('encounter');
const storage = {
  getItem: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* best effort */ } },
};
// 1.0 saves are backed up once to idle-fantasy.v2.bak, then migrated (party placed on the planet).
const game = loadSave(storage, Date.now(), (region, seed) => ({ ...placeForRegion(seed, region) }));
const scrim = byId('scrim');
const footer = document.querySelector<HTMLElement>('.controls')!;
const hint = byId('hint');
const native = Capacitor.isNativePlatform();
const keys = new Set<string>();
let panel = '';
let active = !document.hidden;
let androidActive = true;
let classScene: Promise<void> | null = null;   // [class change] cutscene on screen
let playing = false;           // false while title/prologue overlays are up
let noticeTime = 0;
let hudTime = 0;
let lastSave = 0;
let dragging: { id: number; x: number; y: number; t: number; moved: number } | undefined;
let steer = 0;
let storageError = false;
let track: Track = 'title';
let hintTimer = 0;
const HINTS_KEY = 'idle-fantasy.hints';
// Tabs and the page each one selects. The world view is selected whenever no sheet is open.
const TABS: Record<string, string> = { world: 'world-tab', heroes: 'heroes', gear: 'gear', map: 'map', quests: 'quests-tab', shop: 'shop', settings: 'settings' };
const SUBTITLES: Record<string, string> = {
  heroes: 'Spend XP to level up your party',
  gear: 'Spend gold to upgrade each item',
  map: 'Places your party has found on the globe',
  quests: 'Story, dailies and the town boards',
  shop: 'Optional boosts',
  settings: '',
  away: '',
};
const queue: Notice[] = [];
let quests: ReturnType<typeof installQuests> | undefined; // [quests]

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

/** Every screen's buttons are PixelButtons (src/ui/pixel.ts); `className` picks the variant. */
function button(label: string, className: string, onClick: () => void) {
  return pixelButtonFor(label, className, onClick);
}

/** Warp / Walk there button: pixel icon + label (ui/travel.ts wording, shared with the quest board). */
function travelButton(kind: TravelKind, onClick: () => void) {
  const b = button(travelLabel(kind), 'buy travel-btn', onClick);
  b.prepend(PixelIcon(TRAVEL[kind].icon));
  b.setAttribute('aria-label', TRAVEL[kind].hint);
  return b;
}
/** Warp to a visited town; a toast says why when it cannot start (never a silent no-op). */
function warpTo(id: string) {
  const why = world.warpBlocker(id);
  if (why || !world.fastTravel(id)) {
    showNotice({ title: 'Can\u2019t warp right now', detail: why ?? 'Try again in a moment.', tone: 'boss' });
    return false;
  }
  save(); sheet.close(); refreshHud();
  return true;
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

function portrait(job: number, adult = false) {
  const c = node('canvas', 'portrait');
  c.width = c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(16, adult ? 31 : 29);
  avatar(ctx, job, 0, undefined, 0, 0, adult);
  return c;
}

function showNotice(n: Notice) {
  if (!notice.hidden && performance.now() < noticeTime - 1200) { queue.push(n); return; }
  const copy = node('div');
  copy.append(node('strong', '', n.title));
  if (n.gear !== undefined) copy.append(node('small', '', `${heroNames[Math.floor(n.gear / 3)]} · ${gearName(n.gear)}`));
  copy.append(node('small', '', n.detail));
  notice.replaceChildren(...(n.gear === undefined ? [] : [gearPicture(n.gear)]), copy);
  notice.className = `notice px-panel ${n.tone ?? ''}`;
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
    return { x: (r.left + r.width / 2 - c.left) / c.width * 180, y: (r.top + r.height / 2 - c.top) / c.height * 320 };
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
// [jobs] remember the last town/port for job changes
world.events.on('town_arrived', e => noteTown(game, e, world.pos));
world.events.on('port_arrived', e => noteTown(game, e, world.pos));
// [jobs] castles count as towns for job changes; the castle sage speaks of the class change (docs §12)
world.events.on('castle_visited', e => noteTown(game, e, world.pos));
{
  const prev = world.interiorHooks.talk;
  world.interiorHooks.talk = (role, place) => role === 'sage' ? { line: sageLine(game) } : prev?.(role, place);
  // [quests] each town's locked house opens once a quest has been claimed.
  world.interiorHooks.questsDone = () => quests?.system.st.claimed ?? 0;
}
// Local QA hook (headless screenshots / perf): only with ?qa in the URL. Nothing leaves the device.
if (new URLSearchParams(location.search).has('qa')) (window as unknown as { __idle: unknown }).__idle = { world, game, showAway: () => showAway() };

const shop = new Shop(game, {
  granted: (p, r) => {
    sfx('loot');
    const extra = r.loot.find(l => l.equipped);
    showNotice({ title: `${p.name} received!`, detail: `+${format(r.xp)} XP · +${format(r.gold)} gold added to your pools${r.walked ? ` · walked ${r.walked} tiles` : ''}`, gear: extra?.slot, tone: 'loot' });
    if (r.walked) world.resync();
    refreshHud();
    if (panel === 'shop') showShop();
  },
  pending: p => { if (panel === 'shop') showShop(); void p; },
  canceled: () => { if (panel === 'shop') showShop(); },
  error: message => showNotice({ title: 'Store', detail: message }),
  changed: () => { if (panel === 'shop') showShop(); },
  save,
});

// [quests] Quest module (src/quests, docs/quests-design.md): tab, HUD tracker, sheet, globe markers.
quests = installQuests({
  game, world,
  host: {
    open: (name, title) => { showSheet(name, title); return content; },
    panel: () => panel,
    close: () => sheet.close(),
    toast: showNotice,
    sfx,
    save: () => { save(); },
    travel: id => warpTo(id),
  },
});

// [analytics] Big World events and interior track() calls feed the analytics module (a no-op backend unless enabled).
if (ANALYTICS_ENABLED) {
  bridgeWorldEvents(analytics, world.events);
  setTrackSink((name, props) => analytics.track(name, props));
}

// ---- HUD --------------------------------------------------------------------
/** Steady badge; one pulse only when its count rises (something newly affordable). */
const badgeCounts: Record<string, number> = {};
const narrow = matchMedia('(max-width: 400px)');
function setBadge(id: string, text: string | null, n: number) {
  const el = byId(id);
  const was = badgeCounts[id] ?? 0;
  badgeCounts[id] = text ? n : 0;
  el.hidden = !text;
  if (!text) return;
  if (el.textContent !== text) el.textContent = text;
  if (n > was) { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
}

function refreshHud() {
  if (ANALYTICS_ENABLED) analytics.observe(game);
  byId('xp').textContent = format(game.xp);
  byId('gold').textContent = format(game.gold);
  byId('xp-rate').textContent = `+${format(rates(game).xp * 60)} XP/min`;
  byId('biome').textContent = `${world.placeName} · Lv ${Math.round(world.placeLevel)}`;
  // Danger here vs party power (design §4.2): green = comfortable, yellow = tough, red = too much.
  const over = world.placeLevel - world.power;
  const gate = byId('gate');
  gate.textContent = over > 1 ? 'Dangerous' : over > 0 ? 'Challenging' : `Renown ${game.renown}`;
  gate.dataset.danger = over > 1 ? 'high' : over > 0 ? 'mid' : 'low';
  byId<HTMLProgressElement>('journey').value = Math.max(0, Math.min(1, world.power - Math.floor(world.power)));
  const s = world.status;
  encounter.hidden = !s.label || !playing;
  encounter.textContent = s.boss && s.battle ? `${s.label} · ${s.timer === 1 ? 'last round' : `${s.timer} rounds left`}` : s.label;
  encounter.classList.toggle('battle', s.battle);
  encounter.classList.toggle('boss', s.boss);
  // Badges: something to spend on, a found item to equip, or (farm mode) the party needs upgrades.
  // Badges come only from afford.ts (the same checks the buttons use): shown only when an action
  // is affordable now, with the count. Farm mode outlines the tabs (.needs) but never fakes a badge.
  const need = world.needsUpgrades;
  const can = affordable(game);
  const levelReady = can.heroes > 0, foundReady = can.equip.some(Boolean), gearReady = can.gear > 0;
  const short = narrow.matches && can.heroes > 0 && can.gear > 0;
  setBadge('heroes-ready', badgeText('heroes', can, short), can.heroes);
  setBadge('gear-ready', badgeText('gear', can, short), can.gear);
  byId('heroes').setAttribute('aria-label', levelReady ? 'Heroes, level up available' : 'Heroes');
  byId('gear').setAttribute('aria-label', foundReady ? 'Gear, found item to equip' : gearReady ? 'Gear, upgrade available' : 'Gear');
  maybeArmoryNews();
  if (levelReady) maybeHint('xp', 'heroes', 'You have XP to spend! Tap Heroes to level up.');
  else if (gearReady) maybeHint('gold', 'gear', foundReady ? 'You found gear! Tap Gear to equip it.' : 'Enough gold for an upgrade! Tap Gear.');
  if (hintTimer && performance.now() > hintTimer) hideHint();
  byId('heroes').classList.toggle('needs', need);
  byId('gear').classList.toggle('needs', need);
  if (need && playing && !s.label) { encounter.hidden = false; encounter.textContent = 'Your heroes need upgrades'; encounter.classList.add('boss'); }
  // [jobs] free unlocks (renown / job levels) as soon as they are met
  const fresh = refreshUnlocks(game);
  if (fresh.length) {
    showNotice({ title: `New job${fresh.length > 1 ? 's' : ''}: ${fresh.map(id => jobOf(JOB_INDEX[id]).name).join(', ')}`, detail: 'Change jobs on the Heroes screen while at a town.', tone: 'level' });
    save();
  }
  // [class change] grow up as soon as the party qualifies; play the celebration when nothing is open
  if (classChange(game).length) save();
  if (jobsState(game).cutscene && playing && !sheet.open && !classScene) {
    const who = jobsState(game).promoted.map((p, i) => p ? i : -1).filter(i => i >= 0);
    classScene = playClassChange(game, who, sfx).then(() => {
      jobsState(game).cutscene = false;
      classScene = null;
      save();
      refreshHud();
    });
  }
  if (panel === 'heroes') updateHeroes();
  if (panel === 'gear') updateGear();
  if (panel === 'shop') setPool('pool-shop', game.gold);
  quests?.refresh(); // [quests] tick + badge + HUD tracker
}

function selectTab(name: string) {
  for (const [tab, id] of Object.entries(TABS)) {
    const el = document.getElementById(id);
    if (!el) continue;   // the Quests tab is mounted by the quests module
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
  if (ANALYTICS_ENABLED) analytics.screen(name);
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
  pool.append(PixelIcon(kind === 'xp' ? 'gem' : 'coin'), num, node('small', '', label));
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
    node('strong', '', `${heroNames[i]} · ${jobs[h.job].name} · Lv ${h.level} · JL ${jobLevel(game, i)}`),
    node('small', '', `ATK ${format(attack(game, i))} · SPD ${(1 / interval(game, i)).toFixed(2)}/s`),
    node('small', 'spells', known.length ? `Spells: ${known.map(s => s.name).join(', ')}` : 'No spells yet'),
  );
  if (next) info.append(node('small', 'next', `Learns ${next.name} at Lv ${next.level}`));
  const capped = h.level >= levelCap(game);
  const b = button(capped ? 'Max' : `${format(levelCost(h.level))} XP`, 'buy xp-buy', () => {
    if (!heroLevelUp(i)) return;
    const fresh = heroRow(i);
    fresh.classList.add('just-forged');
    row.replaceWith(fresh);
  });
  b.id = `level-${i}`;
  b.setAttribute('aria-label', capped ? `${heroNames[i]} is at the level cap` : `Level up ${heroNames[i]} for ${levelCost(h.level)} XP`);
  const face = portrait(h.job, isPromoted(game, i));
  face.classList.add('tappable');
  face.setAttribute('role', 'button');
  face.setAttribute('aria-label', `${heroNames[i]}: open hero status`);
  face.tabIndex = 0;
  face.addEventListener('click', () => openHero(i));
  face.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openHero(i); } });
  const nameEl = info.firstElementChild as HTMLElement;
  nameEl.classList.add('tappable');
  nameEl.addEventListener('click', () => openHero(i));
  row.append(face, info, b);
  return row;
}

/** One hero level (Heroes list and Hero screen share it). */
function heroLevelUp(i: number) {
  const h = game.heroes[i];
  const before = game.heroes.map(x => x.level), xp0 = game.xp;
  if (!levelUp(game, i)) return false;
  if (ANALYTICS_ENABLED) analytics.levelUps(before, game, xp0 - game.xp, 'single', j => jobs[j].name);
  const learned = skillList(h.job).find(s => s.level === h.level);
  sfx('levelup');
  if (learned) showNotice({ title: `${heroNames[i]} learned ${learned.name}!`, detail: 'Cast automatically in battle.', tone: 'level' });
  save();
  refreshHud();
  return true;
}

/** The Jobs section's helpers (also used by the Hero screen's job picker). */
function jobsUi(): JobsUi {
  return {
    game, node, button, portrait,
    where: () => ({ inTown: world.ambience.inTown || !!world.interior, pos: world.pos }),
    openHero,
    changed: (sound, n) => {
      sfx(sound);
      if (n) showNotice({ ...n, tone: 'level' });
      save();
      refreshHud();
      if (panel === 'heroes') {
        const top = content.scrollTop;
        showHeroes();
        content.scrollTop = top;
      }
      heroView?.refresh();
    },
  };
}

let heroView: { close: () => void; refresh: () => void } | null = null;
/** The Hero status screen for hero i (src/ui/heroView.ts). */
function openHero(i: number) {
  heroView?.close();
  heroView = openHeroView({
    game, node, button,
    gearName: k => gearName(k),
    gearPicture: k => gearPicture(k),
    levelLabel: k => game.heroes[k].level >= levelCap(game) ? 'Max level' : `Level up \u00b7 ${format(levelCost(game.heroes[k].level))} XP`,
    canLevel: k => affordable(game).level[k],
    levelUp: k => { heroLevelUp(k); },
    changeJob: k => openJobPicker(jobsUi(), k),
    sound: s => sfx(s),
    onClose: () => { heroView = null; if (panel === 'heroes') { const top = content.scrollTop; showHeroes(); content.scrollTop = top; } },
  }, i);
  sfx('select');
}

function updateHeroes() {
  if (!document.getElementById('pool-xp')) return;
  setPool('pool-xp', game.xp);
  const can = affordable(game);
  game.heroes.forEach((_, i) => {
    const b = document.getElementById(`level-${i}`) as HTMLButtonElement | null;
    if (b) b.disabled = !can.level[i];
  });
  byId<HTMLButtonElement>('level-all').disabled = !can.level.some(Boolean);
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
    const learned = game.heroes.flatMap((h, i) => skillList(h.job).filter(s => s.level > before[i] && s.level <= h.level).map(s => `${heroNames[i]}: ${s.name}`));
    showNotice({ title: `${n} level${n > 1 ? 's' : ''} gained!`, detail: learned.length ? `New: ${learned.join(', ')}` : 'Your party grows stronger.', tone: 'level' });
    save();
    showHeroes();
  });
  all.id = 'level-all';
  top.append(all);
  content.append(top, node('p', 'panel-meta', `Experience levels your heroes and teaches spells. Level cap ${levelCap(game)} rises with your Renown: win fights in tougher lands while you watch.`));
  game.heroes.forEach((_, i) => content.append(heroRow(i)));
  // [jobs] job levels, abilities, unlocks and job changes (src/jobs/ui.ts)
  content.append(jobsSection(jobsUi()));
  updateHeroes();
  close.focus();
}

// ---- Gear (spend gold) -------------------------------------------------------------
function gearRow(i: number) {
  const row = game.gear[i];
  const holder = node('div', 'forge-row');
  holder.id = `row-${i}`;
  const info = node('div', 'row-info');
  const effect = i % 3 === 0 ? 'attack' : i % 3 === 1 ? 'speed & HP' : 'XP & gold';
  info.append(node('strong', '', gearName(i)), node('small', '', `${slots[i % 3]} · Lv ${row.level} · Tier ${row.tier} · +${effect}`));
  const waiting = game.stash?.[i] ?? 0;
  if (waiting > row.tier) {
    const eq = button(`Equip Tier ${waiting}`, 'buy found', () => {
      if (!equipFound(game, i)) return;
      sfx('loot');
      save();
      holder.replaceWith(gearRow(i));
      refreshHud();
    });
    eq.setAttribute('aria-label', `Equip the found Tier ${waiting} ${slots[i % 3].toLowerCase()}`);
    info.append(eq);
  }
  if (armoryHas(game, i)) {
    const price = tierPrice(i, row);
    const t = button(`Armory T${row.tier + 1} · ${format(price)}\u00a0G`, 'buy armory', () => {
      const from = { ...row };
      if (!buyTier(game, i)) return;
      analytics.gearUpgrade({ slot: i, item: slots[i % 3].toLowerCase(), level_from: from.level, level_to: row.level, tier_from: from.tier, tier_to: row.tier, cost: price, method: 'armory' });
      sfx('loot');
      showNotice({ title: `Tier ${row.tier} ${slots[i % 3].toLowerCase()}!`, detail: `${shopkeeperLine(row.tier)} Level ${row.level} kept.`, gear: i, tone: 'loot' });
      save();
      showGear();
      document.getElementById(`row-${i}`)?.classList.add('just-forged', 'just-bought');
      refreshHud();
    });
    t.id = `tier-${i}`;
    t.setAttribute('aria-label', `Buy a Tier ${row.tier + 1} ${slots[i % 3].toLowerCase()} for ${heroNames[Math.floor(i / 3)]} at the Armory`);
    info.append(t);
  }
  const capped = row.level >= rowCap(game, i);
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

/** Town Armory: what it stocks now (the highest tier any row can buy next, 0 = nothing new). */
function armoryStock() {
  return game.gear.reduce((m, r, i) => armoryHas(game, i) ? Math.max(m, r.tier + 1) : m, 0);
}
const armorySeen = () => moduleState(game, 'armory', 1, { tier: 1, told: 1 });
const SHOP_LINES = [
  'The smith grins: “Fresh from the forge. Mind the edge.”',
  'The armorer: “Came in on this morning’s cart. Feel that balance!”',
  'The shopkeeper: “Rarest stock I’ve had all season. For you, a fair price.”',
  'The armorer: “Dwarven work. They don’t make many of these.”',
  'The smith whispers: “Folk say this was tempered in dragonfire.”',
  'The shopkeeper: “Heroes from the capital paid double for less.”',
  'The armorer: “The last of its kind this side of the sea.”',
];
const shopkeeperLine = (tier: number) => SHOP_LINES[(tier + game.seed) % SHOP_LINES.length];

/** A new Armory tier came in stock: tell the player once (shopkeeper line, Gear tab sparkle). */
function maybeArmoryNews() {
  const stock = armoryStock(), seen = armorySeen();
  if (!stock || stock <= seen.told) return;
  seen.told = stock;
  save();
  showNotice({ title: `The Armory has Tier ${stock} gear!`, detail: shopkeeperLine(stock), tone: 'loot' });
  byId('gear').classList.add('armory-new');
}

function updateGear() {
  if (!document.getElementById('pool-gold')) return;
  setPool('pool-gold', game.gold);
  const best = bestUpgrade(game), can = affordable(game);
  game.gear.forEach((_, i) => {
    const b = document.getElementById(`buy-${i}`) as HTMLButtonElement | null;
    if (b) b.disabled = !can.upgrade[i];
    const t = document.getElementById(`tier-${i}`) as HTMLButtonElement | null;
    if (t) t.disabled = !can.armory[i];
    document.getElementById(`row-${i}`)?.classList.toggle('best', i === best);
  });
  byId<HTMLButtonElement>('upgrade-best').disabled = best < 0;
}

function showGear() {
  showSheet('gear', 'Gear');
  byId('gear').classList.remove('armory-new');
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
  const found = stashed(game);
  if (found.length) {
    const all = button(`Equip ${found.length} found item${found.length > 1 ? 's' : ''}`, 'gold-button small', () => {
      for (const i of stashed(game)) equipFound(game, i);
      sfx('loot');
      showNotice({ title: 'Found gear equipped', detail: 'Higher tiers: more attack, speed and HP.', gear: found[0], tone: 'loot' });
      save();
      showGear();
      refreshHud();
    });
    all.id = 'equip-found';
    top.append(all);
  }
  // No look gallery or 'new shape every N levels' explainer: new looks are a surprise when reached.
  content.append(top);
  const stock = armoryStock();
  if (stock) {
    const fresh = stock > armorySeen().tier;
    const shop = node('div', `armory-banner${fresh ? ' fresh' : ''}`);
    shop.append(node('strong', '', fresh ? `New at the Armory: Tier ${stock}!` : `Armory stock: up to Tier ${stock}`), node('small', '', shopkeeperLine(stock)));
    content.append(shop);
    armorySeen().tier = Math.max(armorySeen().tier, stock);
    save();
  }
  game.heroes.forEach((h, idx) => {
    const label = node('h2', 'hero-label', heroNames[idx]);
    label.append(node('span', '', jobs[h.job].name));
    content.append(label);
    for (let s = 0; s < 3; s++) content.append(gearRow(idx * 3 + s));
  });
  content.append(node('p', 'panel-meta', `Found loot waits here until you equip it. Upgrade cap Lv ${gearCap(game)}. The Armory sells the next tier (your level is kept); new stock arrives as you reach stronger lands.`));
  updateGear();
  close.focus();
}

// ---- Map ---------------------------------------------------------------------------
// ---- Map: fogged globe + journal (Big World) ------------------------------------------------
const KIND_LABEL: Record<string, string> = {
  town: 'Town', port: 'Port', dungeon: 'Dungeon', landmark: 'Landmark', shard: 'Star Shard',
  lair: 'Guardian', island: 'Island', wreck: 'Wreck', marvel: 'Sea marvel', castle: 'Castle', wonder: 'Wonder',
};
const FILTERS: [string, string[]][] = [
  ['All', []], ['Towns', ['town', 'port', 'castle']], ['Dungeons', ['dungeon']], ['Sights', ['landmark', 'marvel', 'island', 'wonder']],
  ['Wrecks', ['wreck']], ['Shards', ['shard']], ['Guardians', ['lair']],
];
let mapView: GlobeView | null = null;
let mapFilter = 'All';
let mapSelected: string | undefined;

function showMap() {
  showSheet('map', 'World Map');
  const ex = world.explorer;
  const view: GlobeView = mapView ?? { c: world.pos, u: world.heading, zoom: 48 };
  mapView = view;
  const canvas = node('canvas', 'planet globe');
  canvas.width = canvas.height = MAP_PX;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(MAP_PX, MAP_PX);
  let queued = false;
  const draw = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      renderGlobe(ctx, img, view, { explorer: ex, party: world.pos, heading: world.heading, pole: world.intendedPole, spawn: world.planet.spawn, selected: mapSelected });
      quests?.drawGlobe(ctx, view); // [quests] quest markers
    });
  };
  // Drag to rotate, pinch or wheel to zoom, tap a place to select it.
  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0, pinch = 0;
  const scale = () => MAP_PX / canvas.getBoundingClientRect().width;
  canvas.addEventListener('pointerdown', e => { rushCast(); canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; pinch = 0; });
  canvas.addEventListener('pointermove', e => {
    const last = pts.get(e.pointerId);
    if (!last) return;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [c, d] = [...pts.values()];
      const after = Math.hypot(c.x - d.x, c.y - d.y);
      if (before > 0) { view.zoom = Math.max(1, Math.min(256, view.zoom * after / before)); pinch++; draw(); }
      return;
    }
    const dx = (e.clientX - last.x) * scale(), dy = (e.clientY - last.y) * scale();
    moved += Math.abs(dx) + Math.abs(dy);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    rotateGlobe(view, dx, dy);
    draw();
  });
  const up = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (moved < 4 && !pinch) {
      const r = canvas.getBoundingClientRect();
      const hit = hitGlobe(view, ex.journal, (e.clientX - r.left) * scale(), (e.clientY - r.top) * scale());
      mapSelected = hit?.id;
      showMap();
    }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); view.zoom = Math.max(1, Math.min(256, view.zoom * (e.deltaY < 0 ? 1.25 : 0.8))); draw(); }, { passive: false });
  canvas.addEventListener('dblclick', () => { view.c = world.pos; view.u = world.heading; draw(); });

  const tools = node('div', 'map-tools');
  tools.append(
    button('−', 'buy', () => { view.zoom = Math.max(1, view.zoom / 2); draw(); }),
    button('Party', 'buy', () => { view.c = world.pos; view.u = world.heading; draw(); }),
    button('+', 'buy', () => { view.zoom = Math.min(256, view.zoom * 2); draw(); }),
  );
  const counts = (kinds: string[]) => ex.journal.filter(j => kinds.includes(j.kind)).length;
  const meta = node('p', 'panel-meta',
    `${world.placeName} · Lv ${Math.round(world.placeLevel)} · ${(ex.cellsSeen * 16).toLocaleString('en-US')} tiles explored · ` +
    `Towns ${counts(['town', 'port', 'castle'])} · Dungeons ${counts(['dungeon'])} · Sights ${counts(['landmark', 'marvel', 'island', 'wonder'])} · Shards ${ex.shards}/25`);
  content.append(canvas, tools, meta);

  const sel = ex.journal.find(j => j.id === mapSelected);
  if (sel) content.append(placeRow(sel, true));

  const chips = node('div', 'map-filters');
  for (const [name] of FILTERS) {
    const c = button(name, `chip${name === mapFilter ? ' on' : ''}`, () => { mapFilter = name; showMap(); });
    chips.append(c);
  }
  content.append(chips);
  const kinds = FILTERS.find(f => f[0] === mapFilter)![1];
  const list = ex.journal.filter(j => !kinds.length || kinds.includes(j.kind));
  if (!list.length) content.append(node('p', 'panel-meta', 'Nothing here yet. Places appear in the journal when your party reaches them.'));
  for (const j of list.slice(0, 120)) content.append(placeRow(j, false));
  // Rumours the companions picked up wandering towns and castles (newest first).
  const heard = (game.world?.rumours ?? []).slice().reverse();
  if (heard.length && !kinds.length) {
    content.append(node('h3', 'map-heard', 'Heard in town'));
    for (const r of heard) {
      const row = node('div', 'map-row');
      const info = node('div', 'row-info');
      info.append(node('strong', '', `“${r.text}”`), node('small', '', `${r.who} · ${r.place}`));
      row.append(info);
      content.append(row);
    }
  }
  draw();
  close.focus();
}

const popcount = (v: number) => { let n = 0; for (; v; v &= v - 1) n++; return n; };
function placeRow(j: JournalEntry, selected: boolean) {
  const row = node('div', `map-row${selected ? ' here' : ''}`);
  const info = node('div', 'row-info');
  const reg = world.planet.regions[j.region];
  const dist = Math.round(angle(world.pos, j.p) * RADIUS);
  const kind: TravelKind = warpable(j.kind) ? 'warp' : 'walk';
  const town = j.kind === 'town' || j.kind === 'port' || j.kind === 'castle';
  // Towns: how much of the place the party has explored (spots found / spots).
  const ip = game.world?.interiors?.[j.id];
  const explored = town && ip?.xn ? ` · explored ${Math.min(ip.xn, popcount(ip.x ?? 0))}/${ip.xn}${ip.xr ? ' ✦' : ''}` : '';
  info.append(node('strong', '', j.name), node('small', '', `${KIND_LABEL[j.kind]} · ${reg?.name ?? ''} · ${dist.toLocaleString('en-US')} tiles away${explored}`),
    node('small', 'travel-hint', dist < 2 ? 'You are here' : TRAVEL[kind].hint));
  const b = travelButton(kind, () => {
    if (kind === 'warp') warpTo(j.id);
    else { quests?.system.setAutopilot(false); /* [quests] an explicit Walk there wins over Head toward quest */ world.headToward(j.p, j.name); sheet.close(); }
  });
  b.disabled = dist < 2;
  const dot = node('span', 'map-index', '◆');
  dot.style.color = KIND_COLOR[j.kind];
  row.append(dot, info, b);
  row.addEventListener('click', e => { if (e.target === b) return; mapSelected = j.id; if (mapView) { mapView.c = j.p; } showMap(); });
  return row;
}

// ---- Shop (Google Play in-app purchases; unavailable on the web build) -------------------
function showShop() {
  showSheet('shop', 'Shop');
  const r = rates(game);
  const intro = shop.state === 'web'
    ? 'Purchases are only available in the Android app from Google Play. The web version is the full game — nothing here is required.'
    : shop.state === 'connecting' ? 'Connecting to Google Play…'
    : shop.state === 'unavailable' ? 'Google Play is not available right now. Try again later.'
    : 'Optional boosts if you would rather not wait. Packs scale with the lands you are exploring, go into your XP and gold pools, and never raise your Renown.';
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
    const kind = p.id.split('.')[3];
    const icon = node('span', `shop-icon ${kind}`);
    icon.append(PixelIcon(kind === 'xp' ? 'gem' : kind === 'timeskip' ? 'hourglass' : kind === 'bundle' ? 'chest' : 'coin'));
    row.append(icon, info, b);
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
    toggle(() => vfxReduced() ? 'Spell effects: reduced' : 'Spell effects: full', () => { setVfxReduced(!vfxReduced()); sfx('select'); }),
    ...(DEV_TOOLS ? [button('Spell gallery (dev)', 'nav-action', () => { sheet.close(); void import('./jobs/vfx/gallery').then(m => m.openSpellGallery()); })] : []),
    ...(ANALYTICS_ENABLED ? [toggle(() => analytics.collectionEnabled ? 'Anonymous usage stats: on' : 'Anonymous usage stats: off', () => analytics.setCollectionEnabled(!analytics.collectionEnabled))] : []),
    button('Replay the prologue', 'nav-action', () => { sheet.close(); analytics.prologueReplay(); startPrologue(); }),
    ...(PLAY_GAMES_ENABLED ? [playGamesRow()] : []),
    node('p', 'panel-meta', 'Your party explores, fights and loots on its own. Drag or use ← / → to nudge them. Spend XP on heroes and gold on gear whenever you like. Change jobs on the Heroes screen.'),
    node('p', 'panel-meta', `While you're away, the party earns at full rate for 8 hours, then less, up to ${MAX_EFFECTIVE_HOURS.toFixed(1)} hours' worth within 48 hours (${EARLY_MAX_HOURS} hours' worth until Renown ${EARLY_RENOWN}), and earns ${Math.round((ACTIVE_BONUS - 1) * 100)}% more while you watch, and keeps walking (up to 600 tiles, avoiding dangerous lands). Dungeons, wrecks, Star Shards and guardians wait for you.`),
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
    avatar(ctx, game.heroes[i].job, 0, undefined, 0, 0, isPromoted(game, i));
    ctx.restore();
  }
  const lines = node('div', 'away-lines');
  const line = (label: string, value: string, cls = '') => {
    const d = node('div', `away-line ${cls}`);
    const v = node('strong', '', value);
    d.append(node('span', '', label), v);
    lines.append(d);
    return v;
  };
  line('Experience', `+${format(p.xp)} XP`, 'xp');
  line('Gold', `+${format(p.gold)} G`, 'gold');
  line('Foes defeated', format(p.kills));
  line('Explored', `${world.placeName} · Lv ${Math.round(p.level)}`);
  if (p.walked) line('Walked on', `${p.walked.toLocaleString('en-US')} tiles`);
  if (p.found?.length) {
    // Big World runs can find many places: show three, the rest behind a tap (a scrolling list).
    const f = foundSummary(p.found);
    const v = line('Found', f.shown, 'found');
    if (f.more) {
      const more = button(`+${f.more} more`, 'chip away-more', () => {
        const list = node('ul', 'away-found');
        for (const n of f.rest) list.append(node('li', '', n));
        more.replaceWith(list);
      });
      more.setAttribute('aria-label', `Show ${f.more} more places found`);
      v.append(' ', more);
    }
  }
  if (p.loot.length) line('Treasure found', `${p.loot.length} item${p.loot.length > 1 ? 's' : ''}`);
  if (p.wipes) line('Defeated', `${p.wipes} time${p.wipes > 1 ? 's' : ''} · regrouped at camp`, 'wipes');
  if (world.needsUpgrades) line('Your heroes', 'need upgrades to push farther', 'wipes');
  const note = p.effective < p.seconds - 60
    ? `Away ${duration(p.seconds)} · counted as ${duration(p.effective)} of travel${p.capped ? ' (limit reached)' : ''}.`
    : `Away ${duration(p.seconds)}.`;
  const go = button('Collect', 'gold-button collect', () => {
    const found = collect(game) ?? [];
    analytics.sessionReturn({ seconds: p.seconds, effective: p.effective, xp: p.xp, gold: p.gold, kills: p.kills, loot: p.loot.length, capped: p.capped });
    sfx('coin');
    save();
    sheet.close();
    music('overworld');
    const best = found.find(f => f.stashed);
    if (best) showNotice({ title: 'Gear found while away', detail: `Tier ${best.tier} and more · equip it in Gear`, gear: best.slot, tone: 'loot' });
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

// Chase camera zoom (design §3.3): pinch, the mouse wheel or a double tap pull out to a wider view and back.
const pinch = new Map<number, { x: number; y: number }>();
let pinchDist = 0, lastTap = 0;
const spread = () => { const [a, b] = [...pinch.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
canvas.addEventListener('pointerdown', e => { pinch.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pinch.size === 2) { pinchDist = spread(); dragging = undefined; steer = 0; } });
canvas.addEventListener('pointermove', e => {
  if (!pinch.has(e.pointerId)) return;
  pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch.size === 2 && !world.interior) { const d = spread(); if (pinchDist > 0 && d > 0) world.zoomBy(d / pinchDist); pinchDist = d; }
});
for (const name of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(name, e => { pinch.delete(e.pointerId); pinchDist = 0; });
canvas.addEventListener('wheel', e => { if (world.interior) return; e.preventDefault(); world.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
canvas.addEventListener('pointerdown', e => {
  if (dragging || !e.isPrimary || pinch.size > 1) return;
  canvas.setPointerCapture(e.pointerId);
  dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
});
canvas.addEventListener('pointermove', e => {
  if (dragging?.id !== e.pointerId) return;
  dragging.moved = Math.max(dragging.moved, Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y));
  // Inside castles and dungeons the party walks itself; drags don't steer there.
  steer = world.interior ? 0 : Math.max(-1, Math.min(1, (e.clientX - dragging.x) / 45));
});
function release(e: PointerEvent) {
  if (e.pointerId !== dragging?.id) return;
  // A short tap without dragging goes to the world (boss door, Leave, castle offers; design §2.10).
  if (e.type === 'pointerup' && dragging.moved < 10 && performance.now() - dragging.t < 500) {
    const r = canvas.getBoundingClientRect();
    // A quick tap during a chest reveal skips it (the reward is already granted).
    if (world.revealing) world.skipReveal();
    else if (world.tap((e.clientX - r.left) / r.width * 180, (e.clientY - r.top) / r.height * 320)) { save(); refreshHud(); }
    else if (!world.interior && performance.now() - lastTap < 350) { world.toggleZoom(); lastTap = 0; }
    else lastTap = performance.now();
  }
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
    world.resync();
    quests?.syncOffline(); // [quests] credit time away
    previous = performance.now();
    if (!game.muted) resumeAudio();
    if (playing && game.pending) showAway();
  } else {
    keys.clear();
    steer = 0;
    dragging = undefined;
    // A town or castle visit ends when the app goes away: offline time is never spent standing in town.
    world.suspend();
    suspendAudio();
    analytics.flush();
  }
  save();
}
document.addEventListener('visibilitychange', updateActivity);
window.addEventListener('pagehide', () => { world.suspend(); if (active) save(); analytics.flush(); });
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

// Steering tutorial (design §3): until the player has turned for a moment, the hint pulses.
const touch = matchMedia('(pointer: coarse)').matches;
const controlLabel = byId('control-label');
const steerBar = document.querySelector<HTMLElement>('.steer')!;
let taught = 0;
function steerHint() {
  const learning = (world.explorer.save.tutorial ?? 0) < 1;
  steerBar.classList.toggle('teach', learning);
  controlLabel.textContent = learning
    ? (touch ? 'Drag left or right to turn' : 'Drag or press ← → to turn')
    : (touch ? 'Drag to turn · the party walks on its own' : 'Drag or ← → to turn · the party walks on its own');
}
steerHint();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - previous) / 1000));
  previous = now;
  if (!active) return;
  if (panel !== 'away') {
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    const inside = !!world.interior;
    const input = playing && !sheet.open && !inside ? steer || Number(right) - Number(left) : 0;
    steerBar.style.visibility = inside ? 'hidden' : '';
    world.update(dt, input);
    // Biome crossfades (design §2.8) through the music director.
    if (playing) setMusicContext(musicContextOf(world.ambience));
    if (input && (world.explorer.save.tutorial ?? 0) < 1 && (taught += dt) > 1.2) {
      world.explorer.save.tutorial = 1;
      steerHint();
      showNotice({ title: 'Nice steering!', detail: 'Let go and the party keeps walking on its own, around the whole world.' });
    }
  }
  setWorldVisible(!sheet.open);   // gear shine waits until the Gear panel is closed
  world.draw();
  canvas.classList.toggle('battle-zoom', world.fighting && panel === '');
  if (playing && track !== 'camp') {
    const want: Track = world.status.boss && world.fighting ? 'battle' : 'overworld';
    if (want !== track) music(want);
  }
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
