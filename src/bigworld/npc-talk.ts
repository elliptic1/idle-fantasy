// The party goes out of its way to talk to wayside folk (Todd, 2026-12-11: "the party should go out
// of its way to talk to the NPCs, just like they go out of their way to visit the landmarks and to
// get treasure chests ... it could zoom into the person that you're talking to, and then they could
// say whatever, and then zoom back out and keep walking. And make sure you only do that once for
// each person").
//
// - Detour: an NPC not yet talked to within NPC_DETOUR tiles and roughly ahead (NPC_CONE) (the same pull range as an untapped
//   chest or foe, fieldtap.pullsParty) becomes the autopilot's goal. Priority: below chests and
//   foes worth fighting (they come first), above camps, long routes, destinations and wandering.
// - Talk scene: in TALK_REACH of them the party stops, the camera eases in (like a fight on the
//   map, a little closer), their line shows in the speech bubble for TALK_HOLD s (a tap skips),
//   then the camera eases out and the walk goes on.
// - Once per person: talked-to ids live in the save (module 'npcTalk'); an old save without it
//   starts with nobody talked to. Talked-to folk are never a detour target again.
// Pure logic; world.ts wires it in.
import { moduleState, type Game } from '../economy';
import { angle, RADIUS, type V3 } from './sphere';

/** An NPC this close (tiles) and not yet talked to pulls the party over (= an untapped chest's pull). */
export const NPC_DETOUR = 16;
/**
 * [talk-zoom] Someone this close (tiles) is greeted before an untapped chest or a fight on the way: the
 * party was walking past folk who stopped and turned to watch it go by (Todd 2026-12-13).
 */
export const NPC_NEAR = 6;
/** [talk-zoom] Someone this close (tiles) is walked back to even if just passed (they stand watching the party). */
export const NPC_BESIDE = 4;
/** [talk-zoom] A monster this close (tiles) calls off a talk (it used to be any within 24, nearly always). */
export const FOE_CLOSE = 8;
/** [talk-zoom] Seconds of walking to one person (all tries added up) before it is left be this session. */
export const NPC_GIVE_UP = 25;
/** Within this (tiles) of them the talk starts. */
export const TALK_REACH = 1.7;
/** Camera ease in, hold (reading time) and ease out, seconds. */
export const TALK_IN = 0.6, TALK_HOLD = 3.6, TALK_OUT = 0.6;
export const TALK_SECS = TALK_IN + TALK_HOLD + TALK_OUT;
/** How much closer the camera comes at the peak (a fight on the map is 1.35). */
export const TALK_ZOOM = 1.5;
const MET_CAP = 4000;

interface TalkState { met: string[] }
const state = (g: Game) => moduleState<TalkState>(g, 'npcTalk', 1, { met: [] });

/** Has the party already talked to this person (ever, in this save)? */
export function talkedTo(g: Game, id: string) { return state(g).met.includes(id); }
/** Remember a talk (persisted with the save). */
export function markTalked(g: Game, id: string) {
  const s = state(g);
  if (s.met.includes(id)) return;
  s.met.push(id);
  if (s.met.length > MET_CAP) s.met.splice(0, s.met.length - MET_CAP);
}

/**
 * Folk this far off the heading (radians, ~109°, as wandering picks places) are not turned back for:
 * the party never about-faces for someone it has already walked past.
 */
export const NPC_CONE = 1.9;

/** The nearest person within NPC_DETOUR tiles the party has not talked to yet (and `skip` allows), or null. */
export function npcDetour<T extends { id: string; p: V3 }>(g: Game, folk: Iterable<T>, party: V3, skip?: (f: T) => boolean): T | null {
  let best: T | null = null, bd = NPC_DETOUR;
  for (const f of folk) {
    const d = angle(f.p, party) * RADIUS;
    if (d < bd && !talkedTo(g, f.id) && !skip?.(f)) { best = f; bd = d; }
  }
  return best;
}

/** The talk scene: camera in, hold while they speak, camera out. */
export class TalkScene {
  t = 0;
  constructor(readonly id: string) {}
  step(dt: number) { this.t = Math.min(TALK_SECS, this.t + Math.max(0, dt)); }
  /** A tap (or a fight): jump to the ease-out. */
  skip() { this.t = Math.max(this.t, TALK_SECS - TALK_OUT); }
  get done() { return this.t >= TALK_SECS; }
  /** Seconds still to run. */
  get left() { return TALK_SECS - this.t; }
  /** 0..1 camera weight (smoothstep in, hold, smoothstep out). */
  get k() {
    const a = Math.max(0, Math.min(1, this.t / TALK_IN, (TALK_SECS - this.t) / TALK_OUT));
    return a * a * (3 - 2 * a);
  }
  get zoom() { return 1 + (TALK_ZOOM - 1) * this.k; }
}
