import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { avatar, camp, item } from './art';
import {
  attack, bestUpgrade, canLevel, canUpgrade, collect, duration, format, gearCap, gearLevel, gearType, heroNames,
  equipFound, interval, jobs, levelAll, rowCap, skillList, stashed, levelCap, levelCost, levelUp, loadSave, MAX_EFFECTIVE_HOURS, nextSpell, rates,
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
import { combatPace, cycleCombatPace, rushCast } from './party';
import { PRODUCTS } from './iap/catalog';
import { installQuests } from './quests'; // [quests]
import { analytics, ANALYTICS_ENABLED, bridgeWorldEvents } from './analytics'; // [analytics] off unless VITE_ANALYTICS=1
import { setTrackSink } from './bigworld/track';
import { gamesServices, playGamesRow } from './games'; // [play-games]
/** [play-games] Off unless the build sets VITE_PLAY_GAMES=1 (and games_ids.xml has the real Console project id). */
const PLAY_GAMES_ENABLED = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PLAY_GAMES === '1';
import { jobsSection } from './jobs/ui';
import { canJobLevel, classChange, noteTown, refreshUnlocks, sageLine } from './jobs/progression';
import { JOB_INDEX, jobOf } from './jobs/data';
import { isPromoted, jobLevel, jobsState } from './jobs/state';
import { playClassChange } from './jobs/cutscene';
import { setVfxReduced, vfxReduced } from './jobs/vfx/settings';
/** [jobs] dev tools (spell gallery): dev builds, or ?vfx for QA. */
const DEV_TOOLS = !!(import.meta as any).env?.DEV || location.search.includes('vfx');
if (location.search.includes('vfx')) setTimeout(() => void import('./jobs/vfx/gallery').then(m => m.openSpellGallery()), 300);
import './style.css';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const root = byId('game');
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
  return generate(`${game.seed}:${i}`, gearType(game, i), gearLevel(row)).name;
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
  notice.className = `notice ${n.tone ?? ''}`;
  notice.hidden = false;
  noticeTime = performance.now() + (n.gear !== undefined || n.tone ? 4200 : 2400);
}

const world = new World(canvas, game, {
  toast: showNotice,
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
}
// Local QA hook (headless screenshots / perf): only with ?qa in the URL. Nothing leaves the device.
if (new URLSearchParams(location.search).has('qa')) (window as unknown as { __idle: unknown }).__idle = { world, game };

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
    travel: id => { if (!world.fastTravel(id)) return false; save(); sheet.close(); refreshHud(); return true; },
  },
});

// [analytics] Big World events and interior track() calls feed the analytics module (a no-op backend unless enabled).
if (ANALYTICS_ENABLED) {
  bridgeWorldEvents(analytics, world.events);
  setTrackSink((name, props) => analytics.track(name, props));
}

// ---- HUD --------------------------------------------------------------------
function refreshHud() {
  if (ANALYTICS_ENABLED) analytics.observe(game);
  byId('xp').textContent = format(game.xp);
  byId('gold').textContent = format(game.gold);
  byId('xp-rate').textContent = `+${format(rates(game).xp * 60)}/min`;
  byId('biome').textContent = `${world.placeName} · Lv ${Math.round(world.placeLevel)}`;
  // Danger here vs party power (design §4.2): green = comfortable, yellow = tough, red = too much.
  const over = world.placeLevel - world.power;
  const gate = byId('gate');
  gate.textContent = over > 1 ? 'Dangerous' : over > 0 ? 'Challenging' : `Renown ${game.renown}`;
  gate.dataset.danger = over > 1 ? 'high' : over > 0 ? 'mid' : 'low';
  byId<HTMLProgressElement>('journey').value = Math.max(0, Math.min(1, world.power - Math.floor(world.power)));
  const s = world.status;
  encounter.hidden = !s.label || !playing;
  encounter.textContent = s.boss && s.battle ? `${s.label} · ${Math.ceil(s.timer)}s` : s.label;
  encounter.classList.toggle('battle', s.battle);
  encounter.classList.toggle('boss', s.boss);
  // Badges: something to spend on, a found item to equip, or (farm mode) the party needs upgrades.
  const need = world.needsUpgrades;
  byId('heroes-ready').hidden = !need && !game.heroes.some((_, i) => canLevel(game, i) || canJobLevel(game, i));
  byId('gear-ready').hidden = !need && !stashed(game).length && !game.gear.some((_, i) => canUpgrade(game, i));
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
  quests?.refresh(); // [quests] tick + badge + HUD tracker
}

function showSheet(name: string, title: string) {
  panel = name;
  if (ANALYTICS_ENABLED) analytics.screen(name);
  byId('sheet-title').textContent = title;
  close.hidden = name === 'away';
  content.replaceChildren();
  content.scrollTop = 0;
  if (!sheet.open) sheet.showModal();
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
    if (!levelUp(game, i)) return;
    const learned = skillList(h.job).find(s => s.level === h.level);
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
  row.append(portrait(h.job, isPromoted(game, i)), info, b);
  return row;
}

function updateHeroes() {
  const pool = document.getElementById('pool-xp');
  if (!pool) return;
  pool.textContent = `${format(game.xp)} XP to spend`;
  game.heroes.forEach((_, i) => {
    const b = document.getElementById(`level-${i}`) as HTMLButtonElement | null;
    if (b) b.disabled = !canLevel(game, i);
  });
  byId<HTMLButtonElement>('level-all').disabled = !game.heroes.some((_, i) => canLevel(game, i));
}

function showHeroes() {
  showSheet('heroes', 'Heroes');
  const top = node('div', 'pool-bar');
  const pool = node('strong', 'pool xp-pool');
  pool.id = 'pool-xp';
  const all = button('Level all', 'gold-button small', () => {
    const before = game.heroes.map(h => h.level);
    const n = levelAll(game);
    if (!n) return;
    sfx('levelup');
    const learned = game.heroes.flatMap((h, i) => skillList(h.job).filter(s => s.level > before[i] && s.level <= h.level).map(s => `${heroNames[i]}: ${s.name}`));
    showNotice({ title: `${n} level${n > 1 ? 's' : ''} gained!`, detail: learned.length ? `New: ${learned.join(', ')}` : 'Your party grows stronger.', tone: 'level' });
    save();
    showHeroes();
  });
  all.id = 'level-all';
  top.append(pool, all);
  content.append(top, node('p', 'panel-meta', `Experience levels your heroes and teaches spells. Level cap ${levelCap(game)} rises with your Renown: win fights in tougher lands while you watch.`));
  game.heroes.forEach((_, i) => content.append(heroRow(i)));
  // [jobs] job levels, abilities, unlocks and job changes (src/jobs/ui.ts)
  content.append(jobsSection({
    game, node, button, portrait,
    where: () => ({ inTown: world.ambience.inTown || !!world.interior, pos: world.pos }),
    changed: (sound, n) => {
      sfx(sound);
      if (n) showNotice({ ...n, tone: 'level' });
      save();
      refreshHud();
      const top = content.scrollTop;
      showHeroes();
      content.scrollTop = top;
    },
  }));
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
  const capped = row.level >= rowCap(game, i);
  const b = button(capped ? 'Max' : `${format(upgradeCost(i, row))} G`, 'buy', () => {
    const look = gearLevel(row);
    if (!upgrade(game, i)) return;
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
  const pool = document.getElementById('pool-gold');
  if (!pool) return;
  pool.textContent = `${format(game.gold)} gold to spend`;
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
  const top = node('div', 'pool-bar');
  const pool = node('strong', 'pool');
  pool.id = 'pool-gold';
  const best = button('Upgrade best', 'gold-button small', () => {
    const n = upgradeBest(game);
    if (!n) return;
    sfx('upgrade');
    showNotice({ title: `${n} upgrade${n > 1 ? 's' : ''} forged`, detail: 'Gold spent on the best-value gear.' });
    save();
    showGear();
  });
  best.id = 'upgrade-best';
  top.append(pool, best);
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
  const looks = node('section', 'looks');
  looks.append(node('strong', '', `Gear reforges into a new shape every 5 levels`));
  const grid = node('div', 'look-grid');
  for (const level of [1, 5, 10, 25, 50, 100]) {
    const sw = node('div');
    sw.append(gearPicture(0, { level, tier: 1 }), node('small', '', `Lv ${level}`));
    grid.append(sw);
  }
  looks.append(grid);
  content.append(top, looks);
  game.heroes.forEach((h, idx) => {
    const label = node('h2', 'hero-label', heroNames[idx]);
    label.append(node('span', '', jobs[h.job].name));
    content.append(label);
    for (let s = 0; s < 3; s++) content.append(gearRow(idx * 3 + s));
  });
  content.append(node('p', 'panel-meta', `Found loot waits here until you equip it. Upgrade cap Lv ${gearCap(game)}.`));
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
  draw();
  close.focus();
}

function placeRow(j: JournalEntry, selected: boolean) {
  const row = node('div', `map-row${selected ? ' here' : ''}`);
  const info = node('div', 'row-info');
  const reg = world.planet.regions[j.region];
  const dist = Math.round(angle(world.pos, j.p) * RADIUS);
  info.append(node('strong', '', j.name), node('small', '', `${KIND_LABEL[j.kind]} · ${reg?.name ?? ''} · ${dist.toLocaleString('en-US')} tiles away`));
  const town = j.kind === 'town' || j.kind === 'port' || j.kind === 'castle';
  const b = button(town ? 'Travel' : 'Head there', 'buy', () => {
    if (town) { if (world.fastTravel(j.id)) { save(); sheet.close(); refreshHud(); } }
    else { quests?.system.setAutopilot(false); /* [quests] an explicit Head there wins over Head toward quest */ world.headToward(j.p, j.name); sheet.close(); }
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
  const scroll = panel === 'shop' ? content.scrollTop : 0;
  showSheet('shop', 'Shop');
  const r = rates(game);
  const intro = shop.state === 'web'
    ? 'Purchases are only available in the Android app from Google Play. The web version is the full game — nothing here is required.'
    : shop.state === 'connecting' ? 'Connecting to Google Play…'
    : shop.state === 'unavailable' ? 'Google Play is not available right now. Try again later.'
    : 'Optional boosts if you would rather not wait. Packs scale with the lands you are exploring, go into your XP and gold pools, and never raise your Renown.';
  content.append(node('p', 'panel-meta shop-intro', intro));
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
    const b = button(label, 'buy shop-buy', () => { sfx('select'); void shop.buy(p.id); });
    b.disabled = owned || pending || !shop.available || !shop.prices.has(p.id);
    row.append(node('span', `shop-icon ${p.id.split('.')[3]}`, ''), info, b);
    content.append(row);
  }
  if (shop.pendingIds.size) content.append(node('p', 'panel-meta', 'Pending purchases are granted automatically once Google Play confirms them.'));
  content.append(node('p', 'panel-meta', 'No loot boxes or random paid rewards. Everything in Idle Fantasy can be earned by playing.'));
  content.scrollTop = scroll;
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
    toggle(() => game.muted ? 'Sound: off' : 'Sound: on', () => { game.muted = !game.muted; setMuted(game.muted); initAudio(); sfx('select'); }),
    toggle(() => game.music ? 'Music: on' : 'Music: off', () => { game.music = !game.music; setMusicEnabled(game.music); }),
    toggle(() => `Battle speed: ${combatPace()}`, () => { cycleCombatPace(); sfx('select'); }),
    toggle(() => vfxReduced() ? 'Spell effects: reduced' : 'Spell effects: full', () => { setVfxReduced(!vfxReduced()); sfx('select'); }),
    ...(DEV_TOOLS ? [button('Spell gallery (dev)', 'nav-action', () => { sheet.close(); void import('./jobs/vfx/gallery').then(m => m.openSpellGallery()); })] : []),
    ...(ANALYTICS_ENABLED ? [toggle(() => analytics.collectionEnabled ? 'Anonymous usage stats: on' : 'Anonymous usage stats: off', () => analytics.setCollectionEnabled(!analytics.collectionEnabled))] : []),
    button('Replay the prologue', 'nav-action', () => { sheet.close(); startPrologue(); }),
    ...(PLAY_GAMES_ENABLED ? [playGamesRow()] : []),
    node('p', 'panel-meta', 'Your party explores, fights and loots on its own. Drag or use ← / → to nudge them. Spend XP on heroes and gold on gear whenever you like. Change jobs on the Heroes screen.'),
    node('p', 'panel-meta', `While you're away, the party earns at full rate for 8 hours, then less, up to ${MAX_EFFECTIVE_HOURS.toFixed(1)} hours' worth within 48 hours, and keeps walking (up to 600 tiles, avoiding dangerous lands). Dungeons, wrecks, Star Shards and guardians wait for you.`),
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
    d.append(node('span', '', label), node('strong', '', value));
    lines.append(d);
  };
  line('Experience', `+${format(p.xp)} XP`, 'xp');
  line('Gold', `+${format(p.gold)} G`, 'gold');
  line('Foes defeated', format(p.kills));
  line('Explored', `${world.placeName} · Lv ${Math.round(p.level)}`);
  if (p.walked) line('Walked on', `${p.walked.toLocaleString('en-US')} tiles`);
  if (p.found?.length) line('Found', p.found.slice(0, 4).join(', ') + (p.found.length > 4 ? ` +${p.found.length - 4}` : ''));
  if (p.loot.length) line('Treasure found', `${p.loot.length} item${p.loot.length > 1 ? 's' : ''}`);
  if (p.wipes) line('Defeated', `${p.wipes} time${p.wipes > 1 ? 's' : ''} · regrouped at camp`, 'wipes');
  if (world.needsUpgrades) line('Your heroes', 'need upgrades to push farther', 'wipes');
  const note = p.effective < p.seconds - 60
    ? `Away ${duration(p.seconds)} · counted as ${duration(p.effective)} of travel${p.capped ? ' (limit reached)' : ''}.`
    : `Away ${duration(p.seconds)}.`;
  const go = button('Collect', 'gold-button', () => {
    const found = collect(game) ?? [];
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
  if (game.pending) showAway();
}

function startPrologue() {
  playing = false;
  music('prologue');
  playPrologue(root, {
    onDone: () => {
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
  showTitle(root, {
    continuing: game.introSeen,
    onStart: () => {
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
byId('shop').addEventListener('click', () => { sfx('select'); showShop(); void shop.restore(); });
byId('settings').addEventListener('click', () => { sfx('select'); showSettings(); });
close.addEventListener('click', () => sheet.close());
sheet.addEventListener('cancel', e => { if (panel === 'away') e.preventDefault(); });
sheet.addEventListener('close', () => { if (!sheet.open) panel = ''; });
document.addEventListener('pointerdown', () => initAudio());
document.addEventListener('keydown', () => initAudio());

canvas.addEventListener('pointerdown', e => {
  if (dragging || !e.isPrimary) return;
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
    if (world.tap((e.clientX - r.left) / r.width * canvas.width, (e.clientY - r.top) / r.height * canvas.height)) { save(); refreshHud(); }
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
    suspendAudio();
  }
  save();
}
document.addEventListener('visibilitychange', updateActivity);
window.addEventListener('pagehide', () => { if (active) save(); });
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
refreshHud();
boot();
void shop.start();
if (PLAY_GAMES_ENABLED) gamesServices.start({ game, save, toast: showNotice });
requestAnimationFrame(frame);
