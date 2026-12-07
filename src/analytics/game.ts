// Game-level analytics API: typed helpers for every event in docs/analytics.md, an earnings
// accumulator (kills happen every few seconds, so earn_virtual_currency is batched), user-property
// sync, and a data-driven bridge for the Big World event bus. Pure: storage and clock are injected.
import type { AnalyticsCore } from './core';
import { currencyCode, daysBetween, durationBucket, EVENTS, microsToValue, slug, type Item, type Params } from './taxonomy';

export type Currency = 'xp' | 'gold' | 'shards';
export type QuestSource = 'board' | 'daily' | 'weekly' | 'story' | 'side';
export type BossResult = 'win' | 'loss' | 'retreat';

/** The slice of the save the analytics layer reads (structural, so it survives save-format changes). */
export interface GameLike {
  heroes: { level: number; job?: number }[];
  unlocked?: number;
  xpTotal: number;
  goldTotal: number;
  iap?: { granted: string[] };
}

export interface KeyValueStore { get(key: string): string | null; set(key: string, value: string): void }
export const memoryStore = (): KeyValueStore => {
  const m = new Map<string, string>();
  return { get: k => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
};

const STORE_KEY = 'idle-fantasy.analytics';
/** How often batched earnings are flushed while the game is open. */
export const EARN_FLUSH_MS = 5 * 60_000;

interface Persisted { installedAt: number; maxDanger: number; regions: string[]; towns: string[]; optOut?: boolean }

export interface QuestInfo {
  quest_id: string;
  quest_type?: string;
  danger?: number;
  source?: QuestSource;
  region_id?: number | string;
  reward_xp?: number;
  reward_gold?: number;
}

export interface ShopProduct { id: string; name: string; consumable: boolean; grant: { xpHours?: number; goldHours?: number; skipHours?: number } }

export class GameAnalytics {
  private readonly data: Persisted;
  private earned = new Map<string, number>();       // `${currency}|${source}` -> amount
  private tagged = { xp: 0, gold: 0 };               // earnings already attributed to a source
  private last: { xp: number; gold: number } | null = null;
  private lastFlush: number;
  private lastScreen = '';

  constructor(
    readonly core: AnalyticsCore,
    private readonly store: KeyValueStore = memoryStore(),
    private readonly now: () => number = Date.now,
  ) {
    this.data = this.load();
    this.lastFlush = this.now();
    if (this.data.optOut) this.core.setEnabled(false);
  }

  /** Player-controlled switch (Settings → Usage stats). Persisted; off stops all collection. */
  get collectionEnabled() { return !this.data.optOut; }
  setCollectionEnabled(on: boolean) {
    if (on === this.collectionEnabled) return;
    if (!on) { this.flush(); this.settingChange('usage_stats', false); }
    this.data.optOut = !on;
    this.save();
    this.core.setEnabled(on);
    if (on) this.settingChange('usage_stats', true);
  }

  // ---- generic API (stable; other modules may call these directly) ---------------------
  track(name: string, params?: Params) { return this.core.track(name, params); }
  setUserProperties(p: Record<string, string | number | boolean | null>) { this.core.setUserProperties(p); }

  /** screen_view, de-duplicated so re-rendering the same sheet does not log twice. */
  screen(name: string, screenClass = name) {
    if (name === this.lastScreen) return false;
    this.lastScreen = name;
    return this.core.screen(name, screenClass);
  }

  // ---- tutorial / session ---------------------------------------------------------------
  tutorialBegin(name = 'prologue') { return this.track(EVENTS.tutorial_begin, { tutorial_name: name }); }
  tutorialComplete(name = 'prologue', skipped = false) { return this.track(EVENTS.tutorial_complete, { tutorial_name: name, skipped }); }
  prologueReplay() { return this.track(EVENTS.prologue_replay); }

  /** Pressing Start/Continue on the title screen (session_start itself is automatic in GA4). */
  gameStart(returning: boolean, g: GameLike) {
    this.syncUserProperties(g);
    return this.track(EVENTS.game_start, { returning, hero_total_level: heroTotal(g), days_since_install: this.daysSinceInstall() });
  }

  /** Collecting offline progress. Seconds away is exact; the bucket keeps reports readable. */
  sessionReturn(p: { seconds: number; effective?: number; xp: number; gold: number; kills?: number; loot?: number; capped?: boolean; region_id?: number | string }) {
    this.earn('xp', p.xp, 'offline');
    this.earn('gold', p.gold, 'offline');
    return this.track(EVENTS.session_return, {
      offline_return_duration: Math.round(p.seconds),
      offline_effective_duration: p.effective === undefined ? undefined : Math.round(p.effective),
      duration_bucket: durationBucket(p.seconds),
      capped: p.capped,
      kills: p.kills,
      loot_count: p.loot,
      region_id: p.region_id,
    });
  }

  timeSkipUse(seconds: number, source: 'iap' | 'reward' | 'quest' | 'other') {
    return this.track(EVENTS.time_skip_use, { duration: Math.round(seconds), duration_bucket: durationBucket(seconds), source });
  }

  settingChange(setting: string, enabled: boolean | string) {
    return this.track(EVENTS.setting_change, typeof enabled === 'boolean' ? { setting, enabled } : { setting, value: enabled });
  }

  // ---- heroes / gear ----------------------------------------------------------------------
  /** One level_up per hero that gained levels (GA4 `level` = new level, `character` = hero slot). */
  levelUps(beforeLevels: number[], g: GameLike, xpSpent: number, method: 'single' | 'all', jobName?: (job: number) => string) {
    let n = 0;
    g.heroes.forEach((h, i) => {
      if (h.level <= (beforeLevels[i] ?? h.level)) return;
      n += h.level - beforeLevels[i];
      this.track(EVENTS.level_up, {
        character: `hero_${i}`, level: h.level, level_from: beforeLevels[i], levels_gained: h.level - beforeLevels[i],
        job: h.job === undefined || !jobName ? undefined : slug(jobName(h.job)), method,
      });
    });
    if (n) this.spend('xp', xpSpent, method === 'all' ? 'hero_level_all' : 'hero_level', n);
    this.syncUserProperties(g);
    return n;
  }

  jobChange(hero: number, jobName: string) { return this.track(EVENTS.job_change, { character: `hero_${hero}`, job: slug(jobName) }); }

  /** gear_upgrade: `method` says whether Upgrade best / Upgrade all was used. */
  gearUpgrade(p: { slot: number | string; item?: string; level_from?: number; level_to?: number; tier_from?: number; tier_to?: number; cost: number; upgrades?: number; method: 'single' | 'best' | 'all' | 'armory' }) {
    this.spend('gold', p.cost, `gear_${p.method}`, p.upgrades ?? 1);
    return this.track(EVENTS.gear_upgrade, {
      slot: String(p.slot), item: p.item, level_from: p.level_from, level_to: p.level_to,
      tier_from: p.tier_from, tier_to: p.tier_to, cost: p.cost, virtual_currency_name: 'gold',
      upgrades: p.upgrades ?? 1, method: p.method, upgrade_best: p.method === 'best', upgrade_all: p.method === 'all',
    });
  }

  lootFound(p: { tier: number; slot: number | string; equipped: boolean; source: 'battle' | 'chest' | 'offline' | 'iap' | 'other' }) {
    return this.track(EVENTS.loot_found, { tier: p.tier, slot: String(p.slot), equipped: p.equipped, source: p.source });
  }

  chestOpen(regionId: number | string, reward: 'gold' | 'loot') { return this.track(EVENTS.chest_open, { region_id: String(regionId), reward }); }

  // ---- virtual currency -------------------------------------------------------------------
  spend(currency: Currency, value: number, itemName: string, quantity = 1) {
    if (!(value > 0)) return false;
    return this.track(EVENTS.spend_virtual_currency, { virtual_currency_name: currency, value: Math.round(value), item_name: itemName, quantity });
  }

  /** Buffer earnings; flushed as one earn_virtual_currency per (currency, source) every 5 min / on pause. */
  earn(currency: Currency, value: number, source: string) {
    if (!(value > 0)) return;
    const key = `${currency}|${source}`;
    this.earned.set(key, (this.earned.get(key) ?? 0) + value);
    if (currency === 'xp' || currency === 'gold') this.tagged[currency] += value;
  }

  /**
   * Call every HUD tick. Attributes untagged growth of lifetime xp/gold totals to "adventure"
   * (battles, chests, loot salvage), refreshes user properties, and flushes on schedule.
   */
  observe(g: GameLike) {
    if (!this.last) this.last = { xp: g.xpTotal, gold: g.goldTotal };
    for (const c of ['xp', 'gold'] as const) {
      const total = c === 'xp' ? g.xpTotal : g.goldTotal;
      const untagged = total - this.last[c] - this.tagged[c];
      if (untagged > 0) {
        const key = `${c}|adventure`;
        this.earned.set(key, (this.earned.get(key) ?? 0) + untagged);
      }
      this.last[c] = total;
      this.tagged[c] = 0;
    }
    if (this.now() - this.lastFlush >= EARN_FLUSH_MS) {
      this.flush();
      this.syncUserProperties(g);
    }
  }

  /** Send buffered earnings now (call when the app goes to the background). */
  flush() {
    this.lastFlush = this.now();
    for (const [key, value] of this.earned) {
      const [currency, source] = key.split('|');
      if (value >= 1) this.track(EVENTS.earn_virtual_currency, { virtual_currency_name: currency, value: Math.round(value), source });
    }
    this.earned.clear();
  }

  // ---- shop / Play Billing ------------------------------------------------------------------
  private item(p: ShopProduct, index?: number, price?: number): Item {
    const kind = p.grant.skipHours && !p.grant.xpHours && !p.grant.goldHours ? 'time_skip' : p.consumable ? 'pack' : 'bundle';
    return { item_id: p.id, item_name: p.name, item_category: kind, index, price, quantity: 1, item_list_name: 'shop' };
  }

  viewItemList(products: ShopProduct[], storeState: string) {
    return this.track(EVENTS.view_item_list, { item_list_id: 'shop', item_list_name: 'Shop', store_state: storeState, items: products.map((p, i) => this.item(p, i)) });
  }

  selectItem(p: ShopProduct, index: number) {
    return this.track(EVENTS.select_item, { item_list_id: 'shop', item_list_name: 'Shop', items: [this.item(p, index)] });
  }

  /** The Play purchase sheet was launched for a product. */
  beginCheckout(p: ShopProduct, priceMicros?: number, currency?: string) {
    const value = priceMicros === undefined ? undefined : microsToValue(priceMicros);
    const cur = currencyCode(currency);
    return this.track(EVENTS.begin_checkout, { currency: cur, value: cur ? value : undefined, items: [this.item(p, undefined, cur ? value : undefined)] });
  }

  /**
   * A real Play purchase was granted. Call once per newly granted token (never for restores).
   * `transactionId` is the Play order id (GPA.…), which is not personal data.
   */
  purchase(p: ShopProduct, opts: { transactionId?: string | null; priceMicros?: number; currency?: string; xp?: number; gold?: number }) {
    const cur = currencyCode(opts.currency);
    const value = opts.priceMicros === undefined ? undefined : microsToValue(opts.priceMicros);
    if (opts.xp) this.earn('xp', opts.xp, 'iap');
    if (opts.gold) this.earn('gold', opts.gold, 'iap');
    if (p.grant.skipHours) this.timeSkipUse(p.grant.skipHours * 3600, 'iap');
    this.core.setUserProperties({ payer: true });
    return this.track(EVENTS.purchase, {
      transaction_id: opts.transactionId ?? undefined,
      currency: cur, value: cur ? value : undefined,
      items: [this.item(p, undefined, cur ? value : undefined)],
    });
  }

  purchasePending(p: ShopProduct) { return this.track(EVENTS.purchase_pending, { item_id: p.id }); }
  purchaseCancel() { return this.track(EVENTS.purchase_cancel); }
  purchaseError(code?: number | string) { return this.track(EVENTS.purchase_error, { error_code: code === undefined ? undefined : String(code) }); }

  // ---- world ----------------------------------------------------------------------------------
  /** First time a region is seen on this install (persisted, so it fires once per region). */
  regionDiscovered(regionId: number | string, p: { danger?: number; biome?: string | number; name?: string; sea?: boolean } = {}) {
    const id = String(regionId);
    if (p.danger !== undefined) this.setFurthestDanger(p.danger);
    if (this.data.regions.includes(id)) return false;
    this.data.regions.push(id);
    this.save();
    return this.track(EVENTS.region_discovered, { region_id: id, region_name: p.name ? slug(p.name) : undefined, danger: p.danger, biome: p.biome === undefined ? undefined : String(p.biome), sea: p.sea });
  }

  regionEnter(regionId: number | string, p: { danger?: number; biome?: string | number; sea?: boolean; method?: string } = {}) {
    if (p.danger !== undefined) this.setFurthestDanger(p.danger);
    return this.track(EVENTS.region_enter, { region_id: String(regionId), danger: p.danger, biome: p.biome === undefined ? undefined : String(p.biome), sea: p.sea, method: p.method });
  }

  bossEncounter(bossId: string, regionId: number | string, danger?: number) {
    return this.track(EVENTS.boss_encounter, { boss_id: slug(bossId), region_id: String(regionId), danger });
  }

  bossResult(bossId: string, regionId: number | string, result: BossResult, p: { danger?: number; duration?: number; hero_total_level?: number } = {}) {
    return this.track(EVENTS.boss_result, { boss_id: slug(bossId), region_id: String(regionId), result, danger: p.danger, duration: p.duration === undefined ? undefined : Math.round(p.duration), hero_total_level: p.hero_total_level });
  }

  partyWipe(regionId: number | string, p: { danger?: number; cause?: string; foe_id?: string } = {}) {
    return this.track(EVENTS.party_wipe, { region_id: String(regionId), danger: p.danger, cause: p.cause, foe_id: p.foe_id ? slug(p.foe_id) : undefined });
  }

  /** `respawnPoint`: town | port | camp | waystone | spawn … */
  partyRespawn(regionId: number | string, respawnPoint: string, p: { danger?: number } = {}) {
    return this.track(EVENTS.party_respawn, { region_id: String(regionId), respawn_point: respawnPoint, danger: p.danger });
  }

  fastTravel(from: number | string, to: number | string, kind: 'region' | 'town' | 'port' = 'region') {
    return this.track(EVENTS.fast_travel, { from: String(from), to: String(to), destination_type: kind });
  }

  oceanEmbark(regionId: number | string, p: { biome?: string | number; port_id?: string } = {}) {
    return this.track(EVENTS.ocean_embark, { region_id: String(regionId), biome: p.biome === undefined ? undefined : String(p.biome), port_id: p.port_id });
  }

  oceanDisembark(regionId: number | string | undefined, p: { distance?: number; biome?: string | number } = {}) {
    return this.track(EVENTS.ocean_disembark, { region_id: regionId === undefined ? undefined : String(regionId), distance: p.distance, biome: p.biome === undefined ? undefined : String(p.biome) });
  }

  // ---- quests (API for the quests module) ----------------------------------------------------
  private quest(q: QuestInfo) {
    return { quest_id: slug(q.quest_id), quest_type: q.quest_type, danger: q.danger, source: q.source, region_id: q.region_id === undefined ? undefined : String(q.region_id) };
  }
  questAccept(q: QuestInfo) { return this.track(EVENTS.quest_accept, this.quest(q)); }
  questComplete(q: QuestInfo) { return this.track(EVENTS.quest_complete, this.quest(q)); }
  questClaim(q: QuestInfo) {
    if (q.reward_xp) this.earn('xp', q.reward_xp, 'quest');
    if (q.reward_gold) this.earn('gold', q.reward_gold, 'quest');
    return this.track(EVENTS.quest_claim, { ...this.quest(q), reward_xp: q.reward_xp, reward_gold: q.reward_gold });
  }
  questAbandon(q: QuestInfo) { return this.track(EVENTS.quest_abandon, this.quest(q)); }

  // ---- user properties -----------------------------------------------------------------------
  setFurthestDanger(tier: number) {
    if (!Number.isFinite(tier)) return;
    const t = Math.floor(tier);
    if (t > this.data.maxDanger) { this.data.maxDanger = t; this.save(); }
    this.core.setUserProperties({ furthest_danger_tier: this.data.maxDanger });
  }

  daysSinceInstall() { return daysBetween(this.data.installedAt, this.now()); }

  syncUserProperties(g: GameLike) {
    // Classic world: danger tier = highest unlocked region (1-based). Big World calls setFurthestDanger.
    if (typeof g.unlocked === 'number') this.setFurthestDanger(g.unlocked + 1);
    this.core.setUserProperties({
      hero_total_level: heroTotal(g),
      furthest_danger_tier: this.data.maxDanger,
      payer: (g.iap?.granted.length ?? 0) > 0 || this.core.userProperty('payer') === 'true',
      days_since_install: this.daysSinceInstall(),
    });
  }

  // ---- persistence -----------------------------------------------------------------------------
  private load(): Persisted {
    const fresh: Persisted = { installedAt: this.now(), maxDanger: 0, regions: [], towns: [] };
    try {
      const raw = this.store.get(STORE_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Partial<Persisted>;
        return {
          installedAt: Number.isFinite(d.installedAt) ? d.installedAt! : fresh.installedAt,
          maxDanger: Number.isFinite(d.maxDanger) ? d.maxDanger! : 0,
          regions: Array.isArray(d.regions) ? d.regions.map(String).slice(0, 500) : [],
          towns: Array.isArray(d.towns) ? d.towns.map(String).slice(0, 2000) : [],
          optOut: d.optOut === true,
        };
      }
    } catch { /* corrupt or blocked storage: start fresh */ }
    this.write(fresh);
    return fresh;
  }

  private save() { this.write(this.data); }
  private write(d: Persisted) { try { this.store.set(STORE_KEY, JSON.stringify(d)); } catch { /* storage blocked */ } }

  /** Remember a town/port id; returns true the first time. */
  firstTown(id: string) {
    if (this.data.towns.includes(id)) return false;
    this.data.towns.push(id);
    this.save();
    return true;
  }
}

export function heroTotal(g: GameLike) { return g.heroes.reduce((s, h) => s + (h.level || 0), 0); }

// ---- Big World event-bus bridge (data-driven) ---------------------------------------------------
/** Anything with an `on(type, handler)` like src/bigworld/events.ts EventBus on the big-world branch. */
export interface BusLike { on(type: string, fn: (e: Record<string, unknown>) => void): () => void }

type Mapper = (a: GameAnalytics, e: Record<string, unknown>) => void;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** World-bus event -> analytics mapping. Add rows here when new world events appear. */
export const WORLD_EVENT_MAP: Record<string, Mapper> = {
  region_entered: (a, e) => {
    const p = { danger: num(e.level), biome: e.biome as number | undefined, sea: e.sea === true };
    a.regionDiscovered(str(e.regionId), { ...p, name: str(e.name) });
    a.regionEnter(str(e.regionId), p);
  },
  boss_defeated: (a, e) => a.bossResult(str(e.id || e.name), str(e.regionId), 'win', { danger: num(e.level) }),
  town_arrived: (a, e) => {
    if (e.fastTravel === true) a.fastTravel('unknown', str(e.id), 'town');
    else if (a.firstTown(str(e.id))) a.track(EVENTS.town_discovered, { town_id: slug(str(e.id)), region_id: str(e.regionId), port: false });
  },
  port_arrived: (a, e) => {
    if (e.fastTravel === true) a.fastTravel('unknown', str(e.id), 'port');
    else if (a.firstTown(str(e.id))) a.track(EVENTS.town_discovered, { town_id: slug(str(e.id)), region_id: str(e.regionId), port: true });
  },
  landmark_reached: (a, e) => { a.track(EVENTS.landmark_discovered, { landmark_id: slug(str(e.id)), kind: str(e.kind), region_id: str(e.regionId) }); },
  dungeon_cleared: (a, e) => { a.track(EVENTS.dungeon_cleared, { dungeon_id: slug(str(e.id)), region_id: str(e.regionId) }); },
  wreck_cleared: (a, e) => { a.track(EVENTS.wreck_cleared, { wreck_id: slug(str(e.id)), region_id: str(e.regionId) }); },
  shard_found: (a, e) => {
    if (e.counted === true) a.earn('shards', 1, 'exploration');
    a.track(EVENTS.shard_found, { shard_id: slug(str(e.id)), counted: e.counted === true, total: num(e.total) });
  },
  ocean_crossed: (a, e) => { a.oceanDisembark(undefined, { distance: num(e.distance) }); },
  party_wiped: (a, e) => { a.partyWipe(str(e.regionId), { danger: num(e.level ?? e.dangerTier) }); },
  party_respawned: (a, e) => { a.partyRespawn(str(e.regionId), str(e.at ?? e.kind ?? 'unknown')); },
  ocean_embarked: (a, e) => { a.oceanEmbark(str(e.regionId), { port_id: e.portId === undefined ? undefined : str(e.portId) }); },
};

/** Subscribe analytics to a world event bus. Returns an unsubscribe function. */
export function bridgeWorldEvents(a: GameAnalytics, bus: BusLike, map: Record<string, Mapper> = WORLD_EVENT_MAP) {
  const offs = Object.entries(map).map(([type, fn]) => bus.on(type, e => fn(a, e ?? {})));
  return () => offs.forEach(off => off());
}
