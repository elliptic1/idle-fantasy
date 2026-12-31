import { cycleLight } from './dimensional/mode';
import { Capacitor } from '@capacitor/core';
import { xpHereInfo, xpFloatText } from './xphint';
import { paintJobPortrait, paintPortrait } from './ui/heroFigure';
import { App } from '@capacitor/app';
import { cancelAll as cancelNotifications, maybeAsk as askNotifications, notifyState, reschedule as rescheduleNotifications } from './notify';
import { mainN } from './quests/engine';
import { avatar, camp, heroDress, heroKit, item, type Dress } from './art';
import {
  bestUpgrade, collect, duration, format, gearCap, gearLevel, gearType, grantGold, heroNames,
  ACTIVE_BONUS, partyPower, EARLY_MAX_HOURS, EARLY_RENOWN, armoryState, buyAt, moduleState, equipFound, jobs, shareOldPool, skillList, stashed, levelCost, loadSave, MAX_EFFECTIVE_HOURS, rates,
  SAVE_KEY, slots, upgrade, upgradeBest, upgradeCost, type Row,
} from './economy';
import { generate } from './sprite-forge.js';
import { classChangeFanfare, cleanMix, initAudio, musicLabAllowed, openMusicLab, setBattleMusic, setMix, setMuted, setMusic, setMusicContext, setAppBackground, setMusicEnabled, setWeatherAudio, sfx, type Track } from './audio';
import { AudioLifecycle } from './audioLifecycle';
import { initAudioFocus } from './audioFocus';
import { createKeepAwake, keepAwakeBridge } from './keepAwake';
import { createMoments, createSharer, nowText, pictureScale, postText, say, shareBridge, SHARE_URL } from './share';
import { UpdateController, mountUpdatePill, CHECK_EVERY_MS } from './appUpdate';
import { nativeBridge, takeNativeResume } from './nativeResume';
import { installDecideLog } from './decideSink';
import { startTitleMusic } from './titleMusic';
import { weatherDebugButtons } from './bigworld/weather-debug';
import { musicContextOf } from './bigworld/music-context';
import { offlineWalk } from './bigworld/offline';
import { logNote, notesInPaces, talkAgo, talkLog } from './bigworld/talk-log';
import { playPrologue, showTitle } from './intro';
import { finishHometown, hometownPending, settleAway, worldRuns, type TownHero } from './hometown/plan';   // hometown opening
import { playHometown, type HometownOpts, type HometownScene } from './hometown/scene';
import { splashOnResume } from './splash';
import { bootMode, consumeResumeAfterUpdate, markResumeAfterUpdate, clearResumeAfterUpdate, readLastRun, writeLastRun, resumeReason, HEARTBEAT_MS } from './resumeAfterUpdate';
import { World, type Notice } from './world';
import { chipText, coarsePlanner, drawRouteLine, drawRouteMarks, formatTiles, frameRoute, MapRoute, routeEta, shortEta, type RouteView } from './bigworld/maproute';
import { MAP_LANDS, MAP_BIOME, MAP_PX, beastDot, centreGlobe, clusterMarkers, followGlobe, KIND_COLOR, projectGlobe, unprojectGlobe, viewH, viewK, viewW, PartyMarker, PARTY_ZOOM, zoomsOnParty, planFly, planFlyTo, renderGlobe, renderTerrain, rotateGlobe, stepFly, terrainSteps, twistGlobe, ZOOM_MAX, ZOOM_MIN, type GlobeFly, type GlobeMarker, type GlobeScene, type GlobeView } from './bigworld/mapview';
import { globeTerrain } from './bigworld/globe-terrain';
import { alignedView, boxAspect, mapShape, MapSheets } from './bigworld/mapfade';
import { MAP_BACK, MAP_EXIT } from './bigworld/maphandoff';
import { REVEAL_ZOOM_FROM, revealSize, revealZoom, Warmer, warmMapView, warmReveal } from './bigworld/globe-warm';
import { DANGER_COLOR, dangerTier, drawGlyph, drawSilhouette, glyphName, pixelRing } from './bigworld/glyphs';
import { cloudFog, GLOW_RADIUS } from './bigworld/cloudfog';
import { arrivalSeen } from './bigworld/arrival';
import { isUnknownName, shownName } from './bigworld/known-names';
import { placeById, placeDanger, placesOf, STARFORGE_ID, type PlaceTier } from './bigworld/places';
import { airshipEta, etaSeconds, etaVia, formatEta, roadPace } from './bigworld/travel';
import { northAt, sideOf } from './bigworld/north';
import { angle, cross, dot, RADIUS, tangent, walk as walkGlobe, type V3 } from './bigworld/sphere';
import { placeForRegion } from './bigworld/place';
import { migrateWorld } from './bigworld/migrate';
import { danger, displayLevel, milestoneFoeLevel } from './bigworld/gen';
import { Shop } from './iap/billing';
import { combatPace, cycleCombatPace, rushCast, setWorldVisible } from './party';
import { GEM_PRODUCTS, PRODUCTS, type GemProduct, type Product } from './iap/catalog';
import { DEV_BUY_LABEL, devConfirmView, gemPackView, isDevApp, packUnavailableMessage, setPackStore } from './iap/gempacks';
import { RESTORE_LABEL, RESTORING_LABEL, restoreAvailable, restoreMessage } from './iap/restore';
import { buyHaste, DYE_GEMS, DYES, dyeOf, GOLD_OFFERS, gemCount, HURRY, grantBossGem, grantStarter, hasteLeft, HASTE, ownsDye, RALLY_GEMS, setDye, spendGems, STARTER_GEMS, warpGems } from './gems';
import { MAIN } from './quests/story';
import { bestPackFor, goldOffer, goldOfferText, makeQuote, packContext, emptyQuote, type PackState } from './iap/packs';
import { installQuests, setQuestAnalyticsSink, setQuestJobsBridge } from './quests'; // [quests]
import { installBestiary, SPECIES } from './monsters/bestiary-ui'; // [t416u]
import { placeMonsters } from './monsters/bestiary'; // [t416u]
import { analytics, analyticsLive, bridgeWorldEvents, jobsSink, questSink } from './analytics'; // [analytics] docs/analytics-plan.md
import { makeProbe } from './analytics/probe';
import { tele } from './analytics/hooks';
import { setLedgerSink } from './analytics/ledger';
import { setJobsAnalytics } from './jobs/analytics';
import { gamesServices, playGamesRow } from './games'; // [play-games]
/** [play-games] Off unless the build sets VITE_PLAY_GAMES=1 (and games_ids.xml has the real Console project id). */
const PLAY_GAMES_ENABLED = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PLAY_GAMES === '1';
import { iconChip, jobsStrip, openJobPicker, refreshJobsWindow, type JobsUi } from './jobs/ui';
import { mergeLevelUps, type LevelUp } from './levelFloat';
import { heroCardModel, heroXp } from './ui/heroCards';
import { heroBanner, heroCard, setXpMeter } from './ui/heroCardView';
import { slotButton } from './ui/gearDoll';
import { foundCards, statDeltas } from './ui/foundGear';
import { applyBestStep, bestItems, partyLevel, planBestParty } from './economy';
import { foundGear, statPop, type FoundGearDeps } from './ui/foundGearView';
import { rarityOf } from './treasure';
import { dollHero, gearDoll, revealText, type GearDollDeps, type ItemLook, type Reveal } from './ui/gearDollView';
import { openHeroView } from './ui/heroView';
import { gearDetails } from './ui/gearDetails';
import { gearDetailsView } from './ui/gearDetailsView';
import { handleBack, pushBack } from './ui/backstack';
import { createToolMode, fitSlider, initToolMenu, initZoomSlider, lookOver } from './ui/hudTools';
import { ZOOM_SPAN, zoomStep } from './bigworld/zoomscale';
import { initAudioMixer } from './ui/audioMixer';
import { afterLevelUp, spellRankUps, classChange, jobsQuestBridge, noteTown, refreshUnlocks, sageLine, shardText } from './jobs/progression';
import { affordable, badgeText } from './afford';
import { JOB_INDEX, jobOf } from './jobs/data';
import { isPromoted, jobsState } from './jobs/state';
import { playClassChange, setClassChangeFanfare } from './jobs/cutscene';
import { setVfxReduced, vfxReduced } from './jobs/vfx/settings';
/** [jobs] dev tools (spell gallery): dev builds, or ?vfx for QA. */
const DEV_TOOLS = !!(import.meta as any).env?.DEV || location.search.includes('vfx');
if (location.search.includes('vfx')) setTimeout(() => void import('./jobs/vfx/gallery').then(m => m.openSpellGallery()), 300);
import { installPixelTheme, pixelButtonFor, PixelIcon, PixelModal } from './ui/pixel';
import { TRAVEL, travelLabel, warpable, type TravelKind } from './ui/travel';
import { gemTravelHint, gemTravelLabel, payGemTravel, type GemTravelPlan } from './gemtravel';
import { queued } from './bigworld/side-trip';
import { tilesAway } from './ui/mapTap';
import { campById, campsOf, fallbackCamp, isCampId, isFieldCampId } from './bigworld/camps';
import { fieldCampsNear } from './bigworld/field-camps';
import { NoticeQueue } from './notices';
import { installOverlayHost } from './ui/overlayHost';
import { canvasToScreen, coversWorldToasts, type Rect } from './ui/overlayLayout';
import { itemCard, LootCards, summarize, type ItemCard, type LootCard } from './ui/lootCard';
import { showDragHint } from './hints';
import { armoryAt, armoryHintText, armoryStock } from './bigworld/armories';
import { dedupePlaces, placeThreat, etaDH, placeLore, placeMark, placeServices, spotAt, spotId, spotName, visitedText, whyGo, type Reasons, type Spot } from './bigworld/atlas';
import { current as questStep } from './quests/types';
import { EXPLORE_GO } from './bigworld/exploremode';
import { applyHurry, HURRY_GET_GEMS, hurryConfirmText, hurryEta, hurryNeedText, hurryQuotes, hurryTap, type HurryQuote } from './hurry';
import { HeldCounter } from './heldCounter';
import './style.css';
import { spotsFound } from './bigworld/explore';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const root = byId('game');
installPixelTheme(root);
const canvas = byId<HTMLCanvasElement>('world');
const sheet = byId<HTMLDialogElement>('sheet');
const content = byId('sheet-content');
const close = byId<HTMLButtonElement>('close-sheet');
const notice = byId('notice');
const lootCard = byId('loot-card');
const encounter = byId('encounter');
const spotCue = byId('spot-cue');
let spotSeq = -1;
/** A newly spotted chest: a small chip under the HUD that fades by itself (~1.8 s, no tap, no centre banner). */
function refreshSpotCue() {
  const c = world.treasureCue;
  if (spotSeq < 0) { spotSeq = c.seq; return; }   // nothing to announce for a chest already up at launch
  if (c.seq === spotSeq) return;
  spotSeq = c.seq;
  if (!playing) return;
  spotCue.textContent = c.label;
  spotCue.hidden = false;
  spotCue.classList.remove('show');
  void spotCue.offsetWidth;   // restart the fade
  spotCue.classList.add('show');
}
spotCue.addEventListener('animationend', () => { spotCue.hidden = true; spotCue.classList.remove('show'); });
const storage = {
  getItem: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* best effort */ } },
};
// 1.0 saves are backed up once to idle-fantasy.v2.bak, then migrated (party placed on the planet).
const game = loadSave(storage, Date.now(), (region, seed) => ({ ...placeForRegion(seed, region) }));
notesInPaces(game);
// The hero levels already announced (noteLevelUps). Taken before an older save's unspent XP is shared
// out (Todd 2026-12-27: XP levels heroes by itself), so the levels that gives are announced too.
let toldLevels = game.heroes.map(h => h.level);
let levelsToShow: LevelUp[] = [];   // told, not yet seen on the heroes (another screen or a fight is in the way)
shareOldPool(game);
// World rev 7 (design §11.8): new games and older worlds start at home on the big planet; heroes,
// gold, renown and purchases are kept.
const worldMigrated = migrateWorld(game);
const scrim = byId('scrim');
const footer = document.querySelector<HTMLElement>('.controls')!;
const hint = byId('hint');
const native = Capacitor.isNativePlatform();
const keys = new Set<string>();
let panel = '';
let active = !document.hidden;
let androidActive = true;
// Keep screen on (Todd: an idle game is left running): from launch, the splash included, while the
// app is in front and the setting is on (default). updateActivity() releases it in the background.
const keepAwake = createKeepAwake(keepAwakeBridge(), game.keepAwake !== false, active);
// The party AI's decision log (bigworld/decide-log.ts; docs/decision-log.md): logcat IFDecide + files/decide-log.txt.
/** The installed app's real versionName and versionCode (Android), for Settings. Web: 'web build'. */
let appVersionLabel = native ? 'v…' : 'web build';
if (native) void App.getInfo().then(i => { appVersionLabel = 'v' + i.version + ' (build ' + i.build + ')'; }).catch(() => { appVersionLabel = 'version unknown'; });
installDecideLog(native ? App.getInfo().then(i => `${i.id} ${i.version}`).catch(() => 'app') : 'web');
setClassChangeFanfare(classChangeFanfare);
let classScene: Promise<void> | null = null;   // [class change] cutscene on screen
let playing = false;           // false while title/prologue overlays are up
let townScene = false;         // the hometown opening is on screen: the world waits (no walking, no XP)
let hudTime = 0;
let lastSave = 0;
let dragging: { id: number; x: number; y: number; lx: number; ly: number; t: number; moved: number } | undefined;
let steer = 0;
let storageError = false;
let track: Track = 'title';
let hintTimer = 0;
const HINTS_KEY = 'idle-fantasy.hints';
// Tabs and the page each one selects. The world view is selected whenever no sheet is open.
const TABS: Record<string, string> = { world: 'world-tab', heroes: 'heroes', map: 'map', quests: 'quests-tab', shop: 'shop', settings: 'settings' };
const SUBTITLES: Record<string, string> = {
  heroes: '',
  map: 'Places you know of: tap one to find it, then walk or warp',
  quests: 'Story, dailies and the town boards',
  bestiary: 'Every monster you have met, land by land',
  shop: 'Optional boosts',
  settings: '',
  away: '',
};
const overlay = installOverlayHost(byId('game'));   // where toasts, item cards and banners may go: never over a panel, button or each other
const notices = new NoticeQueue<Notice>();   // t379u: timed, tap to close, no repeats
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
      analytics.error('save_failed', panel || 'world');   // [analytics]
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
function travelButton(kind: TravelKind, onClick: () => void, gems?: number) {
  const b = button(travelLabel(kind, gems), 'buy travel-btn', onClick);
  b.prepend(PixelIcon(TRAVEL[kind].icon));
  if (kind === 'warp' && gems) b.append(PixelIcon('pgem'));   // t378u: warps cost Purple Gems
  b.setAttribute('aria-label', TRAVEL[kind].hint);
  return b;
}
/** Warp to a visited town; a toast says why when it cannot start (never a silent no-op). */
function warpTo(id: string) {
  const why = world.warpBlocker(id);
  if (why) {
    showNotice({ title: 'Can\u2019t warp right now', detail: why, tone: 'boss' });
    return false;
  }
  // t378u: a warp costs Purple Gems by the walking time it saves; short of gems, offer the gem shop.
  const cost = warpCostTo(id);
  if (gemCount(game) < cost) { showGemsShort(cost, 'warp there'); return false; }
  if (!world.fastTravel(id)) {
    showNotice({ title: 'Can\u2019t warp right now', detail: 'Try again in a moment.', tone: 'boss' });
    return false;
  }
  spendGems(game, cost, 'warp');
  analytics.mapAction('warp');
  save(); sheet.close(); refreshHud();
  return true;
}
/**
 * The gem travel button ([bolt] 12 [gem]) for a place card, and a note line when the landing is short of
 * the place (a walk-only approach, a storm). The price is fixed when the card is drawn: what it shows is
 * what it takes. Disabled in a battle (or a wipe, inside, a warp under way); short of gems it opens the
 * gem shop like a warp does; null when the place is right ahead.
 */
function gemTravelButton(id: string, name: string, p: V3) {
  const plan = world.planGemTravel(p, name, id);
  if (!plan.ok && plan.near) return null;
  const b = button(plan.ok ? gemTravelLabel(plan.gems) : '', 'buy travel-btn gem-travel-btn', () => {
    if (!plan.ok) { showNotice({ title: 'Can\u2019t travel there by gems', detail: plan.reason, tone: 'boss' }); return; }
    gemTravelTo(id, name, p, plan);
  });
  b.prepend(PixelIcon('bolt'));
  b.append(PixelIcon('pgem'));
  b.setAttribute('aria-label', plan.ok ? gemTravelHint(name, plan.gems) : plan.reason);
  b.title = plan.ok ? gemTravelHint(name, plan.gems) : plan.reason;
  if (!plan.ok) b.classList.add('off');
  b.disabled = !!world.gemTravelBlocker();
  if (plan.ok && gemCount(game) < plan.gems) b.classList.add('short');
  const note = plan.ok && plan.note && plan.walkIn > 30
    ? node('small', 'map-note', `\u26A1 lands ${Math.round(plan.walkIn).toLocaleString('en-US')} paces out (${plan.note}), then walks in.`)
    : null;
  return { button: b, note };
}
/** Gem travel to a place: the card's price, or a toast that says why not; short of gems, the gem shop. */
function gemTravelTo(id: string, name: string, p: V3, plan: GemTravelPlan) {
  const why = world.gemTravelBlocker();
  if (why) { showNotice({ title: 'Can\u2019t travel right now', detail: why, tone: 'boss' }); return false; }
  if (gemCount(game) < plan.gems) { showGemsShort(plan.gems, `travel to ${name} at once`); return false; }
  quests?.system.setAutopilot(false);   // like Walk there: the player's pick wins over Head toward quest
  if (!world.gemTravel({ id, name, p }, plan)) { showNotice({ title: 'Can\u2019t travel right now', detail: 'Try again in a moment.', tone: 'boss' }); return false; }
  const paid = payGemTravel(game, plan);
  if (!paid.ok) { showGemsShort(plan.gems, `travel to ${name} at once`); return false; }   // checked above: never happens
  analytics.mapAction('gem_travel');
  if (native) void rescheduleNotifications(game);
  mapSpot = null;
  save(); sheet.close(); refreshHud();
  return true;
}
/** Gem price of a warp to a journal place (by great-circle distance from the party). */
function warpCostTo(id: string) {
  const e = isCampId(id) ? campById(game.seed, id) : world.explorer.journal.find(x => x.id === id);
  return warpGems(e ? angle(world.pos, e.p) * RADIUS : 0);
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

/**
 * A job's portrait facing the camera (the job picker): its finished outfit, or the girls' (`dress`).
 */
function portrait(job: number, adult = false, dress?: Dress) {
  return paintJobPortrait(node('canvas', 'portrait'), job, adult, dress);
}
/** Hero h's head and shoulders, wearing what they have equipped. */
const heroPortrait = (h: number) => paintPortrait(node('canvas', 'portrait'), game, h);

function showNotice(n: Notice) {
  const shown = notices.push(n, performance.now());
  if (shown) drawNotice(shown);
}
/** A message from the world: an open panel stays on top of it, and it shows once the panel closes (Todd 2026-12-27). */
const showWorldNotice = (n: Notice) => showNotice({ ...n, world: true });
function drawNotice(n: Notice) {
  const copy = node('div');
  copy.append(node('strong', '', n.title));
  if (n.gear !== undefined) copy.append(node('small', '', `${heroNames[Math.floor(n.gear / 3)]} · ${gearName(n.gear)}`));
  // Multi-line details (the "Level up!" toast's "New ability: X" lines): one line each.
  for (const line of n.detail.split('\n')) copy.append(node('small', '', line));
  notice.replaceChildren(...(n.gear === undefined ? [] : [gearPicture(n.gear)]), copy);
  notice.className = `notice px-panel ${n.tone ?? ''}${n.tap ? ' tap' : ''}`;
  notice.dataset.world = n.world ? '1' : '';
  notice.hidden = false;
  notice.style.animation = 'none'; void notice.offsetWidth; notice.style.animation = '';   // restart the slide for a replacement
}
function tickNotices(now = performance.now(), tapped = false) {
  if (notices.cover(coversWorldToasts(overlay.state().surface), now)) notice.hidden = true;
  if (!tapped && overlay.state().toastsHeld) { notices.freeze(now); return; }   // hidden behind a takeover: wait
  const r = tapped ? notices.dismiss(now) : notices.tick(now);
  if (r === 'hide') retractNotice();
  else if (r) drawNotice(r);
}
// Todd 2026-12-12: the notice banner sinks back into the tab bar instead of vanishing.
let noticeLeaveTimer: ReturnType<typeof setTimeout> | undefined;
function retractNotice() {
  if (notice.hidden || notice.classList.contains('leaving')) return;
  notice.classList.add('leaving');
  clearTimeout(noticeLeaveTimer);
  noticeLeaveTimer = setTimeout(() => { if (notice.classList.contains('leaving')) notice.hidden = true; }, 200);
}

// ---- t393u: item reveal cards (ui/lootCard.ts): a big crisp sprite, name, stats; ~5.5 s or a tap ----
const cards = new LootCards();
/** A 24 px item sprite at an integer number of device pixels per sprite pixel (never blurred). */
function bigSprite(slot: number, tier: number, cssPx: number) {
  const dpr = window.devicePixelRatio || 1;
  const k = Math.max(1, Math.floor(cssPx * dpr / 24));
  const c = node('canvas', 'loot-sprite');
  c.width = c.height = 24 * k;
  c.style.width = c.style.height = `${24 * k / dpr}px`;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(item(game, slot, { ...game.gear[slot], tier }, false), 0, 0, 24 * k, 24 * k);
  return c;
}
function drawCard(c: LootCard) {
  lootCard.replaceChildren();
  if (c.kind === 'item') {
    lootCard.style.setProperty('--rar', c.color);
    // Todd (2026-12-10): just a fun picture, the name (rarity is its colour), one stat line and a
    // few words of flavor. No hero/job line, no "equip it in Gear · from a chest" text.
    const stats = node('p', 'loot-stats', c.line);
    if (c.upgrade) stats.append(node('span', 'loot-up', '▲ Upgrade'));
    const pic = node('div', 'loot-pic');
    pic.append(node('div', 'loot-shine'), bigSprite(c.slot, c.tier, 160));
    lootCard.append(node('div', 'loot-glow'), pic, node('strong', 'loot-name', c.name), stats, node('small', 'loot-blurb', c.blurb));
  } else {
    lootCard.style.setProperty('--rar', c.items[0]?.color ?? '#e8e0d0');
    const row = node('div', 'loot-row');
    for (const it of c.items) row.append(bigSprite(it.slot, it.tier, 56));
    lootCard.append(node('div', 'loot-glow'), node('strong', 'loot-name', c.title), row,
      node('p', 'loot-stats', c.items.map(i => i.name).join(' · ') + (c.more ? ` · and ${c.more} more` : '')),
      node('small', 'loot-outcome', c.upgrades ? `${c.upgrades} upgrade${c.upgrades > 1 ? 's' : ''} waiting in Heroes` : `${c.count} item${c.count > 1 ? 's' : ''} found`));
  }
  lootCard.append(node('small', 'loot-tap', 'Tap to close'));
  lootCard.className = `loot-card px-panel ${c.kind}`;
  lootCard.hidden = false;
}
// [analytics] popup_shown / popup_dismiss (tap vs auto timeout) for the item cards.
const cardSurface = (c: LootCard) => c.kind === 'item' ? 'item_card' : 'item_summary';
let cardShown: LootCard | null = null;
function cardOn(c: LootCard) { if (cardShown) analytics.popupDismiss(cardSurface(cardShown), 'replaced'); cardShown = c; analytics.popupShown(cardSurface(c), c.kind === 'item' ? { item_rarity: c.rarity.toLowerCase() } : {}); drawCard(c); }
// [share] the latest notable event, for the share button (share.ts). Wall clock: it goes stale while away too.
const moments = createMoments();
function showCard(c: LootCard) {
  if (c.kind === 'item') moments.note(say.item(c.name, c.rarity), Date.now(), c.rarity === 'Common' || c.rarity === 'Uncommon' ? 'minor' : 'normal', 'item');
  else moments.note(say.items(c.count), Date.now(), 'minor', 'items');
  const now = cards.push(c, performance.now());
  if (now) cardOn(now);
}
function tickCards(now = performance.now(), tapped = false) {
  if (!tapped && overlay.state().popupsHeld) { cards.freeze(now); return; }   // a panel is open: the card waits
  const r = tapped ? cards.dismiss(now) : cards.tick(now);
  if (r && cardShown) analytics.popupDismiss(cardSurface(cardShown), tapped ? 'tap' : 'auto');
  if (r === 'hide') { lootCard.hidden = true; cardShown = null; }
  else if (r) { cardShown = null; cardOn(r); }
}
lootCard.addEventListener('pointerdown', e => { e.stopPropagation(); tickCards(performance.now(), true); });
setInterval(() => tickCards(), 200);

// t379u: every notice closes on a tap (and times out on its own; see notices.ts).
notice.addEventListener('pointerdown', e => { e.stopPropagation(); tickNotices(performance.now(), true); });
// Timed on its own clock too, so a notice never outlives a paused or hidden frame loop.
setInterval(() => tickNotices(), 250);

const hudGold = new HeldCounter();
const world = new World(canvas, game, {
  toast: showWorldNotice,
  anchor: kind => {
    // Where a chest prize flies: the Heroes tab or the gold counter, in canvas pixels.
    const el = byId(kind === 'gear' ? 'heroes' : 'gold');
    const c = canvas.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (!c.width || !r.width) return null;
    return { x: (r.left + r.width / 2 - c.left) / c.width * 180, y: (r.top + r.height / 2 - c.top) / c.height * 320 };
  },
  itemCard: c => showCard(c),
  // Todd 2026-12-15: a spoken line, once read, flies into the ⋯ button (the bubble's own pixels).
  talked: r => flyToTalkLog(r),
  armoryShop: shop => { if (playing) showArmory(shop); else world.shopHold = 0; },
  // A spot tapped in the view: like walkThere, the player's pick wins over Head toward quest. After a tapped landmark the quest goes on.
  walkSet: side => { if (!side) quests?.system.setAutopilot(false); if (native) void rescheduleNotifications(game); },
  // t419u: the scout camera rose past bird's-eye: the map opens on the party, its up the view's heading.
  // 2026-12-11 (Todd): it opens straight into the full-screen map (the panel first, so Back shrinks
  // full screen to the panel before closing it), zooming out of the view; pinching in comes back.
  scoutMap: () => {
    if (!playing || sheet.open) return;
    analytics.log('zoom_to_map', { camera_mode: world.cameraMode, zone: analytics.where().zone }); analytics.mapOpen('zoom_out');   // [analytics]
    // 2026-12-22 (Todd): on the very view the camera ended on, turned the way the party looks (mapfade.ts).
    const s = handoffShape();
    mapView = alignedView(world.pos, world.viewUp, s, world.planet.spawn);
    mapFromWorld = mapView.zoom;
    mapLead = (s.y - s.h / 2) * s.tpp;
    mapSelected = undefined; mapSpot = null; mapVehicle = null;
    const ghost = worldGhost();
    mapEnter = 'pinch'; mapFollow = true; pendingFly = null;
    showMap(); setMapFull(true); showMap();
    content.querySelector('.map-stage')?.append(ghost);
  },
  mapSheets: () => mapSheets.sheets,
  // Todd 2026-12-12: a chest's gold shows on the HUD when its coins hit the gold box (the pulse), not
  // when the chest opens. game.gold is already up (saves, offline and spending use it); only the
  // number on the box waits (heldCounter.ts).
  collected: (kind, held) => {
    if (held) { hudGold.release(held, performance.now(), game.gold); showGold(); }
    pulseStat(kind === 'gear' ? 'heroes' : 'gold');
  },
  hold: (_kind, amount) => { const t = hudGold.hold(amount, performance.now()); showGold(); return t; },
  touchHold: held => hudGold.touch(held, performance.now()),
  unhold: held => { hudGold.drop(held); showGold(); },
  sound: name => sfx(name, !!game.peacefulView && !world.interior),
  music,
  save,
  region: () => { refreshHud(); if (panel === 'map') showMap(); },
});
// [jobs] remember the last town/port for job changes
if (worldMigrated || game.world?.relaid) {
  const told = game.world!.relaid;
  game.world!.relaid = undefined;
  save();
  if (told) notices.queue.push({ title: 'The world has grown', detail: 'Your party is back home on a much larger world. Heroes, gold and gear are kept. Listen for rumours in town to find new places.' } as Notice);
}
world.events.on('town_arrived', e => { noteTown(game, e, world.pos); checkStarterGems(); });
world.events.on('port_arrived', e => { noteTown(game, e, world.pos); checkStarterGems(); });
world.events.on('castle_visited', () => checkStarterGems());
// Todd 2026-12-15: the talk log is the journal: firsts and big moments go in it as notes.
function jot(name: string, line: string) { logNote(game, { name, kind: '', where: world.placeName, lines: [line] }); }
world.events.on('town_arrived', e => { if (e.first) jot(e.name, 'Found a new town.'); });
world.events.on('port_arrived', e => { if (e.first) jot(e.name, 'Found a new port.'); });
world.events.on('castle_visited', e => { if (e.first) jot(e.name, `Visited the castle of ${e.ruler}.`); });
world.events.on('landmark_reached', e => jot(e.name, e.kind === 'island' ? 'Reached an island.' : 'Reached a landmark.'));
world.events.on('dungeon_cleared', e => jot(e.name, 'Cleared the dungeon.'));
world.events.on('boss_defeated', e => { if (!e.dungeon) jot(e.name, 'Defeated the boss.'); });   // a dungeon's boss: dungeon_cleared says it
world.events.on('shard_found', e => jot(e.name, 'Found a shard.'));
world.events.on('vehicle_unlocked', e => jot(e.town, `Got the ${e.id}.`));
// [share] the same moments, ready to post.
{
  const note = (text: string, rank: 'minor' | 'normal' | 'big', kind: string) => moments.note(text, Date.now(), rank, kind);
  world.events.on('town_arrived', e => { if (e.first) note(say.town(e.name, false), 'normal', 'town'); });
  world.events.on('port_arrived', e => { if (e.first) note(say.town(e.name, true), 'normal', 'port'); });
  world.events.on('castle_visited', e => { if (e.first) note(say.castle(e.name), 'normal', 'castle'); });
  world.events.on('landmark_reached', e => note(say.reached(e.name), 'normal', 'landmark'));
  world.events.on('dungeon_cleared', e => note(say.dungeon(e.name), 'big', 'dungeon'));
  world.events.on('boss_defeated', e => note(say.boss(e.name), 'big', 'boss'));   // a dungeon's: dungeon_cleared follows and wins
  world.events.on('shard_found', e => note(say.shard(e.name), 'big', 'shard'));
  world.events.on('vehicle_unlocked', e => note(say.vehicle(e.id), 'normal', 'vehicle'));
  world.events.on('monster_seen', e => { if (e.first) note(say.monster(e.name, e.rank === 'boss'), e.rank === 'local' ? 'minor' : 'normal', 'monster'); });
}
// [jobs] castles count as towns for job changes; the castle sage speaks of the class change (docs §12)
world.events.on('castle_visited', e => noteTown(game, e, world.pos));
{
  const prev = world.interiorHooks.talk;
  world.interiorHooks.talk = (role, place) => role === 'sage' ? { line: sageLine(game) } : prev?.(role, place);
  // [quests] each town's locked house opens once a quest has been claimed.
  world.interiorHooks.questsDone = () => quests?.system.st.claimed ?? 0;
}
// Local QA hook (headless screenshots / perf): only with ?qa in the URL. Nothing leaves the device.
// The interior action bar ("Cinderford / Hamlet: all 4 found", Leave) is painted on the canvas: the
// overlay host cannot see it in the DOM, so the World reports it here, in screen px, as a blocker for
// every toast, card and banner (Todd 2026-12-13: the arrival toast sat on the bar).
function canvasBars(): { bar: Rect; leave: Rect } | null {
  const r = world.barRects;
  if (!r) return null;
  const box = canvas.getBoundingClientRect();
  if (box.width < 1 || box.height < 1) return null;
  return { bar: canvasToScreen(r.bar, box), leave: canvasToScreen(r.leave, box) };
}
overlay.setCanvasBlockers(() => { const b = canvasBars(); return b ? [{ name: 'town-bar', rect: b.bar }] : []; });
if (new URLSearchParams(location.search).has('qa')) (window as unknown as { __idle: unknown }).__idle = { world, game, hudGold, collectAway: () => collectAway(), placesOf, showNotice, showCard, showSheet, content: () => content, save, tickNotices, tickCards, overlay, PixelModal, species: SPECIES, barRect: () => canvasBars()?.bar ?? null, leaveRect: () => canvasBars()?.leave ?? null };

const shop = new Shop(game, {
  granted: (p, r) => {
    sfx('loot');
    const extra = r.loot.find(l => l.equipped);
    showNotice({ title: `${p.name} received!`, detail: `+${format(r.xp)} XP · +${format(r.gold)} gold${r.walked ? ` · walked ${r.walked} pace${r.walked === 1 ? '' : 's'}` : ''}`, gear: extra?.slot, tone: 'loot' });
    if (r.walked) world.resync();
    refreshHud();
    if (panel === 'shop') showShop(true);
  },
  pending: p => { if (panel === 'shop') showShop(); void p; },
  canceled: () => { if (panel === 'shop') showShop(); },
  error: message => showNotice({ title: 'Store', detail: message }),
  quote: p => makeQuote(packState(), p.id, p.pack.tier, p.pack.lean, !!p.pack.gear, Date.now()),
  changed: () => { if (panel === 'shop') showShop(); else if (panel === 'gems') showGems(); },
  gems: (p, n) => {
    sfx('loot');
    showNotice({ title: `${p.name} received!`, detail: `+${n} Purple Gems${shop.dev && !shop.prices.has(p.id) ? ' (DEV test purchase, no charge)' : ''}`, tone: 'loot' });
    refreshHud();
    if (panel === 'gems') showGems();
  },
  save,
});

// [quests] Quest module (src/quests, docs/quests-design.md): tab, HUD tracker, sheet, globe markers.
// Wired first, so installing also delivers the job grants an older save still has queued.
setQuestJobsBridge(jobsQuestBridge);
quests = installQuests({
  game, world,
  host: {
    open: (name, title) => { showSheet(name, title); return content; },
    panel: () => panel,
    close: () => sheet.close(),
    toast: showNotice,
    worldToast: showWorldNotice,
    sfx,
    save: () => { save(); },
    travel: id => warpTo(id),
  },
});
// A start inside a dungeon after time away (Todd 2026-12-13): play that time there now (catchUpDungeon).
catchUpDungeonOnStart();
// [t416u] Bestiary: the New monster! banner, page / book gems, and the screen (opened from the Map).
const bestiaryUi = installBestiary({
  game, events: world.events, root, toast: showWorldNotice, sfx, save: () => { save(); },
  open: (name, title) => { showSheet(name, title); return content; },
  known: id => world.explorer.known(id),
});
// World rev 7 (design §11.4): whoever gave a board, story or side quest tells of a place further out.
quests.system.onClaimed = q => {
  moments.note(say.quest(q.title), Date.now(), 'normal', 'quest');   // [share]
  // t378u: a main-story chapter boss pays one Purple Gem (once per quest).
  const n = /^main:(\d+)$/.exec(q.id)?.[1];
  const m = n ? MAIN.find(x => x.n === +n) : undefined;
  if (m && m.steps.some(st => st.role === 'boss') && grantBossGem(game, m.n)) {
    showNotice({ title: '+1 Purple Gem', detail: `A gem from the chapter's boss. Gems pay for warps and more.`, tone: 'loot' });
    save(); refreshHud();
  }
  if (q.source === 'daily' || q.source === 'weekly') return;
  const [p] = world.revealRumours(world.pos, 1, 'your quest giver');
  if (p) showNotice({ title: `Word of ${p.name}`, detail: `Your quest giver told you of it · added to the Map`, tone: 'region' });
};

// [analytics] (docs/analytics-plan.md): live-state probe, world bus, quests, jobs and the economy ledger.
// A no-op backend unless this build sends (debug APK, or a release built with -Panalytics=on).
analytics.setProbe(makeProbe(() => game, () => world, () => panel));
bridgeWorldEvents(analytics, world.events);
setQuestAnalyticsSink(questSink(analytics));
setJobsAnalytics(jobsSink(analytics));
setLedgerSink((c, d, t, b) => analytics.onLedger(c, d, t, b));

// ---- HUD --------------------------------------------------------------------
/** The gold box's number: the real total minus chest gold whose coins are still flying (heldCounter.ts). */
function showGold(now = performance.now()) {
  hudGold.expire(now, game.gold);
  const el = byId('gold'), text = format(hudGold.shown(game.gold, now));
  if (el.textContent !== text) el.textContent = text;
}
/** A quiet "this went up": the counter (or tab) gives one short pulse instead of a text popup. */
/** Copy the speech bubble off the canvas and send it, shrinking, into the HUD tools' ⋯ button (the Journal is in its list); the button then pulses. */
function flyToTalkLog(r: { x: number; y: number; w: number; h: number }) {
  const btn = byId('tools-toggle'), c = canvas.getBoundingClientRect(), b = btn.getBoundingClientRect();
  if (!c.width || !b.width || btn.closest('[hidden]') || getComputedStyle(btn).visibility === 'hidden') return;
  const sx = canvas.width / 180, sy = canvas.height / 320, kx = c.width / 180, ky = c.height / 320;
  const img = document.createElement('canvas');
  img.width = Math.round(r.w * sx); img.height = Math.round(r.h * sy);
  img.getContext('2d')!.drawImage(canvas, Math.round(r.x * sx), Math.round(r.y * sy), img.width, img.height, 0, 0, img.width, img.height);
  const x = c.left + r.x * kx, y = c.top + r.y * ky, w = r.w * kx, h = r.h * ky;
  img.className = 'talk-fly';
  Object.assign(img.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  document.body.append(img);
  const dx = b.left + b.width / 2 - (x + w / 2), dy = b.top + b.height / 2 - (y + h / 2), k = Math.min(1, b.width / w);
  const anim = img.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx * 0.15}px, ${dy * 0.15 - 6}px) scale(.85)`, opacity: 1, offset: 0.25 },
    { transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: 0.2 },
  ], { duration: reducedMotion.matches ? 1 : 520, easing: 'cubic-bezier(.5,0,.75,.4)' });
  anim.onfinish = () => { img.remove(); btn.classList.remove('got'); void btn.offsetWidth; btn.classList.add('got'); setTimeout(() => btn.classList.remove('got'), 450); };
}
function pulseStat(id: string) {
  const el = byId(id).closest('.stat, .tab') ?? byId(id);
  el.classList.remove('got');
  void (el as HTMLElement).offsetWidth;  // restart the pulse
  el.classList.add('got');
  setTimeout(() => el.classList.remove('got'), 700);
}
/** A tab with something to do: yellow label (.ready), "Upgrade! 8" as its title and aria-label. */
function setReady(id: string, name: string, text: string | null) {
  const el = byId(id);
  el.classList.toggle('ready', !!text);
  const label = text ? `${name}, ${text}` : name;
  if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
  if (el.title !== (text ?? '')) el.title = text ?? '';
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** t384u: the Walk there goal and its ETA under the HUD (ETA refreshed every few seconds). */
let destEta = { id: '', at: 0, secs: 0, text: '', flying: false };
function hudDest() {
  // Not while inside the place itself, nor parked by a dungeon it cannot go back into yet (world.travelDest).
  const el = byId('dest'), d = world.travelDest;
  el.hidden = !d;
  if (!d) { byId('hurry').hidden = true; return; }
  const now = performance.now();
  const flight = game.world?.flight;
  const flying = !!flight?.land && angle(flight.to, d.p) <= 1e-7;
  if (destEta.id !== d.id || destEta.flying !== flying || now - destEta.at > 5000) {
    const level = partyLevel(game);
    const secs = (airshipEta(game.seed, world.pos, d.p, flight, 12, level)
      ?? etaVia(game.seed, world.wayAhead(), world.pos, d.p, 12, level)) / roadPace(game.world?.dest);
    destEta = { id: d.id, at: now, secs, text: etaDH(secs), flying };
  }
  // Hurry: a gem button beside the goal on a journey over an hour (not inside a place; a fight is checked on confirm).
  const hb = byId('hurry');
  // Explore mode: the chip names the area, not a waypoint (and there is nothing to hurry to).
  const xp = world.exploring;
  if (xp && d.id.startsWith('explore')) {
    hb.hidden = true;
    const text = xp.done ? `Explored ${xp.name} · resting` : `Exploring ${xp.name}`;
    el.dataset.name = ''; el.querySelector('i')!.hidden = false;
    if (el.dataset.text !== text) { el.dataset.text = text; el.querySelector('span')!.textContent = text; el.querySelector('.dest-eta')!.textContent = ''; el.setAttribute('aria-label', `${text}. Open the Map.`); }
    return;
  }
  hb.hidden = !(destEta.secs > HURRY.minSecs) || !!game.world?.inside;
  // One line for where the party is walking (Todd: "Walk to Brookmere" and "Brookmere 4 min" said the
  // same thing twice): "→ Brookmere · 4 min". The quest tracker hides a step that only says go there
  // (quests/cards.ts trackerRepeatsDest); data-name is what it compares.
  const text = `\u2192 ${d.name} · ${destEta.text}`;
  el.dataset.name = d.name; el.querySelector('i')!.hidden = true;
  if (el.dataset.text !== text || el.dataset.flying !== String(flying)) {
    el.dataset.flying = String(flying);
    el.dataset.text = text;
    el.querySelector('span')!.textContent = `\u2192 ${d.name}`;
    el.querySelector('.dest-eta')!.textContent = ` · ${destEta.text}`;
    el.setAttribute('aria-label', `${flying ? 'Flying' : 'Walking'} to ${d.name}, about ${destEta.text} away. Open the Map.`); }
}
function refreshHud() {
  analytics.tick(world.cameraMode);   // [analytics] playtime, rollups, snapshots (cheap; throttled inside)
  noteLevelUps();
  showGold();
  byId('gem-count').textContent = format(gemCount(game));
  // Todd 2026-12-11: no idle XP where the lands are far below the party (no level cap: the falloff).
  // The idle rate only pays for time away, so it is not shown as if it were being earned now (Todd 2026-12-26).
  byId('no-xp').hidden = rates(game).xp > 0 || world.inHall;   // (a note on the lands outside: not while in a landmark)
  byId('biome').textContent = `${world.placeName} · Lv ${displayLevel(world.placeLevel)}`;
  hudDest();
  // Danger here vs party power (design §4.2): green = comfortable, yellow = tough, red = too much.
  const over = world.placeLevel - world.power;
  const gate = byId('gate');
  // Only a warning here (Todd: no Renown counter; caps are told by the Heroes tab and a toast).
  gate.textContent = over > 1 ? 'Dangerous' : over > 0 ? 'Challenging' : '';
  gate.hidden = over <= 0;
  gate.dataset.danger = over > 1 ? 'high' : over > 0 ? 'mid' : 'low';
  const s = world.status;
  encounter.hidden = !s.label || !playing;
  encounter.textContent = s.label;
  encounter.classList.toggle('battle', s.battle);
  refreshSpotCue();
  // t378u: Rally after a wipe (Purple Gems).
  const rk = playing ? world.rallyKind : null;
  const rallyBtn = rallyButton();
  rallyBtn.hidden = !rk;
  if (rk) {
    const heal = rk === 'heal';
    rallyBtn.classList.toggle('heal', heal);
    rallyBtn.querySelector('.rally-label')!.textContent = heal ? 'Full Heal' : 'Rally here ·';
    rallyBtn.querySelector('.rally-cost')!.textContent = String(RALLY_GEMS);
    rallyBtn.setAttribute('aria-label', `${heal ? 'Full Heal' : 'Rally here'}: ${RALLY_GEMS} Purple Gems`);
  }
  // Castle camps: at a camp, its free warp back to the next-easier camp.
  const back = playing && !rk && !s.battle && !sheet.open ? world.campFallback : null;
  const campBtn = campButton();
  campBtn.hidden = !back;
  if (back) campBtn.querySelector('span')!.textContent = `Fall back to ${back.name} · free`;
  encounter.classList.toggle('boss', s.boss);
  // Yellow tab labels: something to spend on or a found item to equip, only from afford.ts (the same
  // checks the buttons use). Farm mode never fakes a ready label.
  const need = world.needsUpgrades;
  const can = affordable(game);
  const foundReady = can.equip.some(Boolean), gearReady = can.gear > 0;
  setReady('heroes', 'Heroes', badgeText(can));
  if (gearReady) maybeHint('gold', 'heroes', foundReady ? 'You found gear! Tap Heroes to equip it.' : 'Enough gold for an upgrade! Tap Heroes.');
  if (hintTimer && performance.now() > hintTimer) hideHint();
  if (need && playing && !s.label) { encounter.hidden = false; encounter.textContent = 'Your heroes need upgrades'; encounter.classList.add('boss'); }
  // [jobs] unlocks as soon as they are met, spending Star Shards where a job costs any
  const spentBefore = jobsState(game).attuned;
  const fresh = refreshUnlocks(game);
  if (fresh.length) {
    const many = fresh.length > 1, spent = jobsState(game).attuned - spentBefore;
    showWorldNotice({
      title: `New job${many ? 's' : ''}: ${fresh.map(id => jobOf(JOB_INDEX[id]).name).join(', ')}`,
      detail: `${spent ? `${shardText(spent)} spent. ` : ''}Heroes can take ${many ? 'them' : 'it'} on the Heroes screen in a town.`,
      tone: 'level',
    });
    // The toast can be missed or dropped: the Journal keeps each unlock.
    for (const id of fresh) {
      const cost = jobOf(JOB_INDEX[id]).unlock?.shards;
      jot(jobOf(JOB_INDEX[id]).name, `New job unlocked${cost ? ` (${shardText(cost)} spent)` : ''}.`);
    }
    save();
    refreshJobsWindow();
    if (panel === 'heroes') {   // the shard count and job rows changed
      redrawHeroes();
    }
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
  if (panel === 'heroes') { updateHeroes(); updateGear(); }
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

/**
 * 2026-12-11 (Todd: the KO sled was half hidden behind the tab bar): tell the World how many canvas
 * rows the HUD (top) and the tab bar (bottom, with the steering hint when shown) cover, so the sled
 * is kept in the band between them. The canvas already stops above the system navigation bar.
 */
let chromeAt = -1e9;
function measureWorldChrome(now = performance.now()) {
  if (now - chromeAt < 1000) return;
  chromeAt = now;
  const c = canvas.getBoundingClientRect();
  if (c.height <= 0) return;
  const rows = 320 / c.height;
  const mast = document.querySelector('.masthead')?.getBoundingClientRect();
  const tabs = document.querySelector('.tabs')?.getBoundingClientRect();
  const steer = steerBar.style.visibility === 'hidden' ? null : steerBar.getBoundingClientRect();
  const held = holdChip.hidden ? null : holdChip.getBoundingClientRect();
  const navTop = Math.min(tabs?.top ?? c.bottom, steer && steer.height > 0 ? steer.top : Infinity, held && held.height > 0 ? held.top : Infinity);
  world.setChrome(mast ? (mast.bottom - c.top) * rows : 0, (c.bottom - navTop) * rows);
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
  if (panel === 'armory' && name !== 'armory') { armoryOpen = null; world.shopHold = 0; }   // t381u: the party walks on
  if (panel === 'map' && name !== 'map') { world.scout.handoff.closed(); analytics.mapClose(); }   // [analytics] map_close
  panel = name;
  analytics.screen(name);
  if (name === 'map') analytics.mapOpen('other');   // [analytics] ignored when an entry point already opened it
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
  if (!sheet.open) {
    sheet.show();
    // System Back / Escape close the sheet (the away report swallows Back until it is claimed).
    releaseSheet?.();
    releaseSheet = pushBack({ name: 'sheet', close: closeSheet, blocking: () => panel === 'away' });
  }
}
let releaseSheet: (() => void) | null = null;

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
function poolBar(id: string, label: string) {
  const top = node('div', 'pool-bar');
  const pool = node('div', 'pool');
  const num = node('strong', '', format(game.gold));
  num.id = id;
  pool.append(PixelIcon('coin'), num, node('small', '', label));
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

// ---- Heroes ----------------------------------------------------------------------
/** Redraw the open Heroes screen, and the Hero screen over it, where they are. */
function redrawHeroes() {
  if (panel === 'heroes') {
    const top = content.scrollTop;
    showHeroes();
    content.scrollTop = top;
  }
  heroView?.refresh();
}

/**
 * Every hero who levelled since the last look, wherever the XP came from (a fight, a quest, time away,
 * a pack: economy.shareXp). It shows on the heroes in the world (levelFloat.ts), never as a message; with
 * the Heroes screen open, on the hero's card.
 */
function noteLevelUps() {
  if (!playing) return;
  if (game.heroes.some((h, i) => h.level !== toldLevels[i])) {
    const before = toldLevels;
    toldLevels = game.heroes.map(h => h.level);
    const ups = game.heroes.map((h, i): LevelUp => ({
      hero: i, who: heroNames[i], level: h.level,
      learned: [
        ...afterLevelUp(game, i).map(a => a.name),
        ...skillList(h.job).filter(s => s.level > before[i] && s.level <= h.level).map(s => s.name),
        ...spellRankUps(game, i, before[i]),
      ],
    })).filter(u => u.level > before[u.hero]);
    if (ups.length) {
      let cost = 0;
      for (const u of ups) for (let l = before[u.hero]; l < u.level; l++) cost += levelCost(l);
      analytics.levelUps(before, toldLevels, game.heroes.map(h => jobs[h.job].name), 'auto', cost);
      moments.note(ups.length === 1 ? say.levelUp(ups[0].who, ups[0].level) : say.levelUp(), Date.now(), 'minor', 'level_up');   // [share]
      save();
      if (panel === 'heroes' && sheet.open) {
        sfx('levelup');
        redrawDoll();
        heroView?.refresh();
        if (ups.some(u => u.hero === dollHero())) document.querySelector('.hero-card')?.classList.add('just-forged');
      } else levelsToShow = mergeLevelUps(levelsToShow, ups);
    }
  }
  if (levelsToShow.length && !sheet.open && !classScene && world.showLevelUps(levelsToShow)) {
    levelsToShow = [];
    sfx('levelup');
  }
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
      redrawHeroes();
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
    gearDetail,
    changeJob: k => openJobPicker(jobsUi(), k),
    spellText: k => {
      const h = game.heroes[k], known = skillList(h.job).filter(s => s.level <= h.level), next = skillList(h.job).find(s => s.level > h.level);
      return { known: known.length ? known.map(s => s.name).join(', ') : 'None yet', next: next ? `Learns ${next.name} at Lv ${next.level}` : undefined };
    },
    sound: s => sfx(s),
    onClose: () => { heroView = null; redrawHeroes(); },
  }, i);
  sfx('select');
}

let heroXpShown = 0;   // game.xpTotal the open Heroes / Hero screens show
function updateHeroes() {
  if (heroXpShown === game.xpTotal) return;
  heroXpShown = game.xpTotal;
  game.heroes.forEach((_, i) => {
    const box = document.getElementById(`xp-${i}`);
    if (box) setXpMeter(box, heroXp(game, i));
  });
  heroView?.refresh();
}

// ---- Gear (spend gold) -------------------------------------------------------------
// t397u: a big picture per hero (ui/gearDollView.ts), items where they are worn: pick one, upgrade it
// (tiers are bought at the armories, t381u); its name opens the detail sheet.
function upgradeRow(i: number) {
  const row = game.gear[i];
  const look = gearLevel(row), from = { ...row }, cost = upgradeCost(i, row);
  if (!upgrade(game, i)) return;
  tele.gearUpgrade(game, i, cost, 1, 'single');
  sfx('upgrade');
  if (Math.floor(gearLevel(row) / 5) !== Math.floor(look / 5)) showNotice({ title: 'Reforged!', detail: 'A new look for a stronger item.', gear: i, tone: 'loot' });
  save();
  refreshHud();
  redrawDoll(i);
  heroView?.refresh();
}

/** Found-gear cards above the doll (ui/foundGearView.ts): equip one, or "Equip all best" like the old button did. */
function foundDeps(): FoundGearDeps {
  return {
    picture: (slot, tier) => gearPicture(slot, { ...game.gear[slot], tier }),
    name: (slot, tier) => gearName(slot, { ...game.gear[slot], tier }),
    portrait: heroPortrait,
    cards: () => foundCards(game),
    equip: equipFoundCard,
    equipAll: () => {
      const found = stashed(game);
      for (const i of found) { const gs0 = tele.gearScore(game); if (equipFound(game, i)) tele.equip(game, i, gs0, 'manual'); }
      sfx('loot');
      showNotice({ title: 'Found gear equipped', detail: 'Higher tiers: more attack, speed and HP.', gear: found[0], tone: 'loot' });
      save();
      showHeroes();
      refreshHud();
    },
    showHero: h => { if (panel === 'heroes') { document.querySelector('.doll-wrap')?.replaceWith(gearDoll(dollDeps(), h)); updateGear(); } },
  };
}

/** Equip one found item from its card: the doll jumps to that hero, their changed stats pop up. */
function equipFoundCard(i: number) {
  const hero = Math.floor(i / 3);
  const deltas = statDeltas(game, i, game.stash?.[i] ?? 0);
  const gs0 = tele.gearScore(game);
  if (!equipFound(game, i)) return;
  tele.equip(game, i, gs0, 'manual');
  sfx('loot');
  save();
  refreshHud();
  const sec = document.querySelector('.found-gear'), next = foundGear(foundDeps());
  if (sec) next ? sec.replaceWith(next) : sec.remove();
  document.querySelector('.doll-wrap')?.replaceWith(gearDoll(dollDeps(), hero));
  document.getElementById('row-' + i)?.classList.add('just-forged');
  updateGear();
  statPop(document.querySelector('.doll-hero'), deltas);
}

function equipRow(i: number) {
  const gs0 = tele.gearScore(game);
  if (!equipFound(game, i)) return;
  tele.equip(game, i, gs0, 'manual');
  sfx('loot');
  save();
  refreshHud();
  redrawDoll(i);
  heroView?.refresh();
}

function dollDeps(): GearDollDeps {
  return {
    game,
    heroName: h => heroNames[h],
    card: h => heroCard(heroCardModel(game, h), { open: openHero }),
    banner: h => heroBanner(heroCardModel(game, h), { open: openHero }),
    portrait: heroPortrait,
    gearPicture: i => gearPicture(i),
    gearName: i => gearName(i),
    rarityColor: i => rarityOf(game.gear[i].tier).color,
    upgrade: upgradeRow,
    equip: equipRow,
    detail: gearDetail,
    reveal: () => bestReveal,
  };
}
/** Gear row i as it looks now ("Upgrade best" shows it beside the new look). */
const itemLook = (i: number): ItemLook => ({ picture: gearPicture(i), name: gearName(i), color: rarityOf(game.gear[i].tier).color, tier: game.gear[i].tier, level: game.gear[i].level });

/** Re-render the doll in place (keeps the scroll), flashing the slot that changed. */
function redrawDoll(changed?: number) {
  const old = document.querySelector('.doll-wrap');
  if (!old || panel !== 'heroes') return;
  old.replaceWith(gearDoll(dollDeps(), dollHero()));
  if (changed !== undefined) document.getElementById(`row-${changed}`)?.classList.add('just-forged');
  updateGear();
}

/** Item detail sheet (Gear doll and Hero view): everything about the item, with the same button. */
function gearDetail(i: number) {
  const m = PixelModal(gearName(i), { className: 'gear-detail' });
  m.body.append(...gearDetailsView(gearDetails(game, i), gearPicture(i)));
  const st = slotButton(game, i);
  const b = button(st.kind === 'upgrade' ? `Upgrade · ${st.text} gold` : st.text, st.kind === 'equip' ? 'gold-button' : 'buy', () => {
    if (st.kind === 'equip') equipRow(i); else upgradeRow(i);
    m.close();
  });
  b.disabled = st.disabled;
  m.body.append(b);
}

// ---- t381u: armories are real town shops (bigworld/armories.ts) ----------------------------------
/** The Heroes screen's pointer to the next armory: a chip that finds it on the map (the walk is in its label). */
function armoryChip() {
  const next = world.nextArmory();
  if (!next) return null;
  const hint = armoryHintText(next, etaSeconds(game.seed, world.pos, next.place.p, 10, partyLevel(game)));
  const chip = button(`Tier ${next.tier} armory: ${next.place.name} ›`, 'chip', () => { mapSelected = next.place.id; showMap(); });
  chip.classList.add('stat-chip', 'cc-chip');
  chip.title = `${hint.title}. ${hint.detail}`;
  chip.setAttribute('aria-label', `${chip.title} Find on Map`);
  return chip;
}

/** Armory shop sheet (FF-style): the keeper's line, NEW on a first visit, Tier N stock for every hero. */
let armoryOpen: { tier: number; town: string; keeper: string; line: string; first: boolean; discount?: number } | null = null;
function showArmory(shop = armoryOpen) {
  if (!shop) return;
  armoryOpen = shop;
  showSheet('armory', `${shop.town} Armory`);
  const head = node('div', `armory-banner${shop.first ? ' fresh' : ''}`);
  head.append(node('strong', '', `${shop.first ? 'NEW! ' : ''}Tier ${shop.tier} gear${shop.discount ? ` · ${Math.round(shop.discount * 100)}% off for friends` : ''}`), node('small', '', `${shop.keeper}: \u201c${shop.line}\u201d`));
  content.append(poolBar('pool-gold', 'gold to spend'), head);
  const stock = armoryStock(game, shop.tier, shop.discount ?? 0);
  game.heroes.forEach((h, hero) => {
    const label = node('h2', 'hero-label', heroNames[hero]);
    label.append(node('span', '', jobs[h.job].name));
    content.append(label);
    const row = node('div', 'armory-hero');
    row.append(heroPortrait(hero));
    const list = node('div', 'armory-items');
    for (let k = 0; k < 3; k++) {
      const slot = hero * 3 + k, item = stock.find(x => x.slot === slot);
      const cur = game.gear[slot];
      const line = node('div', 'armory-item');
      if (!item) {
        line.append(gearPicture(slot), node('small', '', `${gearName(slot)} · Tier ${cur.tier}: as good as it gets here`));
      } else {
        const next = { ...cur, tier: shop.tier };
        const card = itemCard(game, slot, shop.tier, gearName(slot, next), '');
        const text = node('div', '');
        text.append(node('strong', '', card.name), node('small', '', `${slots[slot % 3]} · ${card.stats} · Lv ${cur.level} kept`));
        const buy = button(`${format(item.price)}\u00a0G`, 'buy', () => {
          const gs0 = tele.gearScore(game);
          if (!buyAt(game, slot, shop.tier, shop.discount ?? 0)) return;
          tele.armoryBuy(game, slot, shop.tier, item.price, 'manual', gs0);
          sfx('loot');
          showNotice({ title: `${card.name}!`, detail: `Tier ${shop.tier} for ${heroNames[hero]} · level ${cur.level} kept.`, gear: slot, tone: 'loot' });
          save(); refreshHud(); showArmory();
        });
        buy.disabled = game.gold < item.price;
        buy.setAttribute('aria-label', `Buy ${card.name} for ${heroNames[hero]}, ${item.price} gold`);
        line.append(gearPicture(slot, next), text, buy);
      }
      list.append(line);
    }
    row.append(list);
    content.append(row);
  });
  content.append(node('p', 'panel-meta', 'Bought gear is equipped at once; the upgrade level is kept. The party waits at the counter while the shop is open.'));
}

function updateGear() {
  if (!document.getElementById('pool-gold')) return;
  setPool('pool-gold', game.gold);
  const best = bestUpgrade(game);
  game.gear.forEach((_, i) => {
    const b = document.getElementById(`buy-${i}`) as HTMLButtonElement | null;
    if (b) b.disabled = slotButton(game, i).disabled;
    const tag = document.getElementById(`row-${i}`);
    tag?.classList.toggle('best', i === best);
    tag?.classList.toggle('can', !slotButton(game, i).disabled);
  });
  byId<HTMLButtonElement>('upgrade-best').disabled = bestRun !== null || (best < 0 && !stashed(game).length);
}

// ---- "Upgrade best" as a visible run across the party (Todd, 2026-12-12) -----------------------
/** Set while the run plays; a tap anywhere sets skip (the rest finishes at once, nothing is lost). */
let bestRun: { skip: boolean; wake: (() => void) | null } | null = null;
/** The item the run is showing (every re-render of the doll keeps its spotlight and before/after bar). */
let bestReveal: Reveal | null = null;
/** Cue (the old look) and hold (the new one) per item; the shorter ones when more than BEST_MANY items change. */
const BEST_CUE_MS = [800, 600], BEST_HOLD_MS = [900, 650], BEST_MANY = 6, BEST_SAME_MS = 350, BEST_PAGE_MS = 250;
const bestWait = (run: NonNullable<typeof bestRun>, ms: number) => run.skip ? Promise.resolve() : new Promise<void>(res => {
  const t = setTimeout(res, ms);
  run.wake = () => { clearTimeout(t); res(); };
});
/** Do every step still to come now, without the show (a tap, the Heroes screen closing, the app going away). */
function finishBestRun() {
  if (!bestRun) return;
  bestRun.skip = true;
  bestRun.wake?.();
}

function refreshFound() {
  const sec = document.querySelector('.found-gear'), next = foundGear(foundDeps());
  if (sec) next ? sec.replaceWith(next) : sec.remove();
}

/**
 * Starting on the hero shown, one item at a time: a spotlight closes in on the item while it still has
 * its old look (the bar shows that look beside an empty frame), then it is equipped and levelled, flashes,
 * and the bar holds old and new side by side. Then the hero's next item, the next hero, and so on through
 * the party; it stays on the last one. A hero with nothing to do gets an "Already best" note for a moment.
 * A tap or leaving the screen does the rest at once. Each item is the plain economy step (planBestParty /
 * bestItems / applyBestStep), so the total is what Upgrade best always gave.
 */
async function runBestParty() {
  if (bestRun) return;
  const steps = planBestParty(game, dollHero());
  if (!steps.some(s => s.equips.length || s.levels.length)) {
    sfx('upgrade');
    showNotice({ title: 'Already best', detail: 'Nothing to equip, and no upgrade you can afford yet.' });
    return;
  }
  const run = { skip: false, wake: null as (() => void) | null };
  bestRun = run;
  let spentTotal = 0, upgradesTotal = 0, equippedTotal = 0;
  const onDown = (e: Event) => {
    finishBestRun();
    // A tap that closes the screen (X, outside it, the World tab) closes it at once; the upgrades still land.
    if (e.target instanceof Element && e.target.closest('#close-sheet, #' + scrim.id + ', #world-tab')) closeSheet();
    // The tap that skips must not also press whatever is under it.
    const stop = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
    document.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', stop, true), 600);
  };
  document.addEventListener('pointerdown', onDown, { capture: true, once: true });
  updateGear();
  const note = node('div', 'best-note');
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');
  document.querySelector('.doll-wrap')?.before(note);
  try {
    let paged = false;
    // False once they tapped or left the screen: the rest is done without the show.
    const watching = () => { if (panel !== 'heroes' || !sheet.open) run.skip = true; return !run.skip; };
    const quick = steps.flatMap(bestItems).length > BEST_MANY ? 1 : 0;
    for (const step of steps) {
      const hero = step.hero, name = heroNames[hero], items = bestItems(step);
      if (watching() && paged) {
        bestReveal = null;
        document.querySelector('.doll-wrap')?.replaceWith(gearDoll(dollDeps(), hero));
        updateGear();
        await bestWait(run, BEST_PAGE_MS);
      }
      paged = true;
      if (!items.length && watching()) {
        note.textContent = name + ': already best';
        note.classList.add('same');
        await bestWait(run, BEST_SAME_MS);
      }
      let spent = 0, upgrades = 0;
      for (const it of items) {
        const row = it.equips[0] ?? it.levels[0].slot;
        let reveal: Reveal | null = null;
        if (watching()) {
          bestReveal = reveal = { row, before: itemLook(row), since: performance.now() };
          redrawDoll();
          note.textContent = `${name}: ${reveal.before.name}…`;
          note.classList.remove('same');
          await bestWait(run, BEST_CUE_MS[quick]);
        }
        const gs0 = tele.gearScore(game), r = applyBestStep(game, it);
        for (const i of r.equipped) tele.equip(game, i, gs0, 'manual');
        spent += r.spent; upgrades += r.upgrades; equippedTotal += r.equipped.length;
        if (!watching() || !reveal) continue;
        reveal.after = itemLook(row);
        save();
        refreshHud();
        refreshFound();
        redrawDoll(row);
        note.textContent = `${name}: ${revealText(reveal)}`;   // the bar names the item
        sfx(r.equipped.length ? 'loot' : 'upgrade');
        await bestWait(run, BEST_HOLD_MS[quick]);
      }
      if (upgrades) tele.gearUpgrade(game, null, spent, upgrades, 'best');
      spentTotal += spent; upgradesTotal += upgrades;
    }
  } finally {
    document.removeEventListener('pointerdown', onDown, true);
    bestRun = null;
    bestReveal = null;
    note.remove();
    save();
    refreshHud();
    if (panel === 'heroes' && sheet.open) { gearDoll(dollDeps(), steps[steps.length - 1].hero); showHeroes(); }   // stays on the last hero
    if (upgradesTotal || equippedTotal) {
      sfx('upgrade');
      const parts = [equippedTotal ? equippedTotal + ' found item' + (equippedTotal > 1 ? 's' : '') + ' equipped' : '', upgradesTotal ? upgradesTotal + ' upgrade' + (upgradesTotal > 1 ? 's' : '') + ' forged' : ''].filter(Boolean);
      showNotice({ title: parts.join(' · '), detail: 'The best gear for the whole party.' });
    }
  }
}

/** Heroes and their gear on one screen (Todd 2026-12-27): pick a hero, see their stats, upgrade what they wear. */
function showHeroes() {
  const note = document.querySelector('.best-note');   // a job unlocked while "Upgrade best" plays redraws the screen: its caption stays
  showSheet('heroes', 'Heroes');
  const top = poolBar('pool-gold', 'gold');
  const best = button('Upgrade best', 'gold-button small', () => { void runBestParty(); });
  best.id = 'upgrade-best';
  top.append(best);
  // No look gallery or 'new shape every N levels' explainer: new looks are a surprise when reached.
  content.append(top);
  const foundSec = foundGear(foundDeps());   // 2026-12-12: one card per found item (what, who, stat changes)
  if (foundSec) content.append(foundSec);
  if (note) content.append(note);
  content.append(gearDoll(dollDeps()));   // one hero at a time, big, with the gear where it is worn
  // Star Shards, class change and the "?" about levels and jobs. The first chip says how much the lands
  // here still teach (Todd 2026-12-11: no level cap, a falloff).
  const strip = jobsStrip(jobsUi()), here = xpHereInfo(game);
  strip.firstElementChild!.after(iconChip({ node }, 'up', here.short, here.hint));
  const armory = armoryChip();   // t381u: tiers are bought at the armories now
  if (armory) strip.prepend(armory);
  content.append(strip);
  updateGear();
  close.focus();
}

// ---- Map ---------------------------------------------------------------------------
// ---- Map: the globe + known places (Big World, rev 7 design §11) ----------------------------
const KIND_LABEL: Record<string, string> = {
  town: 'Town', port: 'Port', dungeon: 'Dungeon', landmark: 'Landmark', shard: 'Star Shard',
  lair: 'Guardian', island: 'Island', wreck: 'Wreck', marvel: 'Sea marvel', castle: 'Castle', wonder: 'Wonder',
  cave: 'Cave', tower: 'Tower', shrine: 'Shrine', ruins: 'Ruins', volcano: 'Volcano', camp: 'Castle camp', spring: 'Spring',
};
const TIER_LABEL: Record<string, string> = { hamlet: 'Hamlet', town: 'Town', city: 'Walled city' };
const FILTERS: [string, string[]][] = [
  ['All', []], ['Camps', ['camp']], ['Towns', ['town', 'port', 'castle']], ['Dungeons', ['dungeon', 'cave', 'tower', 'volcano', 'ruins']],
  ['Castles', ['castle', 'ruins']], ['Other', ['spring', 'shrine', 'landmark', 'marvel', 'island', 'wonder', 'wreck', 'shard', 'lair']],
];
/** Distance groups for the list, by idle travel time. */
const ETA_GROUPS: [number, string][] = [[86400, 'Within a day'], [5 * 86400, 'A few days away'], [14 * 86400, 'Up to two weeks'], [Infinity, 'Far lands']];
interface MapEntry {
  id: string; name: string; kind: string; tier?: PlaceTier; p: V3; region: number;
  visited: boolean; rumoured: boolean; catalog: boolean; danger: number;
  /** When the party was there (journal), if it was. */
  at?: number;
  /** 2026-12-10 globe fog: a catalog place not yet known, in a region the party has been to (seen from afar)… */
  sighted?: boolean;
  /** Named by a map found inside a landmark (area-map.ts), not reached yet: its own mark, not the '?' of a rumour. */
  mapped?: boolean;
  /** …or under the clouds (only its outline shows, and the card keeps its secrets). */
  shrouded?: boolean;
}
let mapView: GlobeView | null = null;
/**
 * 2026-12-13 (Todd: "make it really clear where I'm going ... and what the path is to get there"):
 * the way to the destination on the Map (bigworld/maproute.ts). Planned once per destination and kept
 * across openings; the Map frames the party and the destination each time it is opened.
 */
let mapRoute: { seed: number; r: MapRoute } | null = null;
const theMapRoute = () => (mapRoute?.seed === game.seed ? mapRoute : (mapRoute = { seed: game.seed, r: new MapRoute(() => coarsePlanner(game.seed)) })).r;
let mapFrameNext = false;
/** The destination the route goes to (none while resting in an explored area, or looking round an airship stop). */
const routeDest = () => { const d = world.lookingRound ? null : game.world?.dest; return d && Array.isArray(d.p) && d.id !== 'explore:rest' ? { id: d.id, name: d.name, p: d.p as V3 } : null; };
/** Fit the party, the destination and the route ahead in the view (with room for the labels). */
function frameMapRoute(view: GlobeView) {
  const d = routeDest();
  if (!d) return null;
  const r = theMapRoute(), { route } = r.ahead(world.pos);
  const pts: V3[] = [world.pos, d.p];
  for (let i = 0; i < route.length; i += 4) pts.push(route[i]);
  return frameRoute(pts, viewW(view), viewH(view), 30, ZOOM_MIN, 4096);
}
/** The Map follows the party (set by the Party button, cleared by a drag or Home); kept across reopenings. */
let mapFollow = false;
let mapFilter = 'All';
let mapSelected: string | undefined;
// ETA cache: recomputed when the party has moved on (route sampling costs a little per place).
let etaFrom: V3 | null = null;
const etaCache = new Map<string, number>();
function etaTo(e: MapEntry) {
  if (!etaFrom || angle(etaFrom, world.pos) * RADIUS > 400) { etaFrom = world.pos; etaCache.clear(); }
  let t = etaCache.get(e.id);
  if (t === undefined) { t = etaSeconds(game.seed, world.pos, e.p, 10, partyLevel(game)); etaCache.set(e.id, t); }
  return t;
}

/** Every place the party knows of: catalog places visited or heard of, then minor sights from the journal. */
function mapEntries(): MapEntry[] {
  const ex = world.explorer, seed = game.seed, spawn = world.planet.spawn;
  const out: MapEntry[] = [];
  for (const q of placesOf(seed)) {
    const visited = ex.known(q.id), rumoured = !visited && ex.rumored(q.id);
    if (!visited && !rumoured) continue;
    out.push({ id: q.id, name: q.name, kind: q.kind, tier: q.tier, p: q.p, region: q.region, visited, rumoured, catalog: true, danger: placeDanger(seed, q), at: visited ? ex.journal.find(x => x.id === q.id)?.at : undefined });
  }
  // Castle camps: unlocked checkpoints, and camps heard of nearby (camps.ts).
  const open = new Set(game.world?.camps ?? []);
  // Field camps: those reached, and the ones around the party (their smoke shows from afar).
  const around = new Set(fieldCampsNear(seed, world.pos, 2500));
  const field = new Set([...around, ...[...open].filter(isFieldCampId).map(id => campById(seed, id)!).filter(Boolean)]);
  for (const c of [...campsOf(seed), ...field]) {
    const visited = open.has(c.id), rumoured = !visited && (around.has(c) || ex.rumored(c.id));
    if (!visited && !rumoured) continue;
    out.push({ id: c.id, name: c.name, kind: 'camp', p: c.p, region: c.region, visited, rumoured, catalog: true, danger: c.danger, at: visited ? ex.journal.find(x => x.id === c.id)?.at ?? 0 : undefined });
  }
  for (const j of ex.journal) {
    if (j.id.startsWith('pl:') || isCampId(j.id)) continue;
    out.push({ id: j.id, name: j.name, kind: j.kind, p: j.p, region: j.region, visited: true, rumoured: false, catalog: false, danger: danger(seed, j.p, spawn), at: j.at });
  }
  // (Not the ones been to whose journal line has since dropped out.)
  for (const q of game.world?.mapped ?? []) if (!arrivalSeen(game, q.id)) {
    out.push({ ...q, visited: false, rumoured: true, mapped: true, catalog: false, danger: danger(seed, q.p, spawn) });
  }
  return dedupePlaces(out);
}

/** 2026-12-10: tall places (castles, towers, volcanoes, walled cities, ruins) show through the clouds. */
const TALL = new Set(['castle', 'ruins', 'tower', 'volcano']);
/**
 * Places the party has not heard of yet but could find by looking: in a region it has been to, the
 * place itself (spotted from afar); under the clouds, only the outline of something tall. The final
 * dungeon never shows through the clouds (the red glow is all there is of it).
 */
function mapSights(entries: MapEntry[]): MapEntry[] {
  const ex = world.explorer, seed = game.seed, have = new Set(entries.map(e => e.id)), out: MapEntry[] = [];
  for (const q of placesOf(seed)) {
    if (have.has(q.id)) continue;
    const seen = ex.regionSeen(q.region);
    if (!seen && (q.story === 'final' || !(TALL.has(q.kind) || q.tier === 'city'))) continue;
    out.push({ id: q.id, name: shownName(game, q), kind: q.kind, tier: q.tier, p: q.p, region: q.region, visited: false, rumoured: false, catalog: true, danger: placeDanger(seed, q), sighted: seen, shrouded: !seen });
  }
  return out;
}
/** Is a spot under the World Map's clouds (not yet explored)? */
const underCloud = (p: V3, region: number) => !world.explorer.regionSeen(region) && cloudFog(game.seed).coverAt(p) > 0.45;
/** Where the red glow beats (the Starforge, the final dungeon at the far side of the world). */
const glowSite = () => placeById(game.seed, STARFORGE_ID)?.p;
/** Bring the cloud mask up to date with where the party has been. */
function updateFog() {
  const fog = cloudFog(game.seed), ex = world.explorer, w = game.world, pos = world.pos;
  const clear: V3[] = [pos, ...(w?.trail ?? []), ...ex.journal.map(j => j.p)];
  fog.update(id => ex.regionSeen(id), `${w?.regions ?? ''}|${w?.trail?.length ?? 0}|${ex.journal.length}|${pos.map(v => Math.round(v * 60)).join()}`, clear);
  return fog;
}
/** Names of the regions the party has been to, for the globe. */
const seenRegions = () => world.planet.regions.filter(r => world.explorer.regionSeen(r.id)).map(r => ({ p: r.p, name: r.name, sea: r.sea }));

/** Cluster rank: the selected place, then armories, cities, towns and ports, castles, the rest. */
const RANK: Record<string, number> = { camp: 4, town: 5, port: 5, castle: 4, dungeon: 3, volcano: 3, tower: 2, cave: 2, ruins: 2, shrine: 1 };
/** t391u: what could send the party somewhere: the next armory, active quests, the Walk there goal. */
function mapReasons(): Reasons {
  const next = world.nextArmory();
  return {
    armory: next ? { id: next.place.id, tier: next.tier } : undefined,
    quests: (quests?.system.quests ?? []).filter(q => q.state === 'active').map(q => ({ title: q.title, id: questStep(q)?.targetId, p: questStep(q)?.p })),
    dest: game.world?.dest,
  };
}
/** t416u: monsters around a place the party has not met yet (its region's Bestiary page). */
const unmet = (e: MapEntry) => { const r = world.planet.regions[e.region]; return r ? placeMonsters(game, r, e.id) : null; };
/** Sights are drawn from these zooms: spotted places, then outlines under the clouds. */
const SIGHT_ZOOM = 10, SHROUD_ZOOM = 14;
/** Places named by a found map lie some 100 tiles apart: drawn once there is room between them. */
const MAPPED_ZOOM = 768;
/** Which marker set a zoom wants (the markers are rebuilt when it changes). */
const markerBucket = (z: number) => (z >= MAPPED_ZOOM ? 8 : 0) + (z >= 16 ? 4 : 0) + (z >= SHROUD_ZOOM ? 2 : 0) + (z >= SIGHT_ZOOM ? 1 : 0);
function globeMarkers(entries: MapEntry[], zoom: number, sights: MapEntry[] = []): GlobeMarker[] {
  const power = partyPower(game), why = mapReasons();
  const far: GlobeMarker[] = [];
  for (const e of sights) {
    if (e.shrouded ? zoom < SHROUD_ZOOM : zoom < SIGHT_ZOOM) continue;
    far.push(e.shrouded
      ? { id: e.id, p: e.p, glyph: glyphName(e.kind, e.tier), shroud: true, rank: -1 }
      : { id: e.id, p: e.p, label: e.name, glyph: glyphName(e.kind, e.tier), faint: false, armory: armoryAt(game.seed, e.id)?.tier, rank: (RANK[e.kind] ?? 0) + (e.tier === 'city' ? 1 : 0) - 1 });
  }
  return far.concat(entries.filter(e => e.catalog || e.id === mapSelected || zoom >= (e.mapped ? MAPPED_ZOOM : 16)).map(e => {
    const arm = e.catalog ? armoryAt(game.seed, e.id)?.tier : undefined;
    const mark = placeMark(e, whyGo(e.id, e.p, why));
    return {
      id: e.id, p: e.p, label: e.name, small: e.mapped,
      glyph: mark === 'goal' ? 'goal' : mark === 'rumour' && !e.mapped ? 'rumour' : glyphName(e.kind, e.tier),
      tint: e.catalog ? undefined : KIND_COLOR[e.kind as keyof typeof KIND_COLOR],
      ring: e.catalog && mark === 'visited' ? DANGER_COLOR[dangerTier(e.danger, power)] : undefined,
      dim: mark === 'visited', armory: arm,
      beasts: mark === 'visited' && (unmet(e)?.unseen ?? 0) > 0, // [t416u] been there, still monsters to find
      rank: (mark === 'goal' ? 20 : 0) + (arm ? 10 : 0) + (e.tier === 'city' ? 1 : 0) + (RANK[e.kind] ?? 0) + (e.catalog ? 2 : 0),
    };
  }));
}
/** t385u: a tapped spot on the globe (not a place), kept while the Map is reopened. */
let mapSpot: Spot | null = null;
/** 2026-12-20 (Todd: "I don't know where my airship is"): the parked airship or docked ship, picked on the Map. */
type MapVehicle = 'airship' | 'ship';
let mapVehicle: MapVehicle | null = null;
const VEHICLE_TEXT = { airship: { title: 'Your airship', dest: 'The airship', lies: 'Parked' }, ship: { title: 'Your ship', dest: 'The ship', lies: 'Docked' } } as const;
/** Where a vehicle waits for the party (null: not owned yet, or the party is in it). */
function vehicleAt(v: MapVehicle): V3 | null {
  const w = game.world;
  if (v === 'airship') return w?.airship?.p ?? null;
  return w?.ship && !w.voyage ? w.ship.p : null;
}
const mapVehicles = () => (['airship', 'ship'] as const).flatMap(v => { const p = vehicleAt(v); return p ? [{ v, p }] : []; });
/** Picked from the list below the globe: scroll the globe (and its card) back into view. */
let mapReveal = false;
/** Which edge of the globe the tapped-spot card sits on (kept between redraws so it does not jump). */

/** t391u: Map preferences kept in the save (the marker key has been seen). */
const mapUi = (g: typeof game) => moduleState<{ legend: boolean }>(g, 'mapui', 1, { legend: false });
let legendOpen = false;
// ---- 2026-12-10: the full-screen World Map (Todd: "almost like Google Earth") ----
/** Full screen: the globe edge to edge, floating controls, the place card at the bottom. */
let mapFull = false;
/** The place search in full screen (null: closed). */
let mapSearch: string | null = null;
/** A place picked by a tap or a search, to fly to once the map has re-rendered. */
let pendingFly: V3 | null = null;
let releaseFull: (() => void) | null = null;
/** Two fingers must turn this far (radians) before the globe turns with them, so a plain pinch keeps it level. */
const TWIST_MIN = 0.14;
/** CSS pixels per map pixel in full screen (the same chunky pixels as the panel, and cheap to draw). */
const FULL_PX = 3;
/** 2026-12-11: the full-screen map was just pulled out of the world (zoom-in entrance, return hint). */
let mapEnter: 'pinch' | null = null;
/** The map is fading out into the world (a pinch in past its closest view). */
let leavingMap = false;
/** 2026-12-22: the zoom the world handed the map over at (0: the map was opened some other way). */
let mapFromWorld = 0;
/** How far ahead of the party (tiles) the view's centre still is after that; following eases it to nothing. */
let mapLead = 0;
/** The map is flying back to the view the camera left, to turn into the world there: nothing redraws it meanwhile. */
let mapHoming = false;
/** The full-screen map's shape and the party's place in it at the handoff, for the window as it is now. */
const handoffShape = () => mapShape(canvas.getBoundingClientRect(), innerWidth, innerHeight, FULL_PX);
/** The map's terrain round the party, laid over the ground while the camera rises to the map (mapfade.ts). */
const mapSheets = new MapSheets({
  render(v) {
    const px = new Uint32Array(viewW(v) * viewH(v));
    return { px, missing: renderTerrain({ data: new Uint8ClampedArray(px.buffer) }, v, sheetScene(v)) };
  },
  start(v) {
    const terrain = globeTerrain(game.seed), w = new Warmer(terrain, () => warmMapView(terrain, v, [{ w: viewW(v), h: viewH(v) }], v.zoom));
    const px = new Uint32Array(viewW(v) * viewH(v));
    let it: ReturnType<typeof terrainSteps> | null = null;
    return () => {
      if (!w.step(3)) return null;
      it ??= terrainSteps({ data: new Uint8ClampedArray(px.buffer) }, v, sheetScene(v));
      for (const end = performance.now() + 4; ;) {
        const r = it.next();
        if (r.done) return { px, missing: r.value };
        if (performance.now() >= end) return null;
      }
    };
  },
});
function sheetScene(v: GlobeView): GlobeScene {
  const entries = mapEntries();
  return {
    explorer: world.explorer, terrain: globeTerrain(game.seed), party: world.pos, heading: world.heading, pole: world.intendedPole, spawn: world.planet.spawn,
    markers: globeMarkers(entries, v.zoom, mapSights(entries)), time: performance.now() / 1000, fog: updateFog(), glow: glowSite(),
  };
}
let mapFadeCss = 0;
/** Each frame: the map's terrain is got ready as the camera climbs, and the HUD fades as the map takes over. */
function stepMapFade(now: number) {
  const sc = world.scout, over = !world.interior && (panel === '' || leavingMap);
  if (over && sc.level > 3) {
    const box = canvas.getBoundingClientRect();
    if (box.width && box.height) { sc.aspect = boxAspect(box); mapSheets.step(sc.level, world.pos, world.viewUp, handoffShape(), world.planet.spawn, now); }
  }
  const css = over ? Math.round(sc.fade * 50) / 50 : 0;
  if (css !== mapFadeCss) { mapFadeCss = css; root.style.setProperty('--map-fade', String(css)); root.classList.toggle('map-fading', css > 0); }
}
/** The world's last picture, laid over the map it turned into and faded off: the names and marks come up under it. */
function worldGhost() {
  const r = canvas.getBoundingClientRect(), g = node('canvas', 'map-ghost');
  g.width = canvas.width; g.height = canvas.height;
  g.getContext('2d')!.drawImage(canvas, 0, 0);
  g.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
  window.setTimeout(() => g.remove(), reducedMotion.matches ? 0 : 400);
  return g;
}
/** Milliseconds of the map's fade back into the world. */
const MAP_LEAVE_MS = 280;
/**
 * Pinched in past the map's closest view, the view already flown to the one the world hands over at: the
 * camera is back looking straight down on the same ground under the map, which fades off it (no cut).
 */
function leaveMapToWorld() {
  mapHoming = false;
  world.scoutFromMap(reducedMotion.matches);
  if (reducedMotion.matches) { closeSheet(); return; }
  leavingMap = true;
  document.body.classList.add('map-leaving');
  window.setTimeout(() => {
    leavingMap = false;
    closeSheet();
    document.body.classList.remove('map-leaving');
  }, MAP_LEAVE_MS);
}
function setMapFull(on: boolean) {
  if (!on && mapHoming) { mapHoming = false; world.scout.handoff.opened(); }   // Back or X on the way to the world: the map stays
  mapFull = on;
  document.body.classList.toggle('map-full', on);
  releaseFull?.(); releaseFull = null;
  // Back leaves full screen first (the panel stays open), then closes the panel.
  if (on) releaseFull = pushBack({ name: 'map-full', close: () => { setMapFull(false); if (panel === 'map') showMap(); } });
  if (!on && mapView) mapView.w = mapView.h = undefined;
  mapSearch = null;
}
function mapLegend() {
  const box = node('div', 'map-legend px-panel');
  box.append(node('strong', '', 'Map key'));
  const item = (draw: (c: CanvasRenderingContext2D) => void, text: string) => {
    const row = node('div', 'map-legend-row');
    const c = node('canvas', 'map-glyph');
    c.width = c.height = 13;
    draw(c.getContext('2d')!);
    row.append(c, node('span', '', text));
    box.append(row);
  };
  item(x => drawGlyph(x, 'goal', 6, 6), 'A reason to go: the next armory, a quest, or where you are walking');
  item(x => drawGlyph(x, 'rumour', 6, 6), 'Heard of, not yet explored');
  item(x => { x.globalAlpha = 0.72; drawGlyph(x, 'town', 6, 6); }, 'Been there (the ring: danger against your party)');
  item(x => { x.fillStyle = '#ffffff'; x.fillRect(5, 1, 1, 11); x.fillStyle = '#ffa040'; x.fillRect(6, 1, 5, 4); }, 'Your Walk there goal');
  item(x => { x.globalAlpha = 0.72; drawGlyph(x, 'town', 6, 6); x.globalAlpha = 1; beastDot(x, 1, 1); }, 'Monsters you have not met yet live around here (see the Bestiary)'); // [t416u]
  item(x => { x.fillStyle = '#e8ecf4'; x.fillRect(0, 0, 13, 13); drawSilhouette(x, 'castle', 6, 6, '#3c3854'); }, 'Clouds hide the lands you have not been to. Zoom in: something tall shows through');
  // The lands by colour (climates, 2026-12-14).
  const lands = node('div', 'map-legend-lands');
  MAP_LANDS.forEach((name, b) => {
    if (!name) return;
    const chip = node('span', 'map-legend-land'), c = node('canvas', 'map-glyph');
    c.width = c.height = 9;
    const x = c.getContext('2d')!;
    x.fillStyle = `rgb(${MAP_BIOME[b].join(',')})`; x.fillRect(0, 0, 9, 9);
    chip.append(c, node('span', '', name));
    lands.append(chip);
  });
  box.append(lands);
  box.append(button('Got it', 'buy', () => { mapUi(game).legend = true; legendOpen = false; save(); showMap(); }));
  return box;
}
function showMap() {
  if (mapHoming && panel === 'map') return;
  // Opening the map (not a re-render): the world camera behind it drops back to walking now, so
  // however the map is left, the world comes back as it was, never mid-climb (2026-12-10).
  if (panel !== 'map') { world.scoutLeaveMap(); mapFrameNext = mapEnter !== 'pinch'; if (mapFrameNext) mapFromWorld = mapLead = 0; }
  showSheet('map', 'World Map');
  const ex = world.explorer;
  const view: GlobeView = mapView ?? { c: world.pos, u: world.heading, zoom: 6, home: world.planet.spawn };
  mapView = view;
  const terrain = globeTerrain(game.seed);
  const entries = mapEntries();
  // 2026-12-10 globe fog: clouds over the unvisited lands, the red glow at the far side, region names.
  let fog = updateFog(), fogKey = fog.key;
  const glow = glowSite();
  let sights = mapSights(entries), regionNames = seenRegions();
  // Full screen: a buffer the shape of the screen (the globe spans the shorter side at zoom 1).
  if (mapFull) { view.w = Math.max(60, Math.round(innerWidth / FULL_PX)); view.h = Math.max(60, Math.round(innerHeight / FULL_PX)); }
  else view.w = view.h = undefined;
  // Freshly opened with somewhere to go: the party and the destination both in view.
  const route = theMapRoute();
  route.update(world.pos, routeDest(), world.routeAhead, 0);
  if (mapFrameNext) {
    mapFrameNext = false;
    const f = frameMapRoute(view);
    if (f) { centreGlobe(view, f.c); view.zoom = f.zoom; mapFollow = false; }
  }
  const canvas = node('canvas', 'planet globe');
  canvas.width = viewW(view); canvas.height = viewH(view);
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(canvas.width, canvas.height);
  let markers = globeMarkers(entries, view.zoom, sights), markerZoom = view.zoom;
  let dirty = true, last = 0;
  const draw = () => { dirty = true; };
  // The Party / Home buttons fly the view there (t377u); a drag, pinch or wheel takes over at once.
  let fly: GlobeFly | null = null, flyAt = 0;
  // Follow: after flying to the party the view stays on it as it walks, until a drag, Home or a tap.
  let follow = mapFollow;
  const flyTo = (p: V3, zoom = view.zoom, thenFollow = false) => {
    if (mapHoming || leavingMap) return;   // on its way back into the world
    fly = planFly(view, p, zoom, reducedMotion.matches); flyAt = performance.now();
    follow = mapFollow = thenFollow; mapLead = 0;
    if (fly.dur === 0) { stepFly(view, fly, 0); fly = null; }
    draw();
  };
  // The party marker tracks the live party every frame (t395u), gliding; the view moves only in follow.
  const marker = new PartyMarker();
  let frameAt = performance.now(), drawnParty: V3 | null = null;
  const toParty = () => flyTo(marker.step(world.pos, 0), Math.max(view.zoom, PARTY_ZOOM), true);
  // The route chip: "Heading to X · N tiles · ~Xm"; a tap frames the whole way there.
  const chip = node('button', 'map-route-chip px-panel', chipText(routeDest()));
  chip.classList.toggle('none', !routeDest());
  chip.setAttribute('data-overlay', 'avoid');
  chip.addEventListener('click', () => { sfx('select'); const f = frameMapRoute(view); if (f) flyTo(f.c, f.zoom); });
  let routeInfo = { at: -Infinity, id: '', tiles: 0, eta: 0 };
  // Full screen: the marks keep clear of the chip (top) and the button column (right).
  const routeSafe = () => {
    if (!mapFull || !canvas.isConnected) return undefined;
    const cr = canvas.getBoundingClientRect(), k = canvas.width / Math.max(1, cr.width);
    const col = canvas.parentElement?.querySelector('.map-full-col')?.getBoundingClientRect();
    const top = Math.max(chip.isConnected ? chip.getBoundingClientRect().bottom : cr.top, cr.top) - cr.top;
    return { t: Math.ceil(top * k) + 2, r: col ? Math.ceil((cr.right - col.left) * k) + 2 : 0, b: 4, l: 4 };
  };
  const routeView = (): RouteView => ({ project: p => projectGlobe(view, p), w: viewW(view), h: viewH(view), k: viewK(view), c: view.c, u: view.u, safe: routeSafe() });
  // Redraw while the Map is open: on changes at once, as the marker moves, and ~8 fps for waves and the pulse.
  const loop = (now: number) => {
    if (!canvas.isConnected) return;
    const ride = Math.min(0.1, (now - frameAt) / 1000), party = marker.step(world.pos, ride);
    frameAt = now;
    if (fly) {
      if (!stepFly(view, fly, Math.min(0.1, (now - flyAt) / 1000))) fly = null;
      flyAt = now; dirty = true;
      if (!fly && mapHoming) leaveMapToWorld();
    } else if (follow) {
      // Handed over by the world with the party low on the screen: it glides to the middle.
      if (mapLead) { dirty = true; mapLead = Math.abs(mapLead) * viewK(view) / RADIUS < 0.5 ? 0 : mapLead * Math.exp(-ride * 3); }
      followGlobe(view, mapLead ? walkGlobe(party, tangent(party, view.u), mapLead).p : party);
    }
    // Redraw once the party has moved a fifth of a map pixel (only the marker moves), or in follow a
    // whole pixel (the ground moves, which rebuilds the terrain pixels).
    if (!drawnParty || angle(drawnParty, party) * Math.min(canvas.width, canvas.height) / 2 * view.zoom >= (follow ? 1 : 0.2)) dirty = true;
    // A flick keeps the globe spinning, slowing to a stop (full screen and panel alike).
    if (spin && !pts.size && !fly) {
      const dt = Math.min(0.05, (now - spinAt) / 1000);
      spinAt = now;
      rotateGlobe(view, spin.x * dt, spin.y * dt);
      const f = Math.exp(-dt * 3.5);
      spin = { x: spin.x * f, y: spin.y * f };
      if (Math.hypot(spin.x, spin.y) < 2) spin = null;
      dirty = true;
    }
    if (dirty || now - last > 125) {
      drawnParty = party;
      dirty = false; last = now;
      const needle = stage.querySelector<HTMLElement>('.map-fab-north');
      if (needle) turnNeedle(needle, view);
      fog = updateFog();
      if (fog.key !== fogKey) { fogKey = fog.key; sights = mapSights(entries); regionNames = seenRegions(); markerZoom = -1; }
      if (markerBucket(markerZoom) !== markerBucket(view.zoom)) { markers = globeMarkers(entries, view.zoom, sights); markerZoom = view.zoom; }
      const dest = game.world?.dest, xp = world.exploring;
      // The way ahead (maproute.ts): the planner gets a few ms a frame only while it is planning.
      const rd = routeDest();
      route.update(world.pos, rd, world.routeAhead, 3);
      if (rd && (routeInfo.id !== rd.id || now - routeInfo.at > 500)) {
        const t = route.remaining(world.pos), straight = angle(world.pos, rd.p) * RADIUS;
        const level = partyLevel(game);
        const eta = (airshipEta(game.seed, world.pos, rd.p, game.world?.flight, 32, level)
          ?? routeEta(etaSeconds(game.seed, world.pos, rd.p, 32, level), t, straight)) / roadPace(dest);
        routeInfo = { at: now, id: rd.id, tiles: t, eta };
        const text = chipText(rd, t, routeInfo.eta);
        if (chip.textContent !== text) chip.textContent = text;
      }
      const ahead = rd ? route.ahead(party) : null;
      const rv = routeView(), info = `${formatTiles(routeInfo.tiles)} · ${shortEta(routeInfo.eta)}`;
      renderGlobe(ctx, img, view, {
        explorer: ex, terrain, party, heading: world.heading, pole: world.intendedPole, spawn: world.planet.spawn,
        markers, selected: mapSelected, trail: game.world?.trail, dest: dest?.id === 'explore:rest' ? undefined : dest?.p, way: world.wayAhead(), time: now / 1000, spot: mapSpot?.asked, airship: game.world?.airship?.p, ship: game.world?.ship?.p, vehicle: !mapSelected && mapVehicle ? vehicleAt(mapVehicle) ?? undefined : undefined,
        fog, glow, regions: regionNames, explore: xp ? { c: xp.c, r: xp.r, done: !!xp.done } : undefined,
        sled: game.vitals?.ko.filter(Boolean).length ?? 0,
        route: {
          under: c => { if (ahead) drawRouteLine(c, rv, ahead.route, ahead.course, now / 1000); },
          over: c => drawRouteMarks(c, rv, party, rd, info, now / 1000, ahead?.course ? [...ahead.route, ahead.course[1]] : ahead?.route),
        },
      });
      quests?.drawGlobe(ctx, view); // [quests] quest markers
      // Finer terrain still filling in: keep drawing.
      if (terrain.frame()) dirty = true;
    }
    requestAnimationFrame(loop);
  };
  // t419u: pinching in past the closest map view goes back down to the world, seen from bird's-eye
  // (thresholds, hysteresis and cooldown: bigworld/maphandoff.ts).
  // 2026-12-25 (IDLE-128): only while zooming in on the party; on the ship or a place it stops at the closest view.
  // 2026-12-22: a map the world turned into turns back at the zoom it came at, while the party is still about
  // where the camera left it and nothing is picked; first it flies to the view the camera left, whichever way it was turned since.
  const zoomTo = (z: number) => {
    if (leavingMap || mapHoming) return;
    fly = null;
    const short = Math.min(viewW(view), viewH(view)), s = handoffShape();
    const picked = mapSelected ? (entries.find(j => j.id === mapSelected) ?? sights.find(j => j.id === mapSelected))?.p
      : mapVehicle ? vehicleAt(mapVehicle) : mapSpot?.asked;
    const onParty = zoomsOnParty(view, world.pos, short / 4, picked);
    const back = mapFull && mapFromWorld > 0 && view.zoom <= mapFromWorld * 1.001 && !mapSelected && !mapSpot && !mapVehicle
      && zoomsOnParty(view, world.pos, Math.hypot(s.x - s.w / 2, s.y - s.h / 2) + short / 10);
    const r = world.scout.handoff.mapZoom(view.zoom, z, back ? mapFromWorld : ZOOM_MAX, ZOOM_MIN, back ? MAP_BACK : onParty ? MAP_EXIT : Infinity);
    if (r.exit) {
      if (!mapFull || reducedMotion.matches) { leaveMapToWorld(); return; }
      const to = alignedView(world.pos, world.viewUp, handoffShape(), world.planet.spawn);
      fly = planFlyTo(view, to, to.zoom); flyAt = performance.now();
      if (back) fly.dur *= 0.6;
      follow = mapFollow = false; spin = null; mapHoming = true;
      stage.classList.add('map-homing');
      return;
    }
    view.zoom = r.zoom; draw();
  };
  // Drag to rotate, pinch or wheel to zoom, tap a place to select it.
  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0, pinch = 0;
  /** Two fingers turned round each other (radians) so far; the globe turns with them once it is clearly meant. */
  let twist = 0;
  // Fling: the drag's speed (map px a second) when the finger lifts; spun down in the loop.
  let spin: { x: number; y: number } | null = null, spinAt = 0, vel = { x: 0, y: 0 }, velAt = 0;
  const scale = () => canvas.width / canvas.getBoundingClientRect().width;
  canvas.addEventListener('pointerdown', e => { rushCast(); if (mapHoming || leavingMap) return; fly = null; spin = null; twist = 0; vel = { x: 0, y: 0 }; velAt = performance.now(); follow = mapFollow = false; canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; pinch = 0; });
  canvas.addEventListener('pointermove', e => {
    const lastPt = pts.get(e.pointerId);
    if (!lastPt || mapHoming || leavingMap) return;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [c, d] = [...pts.values()];
      const after = Math.hypot(c.x - d.x, c.y - d.y);
      if (before > 0) {
        const turned = Math.atan2(d.y - c.y, d.x - c.x) - Math.atan2(b.y - a.y, b.x - a.x);
        const by = Math.atan2(Math.sin(turned), Math.cos(turned));
        twist += by;
        if (Math.abs(twist) > TWIST_MIN) { twistGlobe(view, by); draw(); }
        zoomTo(view.zoom * after / before); pinch++;
      }
      return;
    }
    const dx = (e.clientX - lastPt.x) * scale(), dy = (e.clientY - lastPt.y) * scale();
    moved += Math.abs(dx) + Math.abs(dy);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    rotateGlobe(view, dx, dy);
    const t = performance.now(), dts = Math.max(0.008, (t - velAt) / 1000);
    velAt = t;
    vel = { x: vel.x * 0.5 + dx / dts * 0.5, y: vel.y * 0.5 + dy / dts * 0.5 };
    draw();
  });
  const up = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    // A flick (still moving when the finger lifts) spins on.
    if (moved >= 4 && !pinch && !pts.size && performance.now() - velAt < 80 && Math.hypot(vel.x, vel.y) > 30 && !reducedMotion.matches) { spin = vel; spinAt = performance.now(); }
    if (moved < 4 && !pinch) {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) * scale(), y = (e.clientY - r.top) * scale();
      // A place (or a crowd of them: zoom in on it), else any spot of land or sea (t385u).
      let hit = null as ReturnType<typeof clusterMarkers>[number] | null, bd = 7 * Math.max(1, Math.min(2, view.zoom / 96));
      for (const o of clusterMarkers(view, markers, mapSelected)) { const d = Math.hypot(o.sp.x - x, o.sp.y - y); if (d < bd) { bd = d; hit = o; } }
      // The airship and ship glyphs sit just above their spot and are drawn over the places: they win.
      let car = null as ReturnType<typeof mapVehicles>[number] | null, cd = bd + 2;
      for (const o of mapVehicles()) { const sp = projectGlobe(view, o.p); const d = sp ? Math.hypot(sp.x - x, sp.y - 4 - y) : Infinity; if (d < cd) { cd = d; car = o; } }
      mapVehicle = car?.v ?? null;
      if (car) { mapSelected = undefined; mapSpot = null; if (mapFull) pendingFly = car.p; showMap(); return; }
      if (hit && hit.n > 1) { flyTo(hit.m.p, Math.min(ZOOM_MAX, view.zoom * 3)); return; }
      if (hit) { mapSelected = hit.m.id; mapSpot = null; if (mapFull) pendingFly = hit.m.p; }
      else {
        const q = unprojectGlobe(view, x, y);
        mapSpot = q ? spotAt(game.seed, q, world.pos) : null;
        mapSelected = undefined;
        if (mapFull && q) pendingFly = q;
      }
      showMap();
    }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoomTo(view.zoom * (e.deltaY < 0 ? 1.25 : 0.8)); }, { passive: false });
  canvas.addEventListener('dblclick', toParty);

  const tools = node('div', 'map-tools');
  tools.append(
    button('−', 'buy', () => zoomTo(view.zoom / 2)),
    button('Party', 'buy', toParty),
    button('Home', 'buy', () => flyTo(world.planet.spawn)),
    button('+', 'buy', () => zoomTo(view.zoom * 2)),
    button('Key', 'buy', () => { legendOpen = !legendOpen; showMap(); }),
    fullButton(),
  );
  const known = entries.filter(e => e.catalog), visited = known.filter(e => e.visited).length;
  const fromHome = Math.round(angle(world.pos, world.planet.spawn) * RADIUS);
  const meta = node('p', 'panel-meta',
    `${world.placeName} · Lv ${displayLevel(world.placeLevel)} · ${fromHome.toLocaleString('en-US')} pace${fromHome === 1 ? '' : 's'} from home · ` +
    `Places known ${known.length} (visited ${visited}) · Regions explored ${ex.regionCount} · Shards ${ex.shards}/25`);
  // The globe and the card for what was tapped or picked from the list (2026-12-10, Todd: the card
  // used to lie over the globe and hide the place). The card sits beside the globe where the panel
  // is wide (landscape) and right under it in portrait, never over it: the selected place stays in
  // view, centred and ringed, together with its details and Walk there / Warp / Close.
  const stage = node('div', 'map-stage');
  stage.append(canvas);
  const sel = entries.find(j => j.id === mapSelected) ?? sights.find(j => j.id === mapSelected);
  const carAt = !sel && mapVehicle ? vehicleAt(mapVehicle) : null;
  const tap = sel ? placeTapCard(sel) : carAt ? vehicleTapCard(mapVehicle!, carAt) : mapSpot ? spotTapCard(mapSpot) : null;
  if (tap) stage.append(tap);
  if (pendingFly) { flyTo(pendingFly); pendingFly = null; }   // the camera glides to what was picked
  if (mapFull) {
    // Pulled out of the world (2026-12-11): the controls fade in, with a hint for the way back.
    if (mapEnter === 'pinch') {
      mapEnter = null;
      stage.classList.add('map-from-world');
      stage.append(node('div', 'map-pinch-hint px-panel', 'Pinch in to return'));
    }
    // Full screen: the globe edge to edge, floating controls, the card at the bottom (CSS).
    stage.append(fullControls(view, {
      zoom: f => zoomTo(view.zoom * f), party: toParty, home: () => flyTo(world.planet.spawn),
      // The whole globe in view: from the side, home at the top and the Starforge's glow at the bottom.
      north: () => { spin = null; flyTo(view.zoom < 1.5 ? sideOf(view.c, world.planet.spawn) : view.c); },
    }, [...entries, ...sights.filter(s => !s.shrouded)]));
    if (mapSearch === null) stage.append(chip);
    content.append(stage);
    requestAnimationFrame(loop);
    return;
  }
  content.append(chip, stage, tools);
  // t391u: the marker key, shown the first time the Map opens (and from the Key button).
  const ui = mapUi(game);
  if (!ui.legend || legendOpen) content.append(mapLegend());
  content.append(meta, bestiaryUi.entry());   // [t416u]
  const dest = game.world?.dest, xp = world.exploring;
  if (xp && dest?.id.startsWith('explore')) {
    const d = node('div', 'map-row here');
    const info = node('div', 'row-info');
    const pct = xp.done ? (xp.pct ?? 85) : Math.round(world.exploreCoverage() * 100);
    info.append(node('strong', '', xp.done ? `Explored ${xp.name}` : `Exploring ${xp.name}`),
      node('small', '', xp.done ? `${pct}% charted · the party rests here` : `${pct}% charted · the party roams until most of it is · it keeps going while you are away`));
    d.append(info, button('Stop', 'buy', () => { world.stopExplore(); save(); showMap(); }));
    content.append(d);
  } else if (dest && world.lookingRound) {
    // Already there: no walk to tell of, only the look round before the airship flies on.
    const d = node('div', 'map-row here'), info = node('div', 'row-info');
    info.append(node('strong', '', `Exploring around ${dest.name}`), node('small', '', 'The airship flies on soon'));
    d.append(info, button('Stop', 'buy', () => { world.clearDestination(); save(); showMap(); }));
    content.append(d);
  } else if (dest) {
    const level = partyLevel(game);
    const flightEta = airshipEta(game.seed, world.pos, dest.p, game.world?.flight, 32, level);
    const left = (flightEta ?? etaSeconds(game.seed, world.pos, dest.p, 32, level)) / roadPace(dest);
    const mode = flightEta === undefined ? 'Walking' : 'Flying';
    const d = node('div', 'map-row here');
    const info = node('div', 'row-info');
    info.append(node('strong', '', xp && dest.id === EXPLORE_GO ? `${mode} to ${dest.name} to explore it` : `${mode} to ${dest.name}`), node('small', '', `${formatEta(left)} at idle pace${queued(dest).map(n => ` · then ${n}`).join('')} · the party keeps going while you are away`));
    // Hurry beside Stop on a journey over an hour (same menu and confirm step as the travel bar).
    if (left > HURRY.minSecs) d.append(info, hurryButton('buy hurry-btn'), button('Stop', 'buy', () => { world.clearDestination(); save(); showMap(); }));
    else d.append(info, button('Stop', 'buy', () => { world.clearDestination(); save(); showMap(); }));
    content.append(d);
  }

  // The longer story of a selected place (lore, why go, monsters, services) sits below, without
  // repeating the name line or the travel buttons that are already on the globe card.
  if (sel) { const more = placeDetails(sel); if (more) content.append(more); }

  for (const { v, p } of mapVehicles()) content.append(vehicleRow(v, p));
  const chips = node('div', 'map-filters');
  for (const [name] of FILTERS) chips.append(button(name, `chip${name === mapFilter ? ' on' : ''}`, () => { mapFilter = name; showMap(); }));
  content.append(chips);
  const kinds = FILTERS.find(f => f[0] === mapFilter)![1];
  // (The dozens of small places a found map names stay under Other, or the towns would drown in them.)
  const list = entries.filter(j => !kinds.length ? !j.mapped : kinds.includes(j.kind))
    .map(e => ({ e, t: etaTo(e) })).sort((a, b) => a.t - b.t);
  if (!list.length) content.append(node('p', 'panel-meta', 'Nothing here yet. Listen for rumours in town: places you hear of appear on the globe.'));
  let shownRows = 0, group = -1;
  for (const { e, t } of list) {
    if (shownRows >= 160) break;
    const g = ETA_GROUPS.findIndex(([max]) => t < max);
    if (g !== group) { group = g; content.append(node('h3', 'map-heard', ETA_GROUPS[g][1])); }
    content.append(placeRow(e, false, t));
    shownRows++;
  }
  // Rumours the companions picked up in towns and castles (newest first).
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
  requestAnimationFrame(loop);
  close.focus();
  // After showSheet's own scroll restore (also a microtask): the globe is the first thing in the panel.
  if (mapReveal) { mapReveal = false; queueMicrotask(() => { content.scrollTop = 0; }); }
}

const popcount = (v: number) => { let n = 0; for (; v; v &= v - 1) n++; return n; };
/** A small pixel glyph for a list row (9x9, scaled up crisply by CSS). */
function glyphIcon(e: MapEntry) {
  const c = node('canvas', 'map-glyph');
  c.width = c.height = 13;
  const x = c.getContext('2d')!;
  if (e.catalog) pixelRing(x, 6, 6, 6, tripThreat(e.p, e.danger).color);   // the same tier as the row's label
  const mark = placeMark(e, whyGo(e.id, e.p, mapReasons()));
  if (mark === 'visited') x.globalAlpha = 0.72;
  drawGlyph(x, mark === 'goal' ? 'goal' : mark === 'rumour' && !e.mapped ? 'rumour' : glyphName(e.kind, e.tier), 6, 6, e.catalog ? undefined : KIND_COLOR[e.kind as keyof typeof KIND_COLOR]);
  x.globalAlpha = 1;
  if (mark === 'visited' && (unmet(e)?.unseen ?? 0) > 0) beastDot(x, 1, 1); // [t416u]
  return c;
}
/**
 * Threat of a place (Todd, 2026-12-12): its monster level, the same number the fights use (gen.danger is
 * a function of the distance from home), against the party's level for the colour and label.
 */
function tripThreat(_at: V3, here: number) {
  return placeThreat(here, partyPower(game));
}
/** "Lv 35 · Hard". */
function threatText(t: ReturnType<typeof tripThreat>) {
  return 'Lv ' + t.level + ' · ' + t.label;
}
/** The danger line of a card: the threat level only (Todd, 2026-12-12: no warning line under it, the card is busy enough). */
function threatLines(at: V3, here: number) {
  const t = tripThreat(at, here);
  const el = node('small', 'map-danger', 'Threat: ' + threatText(t) + ' (party Lv ' + t.party + ')');
  el.style.color = t.color;
  return [el];
}
/** Walk there (anywhere): the destination, the permission ask on the first long walk, and the notification plan. */
function walkThere(id: string, name: string, p: V3) {
  quests?.system.setAutopilot(false); // [quests] an explicit Walk there wins over Head toward quest
  world.walkTo(id, name, p);
  analytics.mapAction('walk_set');   // [analytics]
  mapVehicle = null;
  if (native && etaSeconds(game.seed, world.pos, p, 32, partyLevel(game)) > 3600) void askNotifications(game, 99).then(() => rescheduleNotifications(game));
  else if (native) void rescheduleNotifications(game);
  mapSpot = null;
  save(); sheet.close(); refreshHud();
}
/** The World Map's "Full screen" button (2026-12-10). */
function fullButton() {
  const b = button('', 'buy map-full-btn', () => { setMapFull(true); mapReveal = true; showMap(); });
  b.append(PixelIcon('world'));   // 2026-12-16 (Todd): a little globe, not the ⛶ glyph
  b.setAttribute('aria-label', 'Full screen map');
  b.title = 'Full screen';
  return b;
}
function turnNeedle(b: HTMLElement, view: GlobeView) {
  const e = cross(view.u, view.c), n = northAt(view.c, world.planet.spawn);
  b.style.setProperty('--north', `${Math.atan2(dot(n, e), dot(n, view.u)) * 180 / Math.PI}deg`);
}
/** Full screen's floating controls: collapse (top left); search, north, party, home, zoom (right). */
function fullControls(view: GlobeView, act: { zoom: (f: number) => void; party: () => void; home: () => void; north: () => void }, places: MapEntry[]) {
  const box = node('div', 'map-full-ctl');
  const fab = (label: string, aria: string, on: () => void, cls = '') => {
    const b = button(label, `buy map-fab ${cls}`, () => { sfx('select'); on(); });
    b.setAttribute('aria-label', aria); b.title = aria;
    return b;
  };
  // Shrink back to the World Map panel. 2026-12-16 (Todd): a big X, not a "World Map" label (you're already looking at it).
  const exit = fab('', 'Close full screen map', () => { setMapFull(false); showMap(); }, 'map-fab-exit');
  exit.append(PixelIcon('close'));
  // The compass needle points north on screen (toward home, north.ts); the map's loop keeps it turned.
  const north = fab('N', 'North up', act.north, 'map-fab-north');
  turnNeedle(north, view);
  const col = node('div', 'map-full-col');
  col.append(
    fab('Find', 'Search places', () => { mapSearch = mapSearch === null ? '' : null; showMap(); }),
    north,
    fab('Party', 'Fly to the party', act.party),
    fab('Home', 'Fly home', act.home),
    ...mapVehicles().map(({ v, p }) => fab(v === 'airship' ? 'Airship' : 'Ship', `Fly to ${VEHICLE_TEXT[v].title.toLowerCase()}`,
      () => { mapVehicle = v; mapSelected = undefined; mapSpot = null; pendingFly = p; mapSearch = null; showMap(); })),
    fab('+', 'Zoom in', () => act.zoom(2)),
    fab('−', 'Zoom out', () => act.zoom(0.5)),
  );
  box.append(exit, col);
  if (mapSearch !== null) {
    const panelEl = node('div', 'map-search px-panel');
    const input = node('input', 'map-search-in') as HTMLInputElement;
    input.type = 'search'; input.placeholder = 'Search places'; input.value = mapSearch;
    input.setAttribute('aria-label', 'Search places');
    const list = node('div', 'map-search-list');
    const fill = () => {
      const q = input.value.trim().toLowerCase();
      mapSearch = input.value;
      const hits = places.filter(j => !q || j.name.toLowerCase().includes(q))
        .sort((a, b) => (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1) || angle(world.pos, a.p) - angle(world.pos, b.p))
        .slice(0, 6);
      list.replaceChildren(...hits.map(j => {
        const r = button(j.name, 'map-search-hit', () => { mapSelected = j.id; mapSpot = null; pendingFly = j.p; mapSearch = null; showMap(); });
        r.append(node('small', '', ` · ${tilesAway(angle(world.pos, j.p) * RADIUS)}`));
        return r;
      }));
      if (!hits.length) list.append(node('small', 'map-note', 'No place by that name yet: places you hear of in town appear here.'));
    };
    input.addEventListener('input', fill);
    fill();
    panelEl.append(input, list);
    box.append(panelEl);
    queueMicrotask(() => input.focus());
  }
  return box;
}
/** 2026-12-10 Explore mode: roam the area round a tapped spot until most of it is charted. */
function exploreThere(p: V3) {
  quests?.system.setAutopilot(false); // like Walk there, an explicit choice wins over Head toward quest
  world.exploreArea(p);
  mapSpot = null; mapSelected = undefined;
  if (native) void rescheduleNotifications(game);
  save(); sheet.close(); refreshHud();
}
/** The two ways to set off from a spot card: "Go here" (straight there) and "Explore this area". */
function spotActions(go: () => void, p: V3, here: boolean) {
  const row = node('div', 'map-card-actions');
  const walk = travelButton('walk', go);
  walk.lastChild!.textContent = 'Go here';
  walk.disabled = here;
  const xp = world.exploring;
  const already = !!xp && !xp.done && angle(xp.c, p) * RADIUS < xp.r * 0.5;
  const explore = button(already ? 'Exploring' : 'Explore this area', 'buy travel-btn explore-btn', () => exploreThere(p));
  explore.prepend(PixelIcon('map'));
  explore.setAttribute('aria-label', 'The party roams the area around this spot until most of it is charted, then rests there');
  explore.disabled = already;
  row.append(walk, explore);
  return row;
}
/** The close button on a globe card: clears the selection and the pin. */
function tapClose() {
  const x = button('', 'map-tap-x', () => { mapSelected = undefined; mapSpot = null; mapVehicle = null; showMap(); });
  x.prepend(PixelIcon('close'));
  x.setAttribute('aria-label', 'Close');
  return x;
}
/** t384u + map-tap: the compact card over the globe for a tapped (or listed) place. */
function placeTapCard(j: MapEntry) {
  if (j.shrouded) return shroudTapCard(j);
  const card = node('div', 'map-tap px-panel');
  const reg = world.planet.regions[j.region];
  const what = j.kind === 'town' && j.tier ? TIER_LABEL[j.tier] : KIND_LABEL[j.kind] ?? j.kind;
  const tiles = angle(world.pos, j.p) * RADIUS, dist = Math.round(tiles), here = dist < 3;
  const head = node('div', 'map-card-head');
  head.append(glyphIcon(j), node('strong', '', j.name), tapClose());
  const going = game.world?.dest?.id === j.id;
  card.append(head,
    node('small', '', `${what} · ${reg?.name ?? ''}${j.visited ? '' : j.mapped ? ' · named on a map' : j.rumoured ? ' · heard of' : j.sighted ? ' · spotted, not yet visited' : ' · not yet explored'}${!j.visited && underCloud(j.p, j.region) ? ' · shrouded in cloud' : ''}`),
    node('small', '', here ? 'You are here' : `${tilesAway(tiles)} · ${etaDH(etaTo(j))} on foot${going ? ' · on the way' : ''}`),
    ...threatLines(j.p, j.danger));
  const row = node('div', 'map-card-actions');
  const walk = travelButton('walk', () => walkThere(j.id, j.name, j.p));
  walk.disabled = here || going;
  row.append(walk);
  if (j.visited && warpable(j.kind) && !here) row.append(travelButton('warp', () => warpTo(j.id), warpGems(dist)));
  // Gem travel (Todd, 2026-12-11): right next to Walk there, there at once for Purple Gems (gemtravel.ts).
  else if (!here) { const gt = gemTravelButton(j.id, j.name, j.p); if (gt) { row.append(gt.button); if (gt.note) card.append(gt.note); } }
  // At a camp: its free warp back to the next-easier camp.
  const back = j.kind === 'camp' && world.campHere?.id === j.id ? world.campFallback : null;
  if (back) row.append(freeWarpButton(back.name));
  card.append(row);
  return card;
}
/** The card for the parked airship or docked ship: where it is, how far, and Walk there. */
function vehicleTapCard(v: MapVehicle, p: V3) {
  const card = node('div', 'map-tap px-panel');
  const head = node('div', 'map-card-head');
  head.append(node('strong', '', VEHICLE_TEXT[v].title), tapClose());
  card.append(head, ...vehicleLines(v, p));
  const row = node('div', 'map-card-actions');
  row.append(vehicleWalk(v, p));
  card.append(row);
  return card;
}
function vehicleLines(v: MapVehicle, p: V3) {
  const tiles = angle(world.pos, p) * RADIUS, reg = world.planet.regions[spotAt(game.seed, p)?.region ?? -1]?.name;
  const going = game.world?.dest?.id === spotId(p);
  return [node('small', '', `${VEHICLE_TEXT[v].lies}${reg ? ` in ${reg}` : ''}`),
    node('small', '', tiles < 3 ? 'Right beside the party' : `${tilesAway(tiles)} · ${etaDH(etaSeconds(game.seed, world.pos, p, 32, partyLevel(game)))} on foot${going ? ' · on the way' : ''}`)];
}
function vehicleWalk(v: MapVehicle, p: V3) {
  const b = travelButton('walk', () => walkThere(spotId(p), VEHICLE_TEXT[v].dest, p));
  b.disabled = angle(world.pos, p) * RADIUS < 3 || game.world?.dest?.id === spotId(p);
  return b;
}
/** The airship / ship row above the place list: a tap shows it on the globe. */
function vehicleRow(v: MapVehicle, p: V3) {
  const row = node('div', 'map-row');
  const info = node('div', 'row-info');
  info.append(node('strong', '', VEHICLE_TEXT[v].title), ...vehicleLines(v, p));
  const b = vehicleWalk(v, p);
  row.append(info, b);
  row.addEventListener('click', e => {
    if (b.contains(e.target as Node)) return;
    mapVehicle = v; mapSelected = undefined; mapSpot = null; mapReveal = true;
    if (mapView) { centreGlobe(mapView, p); mapFollow = false; }
    showMap();
  });
  return row;
}
/** 2026-12-10: a place under the clouds: tappable, but it keeps its secrets until the party gets there. */
function shroudTapCard(j: MapEntry) {
  const card = node('div', 'map-tap px-panel');
  const head = node('div', 'map-card-head');
  const icon = node('canvas', 'map-glyph');
  icon.width = icon.height = 13;
  drawSilhouette(icon.getContext('2d')!, glyphName(j.kind, j.tier), 6, 6, '#8a84a8');
  head.append(icon, node('strong', '', 'Unexplored'), tapClose());
  const tiles = angle(world.pos, j.p) * RADIUS;
  card.append(head,
    node('small', '', 'Shrouded in cloud · something tall rises through the cloud top'),
    node('small', '', `${tilesAway(tiles)} · ${etaDH(etaTo(j))} on foot`),
    ...threatLines(j.p, j.danger));
  card.append(spotActions(() => walkThere(spotId(j.p), 'Unexplored lands', j.p), j.p, false));
  return card;
}
/** 2026-12-10: the red glow at the far side of the world: a tease, never a spoiler. */
function glowTapCard(s: Spot) {
  const card = node('div', 'map-tap px-panel');
  const head = node('div', 'map-card-head');
  head.append(node('strong', '', 'A red glow beneath the clouds'), tapClose());
  const tiles = angle(world.pos, s.p) * RADIUS;
  card.append(head,
    node('small', 'map-note', 'At the far side of the world something burns, slow and steady as a heartbeat. No traveller\'s map shows what lies there.'),
    node('small', '', `${tilesAway(tiles)} · ${etaDH(etaSeconds(game.seed, world.pos, s.p, 32, partyLevel(game)))} on foot`),
    ...threatLines(s.p, s.danger));
  card.append(spotActions(() => walkThere(spotId(s.p), 'The red glow', s.p), s.p, false));
  return card;
}
/** The rest of a place's card, below the globe: been there, why go, monsters, lore, services. */
function placeDetails(j: MapEntry) {
  if (j.shrouded) return null;
  const shrouded = !j.visited && underCloud(j.p, j.region);
  const place = j.catalog ? placeById(game.seed, j.id) : undefined;
  const card = node('div', 'map-card map-details px-panel');
  card.append(node('small', 'map-details-head', isUnknownName(j.name) ? 'About this place' : `About ${j.name}`));
  // t391u: been there or not, and why go.
  card.append(node('small', j.visited ? 'map-visited' : 'map-new', j.visited ? visitedText(j.at, Date.now()) : j.mapped ? 'Not yet explored · named on a map you found' : j.rumoured ? 'Not yet explored · heard of' : 'Not yet explored'));
  for (const w of whyGo(j.id, j.p, mapReasons())) card.append(node('small', 'map-why', `! ${w.text}`));
  const beasts = unmet(j); // [t416u] the region's Bestiary page
  if (beasts) card.append(node('small', 'map-beasts', beasts.unseen ? `Monsters met here: ${beasts.met} of ${beasts.total} · ${beasts.unseen} still unknown` : `Monsters met here: all ${beasts.total}`));
  if (place) card.append(node('p', 'map-lore', isUnknownName(j.name) ? 'Spotted from afar. Go there, or ask around in town, to learn its name.' : shrouded ? 'Only a rumour so far. Unexplored, shrouded in cloud: go and see.' : j.rumoured ? `Only a rumour so far. ${placeLore(game.seed, place)}` : placeLore(game.seed, place)));
  if (j.kind === 'camp') card.append(...campLines(j));
  const services = place && !shrouded ? placeServices(game.seed, place) : [];
  if (services.length) card.append(node('small', 'map-services', services.join(' · ')));
  return card;
}
/** Castle camp card lines: what the camp is for, and its free warp. */
function campLines(j: MapEntry) {
  const c = campById(game.seed, j.id);
  if (!c) return [];
  const lines: HTMLElement[] = [node('p', 'map-lore', c.ring === 0
    ? 'A campfire beside a little watchtower, a few steps from home. Always open: the party wakes here when no nearer camp is safe.'
    : `A watchtower camp for Lv ${c.shown} lands. A party beaten nearby wakes here. ${j.visited ? 'A checkpoint: rest to full here, or warp back to it.' : 'Reach it to make it a checkpoint.'}`)];
  const back = j.visited ? fallbackCamp(game.seed, game.world!, c.id) : null;
  if (back) lines.push(node('small', 'map-services', `Free warp from here: back to ${back.name} (Lv ${back.level})`));
  return lines;
}
/** The camp's free warp button (no gems: it only ever falls back to an easier camp). */
function freeWarpButton(name: string) {
  const b = button(`Fall back to ${name} · free`, 'buy travel-btn', () => freeWarp());
  b.prepend(PixelIcon(TRAVEL.warp.icon));
  return b;
}
/** Take the camp's free warp; a toast says why when it cannot start. */
function freeWarp() {
  const to = world.campFallback;
  const why = to ? world.warpBlocker(to.id) : 'Stand at an unlocked camp to fall back from it.';
  if (why || !world.freeWarp()) { showNotice({ title: 'Can\u2019t warp right now', detail: why ?? 'Try again in a moment.', tone: 'boss' }); return false; }
  save(); sheet.close(); refreshHud();
  return true;
}
/** t385u + map-tap: the compact card over the globe for any spot tapped (lava fields, a tiny island, open sea …). */
function spotTapCard(s: Spot) {
  // 2026-12-10 globe fog: under the clouds the card does not say what is there.
  const hidden = underCloud(s.asked, s.region);
  const site = glowSite();
  if (hidden && site && dot(s.asked, site) > Math.cos(GLOW_RADIUS * 1.6)) return glowTapCard(s);
  const card = node('div', 'map-tap px-panel');
  const head = node('div', 'map-card-head');
  head.append(node('strong', '', hidden ? (s.water ? 'Unexplored waters' : 'Unexplored') : s.ground === s.biome ? s.biome : `${s.ground} · ${s.biome} nearby`), tapClose());
  const tiles = angle(world.pos, s.p) * RADIUS, here = tiles < 3;
  card.append(head, node('small', '', hidden ? (s.water ? 'Glimpsed through a gap in the clouds' : 'Shrouded in cloud') : s.regionName || 'Uncharted lands'),
    node('small', '', here ? 'You are here' : `${tilesAway(tiles)} · ${etaDH(etaSeconds(game.seed, world.pos, s.p, 32, partyLevel(game)))} on foot`));
  if (s.snapped) card.append(node('small', 'map-note', s.water ? 'Open water: the party makes for the nearest shore.' : 'No way up there: the party goes as close as it can.'));
  if (s.sails) card.append(node('small', 'map-note', game.world?.vehicles?.ship || game.world?.vehicles?.airship ? 'Crosses the sea: the party walks to where the ship is docked and sails from there (or takes the airship).' : 'Across the sea: the party needs a ship first (main quest).'));
  card.append(...threatLines(s.p, s.danger));
  card.append(spotActions(() => walkThere(spotId(s.p), hidden ? 'Unexplored lands' : spotName(s), s.p), s.p, here));
  return card;
}
function placeRow(j: MapEntry, selected: boolean, eta = etaTo(j)) {
  const row = node('div', `map-row${selected ? ' here' : ''}`);
  const info = node('div', 'row-info');
  const reg = world.planet.regions[j.region];
  const dist = Math.round(angle(world.pos, j.p) * RADIUS);
  const here = dist < 3;
  const kind: TravelKind = j.visited && warpable(j.kind) ? 'warp' : 'walk';
  const town = j.kind === 'town' || j.kind === 'port' || j.kind === 'castle';
  // Towns: how much of the place the party has explored (spots found / spots).
  const ip = game.world?.interiors?.[j.id];
  const explored = town && ip?.xn ? ` · explored ${Math.min(ip.xn, spotsFound(ip))}/${ip.xn}${ip.xr ? ' ✦' : ''}` : '';
  const threat = tripThreat(j.p, j.danger);
  const what = j.kind === 'town' && j.tier ? TIER_LABEL[j.tier] : KIND_LABEL[j.kind] ?? j.kind;
  const status = j.mapped ? 'On your map' : j.rumoured ? 'Rumoured' : j.catalog ? 'Visited' : reg?.name ?? '';
  const dangerEl = node('small', 'map-danger', threatText(threat));
  dangerEl.style.color = threat.color;
  const going = game.world?.dest?.id === j.id;
  info.append(node('strong', '', j.name), node('small', '', `${what} · ${status} · ${here ? 'here' : formatEta(eta)}${explored}`), dangerEl,
    node('small', 'travel-hint', here ? 'You are here' : going ? 'The party is on its way' : TRAVEL[kind].hint));
  const b = travelButton(kind, () => {
    if (kind === 'warp') warpTo(j.id);
    else walkThere(j.id, j.name, j.p);
  }, kind === 'warp' ? warpGems(dist) : undefined);
  b.disabled = here || (going && kind === 'walk');
  row.append(glyphIcon(j), info, b);
  row.addEventListener('click', e => {
    if (e.target === b || b.contains(e.target as Node)) return;
    mapSelected = j.id; mapSpot = null; mapReveal = true;
    if (mapView) { centreGlobe(mapView, j.p); mapFollow = false; }
    showMap();
  });
  return row;
}

// ---- Shop (Google Play in-app purchases; unavailable on the web build) -------------------
/**
 * IAP packs (iap/packs.ts): what the party needs next is measured against the current main quest's
 * threat (the next place on the story walk, or its boss), or the next round of upgrades in free roam.
 */
function packState(): PackState {
  const q = quests?.system.mainQuest;
  const o = q && q.state === 'active' ? q.steps[q.step] : undefined;
  const at = o?.p ? quests!.system.world.levelAt(o.p) : undefined;
  return { game, threat: at === undefined ? undefined : at + (o!.kind === 'dungeon' ? 0.3 : 0) };
}

/** Store name shown in shop messages: Google Play on Android, the App Store on iOS. */
const storeName = Capacitor.getPlatform() === 'ios' ? 'the App Store' : 'Google Play';
if (Capacitor.getPlatform() === 'ios') setPackStore('appstore');

/** Offers are frozen for a shop visit: recomputed only when the sheet opens (or after a purchase lands). */
function showShop(refreeze = panel !== 'shop') {
  showSheet('shop', 'Shop');
  const intro = shop.state === 'web'
    ? 'Purchases are only available in the Android app from Google Play. The web version is the full game — nothing here is required.'
    : shop.state === 'connecting' ? `Connecting to ${storeName}…`
    : shop.state === 'unavailable' ? `${storeName === 'Google Play' ? 'Google Play' : 'The App Store'} is not available right now. Try again later.`
    : 'Optional boosts if you would rather not wait. Each pack skips time: XP packs are days of XP, gold packs are hours of gold, both sized to your party right now. Gold your Armory cannot use yet comes as XP instead. It goes into your XP and gold pools, and never skips a boss.';
  content.append(poolBar('pool-shop', 'gold'), node('p', 'panel-meta shop-intro', intro));
  if (refreeze || !shop.offers.size) {
    const st = packState(), ctx = packContext(st);
    shop.setOffers(PRODUCTS.map(p => makeQuote(st, p.id, p.pack.tier, p.pack.lean, !!p.pack.gear, Date.now(), ctx)));
    // Best value for the next quest: the cheapest pack that covers what the party needs for it (packs.ts bestPackFor).
    bestPack = bestPackFor(ctx.need, ctx.day, PRODUCTS.filter(p => p.consumable || !shop.owned(p.id)).flatMap(p => {
      const q = shop.offers.get(p.id);
      return q ? [{ id: p.id, usd: Number(p.placeholderUsd.slice(1)), bundle: p.kind !== 'pack', xp: q.xp, gold: q.gold }] : [];
    }));
  }
  // t378u: Purple Gems have their own page (packs, exchange, Haste, dyes).
  {
    const row = node('div', 'shop-row gem-entry');
    const icon = node('span', 'shop-icon gems'); icon.append(PixelIcon('pgem'));
    const info = node('div', 'row-info');
    info.append(node('strong', '', 'Purple Gems'), node('small', '', `You have ${gemCount(game)}. Warps, Haste, gold exchange and outfit dyes.`));
    row.append(icon, info, button('Open', 'buy shop-buy', () => { sfx('select'); showGems(); }));
    content.append(row);
  }
  const main = quests?.system.mainQuest;
  if (shop.state !== 'web' && main) content.append(node('p', 'panel-meta shop-goal', `Your next quest: ${main.title}.`));
  for (const p of PRODUCTS) {
    const row = node('div', `shop-row${p.id === bestPack ? ' best' : ''}`);
    const info = node('div', 'row-info');
    const q = shop.offers.get(p.id);
    const now = q ? offerText(q) : '';
    info.append(node('strong', '', p.name), node('small', '', p.blurb));
    if (p.id === bestPack) info.append(node('small', 'shop-best', 'Best value for your next quest'));
    info.append(node('small', 'shop-now', q && emptyQuote(q) ? 'Your party is at its caps: nothing to add' : now));
    const owned = !p.consumable && shop.owned(p.id);
    const pending = shop.pendingIds.has(p.id);
    const price = shop.prices.get(p.id) ?? (import.meta.env.DEV ? `${p.placeholderUsd}*` : '—');
    const label = owned ? 'Owned' : pending ? 'Pending' : shop.available ? price : 'Unavailable';
    const b = button(label, 'buy shop-buy', () => { sfx('select'); analytics.selectItem(p, 'shop'); void shop.buy(p.id); });
    b.disabled = owned || pending || !shop.available || !shop.prices.has(p.id) || !q || emptyQuote(q);
    if (q && !b.disabled) b.setAttribute('aria-label', `${p.name}, ${price}: ${now}`);
    row.append(shopIcon(p), info, b);
    content.append(row);
  }
  // iOS only (App Review): restore the non-consumable Starter Bundle via AppStore.sync(). Never on Android/web.
  if (restoreAvailable(Capacitor.getPlatform()) && shop.state !== 'web') {
    const rb = button(shop.restoring ? RESTORING_LABEL : RESTORE_LABEL, 'gem-cta shop-restore', () => {
      sfx('select');
      void shop.restorePurchases().then(r => { const m = restoreMessage(r); if (m) showNotice(m); if (panel === 'shop') showShop(); });
    });
    rb.disabled = shop.restoring;
    content.append(rb);
  }
  if (shop.pendingIds.size) content.append(node('p', 'panel-meta', `Pending purchases are granted automatically once ${storeName} confirms them, with the amounts shown when you bought them.`));
  content.append(node('p', 'panel-meta', 'The amounts shown are exactly what you get. No loot boxes or random paid rewards. Everything in Idle Fantasy can be earned by playing.'));
  close.focus();
}
let bestPack = '';
function offerText(q: { xp: number; gold: number; gear?: { tier: number } }) {
  return [q.gold ? `+${format(q.gold)} gold` : '', q.xp ? `+${format(q.xp)} XP` : '', q.gear ? `+ a tier ${q.gear.tier} item` : ''].filter(Boolean).join(', ');
}
function shopIcon(p: Product) {
  const kind = p.id.split('.')[3];
  const icon = node('span', `shop-icon ${kind}`);
  icon.append(PixelIcon(kind === 'xp' ? 'gem' : kind === 'timeskip' ? 'hourglass' : kind === 'bundle' ? 'chest' : 'coin'));
  return icon;
}

// ---- Purple Gems (t378u) -----------------------------------------------------------
// Real money buys gems (gem packs); gems pay for warps, a gem -> gold exchange, Haste, Rally and
// outfit dyes. Fights and quests pay gold only (plus a starter grant and one gem per chapter boss).
let gemGold: ReturnType<typeof goldOffer>[] = [];
let dyePick: { hero: number; dye: number } | null = null;
/** The one-time starter grant, as soon as there is a town, port or castle to warp to. */
function checkStarterGems() {
  const unlocked = mapEntries().some(e => e.visited && warpable(e.kind));
  if (grantStarter(game, unlocked)) {
    showNotice({ title: `+${STARTER_GEMS} Purple Gems`, detail: 'Warping is unlocked! Warps to towns you have visited cost Purple Gems; walking there is always free.', tone: 'loot' });
    save(); refreshHud();
  }
}
function gemBar() {
  const top = node('div', 'pool-bar');
  const pool = node('div', 'pool gem-pool');
  pool.append(PixelIcon('pgem'), node('strong', '', format(gemCount(game))), node('small', '', 'Purple Gems'));
  pool.setAttribute('aria-live', 'polite');
  top.append(pool);
  return top;
}
function gemPrice(n: number) {
  const b = node('span', 'gem-price');
  b.append(document.createTextNode(String(n)), PixelIcon('pgem'));
  return b;
}
/** Short of gems for something: say how many it costs and offer the gem shop. */
function showGemsShort(cost: number, what: string) {
  showSheet('gems-short', 'Not enough gems');
  const have = gemCount(game);
  analytics.storeView('gems_short', shop.state, what.replace(/\s+/g, '_'));   // [analytics] which sink sent the player to the store
  const row = node('div', 'shop-row gem-short');
  const icon = node('span', 'shop-icon gems'); icon.append(PixelIcon('pgem'));
  const info = node('div', 'row-info');
  info.append(node('strong', '', `It costs ${cost} Purple Gems to ${what}.`), node('small', '', `You have ${have}. You need ${cost - have} more.`));
  row.append(icon, info);
  content.append(gemBar(), row,
    node('p', 'panel-meta', 'Purple Gems come from gem packs, plus a few from the story. Walking anywhere is always free.'),
    button('Get Purple Gems', 'buy gem-cta', () => { sfx('select'); openGemPacks(); }));
  close.focus();
}
function showGems(refreeze = panel !== 'gems') {
  showSheet('gems', 'Purple Gems');
  if (refreeze || gemGold.length !== GOLD_OFFERS.length) {
    const st = packState(), ctx = packContext(st);
    gemGold = GOLD_OFFERS.map(x => goldOffer(st, x, ctx));
    dyePick = null;
  }
  const intro = shop.state === 'web'
    ? 'Purple Gems pay for warps and a few conveniences. Gem packs can be bought in the Android app; on the web you start with a few, find one in some chests, and get one per chapter boss.'
    : 'Purple Gems pay for warps and a few conveniences. Gold comes from chests and quests; gems come from gem packs, some chests and each chapter boss.';
  content.append(gemBar(), node('p', 'panel-meta shop-intro', intro));
  const packsHead = node('h2', 'hero-label', 'Gem packs');
  packsHead.id = HURRY_GET_GEMS.anchor;
  content.append(packsHead);
  for (const p of GEM_PRODUCTS) content.append(gemPackRow(p));
  content.append(node('h2', 'hero-label', 'Spend gems'));
  GOLD_OFFERS.forEach((x, i) => {
    const q = gemGold[i], gold = q?.gold ?? 0;
    content.append(spendRow('coin', x.label, q ? goldOfferText(q, x) : '', x.gems, gold > 0, () => {
      // The amount on the card is exactly what is paid (frozen when the panel opened).
      if (spendGems(game, x.gems, 'gold_offer')) { grantGold(game, gold, 'gem_exchange'); sfx('coin'); showNotice({ title: `+${format(gold)} gold`, detail: `${x.label} for ${x.gems} Purple Gems.`, tone: 'loot' }); save(); refreshHud(); showGems(true); }
    }));
  });
  content.append(hurrySpendRow());
  const left = hasteLeft(game, Date.now());
  content.append(spendRow('hourglass', left ? `Haste · ${Math.ceil(left / 60000)} min left` : 'Haste', `Double XP and gold for an hour, live and while you're away${left ? ' (adds an hour)' : ''}`, HASTE.gems, true, () => {
    if (buyHaste(game, Date.now())) { sfx('upgrade'); showNotice({ title: 'Haste!', detail: 'Double XP and gold for the next hour.', tone: 'level' }); save(); refreshHud(); showGems(); }
  }));
  // Rally is bought from its own button after a defeat: an info row (with its price) rather than a buy button.
  const rally = node('div', 'shop-row gem-spend gem-info');
  const ric = node('span', 'shop-icon timeskip'); ric.append(PixelIcon('pgem'));
  const rinfo = node('div', 'row-info');
  rinfo.append(node('strong', '', 'Rally'), node('small', '', 'After a defeat, a Rally button gets the party up where it fell, or fully heals it right after it regroups.'));
  rally.append(ric, rinfo, gemPrice(RALLY_GEMS));
  content.append(rally);
  content.append(node('h2', 'hero-label', 'Outfit dyes'));
  game.heroes.forEach((_, i) => content.append(dyeRow(i)));
  content.append(node('p', 'panel-meta', 'The amounts shown are exactly what you get. No loot boxes. Warps can always be replaced by walking.'));
  close.focus();
}
function gemPackRow(p: GemProduct) {
  const row = node('div', 'shop-row gem-pack');
  const icon = node('span', 'shop-icon gems'); icon.append(PixelIcon('pgem'));
  const info = node('div', 'row-info');
  info.append(node('strong', '', p.name), node('small', 'shop-now gem-now', `+${p.gems.toLocaleString('en-US')} Purple Gems`));
  // Every pack always shows: bought through Play when Play lists it, a DEV test purchase on debug
  // builds, otherwise its catalog price with the reason it cannot be bought now (iap/gempacks.ts).
  const v = gemPackView(p, { state: shop.state, price: shop.prices.get(p.id), pending: shop.pendingIds.has(p.id), dev: shop.dev });
  if (v.note) info.append(node('small', v.action === 'dev' ? 'gem-dev-note' : 'gem-pack-note', v.note));
  const b = button(v.label, `buy shop-buy${v.action === 'dev' ? ' gem-dev-buy' : ''}${v.action === 'none' ? ' gem-pack-off' : ''}`, () => {
    sfx('select');
    if (v.action === 'buy') void shop.buyGems(p.id);
    else if (v.action === 'dev') showDevGemConfirm(p);
    // Not buyable now (release): say why instead of a dead button.
    else showNotice({ title: 'Gem packs', detail: shop.pendingIds.has(p.id) ? `Waiting for ${storeName} to confirm this purchase.` : packUnavailableMessage(p, { state: shop.state, price: shop.prices.get(p.id) }) });
  });
  if (v.action === 'none') b.setAttribute('aria-disabled', 'true');
  if (v.action === 'dev') b.setAttribute('aria-label', `${DEV_BUY_LABEL}: ${p.name}, ${p.gems} Purple Gems, no charge`);
  row.append(icon, info, b);
  return row;
}
/** Debug builds: confirm a DEV test purchase (no Play, no charge), then grant + save and go back to the packs. */
function showDevGemConfirm(p: GemProduct) {
  if (!shop.dev) return;
  const v = devConfirmView(p);
  showSheet('gems-dev-confirm', v.title);
  const row = node('div', 'shop-row gem-dev-confirm');
  const icon = node('span', 'shop-icon gems'); icon.append(PixelIcon('pgem'));
  const info = node('div', 'row-info');
  info.append(node('strong', 'gem-dev-line', v.line), node('small', '', v.detail));
  row.append(icon, info);
  const ok = button(v.confirm, 'buy gem-cta gem-dev-ok', () => {
    if (shop.devGrantGems(p.id)) openGemPacks();
  });
  const cancel = button(v.cancel, 'gem-cta gem-dev-cancel', () => { sfx('select'); openGemPacks(); });
  content.append(gemBar(), row, ok, cancel);
  ok.focus();
}
function spendRow(icon: 'coin' | 'hourglass', title: string, detail: string, cost: number, enabled: boolean, act: () => void) {
  const row = node('div', 'shop-row gem-spend');
  const ic = node('span', `shop-icon ${icon === 'coin' ? 'gold' : 'timeskip'}`); ic.append(PixelIcon(icon));
  const info = node('div', 'row-info');
  info.append(node('strong', '', title), node('small', '', detail));
  const b = button('', 'buy shop-buy gem-buy', () => {
    if (gemCount(game) < cost) { showGemsShort(cost, title.toLowerCase().startsWith('haste') ? 'buy Haste' : 'buy this gold'); return; }
    act();
  });
  b.append(gemPrice(cost));
  b.disabled = !enabled;
  b.setAttribute('aria-label', `${title} for ${cost} Purple Gems`);
  row.append(ic, info, b);
  return row;
}
// ---- Hurry (Todd, 2026-12-10): gems skip travel time on a long "Walk there" journey ----------
/** Why Hurry cannot run right now (inside a place, in a battle, warping), or null. */
function hurryBlocked(): string | null {
  if (game.world?.inside) return 'Head back outside first: Hurry works on the road.';
  return world.hurryBlocker();
}
/** The small gem button on the travel bar, the Map's travel card and the gem panel all open this. */
function hurryButton(className = 'buy hurry-btn') {
  const b = button('', className, () => { sfx('select'); showHurry(); });
  b.append(PixelIcon('pgem'), node('span', '', 'Hurry'));
  b.setAttribute('aria-label', 'Hurry: skip travel time for Purple Gems');
  return b;
}
function hurrySpendRow() {
  const d = game.world?.dest, eta = d ? hurryEta(game) : 0, qs = hurryQuotes(game, eta);
  const row = node('div', 'shop-row gem-spend');
  const ic = node('span', 'shop-icon timeskip'); ic.append(PixelIcon('hourglass'));
  const info = node('div', 'row-info');
  info.append(node('strong', '', d && qs.length ? `Hurry to ${d.name}` : 'Hurry'),
    node('small', '', qs.length ? `${etaDH(eta)} left · ${qs.map(q => q.label.toLowerCase()).join(' or ')}` : 'Skip the walk on a journey over an hour long: pick a place on the Map and Walk there.'));
  const b = button('', 'buy shop-buy gem-buy', () => { sfx('select'); showHurry(); });
  if (qs.length) b.append(document.createTextNode('from '), gemPrice(Math.min(...qs.map(q => q.gems))));
  else b.append(document.createTextNode('No trip'));
  b.disabled = !qs.length;
  row.append(ic, info, b);
  return row;
}
/** Close whatever sheet is open and show the Purple Gems sheet scrolled to its gem packs. */
function openGemPacks() {
  showGems(true);
  const head = document.getElementById(HURRY_GET_GEMS.anchor);
  if (!head) return;
  // Below the sticky balance bar, so the heading and the first pack are in view.
  requestAnimationFrame(() => {
    const bar = content.querySelector<HTMLElement>('.pool-bar')?.offsetHeight ?? 0;
    content.scrollTop += head.getBoundingClientRect().top - content.getBoundingClientRect().top - bar - 8;
  });
}
/** Hurry's balance row with the "+ Get more gems" button beside the count. */
function hurryGemBar() {
  const bar = gemBar();
  const get = button(HURRY_GET_GEMS.label, 'buy hurry-get-gems', () => { sfx('select'); openGemPacks(); });
  get.setAttribute('aria-label', 'Get more Purple Gems: open the gem packs in the Shop');
  bar.append(get);
  return bar;
}
/** Tapping an option the player cannot afford: nothing is spent, the shop button is pointed at. */
function nudgeGetGems() {
  const b = content.querySelector<HTMLElement>('.hurry-get-gems');
  if (!b) return;
  sfx('select');
  b.classList.remove('nudge');
  void b.offsetWidth;   // restart the animation
  b.classList.add('nudge');
  b.focus();
}
let hurryFrozen: HurryQuote[] = [];
/** The Hurry menu: the options for the current journey (frozen when it opens), then a confirm step. */
function showHurry(pick: HurryQuote | null = null, refreeze = !pick) {
  showSheet('hurry', 'Hurry');
  const d = game.world?.dest;
  if (refreeze || !hurryFrozen.length || hurryFrozen[0].destId !== d?.id) hurryFrozen = hurryQuotes(game);
  content.append(hurryGemBar());
  // Inside a place the road is out of reach (the menu says so); a fight or a warp is checked on confirm.
  const blocked = game.world?.inside ? hurryBlocked() : null;
  if (!d || !hurryFrozen.length) {
    content.append(node('p', 'panel-meta', d ? `${d.name} is less than an hour away: the party is nearly there.` : 'No journey right now. Pick a place on the Map and Walk there; on a trip over an hour long, Hurry skips the walk.'),
      button('Open the Map', 'buy gem-cta', () => { sfx('select'); showMap(); }));
    close.focus();
    return;
  }
  const eta = hurryFrozen[0].eta;
  content.append(node('p', 'panel-meta shop-intro', `Walking to ${d.name} · ${etaDH(eta)} left. Hurry skips travel time. Bonus XP and gold depend on the area ahead, your party and your savings.`));
  if (blocked) content.append(node('p', 'panel-meta cc-status', blocked));
  if (pick) {
    const t = hurryConfirmText(pick, format, etaDH);
    const card = node('div', 'shop-row hurry-confirm');
    const ic = node('span', 'shop-icon timeskip'); ic.append(PixelIcon('hourglass'));
    const info = node('div', 'row-info');
    info.append(node('strong', '', t.title), node('small', '', t.detail), node('small', 'shop-now', t.gain));
    card.append(ic, info);
    const have = gemCount(game);
    if (have < pick.gems) info.append(node('small', 'cc-status', `You have ${have}. You need ${pick.gems - have} more.`));
    const go = button('', 'buy gem-cta', () => {
      if (gemCount(game) < pick.gems) { showGemsShort(pick.gems, 'hurry'); return; }
      const wait = hurryBlocked();
      if (wait) { showNotice({ title: 'Hurry', detail: wait }); return; }
      const r = applyHurry(game, pick, Date.now());
      if (!r.ok) { showNotice({ title: 'Hurry', detail: r.reason }); showHurry(); return; }
      analytics.log('hurry_use', { amount: r.gems, duration_s: Math.round(pick.secs), zone: analytics.where().zone, level: analytics.where().level, balance_after: gemCount(game) });   // [analytics]
      sfx('coin');
      destEta.at = 0;   // the travel bar shows the new ETA at once
      world.resync();
      save(); refreshHud();
      showNotice({ title: r.outside ? `${pick.dest} is just ahead!` : r.arrived ? `Arrived at ${pick.dest}!` : `Hurried ${etaDH(pick.secs)}`, detail: `+${format(r.xp)} XP · +${format(r.gold)} gold · ${r.gems} Purple Gems spent${r.found.length ? ` · found ${r.found.slice(0, 3).join(', ')}` : ''}`, tone: 'loot' });
      closeSheet();
    });
    go.append(document.createTextNode(`${pick.label} · `), gemPrice(pick.gems));
    go.disabled = !!blocked;
    content.append(card, go, button('Back', 'buy gem-cta', () => { sfx('select'); showHurry(null, false); }));
    close.focus();
    return;
  }
  for (const q of hurryFrozen) {
    const row = node('div', 'shop-row gem-spend');
    const ic = node('span', 'shop-icon timeskip'); ic.append(PixelIcon('hourglass'));
    const info = node('div', 'row-info');
    info.append(node('strong', '', q.label), node('small', '', q.kind === 'arrive' ? `Be at ${q.dest} now (${etaDH(q.eta)} sooner)` : `${etaDH(q.secs)} closer to ${q.dest}`),
      node('small', 'shop-now', !q.xp && !q.gold ? 'Travel only · no XP or gold' : `+${format(q.xp)} XP · +${format(q.gold)} gold`));
    // Short of gems: a "Need N more" hint, and the tap points at "+ Get more gems" (nothing is spent).
    const need = hurryNeedText(gemCount(game), q);
    if (need) { row.classList.add('hurry-short'); info.append(node('small', 'hurry-need', need)); }
    const b = button('', 'buy shop-buy gem-buy', () => {
      if (hurryTap(gemCount(game), q) === 'get-gems') { nudgeGetGems(); return; }
      sfx('select'); showHurry(q, false);
    });
    b.append(gemPrice(q.gems));
    b.disabled = !!blocked;
    b.setAttribute('aria-label', need ? `${q.label} for ${q.gems} Purple Gems. ${need}: get more gems` : `${q.label} for ${q.gems} Purple Gems`);
    row.append(ic, info, b);
    content.append(row);
  }
  content.append(node('p', 'panel-meta', 'You confirm before any gems are spent. Walking is always free.'));
  close.focus();
}

function dyeRow(i: number) {
  const row = node('div', 'shop-row dye-row');
  const info = node('div', 'row-info');
  const cur = dyeOf(game, i);
  info.append(node('strong', '', `${heroNames[i]} · ${cur === null ? 'own colours' : DYES[cur].name}`));
  const sw = node('div', 'dye-swatches');
  const swatch = (d: number | null) => {
    const b = node('button', `dye${cur === d ? ' on' : ''}${d !== null && !ownsDye(game, i, d) ? ' locked' : ''}`);
    b.type = 'button';
    if (d === null) b.classList.add('own'); else { b.style.background = `linear-gradient(135deg, ${DYES[d].main} 60%, ${DYES[d].accent} 60%)`; }
    b.setAttribute('aria-label', d === null ? `${heroNames[i]}: own colours` : `${heroNames[i]}: ${DYES[d].name}${ownsDye(game, i, d) ? '' : `, ${DYE_GEMS} gems`}`);
    b.addEventListener('click', () => {
      sfx('select');
      if (d === null || ownsDye(game, i, d)) { setDye(game, i, d); dyePick = null; save(); showGems(false); return; }
      dyePick = { hero: i, dye: d }; showGems(false);
    });
    return b;
  };
  sw.append(swatch(null), ...DYES.map((_, d) => swatch(d)));
  info.append(sw);
  row.append(info);
  if (dyePick?.hero === i) {
    const d = dyePick.dye;
    const b = button('', 'buy shop-buy gem-buy', () => {
      if (gemCount(game) < DYE_GEMS) { showGemsShort(DYE_GEMS, `dye ${heroNames[i]}'s outfit`); return; }
      if (setDye(game, i, d)) { sfx('upgrade'); dyePick = null; save(); refreshHud(); showGems(false); }
    });
    b.append(document.createTextNode(`${DYES[d].name} · `), gemPrice(DYE_GEMS));
    row.append(b);
  }
  return row;
}
let campEl: HTMLButtonElement | null = null;
/** The camp's free-warp button over the world (made on first use, like the Rally button). */
function campButton() {
  if (campEl) return campEl;
  const b = button('', 'px-btn camp-btn', () => {});
  b.addEventListener('pointerdown', e => { if (!e.isPrimary) return; e.preventDefault(); e.stopPropagation(); freeWarp(); });
  b.addEventListener('click', e => { if (e.detail === 0) freeWarp(); });
  b.append(PixelIcon(TRAVEL.warp.icon), node('span', '', ''));
  b.hidden = true;
  byId('game').append(b);
  return (campEl = b);
}
let rallyEl: HTMLButtonElement | null = null;
/** The Rally button (made on first use: refreshHud can run before this part of the module). */
function rallyButton() {
  if (rallyEl) return rallyEl;
  const act = () => {
    if (!world.rallyKind) return;
    if (gemCount(game) < RALLY_GEMS) { showGemsShort(RALLY_GEMS, 'rally the party'); return; }
    if (spendGems(game, RALLY_GEMS, 'rally') && world.rally()) { showNotice({ title: 'Rally!', detail: 'The heroes are back on their feet at full strength.', tone: 'level' }); save(); refreshHud(); }
  };
  const b = button('', 'px-btn px-btn--gold rally-btn', () => {});
  // It floats over the world canvas, which can hold pointer capture from a drag (the pointerup and
  // click then go to the canvas): act on pointerdown; keyboard clicks (detail 0) still work.
  b.addEventListener('pointerdown', e => { if (!e.isPrimary) return; e.preventDefault(); e.stopPropagation(); act(); });
  b.addEventListener('click', e => { if (e.detail === 0) act(); });
  // Todd 2026-12-12: no floating button in the middle of the screen any more. It is a compact pill
  // in the top HUD, at the right end of the travel row (the spare space beside the goal).
  b.append(PixelIcon('heart', 'rally-heart'), PixelIcon('pgem', 'rally-gem'), node('span', 'rally-label', ''), PixelIcon('pgem', 'rally-cost-gem'), node('span', 'rally-cost', ''));
  b.hidden = true;
  document.querySelector('.dest-row')!.append(b);
  return (rallyEl = b);
}

// ---- Settings ---------------------------------------------------------------------
/** Settings > Updates (Android): the app's own version and what the last Play update check said. */
function updateRows(): HTMLElement[] {
  const info = node('p', 'panel-meta', 'Idle Fantasy ' + appVersionLabel);
  const status = node('p', 'panel-meta', '');
  const redraw = () => { status.textContent = appUpdate.debugLines().join('\n'); status.style.whiteSpace = 'pre-line'; };
  void App.getInfo().then(i => { info.textContent = 'Idle Fantasy v' + i.version + ' (build ' + i.build + ')'; }).catch(() => { info.textContent = 'Idle Fantasy version unknown'; });
  redraw();
  const again = button('Check for update now', 'nav-action', () => {
    sfx('select');
    status.textContent = 'Asking Google Play…';
    void appUpdate.check('manual').then(redraw, redraw);
  });
  return [info, status, again];
}
function showEmergencyEscape() {
  const why = world.emergencyEscapeBlocker();
  if (why) {
    showNotice({ title: 'Emergency escape unavailable', detail: why });
    return;
  }
  sheet.close();
  const m = PixelModal('Emergency escape');
  m.body.append(
    node('p', '', 'Return to your last checkpoint or Hearth Camp for free. This ends your current route.'),
    button('Return to camp', 'nav-action', () => {
      const camp = world.emergencyEscape();
      m.close();
      if (!camp) {
        showNotice({ title: 'Emergency escape unavailable', detail: world.emergencyEscapeBlocker() ?? 'Try again in a moment.' });
        return;
      }
      quests?.system.setAutopilot(false);
      mapSpot = null;
      save();
      refreshHud();
      if (native) void rescheduleNotifications(game);
      showNotice({ title: `Escaped to ${camp.name}`, detail: "Your party is back on safe ground.", tone: 'region' });
    }),
  );
}
function showSettings() {
  showSheet('settings', 'Settings');
  const body = node('div', 'settings-body');
  const toggle = (label: () => string, act: () => void) => {
    const b = button(label(), 'nav-action', () => { act(); b.textContent = label(); save(); });
    return b;
  };
  if (native) body.append(...updateRows());   // version, build and the last Play update answer sit at the top
  body.append(
    button('Emergency escape', 'nav-action', showEmergencyEscape),
    button('Share Idle Fantasy ↗', 'nav-action', () => {
      if (native) window.location.assign(SHARE_URL);
      else window.open(SHARE_URL, '_blank', 'noopener,noreferrer');
    }),
    toggle(() => game.muted ? 'Sound: off' : 'Sound: on', () => { game.muted = !game.muted; setMuted(game.muted); syncAudioFocus(); initAudio(); sfx('select'); analytics.settingChange('sound', !game.muted); }),
    toggle(() => game.music ? 'Music: on' : 'Music: off', () => { game.music = !game.music; if (game.music && game.mix?.music === 0) { game.mix.music = 1; setMix(game.mix); } setMusicEnabled(game.music); syncAudioFocus(); analytics.settingChange('music', game.music); }),
    toggle(() => game.battleMusic !== false ? 'Battle music: on' : 'Battle music: off', () => { game.battleMusic = game.battleMusic === false; setBattleMusic(game.battleMusic); sfx('select'); analytics.settingChange('battle_music', game.battleMusic); }),
    toggle(() => `Battle speed: ${combatPace()}`, () => { cycleCombatPace(); sfx('select'); analytics.settingChange('battle_speed', combatPace().toLowerCase()); }),
    toggle(() => fpsOn ? 'FPS meter: on' : 'FPS meter: off', () => { fpsOn = !fpsOn; storage.setItem(FPS_KEY, fpsOn ? '1' : '0'); fpsSince = 0; sfx('select'); }),
    toggle(() => vfxReduced() ? 'Spell effects: reduced' : 'Spell effects: full', () => { setVfxReduced(!vfxReduced()); sfx('select'); analytics.settingChange('spell_effects', vfxReduced() ? 'reduced' : 'full'); }),
    // t381u: optional idle helper, off by default: buy affordable stock when the party visits an armory.
    toggle(() => game.keepAwake !== false ? 'Keep screen on: on' : 'Keep screen on: off', () => { game.keepAwake = game.keepAwake === false; keepAwake.setEnabled(game.keepAwake); save(); sfx('select'); analytics.settingChange('keep_screen_on', game.keepAwake); }),
    toggle(() => armoryState(game).auto ? 'Armory auto-buy: on' : 'Armory auto-buy: off', () => { const st = armoryState(game); st.auto = !st.auto; sfx('select'); save(); analytics.settingChange('armory_auto', st.auto); }),
    ...(native ? [toggle(() => notifyState(game).on ? 'Travel notifications: on' : 'Travel notifications: off', () => {
      const st = notifyState(game);
      st.on = !st.on;
      sfx('select');
      if (st.on) { st.asked = false; void askNotifications(game, 99).then(() => rescheduleNotifications(game)); } else void cancelNotifications();
    })] : []),
    ...(DEV_TOOLS ? [button('Spell gallery (dev)', 'nav-action', () => { sheet.close(); void import('./jobs/vfx/gallery').then(m => m.openSpellGallery()); })] : []),
    ...(analyticsLive ? [toggle(() => analytics.collectionEnabled ? 'Anonymous usage stats: on' : 'Anonymous usage stats: off', () => analytics.setCollectionEnabled(!analytics.collectionEnabled))] : []),
    button('Replay the prologue', 'nav-action', () => { sheet.close(); analytics.settingChange('replay_prologue', 'tap'); startPrologue(); }),
    // Hometown opening: debug builds (com.tbse.idlefantasy.debug) and the dev server only. Plays it
    // again without changing the save.
    ...(DEV_TOOLS || shop.dev ? [button('Replay hometown (dev)', 'nav-action', () => { sheet.close(); startHometown(true); })] : []),
    ...(PLAY_GAMES_ENABLED ? [playGamesRow()] : []),
    node('p', 'panel-meta', 'Your party explores, fights and loots on its own. Drag or use ← / → to nudge them. Heroes still standing after a fight share its XP and level up on their own. Spend gold on gear whenever you like. Change jobs on the Heroes screen.'),
    node('p', 'panel-meta', `While you're away, the party earns at full rate for 8 hours, then less, up to ${MAX_EFFECTIVE_HOURS.toFixed(1)} hours' worth within 48 hours (${EARLY_MAX_HOURS} hours' worth until the party beats a Lv ${milestoneFoeLevel(EARLY_RENOWN)} foe), and earns ${Math.round((ACTIVE_BONUS - 1) * 100)}% more while you watch, and keeps walking toward the next story place, or onward when there is none, in real time (it stops where the lands get too strong). Bosses, dungeons, wrecks, Star Shards and guardians wait for you.`),
    ...(native ? [node('p', 'panel-meta', 'Travel notifications are scheduled on this device only (none between 10pm and 8am): when the party reaches a place, waits at a boss door, or needs upgrades.')] : []),
  );
  const privacy = node('a', '', 'Privacy policy ↗');
  privacy.href = 'https://elliptic1.github.io/idle-fantasy/privacy.html';
  privacy.target = '_blank';
  privacy.rel = 'noopener noreferrer';
  body.append(privacy, node('p', 'panel-meta', 'Idle Fantasy ' + appVersionLabel + ' · free to play, no ads, no account required. Optional purchases on mobile.' + (analyticsLive ? ' Anonymous usage stats (Google Analytics for Firebase) help improve the game and never include personal info.' : '')));
  // music-themes: audition overlay, debug builds / ?music-debug only.
  void musicLabAllowed().then(ok => { if (ok) body.append(button('Music lab', 'nav-action', () => { sheet.close(); openMusicLab(); }), ...weatherDebugButtons(button), button('Rotate sun', 'nav-action', () => showNotice({ title: cycleLight(), detail: 'Enhanced 3D lighting preview' }))); });
  content.append(body);
  close.focus();
}

// ---- While you were away -----------------------------------------------------------
/**
 * Todd 2026-12-15: no "While you were away" window over the party any more (everyone pressed Collect
 * anyway). The rewards are collected at once and a short banner under the counters shows what came in;
 * the gold number waits for it (heldCounter.ts) and the counters pulse when it fades.
 */
/** The trip, as the old window told it, into the journal (the talk-log button). */
function journalAway(p: NonNullable<typeof game.pending>) {
  const lines = [`Away ${duration(p.seconds)}: ${xpFloatText(game, p.xp, format)}, +${format(p.gold)} G, ${format(p.kills)} foes defeated.`];
  if (p.walked) lines.push(`Walked ${p.walked.toLocaleString('en-US')} pace${p.walked === 1 ? '' : 's'}.`);
  if (p.passed?.length) lines.push(`Passed ${p.passed.join(', ')}.`);
  const dest = game.world?.dest;
  if (p.arrived && dest?.hold && dest.armory && dest.name === p.arrived) lines.push(`Reached ${p.arrived}: tier ${dest.armory} gear waits at the armory.`);
  else if (p.arrived && dest?.hold && dest.name === p.arrived) lines.push(`Reached ${p.arrived}: the boss waits behind the door.`);
  else if (p.arrived) lines.push(`Arrived at ${p.arrived}.`);
  else if (p.halted) lines.push(`Stopped: ${p.halted}.`);
  if (p.stuck) lines.push(`Stuck near ${p.stuck}: upgrade to push on.`);
  if (p.found?.length) lines.push(`Found ${p.found.join(', ')}.`);
  if (p.loot.length) lines.push(`Treasure: ${p.loot.length} item${p.loot.length > 1 ? 's' : ''}.`);
  if (p.wipes) lines.push(`Defeated ${p.wipes} time${p.wipes > 1 ? 's' : ''}, regrouped at camp.`);
  for (const j of p.journal ?? []) lines.push(j.text);
  logNote(game, { name: 'While you were away', kind: '', where: world.placeName, lines });
}

function collectAway() {
  const p = game.pending;
  if (!p) return;
  journalAway(p);
  if (PLAY_GAMES_ENABLED) gamesServices.onGameEvent('offline_collected');
  const found = collect(game) ?? [];
  analytics.idleReturn({ seconds: p.seconds, effective: p.effective, xp: p.xp, gold: p.gold, loot: p.loot.length, capped: p.capped });
  save();
  music('overworld');
  // Todd (2026-12-11): spares sold for gold are not news; only new or better gear gets a card.
  const kept = found.filter(f => f.stashed || f.equipped);
  if (kept.length) {
    const items: ItemCard[] = kept.map(f => itemCard(game, f.slot, f.tier, gearName(f.slot, { ...game.gear[f.slot], tier: f.tier }),
      f.stashed ? 'Equip it in Heroes' : 'Equipped'));
    showCard(kept.length === 1 ? items[0] : summarize(items, 'Treasure found while away'));
  }
  const held = p.gold > 0 ? hudGold.hold(p.gold, performance.now()) : 0;
  const banner = node('div', 'away-float');
  banner.setAttribute('role', 'status');
  banner.append(node('span', 'away-float-when', `Away ${duration(p.seconds)}`), node('span', 'away-float-xp', xpFloatText(game, p.xp, format)));
  if (p.gold > 0) banner.append(node('span', 'away-float-gold', `+${format(p.gold)} G`));
  document.querySelector('.hud')!.append(banner);
  if (p.gold > 0) sfx('coin');
  refreshHud();
  banner.addEventListener('animationend', () => {
    banner.remove();
    if (held) { hudGold.release(held, performance.now(), game.gold); showGold(); }
    if (p.gold > 0 || found.length) pulseStat('gold');
  }, { once: true });
}

// ---- intro flow ---------------------------------------------------------------------
/**
 * Todd 2026-12-12: the Map used to open on a coarse globe that sharpened over the next second or two.
 * Once the game is running, the cells of the Map's first view (the panel and the full-screen shape,
 * around the party) are computed in the background, a few milliseconds at a time.
 */
let mapWarmTimer = 0;
function warmMapInBackground() {
  clearTimeout(mapWarmTimer);
  const terrain = globeTerrain(game.seed), at = { c: world.pos, u: world.heading, zoom: 6 };
  const shapes = [{ w: MAP_PX, h: MAP_PX }, { w: Math.max(60, Math.round(innerWidth / FULL_PX)), h: Math.max(60, Math.round(innerHeight / FULL_PX)) }];
  const warmer = new Warmer(terrain, () => warmMapView(terrain, at, shapes, at.zoom));
  const tick = () => {
    try { if (warmer.step(5)) return; } catch (err) { console.error('map preload failed', err); return; }
    mapWarmTimer = window.setTimeout(tick, 40);
  };
  mapWarmTimer = window.setTimeout(tick, 1500);
}

function startGame() {
  playing = true;
  warmMapInBackground();
  music('overworld');
  refreshHud();
  analytics.screen('world');
  if (game.pending) collectAway();
}

function startPrologue() {
  playing = false;
  music('prologue');
  analytics.screen('prologue');
  if (!game.introSeen) analytics.tutorialBegin('prologue');
  const first = !game.introSeen;
  // A brand-new game (Todd): the story is told over the hometown, everyone still indoors and the
  // world frozen; finishing it or Skip starts the hometown scene (heroes come out of their houses).
  const town = hometownPending(game) ? startHometown(false, true) : null;
  playPrologue(root, {
    overTown: !!town,
    onCard: i => { if (first) analytics.tutorialStep('prologue', `card_${i + 1}`, i + 1); },
    onDone: skipped => {
      if (first) { if (skipped) analytics.tutorialSkip('prologue'); else analytics.tutorialComplete('prologue'); }
      game.introSeen = true;
      save();
      if (town) { music('camp'); analytics.screen('hometown'); town.begin(); }
      else startGame();
    },
  });
}

/**
 * Hometown opening (Todd, 2026-12-11): a new game starts in town. The heroes come out of their
 * houses, talk to the townsfolk, get their first weapons, gather and leave through the gate; then
 * the camera pulls back from the party to the whole planet. Played or skipped, it ends the same:
 * starter weapons in hand (finishHometown, no XP), the party at the world start. `replay` (dev
 * button) plays it again without touching the save.
 */
function startHometown(replay = false, held = false): HometownScene | null {
  if (townScene) return null;
  playing = false;
  townScene = true;
  if (!held) { music('camp'); analytics.screen('hometown'); }
  const heroes: TownHero[] = game.heroes.map((h, i) => ({ name: heroNames[i], job: h.job, weapon: gearName(i * 3) }));
  const icons = game.heroes.map((_, i) => item(game, i * 3, game.gear[i * 3], false));
  const town = placesOf(game.seed)[0]?.name ?? 'Home';
  if (!replay) analytics.tutorialBegin('hometown');   // [analytics] skip duration_s = where in the scene (plan.ts beats)
  return playHometown(root, {
    heroes, icons, town, held, reveal: hometownReveal(),
    dress: game.heroes.map((_, i) => heroDress(game, i)), kit: game.heroes.map((_, i) => heroKit(game, i)),   // GB-135
    onDone: skipped => {
      townScene = false;
      globeTerrain(game.seed).dropFiner(2);   // the reveal's fine cells (~1.3 M) have played: free them; the Map refills lazily
      if (!replay) {
        if (skipped) analytics.tutorialSkip('hometown'); else analytics.tutorialComplete('hometown');
        finishHometown(game);
        save();
        if (skipped) showNotice({ title: 'Starter weapons equipped', detail: heroes.map(h => `${h.name}: ${h.weapon}`).join(' · '), tone: 'loot' });
      }
      startGame();
      // Todd: outside the gate they stop and take in the open land and the horizon before walking on
      // (bigworld/lookout.ts; no fights during it, the first one a little after).
      world.lookAround();
    },
  });
}

/** The hometown reveal: the real globe, pulling back from the party to the whole world. */
function hometownReveal(): HometownOpts['reveal'] {
  // No cloud cover here: for these few seconds the whole world shows (the clouds are back on the map).
  const terrain = globeTerrain(game.seed), glow = glowSite();
  const view: GlobeView = { c: world.pos, u: world.heading, zoom: REVEAL_ZOOM_FROM };
  let buf: HTMLCanvasElement | null = null, bctx: CanvasRenderingContext2D | null = null, img: ImageData | null = null;
  // Todd 2026-12-12: the globe used to draw from cells that fill in a little each frame (pixelated,
  // then sharpening). The scene calls warm() while the town plays: every cell the pull-back shows is
  // computed up front, and the fade waits for it (hometown/scene.ts).
  let warmer: Warmer | null = null, warmAspect = 0;
  const reveal: NonNullable<HometownOpts['reveal']> = (k, time, aspect) => {
    const { w, h } = revealSize(aspect);
    if (!buf || buf.width !== w || buf.height !== h) {
      buf = document.createElement('canvas'); buf.width = w; buf.height = h;
      bctx = buf.getContext('2d')!; img = bctx.createImageData(w, h);
    }
    view.w = w; view.h = h;
    view.zoom = revealZoom(k);
    renderGlobe(bctx!, img!, view, {
      explorer: world.explorer, terrain, party: world.pos, heading: world.heading, pole: world.intendedPole, spawn: world.planet.spawn,
      markers: [], time, glow,
    });
    terrain.frame();
    return buf;
  };
  reveal.warm = (aspect, ms) => {
    if (!warmer || Math.abs(aspect / warmAspect - 1) > 0.01) {
      warmAspect = aspect;
      warmer = new Warmer(terrain, () => warmReveal(terrain, { c: world.pos, u: world.heading, zoom: REVEAL_ZOOM_FROM }, aspect));
    }
    return warmer.step(ms);
  };
  return reveal;
}

/** This app's versionCode (Android), once boot has asked; null on the web. */
let appVersionCode: number | null = null;

/** The last-run heartbeat (resumeAfterUpdate.ts): this run's versionCode, now, and whether it is being played. */
function heartbeat() {
  if (appVersionCode === null) return;
  writeLastRun(localStorage, { vc: appVersionCode, at: Date.now(), playing: playing && !splashUp && !townScene && game.introSeen && !hometownPending(game) });
}

async function boot() {
  // Relaunched by an in-game update (src/resumeAfterUpdate.ts): the flags (localStorage and the
  // native one that is surely on disk) are always consumed here; a fresh one, or a versionCode that
  // went up right after the last run was being played, skips the splash and the game simply
  // continues from the save, as the start tap would. The last run's heartbeat is read before this
  // run writes its own. The world stays frozen (as under the splash) while the native side answers.
  splashUp = true;
  const now = Date.now();
  const localFlag = consumeResumeAfterUpdate(localStorage, now);
  const prev = readLastRun(localStorage);
  const nat = await takeNativeResume();
  appVersionCode = nat?.versionCode ?? null;
  const why = resumeReason({ localFlag, nativeAt: nat?.at ?? null, prev, vc: appVersionCode, now: Date.now() });
  console.info('IdleUpdate boot: local flag=' + localFlag + ' native flag=' + (nat?.at ?? 'n/a') + ' versionCode=' + (appVersionCode ?? 'n/a')
    + ' last run=' + (prev ? JSON.stringify(prev) : 'none') + ' -> ' + (why ?? 'splash'));
  heartbeat();
  setInterval(heartbeat, HEARTBEAT_MS);
  const mode = bootMode(why !== null, game, hometownPending(game));
  setMix(game.mix);
  if (mode === 'resume') {
    analytics.appOpen('cold');
    // Sound settings first, then straight into the world theme (no title music under a splash that
    // is not there). Autoplay normally works (the title theme relies on it); if the WebView holds
    // the audio back, the first touch starts it (startAudio's one-shot pointerdown).
    setMuted(game.muted);
    setMusicEnabled(game.music);
    setBattleMusic(game.battleMusic !== false);
    analytics.log('splash_view', { ui_surface: 'update_resume', outcome: 'skipped', app_session_n: analytics.sessionNumber });
    enterGame(false);
    return;
  }
  // The title theme starts now, under the splash, with no tap (settings first; see titleMusic.ts).
  startTitleMusic({ setMuted, setMusicEnabled, setMusic: music, initAudio }, game);
  analytics.screen('title');
  analytics.appOpen('cold');   // [analytics] app session 1 of this launch (resumes: updateActivity)
  analytics.log('splash_view', { ui_surface: 'cold_start', outcome: 'tap', app_session_n: analytics.sessionNumber });
  // The splash waits for a genuine tap (src/splash.ts); only then does the game, and with it the
  // "While you were away" summary (startGame -> collectAway), appear.
  splashUp = true;   // the world is frozen until the tap (worldRuns)
  showTitle(root, {
    continuing: game.introSeen,
    onStart: () => enterGame(true),
  });
}

/** Leave the (cold-start) title: the start tap, or straight away after an update relaunch. */
function enterGame(tapped: boolean) {
  splashUp = false;
  document.documentElement.classList.remove('booting'); // index.html: the HUD stays hidden until the title is left
  startAudio();
  if (tapped) sfx('select');
  if (!game.introSeen) startPrologue();
  else if (hometownPending(game)) startHometown();   // closed mid-opening: play it again
  else startGame();
}

/** Sound already started on the splash (boot); the start tap re-wakes it if the platform still
 *  held it back. With no splash (update relaunch) the first touch does that instead. */
function startAudio() {
  initAudio();
  document.addEventListener('pointerdown', () => { if (!document.hidden) initAudio(); }, { once: true, capture: true });
}

/** t420u: back after more than 5 minutes away, the splash shows again and waits for a tap; the
 *  "While you were away" summary comes only after that tap. */
let hiddenAt: number | null = null;
/** The title splash is up (cold start or resume): no gameplay at all until it is tapped. */
let splashUp = false;
function resumeSplash() {
  if (splashUp || !game.introSeen || townScene) return;
  splashUp = true;
  const wasPlaying = playing;
  playing = false;
  analytics.log('splash_view', { ui_surface: 'resume', outcome: 'tap', app_session_n: analytics.sessionNumber });   // [analytics]
  showTitle(root, {
    continuing: true,
    onStart: () => {
      splashUp = false;
      playing = wasPlaying;
      if (playing && game.pending) collectAway();
    },
  });
}

// ---- input --------------------------------------------------------------------------
byId('heroes').addEventListener('click', () => { sfx('select'); showHeroes(); });
byId('map').addEventListener('click', () => { sfx('select'); analytics.mapOpen('tab'); showMap(); });
byId('hurry').addEventListener('click', () => { sfx('select'); showHurry(); });
byId('dest').addEventListener('click', () => { sfx('select'); analytics.mapOpen('dest_chip'); const d = game.world?.dest; if (d && mapView) { centreGlobe(mapView, d.p); mapFollow = false; } showMap(); });
byId('gems').addEventListener('click', () => { sfx('select'); showGems(); analytics.storeView('gems', shop.state); void shop.restore(); });
byId('shop').addEventListener('click', () => { sfx('select'); showShop(); analytics.storeView('shop', shop.state); void shop.restore(); });
byId('settings').addEventListener('click', () => { sfx('select'); showSettings(); });
byId('world-tab').addEventListener('click', () => { if (sheet.open) { sfx('select'); closeSheet(); } });
close.addEventListener('click', () => sheet.close());
scrim.addEventListener('click', closeSheet);
hint.addEventListener('click', hideHint);
// Escape and the Android Back gesture / button close the topmost overlay (src/ui/backstack.ts).
window.addEventListener('keydown', e => { if (e.key === 'Escape' && handleBack()) { e.preventDefault(); e.stopPropagation(); } }, true);
let fullResize = 0;
window.addEventListener('resize', () => {
  chromeAt = -1e9;
  if (sheet.open) measureChrome();
  // Full-screen map: a new buffer for the new shape (rotation, split screen).
  if (mapFull && panel === 'map') { clearTimeout(fullResize); fullResize = window.setTimeout(() => { if (mapFull && panel === 'map') showMap(); }, 150); }
});
sheet.addEventListener('close', () => {
  if (sheet.open) return;
  finishBestRun();
  world.scout.handoff.closed();   // the world is showing again (a no-op after the pinch back in)
  mapHoming = false;
  if (mapFull) setMapFull(false);
  if (panel === 'armory') { armoryOpen = null; world.shopHold = 0; }   // the party walks on
  releaseSheet?.(); releaseSheet = null;
  if (panel === 'map') analytics.mapClose();   // [analytics]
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
// Scout camera (t419u): pulling out past the wide view, or a two-finger drag up, climbs to hilltop and bird's-eye.
const midY = () => { const [a, b] = [...pinch.values()]; return a && b ? (a.y + b.y) / 2 : 0; };
let pinchMid = 0;
canvas.addEventListener('pointerdown', e => { pinch.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pinch.size === 2) { pinchDist = spread(); pinchMid = midY(); dragging = undefined; steer = 0; } });
canvas.addEventListener('pointermove', e => {
  if (!pinch.has(e.pointerId)) return;
  pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch.size === 2 && !world.interior) {
    const d = spread(), m = midY();
    if (pinchDist > 0 && d > 0) world.zoomBy(d / pinchDist, true);
    if (pinchMid) world.scoutDrag((m - pinchMid) / canvas.getBoundingClientRect().height * 320);
    pinchDist = d; pinchMid = m;
  }
});
for (const name of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(name, e => { if (pinch.size === 2) world.scoutRelease(); pinch.delete(e.pointerId); pinchDist = 0; pinchMid = 0; });
canvas.addEventListener('wheel', e => { if (world.interior) return; e.preventDefault(); world.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });

// The HUD tools (src/ui/hudTools.ts): a list behind the ⋯ button. The talk log: who the party talked to, newest first.
initToolMenu(byId('tools-toggle'), byId('tools-list'), canvas);
// Internal testing only (release.yml): with no URL at build time the button and its code are compiled out.
const DEV_NOTES_URL = import.meta.env.VITE_DEV_NOTES_URL;
if (DEV_NOTES_URL) void import('./ui/devNote').then(m => m.initDevNote(DEV_NOTES_URL, byId('tools-toggle'), {
  notify: showNotice,
  context: () => ({ version: appVersionLabel, platform: Capacitor.getPlatform(), place: world.placeName, level: displayLevel(world.placeLevel) }),
  modal: PixelModal,
  onTap: () => sfx('select'),
}));
byId('talk-log').addEventListener('click', () => { sfx('select'); showTalkLog(); });
// [share] one tap: an X post about what just happened, with the world as it looks now (share.ts).
/** The world canvas (2D, keeps its last whole frame between draws) as a PNG, upscaled by a whole number. */
function worldPicture() {
  const k = pictureScale(canvas.height), c = node('canvas');
  c.width = canvas.width * k; c.height = canvas.height * k;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL('image/png').split(',')[1] || undefined;
}
const share = createSharer({
  bridge: shareBridge(),
  // In the app an https page opens in the system browser, as the Settings share button does.
  open: url => { if (native) window.location.assign(url); else window.open(url, '_blank', 'noopener,noreferrer'); },
  picture: worldPicture,
});
byId('share-x').addEventListener('click', () => {
  sfx('select');   // before the picture is taken, which holds the main thread a moment
  const moment = moments.latest(Date.now()), foe = world.foeInfo;
  const source = moment?.kind ?? (foe ? 'fighting' : 'exploring');
  void share(postText(moment, nowText(foe, world.placeName))).then(outcome => {
    if (outcome === 'busy') return;
    analytics.log('share_x', { source, outcome, zone: analytics.where().zone, level: analytics.where().level });   // [analytics] never the post's words
    if (outcome === 'failed') showNotice({ title: 'Couldn\u2019t share', detail: 'Try again in a moment.' });
  });
});

const peacefulView = byId('peaceful-view');
peacefulView.setAttribute('aria-pressed', String(!!game.peacefulView));
peacefulView.addEventListener('click', () => {
  game.peacefulView = !game.peacefulView;
  peacefulView.setAttribute('aria-pressed', String(game.peacefulView));
  save();
  showNotice(game.peacefulView
    ? { title: 'Peaceful view on', detail: 'Your zoom stays put during encounters. Pick Zoom to float higher.' }
    : { title: 'Peaceful view off', detail: 'The camera will move in for encounters again.' });
});
// The audio button: rain, music and battle sounds each at their own volume. Turning one up while Sound or
// Music is off in Settings switches that back on, so a slider never does nothing.
initAudioMixer(byId('audio-mix'), byId('audio-mixer'), {
  levels: () => {
    if (game.muted) return { rain: 0, music: 0, battle: 0 };
    const m = cleanMix(game.mix);
    return game.music ? m : { ...m, music: 0 };
  },
  change: (channel, level) => {
    const m = cleanMix(game.mix);
    m[channel] = level;
    game.mix = m;
    setMix(m);
    if (level && game.muted) { game.muted = false; setMuted(false); initAudio(); }
    if (level && channel === 'music' && !game.music) { game.music = true; setMusicEnabled(true); }
  },
  commit: (channel, level) => {
    syncAudioFocus();
    if (channel === 'battle') sfx('hit');   // hear the new level even between fights
    save();
    analytics.settingChange(`volume_${channel}`, String(Math.round(level * 100)));
  },
});
// Look around and Zoom (Todd 2026-12-27: "I need more space to do that in") stay on until Done or Back.
// Looking around (lookaround.ts), a drag anywhere on the world turns and tilts the view, and it keeps still between
// drags; the party goes on its way and is not steered. Zoom is a slider (zoomscale.ts) and steering goes on.
const lookTool = byId('look-around'), zoomTool = byId('zoom-tool'), toolBar = byId('tool-bar'), zoomSlider = byId('zoom-slider');
const zoomBar = initZoomSlider({ track: byId('zoom-track'), thumb: byId('zoom-knob'), out: byId('zoom-out'), in: byId('zoom-in') }, {
  span: ZOOM_SPAN,
  place: () => world.zoomPlace,
  drag: place => world.zoomTo(place, true),
  settle: () => world.scoutRelease(),
  step: dir => { sfx('select'); world.zoomTo(zoomStep(world.zoomPlace, dir)); },
});
let lookFight = false, zoomPlacedAt = 0;
/** Between the HUD tools' buttons and whatever stands above the tab bar now (the steering chip, Enter). */
function placeZoom() {
  zoomPlacedAt = performance.now();
  const box = root.getBoundingClientRect();
  const { top, height } = fitSlider(box.height, root.querySelector('.hud-tools > button:last-of-type')!.getBoundingClientRect().bottom - box.top + 12, footer.getBoundingClientRect().top - box.top - 8);
  zoomSlider.style.setProperty('--zoom-top', `${top}px`);
  zoomSlider.style.setProperty('--zoom-h', `${height}px`);
}
const tool = createToolMode({
  start(mode) {
    byId('tool-hint').textContent = mode === 'look' ? 'Drag to look, tap to go' : 'Slide to zoom';
    toolBar.setAttribute('aria-label', mode === 'look' ? 'Look around' : 'Zoom');
    toolBar.hidden = false;
    if (mode === 'zoom') { zoomSlider.hidden = false; placeZoom(); zoomBar.sync(); return; }
    dragging = undefined; steer = 0;
    lookFight = world.fighting;
    root.classList.add('looking');
    world.lookPress();
  },
  end(mode) {
    toolBar.hidden = true;
    if (mode === 'zoom') { zoomBar.drop(); zoomSlider.hidden = true; return; }
    dragging = undefined;   // the rest of that drag does not steer
    root.classList.remove('looking');
    world.lookRelease();
  },
});
lookTool.addEventListener('click', () => {
  sfx('select');
  if (!world.mayLook) { showNotice({ title: 'Can\u2019t look around just now', detail: 'Try again when this scene is over.' }); return; }
  tool.start('look');
});
zoomTool.addEventListener('click', () => { sfx('select'); tool.start('zoom'); });
byId('tool-done').addEventListener('click', () => { sfx('select'); tool.end(); });
/** Each frame: a panel, a building or the title puts the tool away; so does what takes the camera from looking around. */
function stepTool() {
  if (!tool.mode) return;
  if (!playing || sheet.open || world.interior) { tool.end(); return; }
  if (tool.mode === 'zoom') {
    if (performance.now() - zoomPlacedAt > 200 && !zoomBar.held) placeZoom();
    zoomBar.sync();
    return;
  }
  const fighting = world.fighting;
  if (lookOver({ fighting: lookFight }, { fighting, peaceful: world.peacefulView, free: world.mayLook })) tool.end();
  lookFight = fighting;
}

function showTalkLog() {
  const m = PixelModal('Journal', { className: 'talk-log' });
  const list = talkLog(game), now = Date.now();
  if (!list.length) { m.body.append(node('p', 'panel-meta', 'Nothing yet. What the party finds, what folk tell it and what happens while you are away is kept here.')); return; }
  const ol = node('ol', 'tl-list');
  for (const e of list) {
    const li = node('li', 'tl-item'), head = node('div', 'tl-head');
    head.append(node('strong', 'tl-name', e.name));
    if (e.kind && !e.name.toLowerCase().includes(e.kind.toLowerCase())) head.append(node('span', 'tl-kind', e.kind));
    li.append(head, node('div', 'tl-meta', [e.where, talkAgo(e.at, now)].filter(Boolean).join(' · ')));
    for (const l of e.lines) li.append(node('p', 'tl-line', !l.who ? l.text : l.who === e.name ? `“${l.text}”` : `${l.who}: “${l.text}”`));
    ol.append(li);
  }
  m.body.append(ol);
}
canvas.addEventListener('pointerdown', e => {
  if (dragging || !e.isPrimary || pinch.size > 1) return;
  canvas.setPointerCapture(e.pointerId);
  dragging = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), moved: 0 };
});
canvas.addEventListener('pointermove', e => {
  if (dragging?.id !== e.pointerId) return;
  dragging.moved = Math.max(dragging.moved, Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y));
  if (tool.mode === 'look') { world.lookDrag(e.clientX - dragging.lx, e.clientY - dragging.ly); dragging.lx = e.clientX; dragging.ly = e.clientY; return; }
  // Inside castles and dungeons the party walks itself; drags don't steer there.
  steer = world.interior ? 0 : Math.max(-1, Math.min(1, (e.clientX - dragging.x) / 45));
});
/** A tap on the world. Looking around, it sends the party to what was tapped and ends the look, to watch it set off. */
function tapWorld(x: number, y: number, cssPerUnit: number): boolean {
  if (tool.mode !== 'look') return world.tap(x, y, cssPerUnit);
  const did = world.lookTap(x, y, cssPerUnit);
  if (did === 'go') tool.end();
  return !!did;
}
function release(e: PointerEvent) {
  if (e.pointerId !== dragging?.id) return;
  // A short tap without dragging goes to the world (boss door, Leave, castle offers; design §2.10).
  if (e.type === 'pointerup' && dragging.moved < 10 && performance.now() - dragging.t < 500) {
    const r = canvas.getBoundingClientRect();
    // A quick tap during a chest reveal skips it (the reward is already granted).
    if (world.revealing) world.skipReveal();
    // CSS px per logical px, so world taps can keep hit areas finger-sized (fieldtap.ts).
    else if (tapWorld((e.clientX - r.left) / r.width * 180, (e.clientY - r.top) / r.height * 320, r.width / 180)) { save(); refreshHud(); }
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
  keepAwake.setForeground(open);   // released in the background, back on return
  if (open) {
    analytics.appOpen('resume', hiddenAt === null ? undefined : Date.now() - hiddenAt);   // [analytics] a new app session
    const longAway = splashOnResume(hiddenAt, Date.now());
    hiddenAt = null;
    if (longAway && playing) resumeSplash();
    catchUpDungeon();
    settleAway(game, Date.now());   // nothing accrues while a new game is still at home
    if (game.world) delete game.world.insideAway;   // played just now (catchUpDungeon), not again on the next start
    world.resync();
    quests?.syncOffline(); // [quests] credit time away
    syncNotifications(true);
    previous = performance.now();
    // Behind a splash (resumeSplash cleared `playing`; or the cold-start title is still up) the
    // summary waits for the start tap; with no splash it shows right away.
    if (playing && !splashUp && game.pending) collectAway();
  } else {
    keys.clear();
    steer = 0;
    dragging = undefined;
    if (tool.mode === 'look') tool.end();
    // A town or castle visit ends when the app goes away: offline time is never spent standing in town.
    world.suspend();
    hiddenAt = Date.now();
    hudGold.flush(); showGold();   // coins in flight: the box shows the real total on return
    analytics.appBackground();   // [analytics] session_end + rollups, before the app may be killed
  }
  save();
  if (!open) syncNotifications(false);
}

/**
 * Back inside a dungeon after time away (Todd 2026-12-13: the party sat at "Tap to face <boss>" for
 * as long as the app was closed): the visit plays on live for that time (world.catchUpInterior:
 * fights, the boss, its credit, the way out), then the quests point the way on and the offline walk
 * (settleAway) covers the rest of the absence from outside. Returns the seconds played inside.
 */
function catchUpDungeon(now = Date.now()): number {
  if (!world.inDungeon || hometownPending(game)) return 0;
  const away = (now - game.stamp) / 1000;
  if (away < 1) return 0;
  const used = world.catchUpInterior(away);
  // That time is spent: the offline walk gets the rest (and the quests their next place first).
  game.stamp = Math.min(now, game.stamp + used * 1000);
  quests?.system.tick();
  return used;
}

/**
 * A cold start inside a dungeon: the absence was settled before the world existed (readSave), and
 * the offline walk, which never walks from inside, left its seconds in insideAway. Played live now;
 * once out, the rest of that time is walked (no second payout: settleAbsence paid the absence).
 */
function catchUpDungeonOnStart() {
  const w = game.world, away = w?.insideAway ?? 0;
  if (!w || !away) return;
  delete w.insideAway;
  if (!world.inDungeon || hometownPending(game)) return;
  const used = world.catchUpInterior(away);
  quests?.system.tick();
  if (!world.inDungeon && away - used > 60) { offlineWalk(game, away - used, Date.now(), Infinity, { approach: true }); world.resync(); }
  save();
}

/** Travel notifications (src/notify, design §12.5): re-planned on every open and pause; asked for once on the first long leg. */
function syncNotifications(foreground: boolean) {
  if (!native) return;
  const q = quests?.system.mainQuest;
  if (foreground && q) void askNotifications(game, mainN(q));
  void rescheduleNotifications(game);
}
// Music and sound effects stop whenever the app is away (screen off, home, recents) and come back on
// return only if sound is on. Audio is silenced FIRST in every handler, before any game logic that
// could throw, and listens to every away signal (see src/audioLifecycle.ts).
const audioLife = new AudioLifecycle(setAppBackground, document.hidden);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { audioLife.set('hidden', true); finishBestRun(); }
  else audioLife.foreground(native ? ['inactive', 'paused'] : []);
  updateActivity();
});

// In-game Update pill (Todd 2026-12-12): Play in-app updates. Checks on launch, on every return to
// the front, and every 12 min while in front; nothing shows unless Play has a newer version.
const appUpdate = new UpdateController({
  notice: detail => showNotice({ title: 'Game update', detail }),
  bridge: null,
  save: () => save(),
  // Only an update started while playing (not from under the title splash) skips the next splash.
  // The localStorage flag alone is not enough: it may not be on disk when Play kills the app. The
  // native one (SharedPreferences commit()) is awaited before Play is asked to install.
  markResume: async () => {
    if (splashUp || !game.introSeen) return;
    const at = Date.now();
    markResumeAfterUpdate(localStorage, at);
    heartbeat();
    const b = await nativeBridge;
    if (b?.setResume) await b.setResume({ at }).catch(() => undefined);
  },
  clearResume: () => { clearResumeAfterUpdate(localStorage); void nativeBridge.then(b => b?.clearResume?.()).catch(() => undefined); },
  render: v => renderUpdatePill(v),
  log: (outcome, source) => { analytics.log('play_update', source ? { outcome, source } : { outcome }); },
  trace: line => console.info(line),   // WebView console -> logcat (tag Capacitor/Console)
});
const renderUpdatePill = mountUpdatePill(byId('game'), () => { void appUpdate.tap(); });
if (native) {
  void nativeBridge.then(b => {
    if (!b) { console.info('IdleUpdate: no native bridge, update checks off'); return; }
    appUpdate.setBridge(b);
    void appUpdate.init();
    setInterval(() => { if (active) void appUpdate.check('timer'); }, CHECK_EVERY_MS);
  });
  void App.addListener('appStateChange', state => { if (state.isActive) void appUpdate.check('resume'); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void appUpdate.check('resume'); });
}
window.addEventListener('pagehide', () => { heartbeat(); finishBestRun(); audioLife.set('pagehide', true); hudGold.flush(); world.suspend(); if (active) save(); analytics.appBackground(); });
window.addEventListener('pageshow', () => audioLife.set('pagehide', false));
document.addEventListener('freeze', () => audioLife.set('frozen', true));
document.addEventListener('resume', () => audioLife.set('frozen', false));
// Android audio focus: music only while the game holds it (a call or another app's music silences it).
const audioFocus = initAudioFocus(has => audioLife.set('nofocus', !has));
function syncAudioFocus() { audioFocus(!game.muted && game.music && game.mix?.music !== 0); }
syncAudioFocus();
// A touch proves the game is in front: clear any away signal that went stale, and ask for audio
// focus again if another app took it while the game stayed open.
document.addEventListener('pointerdown', () => {
  if (document.hidden) return;
  audioLife.foreground();
  if (audioLife.has('nofocus')) syncAudioFocus();
}, true);
// Back in front (window focus, e.g. after a system dialog): resume the context if sound is on.
window.addEventListener('focus', () => { if (!document.hidden) initAudio(); });
if (native) {
  void App.addListener('pause', () => audioLife.set('paused', true));
  void App.addListener('resume', () => audioLife.set('paused', false));
  void App.addListener('appStateChange', state => {
    audioLife.set('inactive', !state.isActive);
    if (state.isActive) audioLife.set('paused', false);
    androidActive = state.isActive;
    if (state.isActive) void shop.restore();
    updateActivity();
  });
  // Back closes the topmost overlay (Hero view, then a job picker on it, then the sheet); only on
  // the bare world does it do the platform default (save, then minimise like a root activity).
  void App.addListener('backButton', () => {
    if (handleBack()) return;
    save();
    void App.minimizeApp();
  });
}

// Steering tutorial (design §3): until the player has turned for a moment, the hint pulses.
const touch = matchMedia('(pointer: coarse)').matches;
const controlLabel = byId('control-label');
const steerBar = document.querySelector<HTMLElement>('.steer')!;
let taught = 0;
function steerHint() {
  const learning = (world.explorer.save.tutorial ?? 0) < 1;
  if (learning) analytics.tutorialBegin('steering');   // [analytics] once per install
  steerBar.classList.toggle('teach', learning);
  controlLabel.textContent = learning
    ? (touch ? 'Drag left or right to turn' : 'Drag or press ← → to turn')
    : (touch ? 'Drag to turn · the party walks on its own' : 'Drag or ← → to turn · the party walks on its own');
}
steerHint();
// Steering hold (src/bigworld/steerhold.ts): the chip where the hint sits shows the held heading and the
// time left; a tap on it lets the party roam again (so does a tap on the party itself).
const holdChip = byId('steer-hold') as HTMLButtonElement;
const holdLabel = holdChip.querySelector<HTMLElement>('.sh-label')!;
const holdTime = holdChip.querySelector<HTMLElement>('.sh-time')!;
holdChip.addEventListener('click', () => { if (world.cancelSteerHold()) sfx('select'); syncHoldChip(); });
function syncHoldChip() {
  const v = playing && !world.interior && !world.fighting ? world.steerHold : null;
  if (holdChip.hidden !== !v) { holdChip.hidden = !v; chromeAt = -1e9; }
  if (!v) return;
  if (holdLabel.textContent !== v.label) holdLabel.textContent = v.label;
  if (holdTime.textContent !== v.time) holdTime.textContent = v.time;
  holdChip.style.setProperty('--frac', v.frac.toFixed(3));
  holdChip.style.setProperty('--rel', v.rel.toFixed(2));
}
// Todd 2026-12-16: in a town, port or castle on the overworld, "Enter <name>" takes the party inside
// (after Leave, or on arrival before the party walks in by itself).
const doorBtn = byId('town-door') as HTMLButtonElement;
const doorLabel = doorBtn.querySelector<HTMLElement>('.td-label')!;
doorBtn.addEventListener('click', () => { if (world.enterDoor()) { sfx('select'); save(); } syncDoor(); });
function syncDoor() {
  const d = playing && !sheet.open ? world.door : null;
  if (doorBtn.hidden !== !d) { doorBtn.hidden = !d; chromeAt = -1e9; }
  if (!d) return;
  const text = `Enter ${d.name}`;
  if (doorLabel.textContent !== text) { doorLabel.textContent = text; doorBtn.setAttribute('aria-label', `${text}: go inside`); }
}
// FPS readout (Todd 2026-12-14: "put a frames per second display in the top corner"): frames per
// second over the last half second, the quality level (bigworld/quality.ts) and the draw distance in
// tiles. Settings > FPS meter; on by default for now (internal builds).
const FPS_KEY = 'idle-fantasy.fps';
let fpsOn = storage.getItem(FPS_KEY) !== '0';
const fpsEl = byId('fps');
let fpsFrames = 0, fpsSince = 0;
function tickFps(now: number) {
  fpsFrames++;
  if (now - fpsSince < 500) return;
  const fps = Math.round(fpsFrames * 1000 / (now - fpsSince)), q = world.quality;
  fpsFrames = 0; fpsSince = now;
  fpsEl.hidden = !fpsOn;
  if (!fpsOn) return;
  fpsEl.textContent = world.interior ? `${fps} fps` : `${fps} fps · q${q.lvl} · ${Math.round(q.far / 10) * 10}`;
  fpsEl.toggleAttribute('data-slow', fps < 50);
}
let drawFailed = false;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - previous) / 1000));
  previous = now;
  if (!active) return;
  const work0 = performance.now();
  // A new game's party waits at the world start (no walking, no fights, no XP, no world clock) until
  // the first story and the hometown opening are over; a replay of the opening holds it too. Every
  // game is held while the title splash is up (Todd: no gameplay until the splash is tapped).
  if (panel !== 'away' && worldRuns(game, { playing, townScene, splash: splashUp })) {
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    const inside = !!world.interior;
    const input = playing && !sheet.open && !inside ? steer || Number(right) - Number(left) : 0;
    // t401u: no drag hint over a fight (nothing to steer while the party battles); interiors steer themselves.
    // t392u (Todd): the hint goes away for good the first time the player drags (saved with the game).
    if (input && !game.dragged) { game.dragged = true; save(); }
    world.update(dt, input);
    syncHoldChip();
    syncDoor();
    steerBar.style.visibility = inside || world.fighting || !showDragHint(game) || !holdChip.hidden ? 'hidden' : '';
    peacefulView.hidden = zoomTool.hidden = lookTool.hidden = inside;   // interiors keep their own camera
    stepTool();
    measureWorldChrome();
    // Biome crossfades (design §2.8) through the music director.
    if (playing) setMusicContext({ ...musicContextOf(world.ambience), peacefulView: world.peacefulView });
    setWeatherAudio(playing ? world.weatherAudio : null);   // t390u rain ambience
    if (input && (world.explorer.save.tutorial ?? 0) < 1 && (taught += dt) > 1.2) {
      world.explorer.save.tutorial = 1;
      analytics.tutorialComplete('steering');   // [analytics]
      steerHint();
      showNotice({ title: 'Nice steering!', detail: 'Let go and the party keeps walking on its own, around the whole world.' });
    }
  }
  if (hudGold.holding || hudGold.counting(now)) showGold(now);   // chest gold counting up at the pulse
  stepMapFade(now);
  setWorldVisible(!sheet.open);   // gear shine waits until the Heroes panel is closed
  // A draw that throws must not freeze the picture for good while the walk goes on (Todd 2026-12-14: a
  // missing biome light threw every frame): the next frame starts from a clean canvas state, and the
  // first few causes go to analytics so the next one is found without a phone attached.
  try {
    if (drawFailed) canvas.getContext('2d')?.reset?.();
    world.draw();
    drawFailed = false;
  } catch (err) {
    if (!drawFailed) { console.error('draw failed', err); analytics.error(`draw_${(err as Error)?.message ?? err}`, 'world'); }
    drawFailed = true;
  }
  // Adaptive quality runs on the frame's whole main-thread work (update + draw), not the clock.
  world.tuneFrame(performance.now() - work0, now / 1000);
  tickFps(now);
  canvas.classList.toggle('battle-zoom', world.fighting && !world.peacefulView && panel === '');
  if (playing && track !== 'camp') {
    const want: Track = world.status.boss && world.fighting ? 'battle' : 'overworld';
    if (want !== track) music(want);
  }
  if (now >= hudTime) {
    refreshHud();
    tickNotices(now);
    if (now - lastSave > 5_000) save();
    hudTime = now + 150;
  }
}
save();   // the first frame() draws the world, once the title is up
selectTab('world');
checkStarterGems();   // t378u: saves that already have warping unlocked get the starter gems once
refreshHud();
void boot();
void shop.start();
// Debug builds (com.tbse.idlefantasy.debug, never on Play) and the dev server: gem packs offer a DEV
// test purchase. The web bundle is shared by both APKs, so the app id decides (never the Play build).
if (import.meta.env.DEV) shop.dev = true;
else if (Capacitor.getPlatform() === 'android') void App.getInfo().then(i => { shop.dev = isDevApp(i.id); if (panel === 'gems') showGems(); }).catch(() => { /* release behaviour */ });
if (PLAY_GAMES_ENABLED) {
  gamesServices.start({ game, save, toast: showNotice });
  for (const event of ['region_entered', 'town_arrived', 'port_arrived', 'boss_defeated',
    'ocean_crossed', 'sea_monster_killed', 'shard_found', 'retreat'] as const) {
    world.events.on(event, data => gamesServices.onGameEvent(event, data));
  }
}
requestAnimationFrame(frame);
