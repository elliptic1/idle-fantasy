// Pure derived metrics for analytics: party level, gear score, job mix, bands, zone keys and the
// user-property set. No DOM, no Capacitor, no game imports (inputs are plain numbers / strings) so the
// numbers are unit-tested and stable across save-format changes. docs/analytics-plan.md §Definitions.

/** Two-letter, collision-free job codes for job_mix ("BM" Black Mage vs "BU" Blue Mage). */
const JOB_CODES: Record<string, string> = {
  warrior: 'WA', knight: 'KN', thief: 'TH', black_mage: 'BM', white_mage: 'WM', monk: 'MO', red_mage: 'RM',
  paladin: 'PA', ranger: 'RA', dragoon: 'DR', summoner: 'SU', bard: 'BA', ninja: 'NI', samurai: 'SA',
  dark_knight: 'DK', time_mage: 'TM', blue_mage: 'BU', geomancer: 'GE', dancer: 'DA', berserker: 'BE',
};

/** snake_case job key from a display name or id ("Black Mage" / "blackmage" -> "black_mage" when known). */
export function jobKey(name: string): string {
  const s = String(name ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
  if (JOB_CODES[s]) return s;
  const flat = s.replace(/_/g, '');
  return Object.keys(JOB_CODES).find(k => k.replace(/_/g, '') === flat) ?? s;
}

/** Party composition as sorted two-letter codes: "BM-KN-TH-WA". Order of heroes does not matter. */
export function jobMix(jobNames: readonly string[]): string {
  return jobNames.map(n => { const k = jobKey(n); return JOB_CODES[k] ?? k.slice(0, 2).toUpperCase(); }).sort().join('-');
}

/** Mean hero level, one decimal (party_level). */
export function partyLevel(levels: readonly number[]): number {
  if (!levels.length) return 0;
  return Math.round(levels.reduce((s, l) => s + (l || 0), 0) / levels.length * 10) / 10;
}

/** Highest hero level (player_level / level in snapshots). */
export const playerLevel = (levels: readonly number[]) => levels.reduce((m, l) => Math.max(m, l || 0), 0);

/** Gear score: the sum of the 12 rows' effective gear levels (economy.gearLevel), an integer. */
export const gearScore = (rowLevels: readonly number[]) => Math.round(rowLevels.reduce((s, l) => s + (l || 0), 0));

/** gear_band user property: gear score in steps of 25 ("gs_0050"), zero-padded so it sorts. */
export function gearBand(score: number): string {
  const b = Math.max(0, Math.floor((score || 0) / 25) * 25);
  return `gs_${String(b).padStart(4, '0')}`;
}

/** Threat band of an enemy level against the party's own level (glyphs.threatTier labels). */
export const THREAT_BANDS = ['easy', 'fair', 'hard', 'deadly'] as const;
export function threatBand(enemyLevel: number, partyLv: number): (typeof THREAT_BANDS)[number] {
  const d = enemyLevel - partyLv;
  return THREAT_BANDS[d <= 0 ? 0 : d <= 4 ? 1 : d <= 10 ? 2 : 3];
}

/**
 * zone: a cross-player key for where the party is. Region names are generated per save seed, so
 * they cannot be compared between players; zone is the biome plus the banded level instead
 * ("forest_lv15", "sea_lv20", "home_lv1"), prefixed with the interior kind inside places ("dungeon_lv30").
 */
export function zoneKey(p: { biome: string; bandLevel: number; home?: boolean; sea?: boolean; inside?: string | null }): string {
  const lv = Math.max(1, Math.round(p.bandLevel || 1));
  const where = p.inside ? p.inside : p.home ? 'home' : p.sea ? 'sea' : (p.biome || 'unknown');
  return `${slugify(where, 24)}_lv${lv}`;
}

/** max_zone_reached user property: the highest banded level the party has stood in ("lv35"). */
export const zoneBandLabel = (bandLevel: number) => `lv${String(Math.max(1, Math.round(bandLevel || 1))).padStart(2, '0')}`;

/** sessions_band user property. */
export function sessionsBand(n: number): string {
  return n <= 1 ? 's01' : n <= 3 ? 's02_03' : n <= 7 ? 's04_07' : n <= 15 ? 's08_15' : n <= 30 ? 's16_30' : n <= 60 ? 's31_60' : 's61_plus';
}

/** playtime_band user property (foreground minutes). */
export function playtimeBand(min: number): string {
  return min < 10 ? 'p_lt10m' : min < 30 ? 'p_10_30m' : min < 60 ? 'p_30_60m' : min < 180 ? 'p_1_3h'
    : min < 600 ? 'p_3_10h' : min < 1800 ? 'p_10_30h' : 'p_30h_plus';
}

export const daysSince = (fromMs: number, toMs: number) => Math.max(0, Math.floor((toMs - fromMs) / 86_400_000));
export const minutesSince = (fromMs: number, toMs: number) => Math.max(0, Math.floor((toMs - fromMs) / 60_000));

/** Lowercase snake_case id from display text; never player-entered text. */
export function slugify(text: string, max = 100): string {
  return String(text ?? '').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_').slice(0, max);
}

/** gear_id: hero slot + row kind + tier, e.g. "h2_weapon_t3" (stable across players and saves). */
export function gearId(row: number, tier: number): string {
  const kinds = ['weapon', 'armor', 'trinket'];
  return `h${Math.floor(row / 3)}_${kinds[((row % 3) + 3) % 3]}_t${Math.max(0, Math.floor(tier))}`;
}
export const itemSlot = (row: number) => ['weapon', 'armor', 'trinket'][((row % 3) + 3) % 3];

/** Everything the user-property set is computed from. */
export interface PlayerState {
  heroLevels: number[];
  jobNames: string[];
  gearRowLevels: number[];
  installedAt: number;
  now: number;
  gemSpent: number;
  maxZoneBand: number;
  debugBuild: boolean;
  sessions: number;
  playtimeMin: number;
  payer: boolean;
}

/** The registered user properties (plus `payer`), as strings. Pure: tested in tests/analytics-ga4.test.ts. */
export function userProperties(s: PlayerState): Record<string, string> {
  return {
    player_level: String(playerLevel(s.heroLevels)),
    job_mix: jobMix(s.jobNames),
    days_since_install: String(daysSince(s.installedAt, s.now)),
    gem_spender: s.gemSpent > 0 ? 'yes' : 'no',
    gear_band: gearBand(gearScore(s.gearRowLevels)),
    max_zone_reached: zoneBandLabel(s.maxZoneBand),
    build_channel: s.debugBuild ? 'debug' : 'release',
    sessions_band: sessionsBand(s.sessions),
    playtime_band: playtimeBand(s.playtimeMin),
    payer: s.payer ? 'yes' : 'no',
  };
}
