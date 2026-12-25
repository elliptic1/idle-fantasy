// New monster body plans (monster variety pass, Todd 2026-12-12: "more shapes and sizes, more unique
// monsters, better animations"). The sixteen classic archetypes (art.ts MONSTERS) stay the families
// the game's rules key on (quests, weaknesses, turn speed); a species may also name a `body` here, and
// then it is drawn with this silhouette instead of its family's: a Sandmaw is a Serpent to the quest
// board but a worm bursting out of the dunes on screen.
//
// Each body is drawn in sprite units like art.ts's: feet on y = 0, facing left (the party), about
// 32 x 28 units at size 1 unless the body says otherwise. Unlike the classic bodies (one cycle used
// for everything), these get distinct poses: `act` 0 idle (breathing, blinking, swaying: what they do
// standing on the map and waiting in battle), 1 walking (legs, wings, coils), 2 the attack wind-up
// and 3 the strike (party.ts foeAct). `f` is the frame, 0..4 (fractional on hi-res tweened frames).
// Pure rasterising into a Pix: art.ts makes, caches and blits the canvas.
//
// The drawings live in monsters/bodies/, one file per category; this file joins them. How to add one:
// docs/monsters.md.
import type { Body } from './bodies/kit';
import { BEASTS } from './bodies/beasts';
import { BIRDS } from './bodies/birds';
import { BUGS } from './bodies/bugs';
import { REPTILES } from './bodies/reptiles';
import { SEA } from './bodies/sea';
import { UNDEAD } from './bodies/undead';
import { GIANTS } from './bodies/giants';
import { MAGIC } from './bodies/magic';
export type { Body, BodyDraw, BodyMats } from './bodies/kit';

/** Every body plan by category (categories.ts names them). */
export const BODY_GROUPS = {
  beasts: BEASTS,
  birds: BIRDS,
  bugs: BUGS,
  reptiles: REPTILES,
  sea: SEA,
  undead: UNDEAD,
  giants: GIANTS,
  magic: MAGIC,
} satisfies Record<string, Record<string, Body>>;
export type Category = keyof typeof BODY_GROUPS;

export const BODIES: Record<string, Body> = Object.assign({}, ...Object.values(BODY_GROUPS));

export const BODY_IDS = Object.keys(BODIES);
export const bodyOf = (id: string | undefined) => (id ? BODIES[id] : undefined);
