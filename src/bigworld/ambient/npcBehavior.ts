// Folk who live a little (Todd 2026-12-13: villagers and wanderers "are currently always standing
// still"). The wayside folk of roadfolk.ts amble about their homes; on top of that they now:
//   - work: hoe a field (farmers), sweep, carry a crate or a basket to a spot near home, pray, play a tune;
//   - chat in pairs: two folk near each other walk up, face each other and bob, with speech bubbles
//     taking turns (the town's gossips meet often);
//   - notice the party: when it passes close they stop and turn to face it (now and then from
//     farther off too), with a "!" the first time; tapping one stops it and it faces the party.
// Everything stays within the folk's leash round home and on walkable ground; nothing here touches
// the save, quests or tap boxes (those follow `p` each frame), and folk far from the party are frozen
// (roadfolk.ts RoadFolk.update skips them). Pure, seeded and allocation-light (no DOM).
import { ihash } from '../noise';
import { angle, RADIUS, type V3 } from '../sphere';

/** Folk farther than this from the party (tiles) are frozen: no thinking, no walking. */
export const ACTIVE = 26;
/** The party this close (tiles): folk stop and face it. */
export const GREET_R = 3.2;
/** Farther than GREET_R but this close: some folk (a seeded few) turn to look. */
export const NOTICE_R = 7;
/** Folk this close to each other (tiles) may start a chat. */
export const CHAT_R = 4.5;
/** How far apart two chatting folk stand (tiles). */
export const CHAT_GAP = 1.1;

export type Act = 'hoe' | 'sweep' | 'pray' | 'play' | 'chat' | 'greet';
export type Carry = 'crate' | 'basket' | 'sack';
/** wanderer: the wayside folk; farmer: works a farm's field; gossip: a town's pair who love a chat. */
export type Role = 'wanderer' | 'farmer' | 'gossip';
export const CHAT_EMOTES = ['…', '!', '?', '♪', '♥'] as const;

/** The behaviour state on a folk (all optional, so folk made elsewhere work unchanged). */
export interface Life {
  id: string; n: number; home: V3; p: V3; to: V3 | null; pause: number; face: -1 | 1;
  emote: { e: string; t: number } | null; step: number;
  /** Leash round home (tiles); default the wanderers' WANDER. */
  leash?: number;
  role?: Role;
  /** What they are doing (null: ambling or standing). */
  act?: Act | null;
  /** Seconds left of the act. */
  actT?: number;
  /** What they carry (shown while walking to the drop spot). */
  carry?: Carry | null;
  /** A point to face (the party, a chat partner); null: face along `face`. */
  look?: V3 | null;
  /** Chat partner id. */
  with?: string | null;
  /** Seconds before the next chat or "!" for the party. */
  cool?: number;
  /** The party was within NOTICE_R last update (edge trigger for noticing it). */
  near?: boolean;
}

export const unit = (k: number) => (k >>> 0) / 4294967296;
export const tilesApart = (a: V3, b: V3) => angle(a, b) * RADIUS;

/** The work a folk does when it picks "work": by role, then by its kind of traveller. */
export function workOf(role: Role | undefined, kind: string | undefined, h: number): { act?: Act; carry?: Carry } {
  if (role === 'farmer') return h % 5 === 0 ? { carry: 'basket' } : { act: 'hoe' };
  if (role === 'gossip') return h % 2 ? { act: 'sweep' } : { carry: 'basket' };
  switch (kind) {
    case 'farmer': return h % 3 ? { act: 'hoe' } : { carry: 'sack' };
    case 'merchant': return { carry: 'crate' };
    case 'traveller': return h % 2 ? { carry: 'sack' } : { act: 'sweep' };
    case 'pilgrim': return { act: 'pray' };
    case 'bard': return { act: 'play' };
    default: return h % 2 ? { carry: 'basket' } : { act: 'sweep' };
  }
}

/** How long an act lasts (s). */
export function actTime(act: Act, h: number) {
  switch (act) {
    case 'hoe': return 5 + unit(h) * 5;
    case 'sweep': return 4 + unit(h) * 3;
    case 'pray': return 3 + unit(h) * 3;
    case 'play': return 4 + unit(h) * 3;
    case 'chat': return 6 + unit(h) * 5;
    case 'greet': return 1.2;
  }
}

/** Start an act (stops any walk). */
export function startAct(f: Life, act: Act, t: number) {
  f.act = act; f.actT = t; f.to = null;
  if (act !== 'chat' && act !== 'greet') f.look = null;
}

/** End the act; a chat or a greeting leaves a cooldown. */
export function endAct(f: Life, cool = 0) {
  if (f.act === 'chat' || f.act === 'greet') f.cool = Math.max(f.cool ?? 0, cool);
  f.act = null; f.actT = 0; f.look = null; f.with = null;
}

/**
 * The act's clock for `dt` seconds (call while `act` is set and the folk is not walking). Chats take
 * turns: the speaker puts up a bubble every couple of seconds. Returns true while the act goes on.
 */
export function tickAct(seed: number, f: Life, dt: number, first: boolean) {
  const t0 = f.actT ?? 0, t = t0 - dt;
  f.actT = t;
  if (t <= 0) { endAct(f, f.act === 'chat' ? 18 + unit(ihash(seed, f.n, f.step)) * 20 : f.act === 'greet' ? 14 : 0); f.pause = 0.6 + unit(ihash(seed ^ 0x77, f.n, f.step)) * 1.4; return false; }
  if (f.act === 'chat') {
    // A bubble on the turn: every 2.2 s, the first of the pair on even turns, the other on odd ones.
    const beat = Math.floor(t / 2.2), was = Math.floor(t0 / 2.2);
    if (beat !== was && (beat & 1) === (first ? 0 : 1)) f.emote = { e: CHAT_EMOTES[ihash(seed ^ 0xc4a7, f.n, beat) % CHAT_EMOTES.length], t: 1.6 };
  } else if (f.act === 'play' && Math.floor(t / 1.5) !== Math.floor(t0 / 1.5)) f.emote = { e: '♪', t: 1.2 };
  return true;
}

/**
 * The party is at `party` (`dPar` tiles away): stop and face it when it comes close, and now and then
 * turn to look from a little farther off. A chat goes on unless the party comes close; a farmer's
 * hoeing goes on (they just look up).
 * Returns true while the folk attends to the party.
 */
export function noticeParty(seed: number, f: Life, party: V3, dPar: number) {
  const wasNear = f.near === true;
  f.near = dPar < NOTICE_R;
  const close = dPar < GREET_R;
  if (f.act === 'chat') { if (!close) return false; endAct(f, 8); }   // the party walks right up: the chat breaks off
  // Farther off: a seeded third of the passes get a look.
  const glance = !close && f.near && !wasNear && ihash(seed ^ 0x9e1, f.n, f.step) % 3 === 0;
  if (!close && !glance && f.act !== 'greet') return false;
  if (!close && !glance) return f.act === 'greet';   // a look already started runs out on its own
  if (f.act !== 'greet') {
    if (f.act === 'hoe') { f.look = party; return true; }   // looks up from the work
    startAct(f, 'greet', actTime('greet', 0));
    if ((f.cool ?? 0) <= 0 && close) { f.emote = { e: '!', t: 1.4 }; f.cool = 14; }
  }
  if (close) f.actT = Math.max(f.actT ?? 0, 1.2);   // held while the party stays close
  f.look = party;
  return true;
}

/**
 * Pair up idle folk for a chat: each idle, active folk with no cooldown and a free neighbour within
 * CHAT_R gets a seeded chance. The first walks up to CHAT_GAP of the other if its leash allows
 * (`meet` gives the spot), else they talk from where they stand when close enough.
 * `roll`: a seeded 0..1 for this pair this scan.
 */
export function pairUp(seed: number, list: readonly Life[], scan: number, meet: (a: Life, b: Life) => V3 | null) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!idleFor(a)) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (!idleFor(b)) continue;
      const d = tilesApart(a.p, b.p);
      if (d > CHAT_R) continue;
      const gossip = a.role === 'gossip' && b.role === 'gossip';
      const roll = unit(ihash(seed ^ 0x2c1, (a.n ^ b.n) >>> 0, scan));
      if (roll > (gossip ? 0.5 : 0.12)) continue;
      const to = d > CHAT_GAP + 0.4 ? meet(a, b) : null;
      if (d > CHAT_GAP + 0.4 && !to) continue;
      const t = actTime('chat', ihash(seed, a.n, scan));
      startAct(a, 'chat', t); startAct(b, 'chat', t);
      a.with = b.id; b.with = a.id; a.look = b.p; b.look = a.p;
      a.to = to; a.carry = null; b.carry = null;
      break;
    }
  }
}

/** Free for a chat: standing (or ambling), not busy, not on cooldown, not attending to the party. */
export function idleFor(f: Life) {
  return !f.act && !f.carry && (f.cool ?? 0) <= 0 && !f.near;
}
