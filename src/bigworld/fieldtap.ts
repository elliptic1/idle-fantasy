// Tapping things out in the field (Todd, 2026-12-10: "I would like to be able to tap on things: on
// enemies if I want to fight them, and on non-player characters if I want to talk to them").
//
// Everything the player can tap on the walking scene (a monster or group, a rare, a wayside
// traveller, a treasure chest) is recorded each frame as a screen box at its feet. A tap picks the
// box under the finger (inflated to a finger-sized minimum in real screen pixels, whatever the
// canvas scale), and the World acts on it: a monster is charged (the normal battle starts when the
// party reaches it), a traveller talks (and now and then hands over a small gift), a chest is
// walked to. Taps are an optional extra: with no taps at all the party walks, fights and opens
// chests on its own as before.
//
// Pure helpers (hit testing, the engage rule, travellers' lines and gifts, a rare's bounty) live
// here so they can be tested without a canvas; the draw helpers take a context.
import { ihash } from './noise';

export type TapKind = 'foe' | 'rare' | 'npc' | 'chest';

/** A tappable thing on screen: `x`, `y` are its feet (logical 180x320 px), `w`, `h` its sprite. */
export interface TapBox { kind: TapKind; id: string; x: number; y: number; w: number; h: number; /** Depth (smaller = nearer). */ d: number }

/** Smallest hit area in CSS pixels (Android's 48dp / Apple's 44pt guidance). */
export const MIN_TAP_CSS = 48;
/**
 * Monsters answer a much wider tap (Todd, 2026-12-10: "I can't tap on monsters to fight them"): they
 * walk, sit half behind trees and shrink in the wide and hilltop views, so a sprite-sized target is
 * easy to miss. A monster's area reaches FOE_PAD_CSS past its sprite (and its name tag) on every
 * side and is never under FOE_MIN_CSS across: at least 48 CSS px every way from where it stands.
 */
export const FOE_PAD_CSS = 24;
export const FOE_MIN_CSS = 96;

/** The rectangle a box answers taps in: at least `minCss` CSS px each way, a little below the feet too. */
export function hitRect(b: TapBox, cssPerUnit: number, minCss = MIN_TAP_CSS) {
  const u = Math.max(0.25, cssPerUnit);
  if (b.kind === 'foe' || b.kind === 'rare') {
    const pad = FOE_PAD_CSS / u, min = Math.max(minCss, FOE_MIN_CSS) / u;
    const w = Math.max(b.w + 2 * pad, min), h = Math.max(b.h + 2 * pad, min);
    const mid = b.y - b.h / 2;
    return { x: b.x - w / 2, y: mid - h / 2, w, h };
  }
  const min = minCss / u;
  const w = Math.max(b.w, min), h = Math.max(b.h, min);
  const below = Math.max(2, min * 0.2);
  return { x: b.x - w / 2, y: b.y - h + below, w, h };
}

/**
 * The box under a tap at (x, y), or null. Overlapping boxes: the one whose middle is closest to
 * the finger wins, nearer things breaking ties (a traveller in front of a monster group).
 */
export function hitTest(boxes: readonly TapBox[], x: number, y: number, cssPerUnit: number): TapBox | null {
  let best: TapBox | null = null, bestScore = Infinity;
  for (const b of boxes) {
    const r = hitRect(b, cssPerUnit);
    if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) continue;
    const score = Math.hypot(x - b.x, y - (b.y - b.h / 2)) + b.d * 0.01;
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}

/** The parts of a wild encounter a tap changes (world.ts Target). */
export interface Engageable {
  pick?: { choice: 'fight' | 'ignore' | 'avoid'; why: string };
  chase?: unknown; passed?: boolean; left?: boolean;
  /** The player asked for this fight: the party heads for it from any distance. */
  tapped?: boolean;
}

/**
 * A monster the player tapped: the party's call becomes "fight" (even a group it meant to walk
 * past, or one it was keeping away from), so it walks over and the usual battle starts on contact.
 */
export function engageOnTap(e: Engageable) {
  e.pick = { choice: 'fight', why: 'quest' };
  e.chase = undefined;
  e.passed = false;
  e.left = false;
  e.tapped = true;
}

/** Whether the party should head for this encounter from where it is (a tapped one always). */
export function pullsParty(e: Engageable & { rare?: boolean }, tiles: number) {
  return e.tapped ? tiles < 40 : tiles < 16;
}

// ---- Rares ----

/** Seconds a rare stays in view before it hops away, if the party has not reached it (or been told to). */
export const RARE_FLEE_S = 24;
/** A rare that has been on the field this long, untapped and not yet fought, slips away. */
export function rareFlees(age: number, tapped: boolean) { return !tapped && age > RARE_FLEE_S; }

/** The Golden Jelly (monsters/species.ts), the crowned gold slime of Soltir Meadows. */
export const GOLDEN_JELLY = 'golden-jelly';

/**
 * What a rare pays out on top of its treasure: a purse of gold (in chest-gold units, so it keeps
 * pace with the game) and Purple Gems. The Golden Jelly is the jackpot: a big purse and a gem
 * every time. Other rares: a fair purse and a gem one time in four.
 */
export function rareBounty(species: string | undefined, roll: number): { chests: number; gems: number } {
  if (species === GOLDEN_JELLY) return { chests: 8, gems: 1 };
  return { chests: 3, gems: (roll >>> 0) % 4 === 0 ? 1 : 0 };
}

// ---- Wayside travellers ----

export type NpcKind = 'traveller' | 'farmer' | 'pilgrim' | 'merchant' | 'bard' | 'scout';
export interface NpcSpec { kind: NpcKind; title: string; job: number; hat: string }
/** Who walks the roads (art.ts avatar job index for the body, and a hat colour). */
export const NPC_KINDS: readonly NpcSpec[] = [
  { kind: 'traveller', title: 'Traveller', job: 0, hat: '#8a5a32' },
  { kind: 'farmer', title: 'Farmer', job: 0, hat: '#d8b860' },
  { kind: 'pilgrim', title: 'Pilgrim', job: 2, hat: '#e8e0f4' },
  { kind: 'merchant', title: 'Peddler', job: 3, hat: '#3c8a4c' },
  { kind: 'bard', title: 'Bard', job: 3, hat: '#b8483c' },
  { kind: 'scout', title: 'Ranger', job: 1, hat: '#4a6a3a' },
];
const FIRST = ['Ada', 'Bram', 'Cora', 'Dell', 'Edda', 'Finn', 'Greta', 'Hal', 'Ivo', 'Juna', 'Kit', 'Lark', 'Mabel', 'Ned', 'Orla', 'Pip', 'Rook', 'Sela', 'Tam', 'Wren'];

/** A traveller met on the road: kind and name from a seed. */
export function npcOf(seed: number, n: number) {
  const h = ihash(seed ^ 0x3a7, n, 17);
  const spec = NPC_KINDS[h % NPC_KINDS.length];
  return { spec, name: `${FIRST[(h >>> 8) % FIRST.length]} the ${spec.title}` };
}

export interface RoadContext {
  /** The region the party is in. */
  area: string;
  /** Where the party is walking to, if anywhere. */
  dest?: string;
  /** The nearest town and its compass direction, if one is near. */
  town?: { name: string; dir: string };
  /** A rare in the region (its name), for a hint. */
  rare?: string;
  /** The party's danger level. */
  level: number;
}

const GREET: Record<NpcKind, string[]> = {
  traveller: ['Fine day for the road, heroes.', 'Long way from home, the four of you?'],
  farmer: ['Mind the turnips!', 'Out here since dawn. The crows are winning.'],
  pilgrim: ['Peace on your road, travellers.', 'The stars led me here. They are bad at directions.'],
  merchant: ['Wares? Sold out, sorry. Tips are free.', 'Heading for market. My cart is somewhere behind me.'],
  bard: ['Ho! Heroes! I shall write a song about you. Something with lutes.', 'Stand still, I am composing your ballad.'],
  scout: ['Quiet steps out here. The wild is listening.', 'I keep watch on these roads. You four look capable.'],
};
const HINTS = [
  'Tip: tap a monster and your party will charge it, even one they meant to walk past.',
  'Tip: tap a treasure chest and the party will go fetch it.',
  'Tip: tap folk like me to chat. Some of us hand out a little something.',
  'Tip: drag sideways on the field to steer, or tap the far hills to head that way.',
  'Tip: hurt? The party rests by itself. Or let them wander near a town.',
];
const PLACE = [
  '{town} is just {dir} of here. Warm beds, and the bread is nearly fresh.',
  'If you want a roof tonight, {town} lies {dir}.',
];
const DEST = [
  'Bound for {dest}? Keep on and you will get there. Roads are like that.',
  '{dest}! I hear it is worth the walk.',
];
const RARE = [
  'Seen a {rare} round here? A golden blob in a crown! Tap it quick, before it hops off. They drop gold, heaps of it.',
  'Watch for sparkles in {area}. That is a {rare}: rare, rich, and shy. Charge it the moment you see it.',
];
const AREA = [
  '{area} is calm, mostly. Mostly.',
  'The monsters in {area} are getting bolder. Or I am getting older.',
];

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

/** What a wayside traveller says (a greeting and one useful line), varied by seed, traveller and visit. */
export function npcLine(seed: number, n: number, kind: NpcKind, ctx: RoadContext, visit = 0): string {
  const h = ihash(seed ^ 0x5eed, n, visit);
  const greet = GREET[kind][h % GREET[kind].length];
  const v: Record<string, string> = { area: ctx.area, dest: ctx.dest ?? '', town: ctx.town?.name ?? '', dir: ctx.town?.dir ?? '', rare: ctx.rare ?? '' };
  const opts: string[] = [];
  if (ctx.rare) opts.push(RARE[(h >>> 5) % RARE.length], RARE[(h >>> 7) % RARE.length]);
  if (ctx.town) opts.push(PLACE[(h >>> 9) % PLACE.length]);
  if (ctx.dest) opts.push(DEST[(h >>> 11) % DEST.length]);
  opts.push(HINTS[(h >>> 13) % HINTS.length], HINTS[(h >>> 15) % HINTS.length], AREA[(h >>> 17) % AREA.length]);
  return `${greet} ${fill(opts[(h >>> 19) % opts.length], v)}`;
}

/** At least this long (ms) between two gifts from travellers. */
export const NPC_GIFT_COOLDOWN = 5 * 60_000;

/** Whether this chat comes with a small gift: off cooldown, and then about one traveller in two. */
export function npcGift(now: number, last: number | undefined, seed: number, n: number) {
  if (last !== undefined && now - last < NPC_GIFT_COOLDOWN) return false;
  return ihash(seed ^ 0x61f7, n, 3) % 2 === 0;
}

/** A gift line (gold already granted). */
export function giftLine(kind: NpcKind, gold: string) {
  const say: Record<NpcKind, string> = {
    traveller: `Here, I found these on the road: ${gold} gold. Go on, take it.`,
    farmer: `Sold my cabbages well. Take ${gold} gold for the road.`,
    pilgrim: `A blessing, and ${gold} gold. The stars insist.`,
    merchant: `A good day's trade! ${gold} gold for my favourite customers.`,
    bard: `Patrons paid in coin today. ${gold} gold for my heroes!`,
    scout: `Bounty from the last wolf pack: ${gold} gold. You'll use it better.`,
  };
  return say[kind];
}

// ---- Look and feel ----

/** The soft pulse of a tappable ring (0..1), staggered per thing so they don't blink in step. */
export function pulse(clock: number, phase = 0) { return 0.5 + 0.5 * Math.sin(clock * 3.2 + phase); }

/** A tapped thing hops: its scale at `t` seconds after the tap (1 = rest). */
export function bounce(t: number) { return t < 0 || t > 0.35 ? 1 : 1 + 0.18 * Math.sin(t / 0.35 * Math.PI); }

/** Ring colour by kind: monsters warm red, rares gold, travellers sky blue, chests pale gold. */
export const RING: Record<TapKind, string> = { foe: '#ff8a6a', rare: '#ffd84a', npc: '#9ad8ff', chest: '#fff0a0' };

/** A subtle pulsing ellipse round a tappable thing's feet (sprite space, origin at the feet). */
export function drawRing(ctx: CanvasRenderingContext2D, kind: TapKind, rx: number, clock: number, phase = 0) {
  const a = pulse(clock, phase), ry = Math.max(2, rx * 0.36);
  ctx.save();
  ctx.strokeStyle = RING[kind];
  ctx.lineWidth = 1;
  ctx.globalAlpha *= 0.4 + 0.4 * a;
  ctx.beginPath(); ctx.ellipse(0, 0, rx + a * 1.5, ry + a * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
  if (kind === 'rare') {
    ctx.globalAlpha *= 0.6;
    ctx.beginPath(); ctx.ellipse(0, 0, rx + 3 + a * 2, ry + 1.2 + a, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

/** A small name tag (screen space) above a tappable thing: dark chip, coloured text. */
export function drawTag(ctx: CanvasRenderingContext2D, font: string, text: string, x: number, y: number, color: string, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `bold 6px ${font}`;
  ctx.textAlign = 'center';
  const w = Math.ceil(ctx.measureText(text).width) + 6;
  const x0 = Math.round(Math.min(178 - w, Math.max(2, x - w / 2)));
  ctx.fillStyle = 'rgba(20,16,32,0.72)'; ctx.fillRect(x0, Math.round(y - 8), w, 8);
  ctx.fillStyle = color; ctx.fillText(text, x0 + w / 2, Math.round(y - 2));
  ctx.restore();
}

/** Expanding ripples where the finger landed (screen space); returns the ripples still alive. */
export function drawRipples(ctx: CanvasRenderingContext2D, ripples: { x: number; y: number; t: number; color: string }[], dt: number) {
  const live = ripples.filter(r => (r.t += dt) < 0.45);
  ctx.save();
  ctx.lineWidth = 1;
  for (const r of live) {
    const u = r.t / 0.45;
    ctx.globalAlpha = (1 - u) * 0.9;
    ctx.strokeStyle = r.color;
    ctx.beginPath(); ctx.arc(r.x, r.y, 3 + u * 11, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  return live;
}
