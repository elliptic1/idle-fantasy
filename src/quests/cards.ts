// Quest cards (t398u): what one compact card on the Quests screen shows, and in what order.
// Pure (no DOM), so tests can check content and ordering. ui.ts turns a CardModel into DOM.
//
// A card is: a source icon, a short title (4 words at most), one objective icon + progress bar
// with numbers (3/5), and its rewards as icon + number chips. An active quest also shows its
// objective sentence, the same words as the HUD quest line (Todd 2026-12-22). The rest (the full
// title, the blurb, the giver, step k of n) goes behind tap-to-expand.
import type { IconName } from '../ui/icons';
import { current, percent, type ObjectiveKind, type Quest } from './types';

export const MAX_TITLE_WORDS = 4;

/**
 * The HUD quest line would only repeat the travel line ("→ Brookmere · 4 min") when the tracked
 * step just means getting to the place the party is already walking to: a single-count step whose
 * place is the destination (not a quest ready to claim; a kill count or other progress stays).
 */
export function trackerRepeatsDest(q: Quest | null | undefined, place: string | null, dest: string | null | undefined): boolean {
  if (!q || q.state !== 'active' || !place || !dest) return false;
  const o = current(q);
  return !!o && o.count <= 1 && place.trim().toLowerCase() === dest.trim().toLowerCase();
}

/**
 * The HUD quest line: "✦ Defeat the last warden at Gullspire", with the count when there is
 * something to count. The "(you must be there)" aside is left to the quest's card, so the line fits.
 */
export function trackerText(q: Quest): string {
  const o = current(q);
  if (!o) return q.title;
  const m = cardModel(q);
  return `${m.glyph} ${o.label.replace(/\s*\([^)]*\)$/, '')}${o.count > 1 ? ` · ${m.progress}` : ''}`;
}

/** Short words a trimmed title should not end on ("Escort the" → "Escort"). */
const TAIL = new Set(['a', 'an', 'the', 'of', 'to', 'and', 'in', 'on', 'at', 'for', 'from', 'with', 'by', 'or', '·', '-', '–']);

/**
 * A title of at most `max` words. "Daily: Sea Legs" → "Sea Legs" (the card's icon already says
 * daily/weekly); a longer title keeps its first words and drops a dangling "of"/"the".
 */
export function shortTitle(title: string, max = MAX_TITLE_WORDS): string {
  const bare = title.replace(/^(daily|weekly|board|side|story)\s*:\s*/i, '').trim()
    // Escorts: keep the destination, the part that tells two of them apart ("See the Pilgrim…" twice, Todd 2026-12-14).
    .replace(/^(?:see|escort) the pilgrim to (?:the )?/i, 'Escort to ');
  const words = bare.split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(' ');
  const out = words.slice(0, max);
  while (out.length > 1 && TAIL.has(out[out.length - 1].toLowerCase())) out.pop();
  return out.join(' ').replace(/[,:;·–-]+$/, '') + '…';
}

/** One pixel icon per objective kind: what to do, without the sentence. */
export const OBJECTIVE_ICON: Record<ObjectiveKind, IconName> = {
  kill: 'gear', sea_kill: 'gear', boss: 'gear', clear: 'chest', dungeon: 'chest', wreck: 'chest',
  travel: 'boot', ocean: 'boot', reach: 'boot', region: 'map', landmark: 'map', discover: 'map',
  town: 'quests', shard: 'crystal', armory: 'gear', vehicle: 'quests',
};

/** The card's source glyph (Idle Symbols), as in the HUD tracker. */
export const SOURCE_GLYPH: Record<Quest['source'], string> = { story: '✦', board: '⚑', daily: '☀', weekly: '❖', side: '❧' };
export const SOURCE_NAME: Record<Quest['source'], string> = { story: 'Story', board: 'Board', daily: 'Daily', weekly: 'Weekly', side: 'Side quest' };

export interface RewardLike {
  xp: number; gold: number; gearTier: number; gems?: number;
  unlocks: readonly { type: string }[];
}
/** `wide`: a named reward (a job) that gets its own line under the number chips. */
export interface RewardChip { icon: IconName; text: string; label: string; wide?: boolean }

/** Rewards as icon + short value chips: XP, gold, Purple Gems, gear tier, then a job if any. */
export function rewardChips(r: RewardLike, fmt: (n: number) => string = n => Math.floor(n).toLocaleString('en-US')): RewardChip[] {
  const out: RewardChip[] = [];
  if (r.xp > 0) out.push({ icon: 'gem', text: fmt(r.xp), label: `${fmt(r.xp)} XP` });
  if (r.gold > 0) out.push({ icon: 'coin', text: fmt(r.gold), label: `${fmt(r.gold)} gold` });
  if (r.gems) out.push({ icon: 'pgem', text: fmt(r.gems), label: `${fmt(r.gems)} Purple Gem${r.gems === 1 ? '' : 's'}` });
  if (r.gearTier) out.push({ icon: 'gear', text: `T${r.gearTier} gear`, label: `Tier ${r.gearTier} gear` });
  // Todd 2026-12-12/13: no more titles (a bare sparkle read as "+ Title"); a job is named in words.
  if (r.unlocks.some(u => u.type === 'unlockJob')) out.push({ icon: 'heroes', text: 'New job', label: 'New job', wide: true });
  else if (r.unlocks.length) out.push({ icon: 'heroes', text: 'Job trial', label: 'Job trial', wide: true });
  return out;
}

export interface CardModel {
  id: string;
  glyph: string;
  /** At most MAX_TITLE_WORDS words. */
  title: string;
  fullTitle: string;
  objIcon: IconName;
  /** "3/5"; '' once ready. */
  progress: string;
  /** 0-100. */
  pct: number;
  ready: boolean;
  /** Tap-to-expand lines: the objective sentence, step, blurb, giver. */
  details: string[];
}

const n = (v: number) => Math.floor(v).toLocaleString('en-US');

export function cardModel(q: Quest): CardModel {
  const o = current(q);
  const ready = q.state !== 'active';
  const progress = !ready && o ? `${n(Math.min(q.have, o.count))}/${n(o.count)}` : '';
  const details: string[] = [];
  if (o && !ready) details.push(q.steps.length > 1 ? `${o.label} (step ${q.step + 1} of ${q.steps.length})` : o.label);
  if (ready) details.push('Complete: claim your reward.');
  if (q.blurb) details.push(q.blurb);
  if (q.giver) details.push(`From ${q.giver.name}`);
  return {
    id: q.id, glyph: SOURCE_GLYPH[q.source], title: shortTitle(q.title), fullTitle: q.title,
    objIcon: o ? OBJECTIVE_ICON[o.kind] : 'quests', progress, pct: percent(q), ready, details,
  };
}

/**
 * The place an objective sentence names, for "Heading to Brookmere": "Walk to Brookmere",
 * "Reach The Moon Well", "Arrive at Mossgate", "Escort the pilgrim to X" → the place. Only a
 * capitalised name counts, so "Clear the dungeon beneath the roots" or "Defeat 20 foes" → null.
 */
export function placeFromLabel(label: string): string | null {
  const m = /^(?:walk to|visit|reach|enter|arrive at|travel to|head to|clear|open|escort the pilgrim to)\s+(.+)$/i.exec(label.trim());
  const place = m?.[1]?.split(/,| \(/)[0].trim();
  if (!place || !/^(?:the |The )?[A-Z]/.test(place)) return null;
  return place;
}

const SOURCE_RANK: Record<Quest['source'], number> = { story: 0, side: 1, board: 2, daily: 3, weekly: 4 };

/**
 * Card order on the Quests screen: ready-to-claim first (they need a tap), then active quests
 * (tracked one first, then story, side, board, daily, weekly; furthest along first within a
 * source), and claimed ones last (they collapse into the Done section).
 */
export function orderQuests(qs: readonly Quest[], tracked: string | null): Quest[] {
  const stateRank = (q: Quest) => (q.state === 'ready' ? 0 : q.state === 'active' ? 1 : 2);
  return qs.map((q, i) => ({ q, i })).sort((a, b) =>
    stateRank(a.q) - stateRank(b.q)
    || Number(b.q.id === tracked) - Number(a.q.id === tracked)
    || SOURCE_RANK[a.q.source] - SOURCE_RANK[b.q.source]
    || percent(b.q) - percent(a.q)
    || a.i - b.i,
  ).map(x => x.q);
}

/** Splits the ordered list into the three sections the screen shows. */
export function questSections(qs: readonly Quest[], tracked: string | null) {
  const all = orderQuests(qs, tracked);
  return {
    ready: all.filter(q => q.state === 'ready'),
    active: all.filter(q => q.state === 'active'),
    done: all.filter(q => q.state === 'claimed'),
  };
}

/**
 * The active quest closest to completion (highest progress on its current step), or null when
 * none is active. The HUD quest line shows this one: every quest progresses at once (t620u).
 */
export function closestQuest(qs: readonly Quest[]): Quest | null {
  let best: Quest | null = null;
  for (const q of qs) {
    if (q.state !== 'active') continue;
    if (!best || percent(q) > percent(best)) best = q;
  }
  return best;
}

/**
 * The claim popup's detail line: every reward that was paid, e.g.
 * "+240 XP · +800 gold · +2 Purple Gems · Tier 3 gear equipped".
 */
export function claimDetail(r: { xp: number; gold: number; gems: number; gear?: { tier: number; equipped: boolean; gold: number } }, fmt: (n: number) => string = n => Math.floor(n).toLocaleString('en-US')) {
  const parts = [`+${fmt(r.xp)} XP`, `+${fmt(r.gold)} gold`];
  if (r.gems) parts.push(`+${fmt(r.gems)} Purple Gem${r.gems === 1 ? '' : 's'}`);
  if (r.gear) parts.push(r.gear.equipped ? `Tier ${r.gear.tier} gear equipped` : `gear salvaged for ${fmt(r.gear.gold)} gold`);
  return parts.join(' · ');
}
