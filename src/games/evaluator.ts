import { ACHIEVEMENTS, LEADERBOARDS, SCORE_THROTTLE_MS, type Achievement, type StatName } from './gamesConfig';
import { currentStreak, dayKey, type Snapshot } from './snapshot';

// Pure achievement/leaderboard evaluator with an offline queue. No DOM, no plugin calls: the service
// (service.ts) persists GamesState in localStorage and hands flush() a sender bound to the native plugin.
//
// Idempotent: an achievement is unlocked locally once (state.unlocked) and sent to Play until Play
// confirms it (state.pending). Signed out / offline / unconfigured => sends fail => items stay queued and
// are retried on the next flush (after sign-in succeeds, on resume, every tick while signed in).

export interface GamesState {
  v: 1;
  /** First evaluation done: progress that already existed before this module shipped unlocks silently. */
  primed: boolean;
  unlocked: string[];
  /** Achievement keys unlocked locally but not yet confirmed by Play. */
  pending: string[];
  /** Incremental progress: local steps vs steps Play has confirmed. */
  steps: Record<string, number>;
  sentSteps: Record<string, number>;
  /** Leaderboards: best local score, last confirmed score and when it was sent. */
  best: Record<string, number>;
  sent: Record<string, number>;
  sentAt: Record<string, number>;
  /** Event-driven stats (see snapshot.ts Counters). */
  counters: Partial<Record<StatName, number>>;
  biomes: number[];
  /** Local dates the game was played (last 30), for streak achievements. */
  days: string[];
  cloud: { lastSyncAt: number; lastUploadAt: number; lastUploadProgress: number; lastUploadHash: string; cloudProgress: number; cloudModified: number };
}

export function newState(): GamesState {
  return {
    v: 1, primed: false, unlocked: [], pending: [], steps: {}, sentSteps: {}, best: {}, sent: {}, sentAt: {},
    counters: {}, biomes: [], days: [],
    cloud: { lastSyncAt: 0, lastUploadAt: 0, lastUploadProgress: -1, lastUploadHash: '', cloudProgress: -1, cloudModified: 0 },
  };
}

/** Merge a stored (possibly older/partial/corrupt) state over defaults. */
export function loadState(raw: string | null): GamesState {
  const d = newState();
  if (!raw) return d;
  try {
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object') return d;
    const strs = (v: unknown) => (Array.isArray(v) ? v.filter(x => typeof x === 'string') : []);
    const nums = (v: unknown) => (Array.isArray(v) ? v.filter(x => Number.isInteger(x)) : []);
    const rec = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'number' && Number.isFinite(x))) : {});
    return {
      ...d, primed: s.primed === true, unlocked: strs(s.unlocked), pending: strs(s.pending),
      steps: rec(s.steps), sentSteps: rec(s.sentSteps), best: rec(s.best), sent: rec(s.sent), sentAt: rec(s.sentAt),
      counters: rec(s.counters), biomes: nums(s.biomes), days: strs(s.days).slice(-30),
      cloud: { ...d.cloud, ...rec(s.cloud), lastUploadHash: typeof s.cloud?.lastUploadHash === 'string' ? s.cloud.lastUploadHash : '' },
    };
  } catch {
    return d;
  }
}

/** Record a play day and refresh the best streak counter. */
export function markPlayed(state: GamesState, now: number) {
  const today = dayKey(now);
  if (!state.days.includes(today)) state.days = [...state.days, today].sort().slice(-30);
  state.counters.streakDays = Math.max(state.counters.streakDays ?? 0, currentStreak(state.days));
}

export function achieved(a: Achievement, snap: Snapshot) {
  const t = a.trigger;
  return 'biome' in t ? snap.biomes.includes(t.biome) : snap[t.stat] >= t.gte;
}

/** Current step count of an incremental achievement. */
export function stepsOf(a: Achievement, snap: Snapshot) {
  const t = a.trigger;
  const total = a.steps ?? 1;
  if ('biome' in t) return snap.biomes.includes(t.biome) ? total : 0;
  return Math.max(0, Math.min(total, Math.floor(snap[t.stat])));
}

/**
 * Evaluate a snapshot: unlock newly met achievements (queued for Play), track incremental steps and
 * best leaderboard scores. Returns achievements newly unlocked this call and whether it was the silent
 * priming pass (no toasts).
 */
export function evaluate(state: GamesState, snap: Snapshot): { unlocked: Achievement[]; silent: boolean } {
  const silent = !state.primed;
  const fresh: Achievement[] = [];
  for (const a of ACHIEVEMENTS) {
    if (a.type === 'incremental') {
      const s = stepsOf(a, snap);
      if (s > (state.steps[a.key] ?? 0)) state.steps[a.key] = s;
    }
    if (state.unlocked.includes(a.key) || !achieved(a, snap)) continue;
    state.unlocked.push(a.key);
    // Incremental achievements unlock on Play when their steps reach the total (setSteps).
    if (a.type === 'standard' && !state.pending.includes(a.key)) state.pending.push(a.key);
    fresh.push(a);
  }
  for (const lb of LEADERBOARDS) {
    const v = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(snap[lb.stat])));
    if (v > (state.best[lb.key] ?? 0)) state.best[lb.key] = v;
  }
  state.primed = true;
  return { unlocked: fresh, silent };
}

export interface Sender {
  unlock(key: string): Promise<boolean>;
  setSteps(key: string, steps: number): Promise<boolean>;
  submitScore(key: string, score: number): Promise<boolean>;
}

/**
 * Send everything queued. Scores go at most once per leaderboard per SCORE_THROTTLE_MS and only when
 * they improved on the last confirmed submission. Returns the number of successful sends.
 */
export async function flush(state: GamesState, send: Sender, now: number): Promise<number> {
  let ok = 0;
  for (const key of [...state.pending]) {
    if (await send.unlock(key)) { state.pending = state.pending.filter(k => k !== key); ok++; }
  }
  for (const [key, steps] of Object.entries(state.steps)) {
    if (steps > (state.sentSteps[key] ?? 0) && await send.setSteps(key, steps)) { state.sentSteps[key] = steps; ok++; }
  }
  for (const [key, best] of Object.entries(state.best)) {
    if (best <= (state.sent[key] ?? 0) || now - (state.sentAt[key] ?? 0) < SCORE_THROTTLE_MS) continue;
    if (await send.submitScore(key, best)) { state.sent[key] = best; state.sentAt[key] = now; ok++; }
  }
  return ok;
}

/** True when flush() has something to send right now. */
export function hasQueued(state: GamesState, now: number) {
  return state.pending.length > 0 ||
    Object.entries(state.steps).some(([k, s]) => s > (state.sentSteps[k] ?? 0)) ||
    Object.entries(state.best).some(([k, b]) => b > (state.sent[k] ?? 0) && now - (state.sentAt[k] ?? 0) >= SCORE_THROTTLE_MS);
}
