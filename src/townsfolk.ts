// GB-135: how every townsperson looks and walks, from all four sides.
//
// Town NPCs (interior.ts NpcRole: rulers, guards, keepers, villagers ...) and the wayside folk
// round towns (fieldtap.ts NPC_KINDS) are drawn with the hero body renderer (art.ts walker, which
// draws hero-hd.ts in its back / front / side views) in a job's finished outfit, plus a small
// overlay that marks the role: a hat, a crown, an apron, a stole. The overlays are view-aware too
// (an apron shows from the front and side, only its ties from behind).
//
// TOWN_LOOKS lists every look by id ('role:guard', 'folk:farmer'); tests walk it so a new NPC role
// or wayside kind cannot ship without all four directions.
import { box } from './art';
import { walker, walkerSprites } from './art';
import { NPC_KINDS, type NpcKind } from './bigworld/fieldtap';
import type { NpcRole } from './bigworld/interior';
import type { Context } from './pix';
import { toCardinal, type Facing } from './walk-facing';

export interface TownLook {
  /** Hero job whose finished outfit is the body (jobs/data.ts index). */
  job: number;
  /** Cap colour (a flat cap over the hair); crown / sage hat / priest's veil are their own marks. */
  hat?: string;
  mark?: 'crown' | 'sage' | 'veil' | 'apron' | 'keeper' | 'villager' | 'quest' | 'straw' | 'healer';
}

/** Town NPC roles: Record, so a new NpcRole fails to compile until it has a look. */
export const NPC_LOOK: Record<NpcRole, TownLook> = {
  ruler: { job: 2, mark: 'crown' },
  guard: { job: 1 },
  smith: { job: 0, hat: '#4a3a2a', mark: 'apron' },
  merchant: { job: 3, hat: '#3c8a4c' },
  sage: { job: 2, mark: 'sage' },
  villager: { job: 0, mark: 'villager' },
  innkeeper: { job: 0, mark: 'apron' },
  shopkeeper: { job: 3, hat: '#3c8a4c', mark: 'keeper' },
  priest: { job: 2, mark: 'veil' },
  board: { job: 0 },
  quest: { job: 1, mark: 'quest' },
  local: { job: 0, mark: 'straw' },
  healer: { job: 2, mark: 'healer' },
};

/** Wayside folk kinds (fieldtap.ts NPC_KINDS: body job and hat colour). */
export const FOLK_LOOK: Record<NpcKind, TownLook> = Object.fromEntries(NPC_KINDS.map(k => [k.kind, { job: k.job, hat: k.hat }])) as Record<NpcKind, TownLook>;

/** Town-life townsfolk (town-life.ts): kids, strollers and the crier; hat colour comes per person. */
export const LIFE_LOOK = {
  kid: { job: 0 },
  stroller: { job: 0 },
  crier: { job: 3 },
} satisfies Record<'kid' | 'stroller' | 'crier', TownLook>;

/** Every look that walks in or round a town, by id. */
export const TOWN_LOOKS: Record<string, TownLook> = {
  ...Object.fromEntries(Object.entries(NPC_LOOK).map(([r, l]) => [`role:${r}`, l])),
  ...Object.fromEntries(Object.entries(FOLK_LOOK).map(([r, l]) => [`folk:${r}`, l])),
  ...Object.fromEntries(Object.entries(LIFE_LOOK).map(([r, l]) => [`life:${r}`, l])),
};

const VILLAGER_HATS = ['#b8483c', '#3c6cb8', '#c8a03c', '#6a4aa8'];

/**
 * Draw a townsperson at the origin (feet), facing `face`. phase: walk phase while walking, null
 * standing (idle breathing at clock). tint: a seed for small per-person variety (villager caps).
 */
export function drawTownsperson(ctx: Context, look: TownLook, face0: Facing, phase: number | null, clock: number, tint = 0) {
  // townsfolk keep the four cardinal views (their hats and aprons are drawn per side): a corner shows its profile
  const face = toCardinal(face0);
  const side = face === 'left' || face === 'right', back = face === 'up';
  walker(ctx, look.job, face, phase, { clock: clock + tint * 0.37 });
  ctx.save();
  if (face === 'left') ctx.scale(-1, 1);
  // head marks sit on the crown of the head (hair top about -23 units), shifted forward a little in profile
  const hx = side ? 0.5 : 0;
  const cap = (c: string) => { box(ctx, c, hx - 6, -23, 12, 4); box(ctx, c, hx - 4, -25, 8, 2); if (side) box(ctx, c, hx + 4, -20, 3, 1); };
  if (look.hat) cap(look.hat);
  switch (look.mark) {
    case 'crown':
      box(ctx, '#2a2438', hx - 5, -25, 10, 5); box(ctx, '#ffe066', hx - 4, -24, 8, 3); box(ctx, '#ffe066', hx - 4, -26, 2, 2); box(ctx, '#ffe066', hx + 2, -26, 2, 2);
      if (!side) box(ctx, '#e03848', hx - 1, -23, 2, 1);
      break;
    case 'sage':
      box(ctx, '#6a4aa8', hx - 6, -23, 12, 4); box(ctx, '#c8b8ff', hx - 1 - (side ? 2 : 0), -27, 2, 4);
      break;
    case 'veil':
      box(ctx, '#f4f0ff', hx - 6, -24, 12, 5);
      if (back) box(ctx, '#f4f0ff', -5, -20, 10, 6);                  // the veil falls down the back
      else if (side) box(ctx, '#f4f0ff', hx - 6, -20, 4, 6);
      if (face === 'down') box(ctx, '#ffe066', -1, -12, 2, 5);       // the stole's cross on the chest
      else if (side) box(ctx, '#ffe066', 2, -12, 1, 5);
      break;
    case 'apron':
    case 'keeper': {
      const c = look.mark === 'apron' ? '#f4f0e8' : '#e8dcc0';
      if (face === 'down') { box(ctx, c, -4, -12, 8, 8); box(ctx, '#2a2438', -4, -12, 8, 1); }
      else if (side) box(ctx, c, 1, -12, 3, 8);
      else { box(ctx, c, -4, -10, 8, 1); box(ctx, c, -1, -10, 2, 3); }   // ties at the back
      break;
    }
    case 'quest':
      box(ctx, '#2a4a8a', hx - 6, -23, 12, 4); box(ctx, '#c8a050', hx - 6, -20, 12, 1);
      break;
    case 'straw':
      box(ctx, '#d8b860', hx - 7, -22, 14, 2); box(ctx, '#d8b860', hx - 4, -25, 8, 3);
      break;
    case 'healer':
      box(ctx, '#f4f0e8', hx - 6, -24, 12, 5);
      if (!back) { box(ctx, '#c83c3c', hx - 1 + (side ? 2 : 0), -23, 2, 4); box(ctx, '#c83c3c', hx - 2 + (side ? 2 : 0), -22, 4, 2); }
      break;
    case 'villager': {
      cap(VILLAGER_HATS[((tint % 4) + 4) % 4]);
      break;
    }
  }
  ctx.restore();
}

/** The body frames a look uses for a facing (tests and proof sheets): 8 walk frames, the idle breaths. */
export function townsfolkFrames(id: string, face: Facing, res = 2) {
  const look = TOWN_LOOKS[id];
  if (!look) throw new Error(`no town look ${id}`);
  const s = walkerSprites(look.job, face, res);
  return { flip: s.flip, walk: s.walk, idle: s.idle[0], idles: s.idle };
}
