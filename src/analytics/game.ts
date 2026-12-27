// Game-level analytics (GA4 via Firebase): a typed API over the event catalog (catalog.ts), app
// sessions, low-frequency state snapshots, economy rollups, battle results, user properties and a
// volume guard. Pure: storage, clock and the live-state probe are injected, so tests drive it with a
// MemoryBackend. Design and the questions each event answers: docs/analytics-plan.md.
import type { AnalyticsCore } from './core';
import { allParams, eventSpec, type CatalogItem, type EventName, type EventParams } from './catalog';
import { RateLimiter } from './throttle';
import * as M from './metrics';
import type { LedgerCurrency } from './ledger';
import { currencyCode, microsToValue, type Params } from './taxonomy';

export interface KeyValueStore { get(key: string): string | null; set(key: string, value: string): void }
export const memoryStore = (): KeyValueStore => {
  const m = new Map<string, string>();
  return { get: k => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
};

/** Live game state, read lazily (main.ts installs a probe over the save and the world). Must be cheap. */
export interface Probe {
  heroLevels: number[];
  jobNames: string[];
  gearRowLevels: number[];
  gold: number;
  gems: number;
  zone: string;
  /** Banded level of where the party stands (max_zone_reached). */
  zoneBand: number;
  threat: string;
  partyAlive: number;
  /** What the player is doing: walking | battle | town | dungeon | castle | map | sheet:<name> | away … */
  state: string;
  payer: boolean;
}
const EMPTY_PROBE: Probe = { heroLevels: [], jobNames: [], gearRowLevels: [], gold: 0, gems: 0, zone: 'unknown', zoneBand: 1, threat: 'easy', partyAlive: 4, state: 'boot', payer: false };

const STORE_KEY = 'idle-fantasy.analytics';
/** Economy / XP rollups go out at most this often while playing (and on level-up and pause). */
export const ROLLUP_MS = 5 * 60_000;
/** User properties are re-checked at most this often (they are only sent when a value changed). */
export const PROPS_MS = 60_000;
/** level_up snapshots at most this often. */
export const LEVEL_SNAPSHOT_MS = 10 * 60_000;
/** state_snapshot hourly_playtime every this much foreground play. */
export const HOURLY_MS = 60 * 60_000;
/** Camera mode must hold this long before camera_mode_change is sent (pinches pass through modes). */
export const CAMERA_SETTLE_MS = 1500;
/** Wild fights whose battle_start is logged per app session (notable fights always are). */
export const WILD_STARTS_PER_SESSION = 5;
export const MAX_ERRORS_PER_SESSION = 5;
/** Ledger tags whose income belongs to the battle that just ended (attached to battle_win). */
const BATTLE_SOURCES = new Set(['battle', 'guardian', 'dungeon', 'rare_bounty', 'steal']);

interface Persisted {
  installedAt: number;
  sessions: number;
  playtimeMs: number;
  maxZoneBand: number;
  gemSpent: number;
  optOut?: boolean;
  /** Playtime at the last hourly snapshot. */
  hourlyAt: number;
  /** Tutorials: started / finished per tutorial source, and the current step with its start time. */
  tut: Record<string, { begun: number; step?: string; stepAt?: number; done?: boolean }>;
  /** Purchase tokens already reported (gem_purchase_complete must fire once per transaction). */
  txns: string[];
}

export interface FightFacts {
  zone: string; threat_band: string; enemy_id: string; enemy_level: number; party_level: number; gear_score: number; level: number;
  /** wild | rare | guardian | dungeon | dungeon_mini | dungeon_boss | boss */
  source: string;
  /** ambush | tapped | normal */
  outcome: string;
  /** Party HP pool 0..1 when the fight started / ended. */
  hp: number;
  party_alive: number;
  job: string;
}
export interface FightEnd {
  hp: number; party_alive: number; duration_s: number; ttk_s?: number; damage_dealt: number;
  abilities?: Record<string, number>;
}
type BattleResult = 'win' | 'lose' | 'flee';

export interface ShopProduct { id: string; name?: string; kind?: string }

export class GameAnalytics {
  private readonly data: Persisted;
  readonly limiter: RateLimiter;
  private probe: () => Probe = () => EMPTY_PROBE;
  private debugBuild = false;
  private lastScreen = '';
  private lastEvent = '';
  // session
  private active = false;
  private sessionAt = 0;
  private playAt = 0;
  private counters = { won: 0, lost: 0, fled: 0, levels: 0, items: 0, xp: 0, gold: 0 };
  private abilities = new Map<string, number>();
  private wildStarts = 0;
  private errors = 0;
  // rollups
  private windowAt: number;
  private xpBuf = new Map<string, number>();
  private earnBuf = new Map<string, { v: number; bal: number }>();
  private spendBuf = new Map<string, { v: number; bal: number }>();
  // battle
  private fight: (FightFacts & { at: number }) | null = null;
  private pending: { name: 'battle_win'; params: EventParams<'battle_win'>; xp: number; gold: number } | null = null;
  // throttles
  private propsAt = -Infinity;
  private levelSnapAt = -Infinity;
  private camera = { mode: '', since: 0, cand: '', candAt: 0 };
  private popups = new Map<string, number>();
  private mapAt = 0;
  private mapSurface = '';

  constructor(
    readonly core: AnalyticsCore,
    private readonly store: KeyValueStore = memoryStore(),
    private readonly now: () => number = Date.now,
  ) {
    this.data = this.load();
    this.limiter = new RateLimiter(undefined, now);
    this.windowAt = now();
    if (this.data.optOut) this.core.setEnabled(false);
  }

  // ---- setup ------------------------------------------------------------------------------
  setProbe(fn: () => Probe) { this.probe = fn; }
  setDebugBuild(on: boolean) { if (on !== this.debugBuild) { this.debugBuild = on; this.syncUserProperties(true); } }

  /** Player-controlled switch (Settings → Anonymous usage stats). Persisted; off stops all collection. */
  get collectionEnabled() { return !this.data.optOut; }
  setCollectionEnabled(on: boolean) {
    if (on === this.collectionEnabled) return;
    if (!on) { this.flush(); this.settingChange('usage_stats', 'off'); }
    this.data.optOut = !on;
    this.save();
    this.core.setEnabled(on);
    if (on) this.settingChange('usage_stats', 'on');
  }

  // ---- the typed event API ------------------------------------------------------------------
  /**
   * Log one catalog event. Params are type-checked against the catalog; at runtime anything not in
   * the event's catalog entry is dropped, and the rate limiter may drop non-critical events.
   * Never throws.
   */
  log<K extends EventName>(name: K, params: EventParams<K>): boolean {
    try {
      const spec = eventSpec(name);
      const keep = new Set<string>(allParams(name));
      const clean: Params = {};
      for (const [k, v] of Object.entries(params as Record<string, unknown>)) if (keep.has(k)) clean[k] = v as Params[string];
      if (!this.limiter.allow(name, { critical: spec.critical, perMinute: spec.perMinute })) return false;
      this.lastEvent = name;
      return this.core.track(name, clean);
    } catch { return false; }
  }

  /** screen_view, de-duplicated so re-rendering the same sheet does not log twice. */
  screen(name: string) {
    if (name === this.lastScreen) return false;
    this.lastScreen = name;
    return this.log('screen_view', { screen_name: name, screen_class: name });
  }

  /** Untyped escape hatch for tests and debugging only; game code uses log(). */
  track(name: string, params?: Params) { return this.core.track(name, params); }

  private p() { try { return this.probe(); } catch { return EMPTY_PROBE; } }
  /** level / party_level / zone of the moment (merged into most events). */
  where() {
    const p = this.p();
    return { level: M.playerLevel(p.heroLevels), party_level: M.partyLevel(p.heroLevels), zone: p.zone };
  }
  private clock() {
    return { minutes_since_install: this.minutesSinceInstall(), playtime_min: this.playtimeMin(), app_session_n: this.data.sessions };
  }
  minutesSinceInstall() { return M.minutesSince(this.data.installedAt, this.now()); }
  playtimeMin() { return Math.floor((this.data.playtimeMs + (this.active ? this.now() - this.playAt : 0)) / 60_000); }
  get sessionNumber() { return this.data.sessions; }

  // ---- sessions -------------------------------------------------------------------------------
  /**
   * The game came to the foreground: a new app session (app_session_n + 1). Every foreground is one
   * session, so each one ends with exactly one session_end (no duplicates); `minutes_away` lets
   * reports treat short switches separately.
   */
  appOpen(kind: 'cold' | 'resume', awayMs?: number) {
    if (this.active) return;
    const t = this.now();
    this.data.sessions++;
    this.active = true;
    this.sessionAt = this.playAt = t;
    this.counters = { won: 0, lost: 0, fled: 0, levels: 0, items: 0, xp: 0, gold: 0 };
    this.abilities.clear();
    this.wildStarts = 0;
    this.errors = 0;
    this.windowAt = t;
    this.save();
    const p = this.p();
    this.log('app_open', {
      ...this.clock(), ...this.where(),
      minutes_away: awayMs === undefined ? undefined : Math.floor(awayMs / 60_000),
      outcome: this.data.sessions === 1 ? 'new_install' : kind,
      gold_balance: Math.floor(p.gold), gem_balance: p.gems,
    });
    this.snapshot('session_start');
    this.syncUserProperties(true);
  }

  /** The game went to the background (pause, home, screen off): close the session. Idempotent. */
  appBackground() {
    if (!this.active) return;
    this.flushBattle();
    this.flush();
    this.accruePlaytime();
    const p = this.p();
    const c = this.counters;
    this.log('session_end', {
      duration_s: Math.round((this.now() - this.sessionAt) / 1000),
      ...this.clock(), ...this.where(),
      last_state: `${p.state}|${this.lastEvent}`.slice(0, 100),
      gold_balance: Math.floor(p.gold), gem_balance: p.gems,
      xp_gained: Math.round(c.xp), amount: Math.round(c.gold),
      battles_won: c.won, battles_lost: c.lost, battles_fled: c.fled, levels_gained: c.levels, items_found: c.items,
      events_dropped: this.limiter.takeDropped(),
    });
    const top = [...this.abilities].sort((a, b) => b[1] - a[1]).slice(0, 10);
    for (const [ability_id, amount] of top) this.log('ability_use', { ability_id, amount, app_session_n: this.data.sessions });
    this.abilities.clear();
    this.snapshot('session_end');
    this.syncUserProperties(true);
    this.active = false;
    this.save();
  }

  private accruePlaytime() {
    if (!this.active) return;
    const t = this.now();
    // Frame gaps over a minute are not play (the device slept without a pause event).
    this.data.playtimeMs += Math.min(60_000, Math.max(0, t - this.playAt));
    this.playAt = t;
  }

  /**
   * Call from the HUD tick (~every 150 ms; cheap): accrues playtime, sends due rollups, the hourly
   * snapshot, user properties, a pending battle_win and a settled camera mode.
   */
  tick(camera?: string) {
    if (!this.active) return;
    const t = this.now();
    this.accruePlaytime();
    this.flushBattle();
    if (t - this.windowAt >= ROLLUP_MS) this.flush();
    if (this.data.playtimeMs - this.data.hourlyAt >= HOURLY_MS) {
      this.data.hourlyAt = this.data.playtimeMs;
      this.save();
      this.snapshot('hourly_playtime');
    }
    if (t - this.propsAt >= PROPS_MS) this.syncUserProperties();
    if (camera) this.observeCamera(camera, t);
  }

  /** state_snapshot: the whole player state in one low-frequency event. */
  snapshot(reason: 'session_start' | 'session_end' | 'level_up' | 'hourly_playtime') {
    const p = this.p();
    return this.log('state_snapshot', {
      snapshot_reason: reason, ...this.where(), ...this.clock(),
      gold_balance: Math.floor(p.gold), gem_balance: p.gems,
      gear_score: M.gearScore(p.gearRowLevels), threat_band: p.threat,
      party_alive: p.partyAlive, job: M.jobMix(p.jobNames),
    });
  }

  // ---- user properties ------------------------------------------------------------------------
  syncUserProperties(force = false) {
    const t = this.now();
    if (!force && t - this.propsAt < PROPS_MS) return;
    this.propsAt = t;
    const p = this.p();
    if (!p.heroLevels.length) return;
    this.noteZone(p.zoneBand);
    this.core.setUserProperties(M.userProperties({
      heroLevels: p.heroLevels, jobNames: p.jobNames, gearRowLevels: p.gearRowLevels,
      installedAt: this.data.installedAt, now: t, gemSpent: this.data.gemSpent, maxZoneBand: this.data.maxZoneBand,
      debugBuild: this.debugBuild, sessions: this.data.sessions, playtimeMin: this.playtimeMin(), payer: p.payer,
    }));
  }

  private noteZone(band: number) {
    if (Number.isFinite(band) && band > this.data.maxZoneBand) { this.data.maxZoneBand = Math.round(band); this.save(); }
  }

  // ---- economy (fed by the ledger tap in economy.ts / gems.ts) ---------------------------------
  /** Ledger sink: buffers per (currency, source|sink); never logs per tick. */
  onLedger(currency: LedgerCurrency, delta: number, tag: string, balanceAfter: number) {
    const src = M.slugify(tag, 40) || 'other';
    if (delta > 0) {
      if (this.pending && BATTLE_SOURCES.has(src)) { if (currency === 'xp') this.pending.xp += delta; else if (currency === 'gold') this.pending.gold += delta; }
      if (currency === 'xp') { this.xpBuf.set(src, (this.xpBuf.get(src) ?? 0) + delta); this.counters.xp += delta; return; }
      if (currency === 'gold') this.counters.gold += delta;
      const k = `${currency}|${src}`, e = this.earnBuf.get(k);
      this.earnBuf.set(k, { v: (e?.v ?? 0) + delta, bal: balanceAfter });
    } else {
      const k = `${currency}|${src}`, e = this.spendBuf.get(k);
      this.spendBuf.set(k, { v: (e?.v ?? 0) - delta, bal: balanceAfter });
      if (currency === 'gems') {
        const first = this.data.gemSpent === 0;
        this.data.gemSpent += -delta;
        this.save();
        if (first) this.syncUserProperties(true);
      }
    }
  }

  /** Send the economy / XP rollups now (5-min window, level-up, pause). */
  flush() {
    const t = this.now();
    const duration_s = Math.max(1, Math.round((t - this.windowAt) / 1000));
    this.windowAt = t;
    const w = this.where();
    for (const [source, v] of this.xpBuf) if (v >= 1) this.log('xp_gain', { source, xp_gained: Math.round(v), duration_s, ...w });
    for (const [k, e] of this.earnBuf) {
      const [cur, source] = k.split('|');
      if (e.v >= 1) this.log('earn_virtual_currency', { virtual_currency_name: cur, value: Math.round(e.v), source, balance_after: Math.floor(e.bal), duration_s, level: w.level, zone: w.zone });
    }
    for (const [k, e] of this.spendBuf) {
      const [cur, sink] = k.split('|');
      if (e.v >= 1) this.log('spend_virtual_currency', { virtual_currency_name: cur, value: Math.round(e.v), sink, item_name: sink, balance_after: Math.floor(e.bal), level: w.level, zone: w.zone });
    }
    this.xpBuf.clear(); this.earnBuf.clear(); this.spendBuf.clear();
  }

  // ---- progression ----------------------------------------------------------------------------
  /** One level_up per hero that gained levels; flushes the XP window (XP per level window). */
  levelUps(before: readonly number[], after: readonly number[], jobNames: readonly string[], method: 'single' | 'all' | 'auto', xpSpent: number) {
    let n = 0;
    const party_level = M.partyLevel(after);
    after.forEach((lv, i) => {
      const from = before[i] ?? lv;
      if (lv <= from) return;
      n += lv - from;
      this.log('level_up', { level: lv, party_level, job: M.jobKey(jobNames[i] ?? ''), amount: Math.round(xpSpent), source: method, zone: this.p().zone, ...this.clock() });
    });
    if (!n) return 0;
    this.counters.levels += n;
    this.flush();
    if (this.now() - this.levelSnapAt >= LEVEL_SNAPSHOT_MS) { this.levelSnapAt = this.now(); this.snapshot('level_up'); }
    this.syncUserProperties(true);
    return n;
  }

  // ---- battles --------------------------------------------------------------------------------
  battleStart(f: FightFacts) {
    this.flushBattle();
    this.fight = { ...f, at: this.now() };
    const notable = f.source !== 'wild' || f.outcome !== 'normal';
    if (!notable && this.wildStarts >= WILD_STARTS_PER_SESSION) return;
    if (!notable) this.wildStarts++;
    this.log('battle_start', { ...this.fightParams(f), party_alive: f.party_alive, hp_pct_end: Math.round(f.hp * 100), outcome: f.outcome });
  }

  /**
   * A fight ended. win: sent on the next tick, so the rewards granted right after (ledger: battle,
   * guardian, dungeon, rare_bounty) ride along as xp_gained / amount. lose / flee: sent now.
   */
  battleEnd(result: BattleResult, reason: string | undefined, e: FightEnd) {
    const f = this.fight;
    this.fight = null;
    if (!f) return;
    this.flushBattle();
    let topAbility: string | undefined, used = 0;
    if (e.abilities) for (const [id, n] of Object.entries(e.abilities)) {
      used += n;
      this.abilities.set(id, (this.abilities.get(id) ?? 0) + n);
      if (!topAbility || n > (e.abilities[topAbility] ?? 0)) topAbility = id;
    }
    const params = {
      ...this.fightParams(f),
      duration_s: Math.round(e.duration_s * 10) / 10,
      ttk_s: e.ttk_s === undefined ? undefined : Math.round(e.ttk_s * 10) / 10,
      damage_taken: Math.max(0, Math.round((f.hp - e.hp) * 100)),
      damage_dealt: Math.round(e.damage_dealt),
      party_alive: e.party_alive,
      hp_pct_end: Math.round(e.hp * 100),
      ability_id: topAbility, abilities_used: used, job: f.job, outcome: f.outcome,
    };
    if (result === 'win') { this.counters.won++; this.pending = { name: 'battle_win', params, xp: 0, gold: 0 }; return; }
    if (result === 'lose') { this.counters.lost++; this.log('battle_lose', { ...params, cause: reason ?? 'out_of_rounds' }); return; }
    this.counters.fled++;
    this.log('battle_flee', { ...params, flee_reason: reason ?? 'retreat' });
  }

  private fightParams(f: FightFacts) {
    return { zone: f.zone, threat_band: f.threat_band, enemy_id: f.enemy_id, enemy_level: f.enemy_level, party_level: f.party_level, gear_score: f.gear_score, level: f.level, source: f.source };
  }

  private flushBattle() {
    const b = this.pending;
    if (!b) return;
    this.pending = null;
    this.log('battle_win', { ...b.params, xp_gained: Math.round(b.xp), amount: Math.round(b.gold) });
  }

  /** Every hero is down (the battle_lose with cause wiped is logged by battleEnd). */
  partyWipe(cause: string) {
    if (cause !== 'battle') this.fight = null;   // an abandoned fight's foe is not to blame
    const f = this.fight;
    const w = this.where();
    this.log('party_wipe', { zone: f?.zone ?? w.zone, cause, threat_band: f?.threat_band, enemy_id: f?.enemy_id, enemy_level: f?.enemy_level, party_level: w.party_level, gear_score: f?.gear_score, level: w.level });
    this.downAt = this.now();
  }
  private downAt = 0;
  /** The party is back up: source camp (respawn) | rally_gems. */
  partyRevive(source: 'camp' | 'rally_gems', cause = 'wiped') {
    const w = this.where();
    this.log('party_revive', { source, cause, duration_s: this.downAt ? Math.round((this.now() - this.downAt) / 1000) : undefined, zone: w.zone, party_level: w.party_level });
    this.downAt = 0;
  }

  // ---- loot -----------------------------------------------------------------------------------
  itemFound(p: { row: number; tier: number; rarity: string; source: string; outcome: 'stashed' | 'equipped' | 'salvaged'; gold?: number; job?: string; gearScore?: number }) {
    this.counters.items++;
    const w = this.where();
    return this.log('item_found', {
      item_rarity: M.slugify(p.rarity), item_slot: M.itemSlot(p.row), source: p.source, gear_id: M.gearId(p.row, p.tier),
      outcome: p.outcome, amount: p.gold ? Math.round(p.gold) : undefined, job: p.job ? M.jobKey(p.job) : undefined,
      zone: w.zone, level: w.level, gear_score: p.gearScore,
    });
  }

  equip(p: { row: number; tier: number; rarity: string; job: string; before: number; after: number; outcome: 'manual' | 'auto' }) {
    return this.log('equip', { gear_id: M.gearId(p.row, p.tier), item_rarity: M.slugify(p.rarity), item_slot: M.itemSlot(p.row), job: M.jobKey(p.job), gear_score: p.after, gear_score_before: p.before, outcome: p.outcome, level: this.where().level });
  }

  // ---- tutorials (generic: prologue, hometown intro, steering, …) --------------------------------
  /** Start tutorial `source` (once per install; later calls are ignored). */
  tutorialBegin(source: string) {
    const s = M.slugify(source, 40);
    if (this.data.tut[s]) return false;
    this.data.tut[s] = { begun: this.now() };
    this.save();
    return this.log('tutorial_begin', { source: s, app_session_n: this.data.sessions });
  }
  /** Step `step` of tutorial `source` reached (index = optional step number). Repeats of the current step are ignored. */
  tutorialStep(source: string, step: string, index?: number) {
    const s = M.slugify(source, 40), st = M.slugify(step, 60);
    if (!this.data.tut[s]) this.tutorialBegin(s);
    const t = this.data.tut[s];
    if (t.done || t.step === st) return false;
    const duration_s = t.stepAt ? Math.round((this.now() - t.stepAt) / 1000) : undefined;
    t.step = st; t.stepAt = this.now();
    this.save();
    return this.log('tutorial_step', { source: s, step_name: st, amount: index, duration_s });
  }
  tutorialComplete(source: string) {
    const s = M.slugify(source, 40), t = this.data.tut[s];
    if (!t || t.done) return false;
    t.done = true;
    this.save();
    return this.log('tutorial_complete', { source: s, duration_s: Math.round((this.now() - t.begun) / 1000) });
  }
  tutorialSkip(source: string) {
    const s = M.slugify(source, 40), t = this.data.tut[s];
    if (!t || t.done) return false;
    t.done = true;
    this.save();
    return this.log('tutorial_skip', { source: s, step_name: t.step, duration_s: Math.round((this.now() - t.begun) / 1000) });
  }

  // ---- UI / feel --------------------------------------------------------------------------------
  popupShown(surface: string, extra: { item_rarity?: string; reward_type?: string } = {}) {
    this.popups.set(surface, this.now());
    return this.log('popup_shown', { ui_surface: surface, ...extra });
  }
  popupDismiss(surface: string, outcome: 'tap' | 'auto' | 'replaced', extra: { item_rarity?: string } = {}) {
    const at = this.popups.get(surface);
    this.popups.delete(surface);
    return this.log('popup_dismiss', { ui_surface: surface, outcome, duration_s: at === undefined ? undefined : Math.round((this.now() - at) / 100) / 10, ...extra });
  }

  private observeCamera(mode: string, t: number) {
    const c = this.camera;
    if (mode !== c.cand) { c.cand = mode; c.candAt = t; return; }
    if (mode === c.mode || t - c.candAt < CAMERA_SETTLE_MS) return;
    const first = !c.mode;
    const duration_s = first ? undefined : Math.round((c.candAt - c.since) / 1000);
    c.mode = mode; c.since = c.candAt;
    if (!first) this.log('camera_mode_change', { camera_mode: mode, duration_s, zone: this.p().zone });
  }

  mapOpen(surface: string) {
    if (this.mapAt) return;
    this.mapAt = this.now();
    this.mapSurface = surface;
    const w = this.where();
    this.log('map_open', { ui_surface: surface, zone: w.zone, level: w.level });
  }
  /** What the player did on the open map (walk_set | warp | explore | hurry): reported by map_close. */
  mapAction(outcome: string) { if (this.mapAt) this.mapOutcome = outcome; }
  private mapOutcome = 'none';
  mapClose() {
    if (!this.mapAt) return;
    this.log('map_close', { duration_s: Math.round((this.now() - this.mapAt) / 1000), outcome: this.mapOutcome, ui_surface: this.mapSurface });
    this.mapAt = 0;
    this.mapOutcome = 'none';
  }

  settingChange(name: string, value: string | boolean) {
    return this.log('settings_change', { setting_name: name, setting_value: typeof value === 'boolean' ? (value ? 'on' : 'off') : String(value) });
  }

  /** A caught error (max MAX_ERRORS_PER_SESSION per session). `cause` must be a short code, never a message with user data. */
  error(cause: string, surface?: string) {
    if (this.errors >= MAX_ERRORS_PER_SESSION) return false;
    this.errors++;
    return this.log('app_error', { cause: M.slugify(cause, 100) || 'unknown', ui_surface: surface });
  }

  // ---- idle / offline ---------------------------------------------------------------------------
  idleReturn(p: { seconds: number; effective?: number; xp: number; gold: number; loot?: number; capped?: boolean }) {
    return this.log('idle_return', {
      minutes_away: Math.floor(p.seconds / 60), reward_type: 'offline', amount: Math.round(p.gold), xp_gained: Math.round(p.xp),
      outcome: p.capped ? 'capped' : 'full', items_found: p.loot, level: this.where().level, app_session_n: this.data.sessions,
    });
  }

  // ---- store / Play Billing ---------------------------------------------------------------------
  storeView(surface: string, storeState?: string, cause?: string) {
    const p = this.p();
    return this.log('store_view', { ui_surface: surface, outcome: storeState, gem_balance: p.gems, gold_balance: Math.floor(p.gold), level: this.where().level, cause });
  }
  selectItem(product: ShopProduct, surface = 'gems') {
    return this.log('select_item', { product_key: product.id, ui_surface: surface, item_list_id: surface, items: [this.item(product)] });
  }
  beginCheckout(product: ShopProduct, priceMicros?: number, currency?: string) {
    const cur = currencyCode(currency);
    const value = cur && priceMicros !== undefined ? microsToValue(priceMicros) : undefined;
    return this.log('begin_checkout', { product_key: product.id, currency: cur, value, items: [this.item(product, value)], gem_balance: this.p().gems });
  }
  /**
   * A NEW Play purchase was granted (never a restore). Logged as gem_purchase_complete, NOT the GA4
   * `purchase` event: revenue comes once, from Firebase's automatic in_app_purchase (plan §Revenue).
   */
  gemPurchase(product: ShopProduct, o: { transactionId?: string | null; priceMicros?: number; currency?: string; gems?: number; balanceAfter?: number }) {
    const tx = o.transactionId ?? undefined;
    if (tx) {
      if (this.data.txns.includes(tx)) return false;
      this.data.txns = [...this.data.txns, tx].slice(-50);
      this.save();
    }
    const cur = currencyCode(o.currency);
    return this.log('gem_purchase_complete', {
      product_key: product.id, currency: cur, value: cur && o.priceMicros !== undefined ? microsToValue(o.priceMicros) : undefined,
      transaction_id: tx, amount: o.gems, balance_after: o.balanceAfter, level: this.where().level, ...this.clock(),
    });
  }
  purchasePending(product: ShopProduct) { return this.log('purchase_pending', { product_key: product.id }); }
  purchaseCancel(productKey?: string) { return this.log('purchase_cancel', { product_key: productKey }); }
  purchaseError(code?: number | string, productKey?: string) { return this.log('purchase_error', { cause: `billing_${code ?? 'unknown'}`, product_key: productKey }); }
  private item(p: ShopProduct, price?: number): CatalogItem { return { item_id: p.id, item_name: p.name, item_category: p.kind, price, quantity: 1 }; }

  // ---- persistence ------------------------------------------------------------------------------
  private load(): Persisted {
    const fresh: Persisted = { installedAt: this.now(), sessions: 0, playtimeMs: 0, maxZoneBand: 1, gemSpent: 0, hourlyAt: 0, tut: {}, txns: [] };
    try {
      const raw = this.store.get(STORE_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Partial<Persisted>;
        const n = (v: unknown, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? v : dflt);
        return {
          installedAt: n(d.installedAt, fresh.installedAt),
          sessions: n(d.sessions, 0),
          playtimeMs: n(d.playtimeMs, 0),
          maxZoneBand: n(d.maxZoneBand, 1),
          gemSpent: n(d.gemSpent, 0),
          hourlyAt: n(d.hourlyAt, 0),
          optOut: d.optOut === true,
          tut: d.tut && typeof d.tut === 'object' ? d.tut : {},
          txns: Array.isArray(d.txns) ? d.txns.map(String).slice(-50) : [],
        };
      }
    } catch { /* corrupt or blocked storage: start fresh */ }
    this.write(fresh);
    return fresh;
  }
  private save() { this.write(this.data); }
  private write(d: Persisted) { try { this.store.set(STORE_KEY, JSON.stringify(d)); } catch { /* storage blocked */ } }
}

// ---- Big World event-bus bridge -----------------------------------------------------------------
/** Anything with an `on(type, handler)` like src/bigworld/events.ts EventBus. */
export interface BusLike { on(type: string, fn: (e: Record<string, unknown>) => void): () => void }
type Mapper = (a: GameAnalytics, e: Record<string, unknown>) => void;
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** World-bus event -> analytics. Region names / place ids are per-save, so ids sent are kinds, not names. */
export const WORLD_EVENT_MAP: Record<string, Mapper> = {
  region_entered: (a, e) => { const w = a.where(); a.log('zone_enter', { zone: w.zone, level: w.level, party_level: w.party_level, outcome: e.sea === true ? 'sea' : 'land' }); },
  landmark_reached: (a, e) => { const w = a.where(); a.log('landmark_discovered', { landmark_id: M.slugify(str(e.kind)) || 'landmark', source: str(e.kind), zone: w.zone, level: w.level }); },
  town_arrived: (a, e) => place(a, e, 'town'),
  port_arrived: (a, e) => place(a, e, 'port'),
  castle_visited: (a, e) => { const w = a.where(); a.log('place_visit', { source: 'castle', outcome: e.first === true ? 'first' : 'repeat', zone: w.zone, level: w.level }); },
  dungeon_entered: (a, e) => { const w = a.where(); a.log('place_visit', { source: 'dungeon', landmark_id: M.slugify(str(e.theme)), outcome: 'enter', amount: typeof e.floors === 'number' ? e.floors : undefined, zone: w.zone, level: w.level }); },
  dungeon_cleared: (a, e) => { const w = a.where(); a.log('place_visit', { source: 'dungeon', landmark_id: M.slugify(str(e.theme)), outcome: 'cleared', zone: w.zone, level: w.level }); },
  party_unstuck: (a, e) => { const w = a.where(); a.log('party_unstuck', { duration_s: typeof e.secs === 'number' ? e.secs : 0, amount: typeof e.hop === 'number' ? e.hop : undefined, zone: w.zone, level: w.level, party_level: w.party_level }); },
  wreck_cleared: a => { const w = a.where(); a.log('place_visit', { source: 'wreck', outcome: 'cleared', zone: w.zone, level: w.level }); },
  npc_met: (a, e) => { const w = a.where(); a.log('npc_talk', { npc_id: M.slugify(str(e.role)) || 'npc', source: e.castleId === 'road' ? 'field' : 'interior', zone: w.zone, level: w.level }); },
  monster_seen: (a, e) => { if (e.first === true) a.log('bestiary_new', { enemy_id: M.slugify(str(e.id)), zone: a.where().zone, outcome: str(e.rank) }); },
};
function place(a: GameAnalytics, e: Record<string, unknown>, kind: string) {
  const w = a.where();
  if (e.fastTravel === true) a.log('fast_travel', { source: kind, zone: w.zone, level: w.level });
  else if (e.first === true) a.log('place_visit', { source: kind, outcome: 'first', zone: w.zone, level: w.level });
}

/** Subscribe analytics to a world event bus. Returns an unsubscribe function. */
export function bridgeWorldEvents(a: GameAnalytics, bus: BusLike, map: Record<string, Mapper> = WORLD_EVENT_MAP) {
  const offs = Object.entries(map).map(([type, fn]) => bus.on(type, e => { try { fn(a, e ?? {}); } catch { a.error(`bus_${type}`, 'analytics'); } }));
  return () => offs.forEach(off => off());
}

// ---- quests / jobs adapters (their modules expose a sink; main.ts wires these) ---------------------
/** Quest module events (quests/analytics.ts) -> catalog events. */
export function questSink(a: GameAnalytics) {
  const started = new Map<string, number>();
  return (name: string, q: Record<string, string | number | boolean>) => {
    const raw = str(q.quest_id);
    // Story / side quests have stable ids (main:3); generated board quests are keyed by source:type.
    const quest_id = (q.source === 'story' || q.source === 'side' ? M.slugify(raw.replace(':', '_')) : `${q.source}_${M.slugify(str(q.quest_type))}`).slice(0, 100);
    const w = a.where();
    const base = { quest_id, source: str(q.source), level: w.level, party_level: w.party_level, zone: w.zone };
    const objective = (s: unknown) => `${quest_id}_o${Number(s) || 0}${q.objective ? `_${M.slugify(str(q.objective), 30)}` : ''}`.slice(0, 100);
    const since = () => { const t = started.get(raw); return t === undefined ? undefined : Math.round((Date.now() - t) / 1000); };
    switch (name) {
      case 'quest_accept':
        started.set(raw, Date.now());
        a.log('quest_start', base);
        a.log('quest_objective_start', { ...base, objective_id: objective(0) });
        return;
      case 'quest_progress':
        if (Number(q.percent) < 100) return;
        a.log('quest_objective_complete', { ...base, objective_id: objective(q.step), duration_s: since() });
        if (typeof q.steps === 'number' && Number(q.step) + 1 < q.steps) a.log('quest_objective_start', { ...base, objective_id: `${quest_id}_o${Number(q.step) + 1}${q.next ? `_${M.slugify(str(q.next), 30)}` : ''}`.slice(0, 100) });
        return;
      case 'quest_complete': a.log('quest_complete', { ...base, duration_s: since(), outcome: q.offline === true ? 'offline' : 'live' }); return;
      case 'quest_claim': started.delete(raw); a.log('quest_claim', { ...base, xp_gained: Number(q.xp) || 0, amount: Number(q.gold) || 0, reward_type: Number(q.gear_tier) > 0 ? 'gear' : 'xp_gold' }); return;
      case 'quest_abandon': a.log('quest_abandon', { ...base, objective_id: objective(q.step), duration_s: since() }); started.delete(raw); return;
      default: return; // daily_streak: not tracked
    }
  };
}

/** Jobs module events (jobs/analytics.ts) -> catalog events. */
export function jobsSink(a: GameAnalytics) {
  return (name: string, p: Record<string, unknown>) => {
    const w = a.where();
    if (name === 'job_change') a.log('job_change', { job: M.jobKey(str(p.to_job)), source: M.jobKey(str(p.from_job)), level: Number(p.hero_level) || undefined, party_level: w.party_level, zone: w.zone });
    else if (name === 'job_ability') a.log('ability_learned', { ability_id: M.slugify(str(p.ability)), job: M.jobKey(str(p.job)), level: Number(p.hero_level) || undefined });
    else if (name === 'job_unlock') a.log('job_unlock', { job: M.jobKey(str(p.job)), source: str(p.source), level: w.level });
    else if (name === 'class_change') a.log('class_change', { job: M.jobKey(str(p.job)), outcome: M.slugify(str(p.to_class)), cause: str(p.trigger), level: Number(p.hero_level) || undefined });
  };
}
