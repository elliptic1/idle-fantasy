// The GA4 event catalog: the ONE source of truth for every event name, its params and their types.
// Pure data (no DOM, no Capacitor). Param TypeScript types are derived from these tables, so a call
// site with a wrong or misspelled param fails `tsc`. docs/analytics-plan.md documents the design
// questions each event answers; tests/analytics-catalog.test.ts checks this table against the custom
// dimensions / metrics registered in GA (property 567595571) and the GA4 limits.

/** Event-scoped custom DIMENSIONS registered in GA (string values, <= 100 chars). */
export const REGISTERED_DIMENSIONS = [
  'zone', 'threat_band', 'source', 'sink', 'item_rarity', 'item_slot', 'job', 'ability_id', 'npc_id',
  'landmark_id', 'armory_id', 'quest_id', 'objective_id', 'step_name', 'outcome', 'ui_surface',
  'setting_name', 'setting_value', 'enemy_id', 'flee_reason', 'cause', 'last_state', 'snapshot_reason',
  'reward_type', 'gear_id', 'camera_mode', 'product_key',
] as const;

/** Event-scoped custom METRICS registered in GA (numbers). */
export const REGISTERED_METRICS = [
  'level', 'party_level', 'gear_score', 'enemy_level', 'amount', 'balance_after', 'price', 'xp_gained',
  'damage_taken', 'damage_dealt', 'party_alive', 'app_session_n', 'duration_s', 'minutes_away',
  'minutes_since_install', 'playtime_min', 'gold_balance', 'gem_balance', 'hp_pct_end', 'ttk_s',
] as const;

/** USER-scoped custom dimensions registered in GA (user properties). */
export const REGISTERED_USER_PROPERTIES = [
  'player_level', 'job_mix', 'days_since_install', 'gem_spender', 'gear_band', 'max_zone_reached',
  'build_channel', 'sessions_band', 'playtime_band',
] as const;

/** GA4 standard params (reported without registration: recommended-event params, ecommerce, screens). */
export const GA_STANDARD_PARAMS = [
  'virtual_currency_name', 'value', 'currency', 'transaction_id', 'item_name', 'items',
  'screen_name', 'screen_class', 'item_list_id', 'item_list_name',
] as const;

/**
 * Params the game sends that are NOT registered yet. They are collected (visible in DebugView,
 * BigQuery and as event params) but only reportable in GA explorations once registered.
 * docs/analytics-plan.md "Extra params to register" lists them with their scope.
 */
export const EXTRA_METRICS = [
  'gear_score_before', 'abilities_used', 'battles_won', 'battles_lost', 'battles_fled',
  'levels_gained', 'items_found', 'events_dropped',
] as const;
export const EXTRA_DIMENSIONS = [] as const;
/** User properties beyond the registered ones (register as user-scoped custom dimensions). */
export const EXTRA_USER_PROPERTIES = ['payer'] as const;

type Dim = (typeof REGISTERED_DIMENSIONS)[number] | (typeof EXTRA_DIMENSIONS)[number];
type Met = (typeof REGISTERED_METRICS)[number] | (typeof EXTRA_METRICS)[number];
type Std = (typeof GA_STANDARD_PARAMS)[number];
export type ParamName = Dim | Met | Std;
export type UserPropertyKey = (typeof REGISTERED_USER_PROPERTIES)[number] | (typeof EXTRA_USER_PROPERTIES)[number];

export interface CatalogItem { item_id: string; item_name?: string; item_category?: string; price?: number; quantity?: number; index?: number }
type ParamType<P extends ParamName> =
  P extends 'items' ? CatalogItem[] :
  P extends 'value' ? number :
  P extends Std ? string :
  P extends Met ? number :
  string;

interface Spec { trigger: string; req: readonly ParamName[]; opt?: readonly ParamName[]; critical?: boolean; perMinute?: number }

// Shared param groups (kept within GA's 25 params per event; the catalog test enforces it).
const PLAYER = ['level', 'party_level'] as const;
const CLOCK = ['minutes_since_install', 'playtime_min', 'app_session_n'] as const;
const FIGHT = ['zone', 'threat_band', 'enemy_id', 'enemy_level', 'party_level', 'gear_score', 'level', 'source'] as const;
const FIGHT_END = [...FIGHT, 'duration_s', 'ttk_s', 'damage_taken', 'damage_dealt', 'party_alive', 'hp_pct_end',
  'xp_gained', 'amount', 'ability_id', 'abilities_used', 'job', 'outcome'] as const;
const QUEST = ['quest_id', 'source', 'level', 'party_level', 'zone'] as const;
const GEAR = ['gear_id', 'item_rarity', 'item_slot', 'job'] as const;

/** Every event the game sends. `critical` events bypass the rate limiter; `perMinute` caps one name. */
export const EVENT_CATALOG = {
  // ---- session / lifecycle -------------------------------------------------------------
  app_open: { trigger: 'Game comes to the foreground (cold start or resume): one per app session', req: ['app_session_n', 'minutes_since_install'], opt: ['playtime_min', 'minutes_away', 'outcome', ...PLAYER, 'zone', 'gold_balance', 'gem_balance'], critical: true },
  splash_view: { trigger: 'Title/splash screen shown', req: ['ui_surface'], opt: ['outcome', 'app_session_n'] },
  session_end: { trigger: 'App goes to the background: rollup of the app session (once per app_session_n)', req: ['app_session_n', 'duration_s'], opt: [...CLOCK.slice(0, 2), ...PLAYER, 'zone', 'last_state', 'gold_balance', 'gem_balance', 'xp_gained', 'amount', 'battles_won', 'battles_lost', 'battles_fled', 'levels_gained', 'items_found', 'events_dropped'], critical: true },
  state_snapshot: { trigger: 'Low-frequency state snapshot: session_start, session_end, level_up (<= 1 per 10 min), hourly_playtime', req: ['snapshot_reason'], opt: [...PLAYER, 'gold_balance', 'gem_balance', 'gear_score', 'zone', 'threat_band', ...CLOCK, 'party_alive', 'job', 'xp_gained'], critical: true },
  app_error: { trigger: 'A caught error (event-bus handler, analytics sink, save); max 5 per session', req: ['cause'], opt: ['ui_surface'] },
  screen_view: { trigger: 'A sheet/screen opens (de-duplicated)', req: ['screen_name'], opt: ['screen_class'], perMinute: 20 },

  // ---- tutorial / onboarding -----------------------------------------------------------
  tutorial_begin: { trigger: 'A tutorial starts (source = prologue | hometown | steering)', req: ['source'], opt: ['app_session_n'], critical: true },
  tutorial_step: { trigger: 'A tutorial step is reached (step_name), duration_s = time on the previous step', req: ['source', 'step_name'], opt: ['amount', 'duration_s'], critical: true },
  tutorial_complete: { trigger: 'A tutorial finished', req: ['source'], opt: ['duration_s'], critical: true },
  tutorial_skip: { trigger: 'A tutorial was skipped/abandoned at step_name', req: ['source'], opt: ['step_name', 'duration_s'], critical: true },

  // ---- progression ---------------------------------------------------------------------
  level_up: { trigger: 'A hero gains a level (XP spent on the Heroes screen)', req: ['level', 'party_level'], opt: ['job', 'amount', 'source', 'zone', ...CLOCK], critical: true },
  xp_gain: { trigger: 'XP earned, aggregated per source over a window (5 min / level-up / pause); never per tick', req: ['source', 'xp_gained', 'duration_s'], opt: [...PLAYER, 'zone'] },
  job_change: { trigger: 'A hero changes job (source = previous job)', req: ['job'], opt: ['source', ...PLAYER, 'zone'] },
  job_unlock: { trigger: 'A job becomes available', req: ['job'], opt: ['source', 'level'] },
  ability_learned: { trigger: 'A job ability is learned at its milestone level', req: ['ability_id', 'job'], opt: ['level'] },
  class_change: { trigger: 'A hero is promoted (outcome = new class)', req: ['job'], opt: ['outcome', 'cause', 'level'] },
  ability_use: { trigger: 'Ability use rollup per app session (one event per ability, top 10), sent at session_end', req: ['ability_id', 'amount'], opt: ['job', 'app_session_n'] },

  // ---- battle --------------------------------------------------------------------------
  battle_start: { trigger: 'A notable fight begins (boss, guardian, rare, dungeon, tapped, ambush) or one of the first 5 wild fights of a session', req: ['zone', 'enemy_level', 'party_level'], opt: [...FIGHT, 'party_alive', 'hp_pct_end', 'outcome'], perMinute: 6 },
  battle_win: { trigger: 'Fight won', req: ['zone', 'enemy_level', 'party_level'], opt: FIGHT_END, perMinute: 8 },
  battle_lose: { trigger: 'Fight lost: party wiped, or out of rounds (cause)', req: ['zone', 'enemy_level', 'party_level'], opt: [...FIGHT_END, 'cause'], critical: true },
  battle_flee: { trigger: 'Party left the fight (flee_reason)', req: ['zone', 'enemy_level', 'party_level', 'flee_reason'], opt: FIGHT_END, critical: true },
  party_wipe: { trigger: 'Every hero is down', req: ['zone', 'cause'], opt: ['threat_band', 'enemy_id', 'enemy_level', 'party_level', 'gear_score', 'level'], critical: true },
  party_revive: { trigger: 'Party back on its feet (source = camp | rally_gems)', req: ['source'], opt: ['cause', 'duration_s', 'zone', 'party_level'], critical: true },
  tap_to_fight: { trigger: 'Player tapped a monster to charge it', req: ['enemy_id'], opt: ['zone', 'threat_band', 'enemy_level', 'party_level', 'source'], perMinute: 6 },
  bestiary_new: { trigger: 'First time a monster species is met', req: ['enemy_id'], opt: ['zone', 'outcome', 'amount'], perMinute: 10 },

  // ---- loot / gear ---------------------------------------------------------------------
  chest_open: { trigger: 'A chest is opened (reward_type gold | item | gem)', req: ['reward_type'], opt: ['amount', 'item_rarity', 'source', 'zone', 'level', 'party_level'], perMinute: 6 },
  item_found: { trigger: 'Gear found (outcome stashed | equipped | salvaged)', req: ['item_rarity', 'item_slot', 'source'], opt: ['gear_id', 'outcome', 'amount', 'job', 'zone', 'level', 'gear_score'], perMinute: 10 },
  equip: { trigger: 'Found gear equipped (outcome manual | auto)', req: GEAR, opt: ['gear_score', 'gear_score_before', 'outcome', 'level', 'duration_s'] },
  unequip: { trigger: 'Gear removed (reserved: the game has no unequip action yet)', req: GEAR, opt: ['gear_score', 'gear_score_before'] },
  gear_upgrade: { trigger: 'Gear level bought with gold (source single | best)', req: ['price'], opt: ['gear_id', 'item_slot', 'job', 'level', 'amount', 'source', 'gear_score', 'balance_after'] },
  armory_visit: { trigger: 'Party walks up to an armory counter', req: ['armory_id'], opt: ['zone', 'gold_balance', 'outcome', 'level', 'gear_score'] },
  armory_purchase: { trigger: 'A tier bought at an armory (source manual | auto)', req: ['armory_id', 'price'], opt: [...GEAR, 'balance_after', 'gear_score', 'gear_score_before', 'source', 'level'] },

  // ---- world / exploration -------------------------------------------------------------
  zone_enter: { trigger: 'Party crosses into a new region', req: ['zone'], opt: ['threat_band', 'enemy_level', ...PLAYER, 'outcome'], perMinute: 6 },
  landmark_discovered: { trigger: 'A landmark / island / marvel is reached (detour)', req: ['landmark_id'], opt: ['source', 'zone', ...PLAYER] },
  place_visit: { trigger: 'Town / port / castle / dungeon visited (source = kind, outcome first | repeat | cleared)', req: ['source'], opt: ['landmark_id', 'outcome', 'zone', 'amount', 'level'] },
  npc_talk: { trigger: 'Player talks to an NPC (npc_id = role)', req: ['npc_id'], opt: ['source', 'zone', 'level'], perMinute: 10 },
  fast_travel: { trigger: 'Warp / fast travel (source town | port | camp)', req: ['source'], opt: ['zone', 'amount', 'level'] },
  party_unstuck: { trigger: 'Stuck-party safety net warped the party aside (duration_s = free walking time stuck, amount = tiles hopped)', req: ['duration_s'], opt: ['zone', 'amount', 'level', 'party_level'], critical: true },

  // ---- quests --------------------------------------------------------------------------
  quest_start: { trigger: 'Quest accepted', req: ['quest_id'], opt: QUEST, critical: true },
  quest_objective_start: { trigger: 'A quest objective becomes current', req: ['quest_id', 'objective_id'], opt: QUEST },
  quest_objective_complete: { trigger: 'A quest objective completed', req: ['quest_id', 'objective_id'], opt: [...QUEST, 'duration_s'] },
  quest_complete: { trigger: 'All objectives done (ready to claim)', req: ['quest_id'], opt: [...QUEST, 'duration_s', 'outcome'], critical: true },
  quest_claim: { trigger: 'Quest reward claimed', req: ['quest_id'], opt: [...QUEST, 'xp_gained', 'amount', 'reward_type'], critical: true },
  quest_abandon: { trigger: 'Quest dropped', req: ['quest_id'], opt: [...QUEST, 'objective_id', 'duration_s'], critical: true },

  // ---- economy -------------------------------------------------------------------------
  earn_virtual_currency: { trigger: 'Gold / gems earned, aggregated per (currency, source) over a window; balance_after reconstructs the economy', req: ['virtual_currency_name', 'value', 'source'], opt: ['balance_after', 'duration_s', 'level', 'zone'], critical: true },
  spend_virtual_currency: { trigger: 'Gold / gems / XP spent (sink); one event per player action', req: ['virtual_currency_name', 'value', 'sink'], opt: ['item_name', 'balance_after', 'level', 'zone'], critical: true },
  idle_return: { trigger: 'Offline rewards collected (While you were away)', req: ['minutes_away'], opt: ['reward_type', 'amount', 'xp_gained', 'outcome', 'items_found', 'level', 'app_session_n'], critical: true },
  hurry_use: { trigger: 'Gems spent to skip travel time', req: ['amount'], opt: ['duration_s', 'zone', 'level', 'balance_after'], critical: true },

  // ---- store / monetization ------------------------------------------------------------
  store_view: { trigger: 'Gem store or shop opened (ui_surface)', req: ['ui_surface'], opt: ['outcome', 'gem_balance', 'gold_balance', 'level', 'cause'] },
  select_item: { trigger: 'A store product tapped', req: ['product_key'], opt: ['ui_surface', 'item_list_id', 'items'] },
  begin_checkout: { trigger: 'Play purchase sheet launched', req: ['product_key'], opt: ['value', 'currency', 'items', 'gem_balance'], critical: true },
  gem_purchase_complete: { trigger: 'A NEW Play purchase granted (never restores). Revenue itself comes from Firebase auto in_app_purchase', req: ['product_key'], opt: ['value', 'currency', 'transaction_id', 'amount', 'balance_after', 'level', 'app_session_n', 'minutes_since_install'], critical: true },
  purchase_pending: { trigger: 'Play reports PENDING (once per token)', req: ['product_key'], critical: true },
  purchase_cancel: { trigger: 'User cancelled the Play sheet', req: [], opt: ['product_key'], critical: true },
  purchase_error: { trigger: 'Billing error / sheet failed to launch', req: ['cause'], opt: ['product_key'], critical: true },

  // ---- feel / UI -----------------------------------------------------------------------
  popup_shown: { trigger: 'An item card / tap-to-close notice appears (ui_surface)', req: ['ui_surface'], opt: ['item_rarity', 'reward_type'], perMinute: 6 },
  popup_dismiss: { trigger: 'That popup closes (outcome tap | auto), duration_s on screen', req: ['ui_surface', 'outcome'], opt: ['duration_s', 'item_rarity'], perMinute: 6 },
  camera_mode_change: { trigger: 'Camera settles in a new mode for 1.5 s (duration_s = time in the previous mode)', req: ['camera_mode'], opt: ['duration_s', 'source', 'zone'], perMinute: 4 },
  zoom_to_map: { trigger: 'Scout camera pulled out past bird\'s-eye into the map', req: [], opt: ['camera_mode', 'zone'] },
  map_open: { trigger: 'Map sheet opened (ui_surface = entry point)', req: ['ui_surface'], opt: ['zone', 'level'] },
  map_close: { trigger: 'Map sheet closed (outcome = what was done there)', req: ['duration_s'], opt: ['outcome', 'ui_surface'] },
  share_x: { trigger: 'Share button tapped (source = what the post is about, outcome app | cancelled | intent | failed); the post text is never sent', req: ['source', 'outcome'], opt: ['zone', 'level'], perMinute: 6 },
  settings_change: { trigger: 'A settings toggle', req: ['setting_name', 'setting_value'] },
  play_update: { trigger: 'In-game Update pill (Play in-app updates): outcome = available | tapped | accepted | canceled | downloaded | installing | store_tapped | immediate_fallback | start_failed | failed | install_failed; source = where it was noticed or why it failed', req: [], opt: ['outcome', 'source'], perMinute: 12 },
} as const satisfies Record<string, Spec>;

export type EventName = keyof typeof EVENT_CATALOG;
type C = typeof EVENT_CATALOG;
type ReqOf<K extends EventName> = C[K]['req'][number];
type OptOf<K extends EventName> = C[K] extends { opt: readonly (infer P extends ParamName)[] } ? P : never;
/** Typed params of event K: required + optional, each with its registered type (dimension = string, metric = number). */
export type EventParams<K extends EventName> =
  { [P in ReqOf<K>]: ParamType<P> } & { [P in Exclude<OptOf<K>, ReqOf<K>>]?: ParamType<P> };

export const eventSpec = (name: EventName): Spec => EVENT_CATALOG[name] as Spec;
export const allParams = (name: EventName): ParamName[] => {
  const s = eventSpec(name);
  return [...new Set([...s.req, ...(s.opt ?? [])])];
};
