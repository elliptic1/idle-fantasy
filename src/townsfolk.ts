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
import type { Who } from './bigworld/castle-gen';
import type { Context } from './pix';
import { toCardinal, type Facing } from './walk-facing';

export interface TownLook {
  /** Hero job whose finished outfit is the body (jobs/data.ts index). */
  job: number;
  /** Cap colour (a flat cap over the hair); crown / sage hat / priest's veil are their own marks. */
  hat?: string;
  mark?: 'crown' | 'sage' | 'veil' | 'apron' | 'keeper' | 'villager' | 'quest' | 'straw' | 'healer'
    // The bigger towns' people (town-life, 2026-12-25): headgear that says the trade at a glance; `tone` is its colour.
    | 'hood' | 'pointy' | 'tall' | 'helmet' | 'feather' | 'toque' | 'bandana'
    // Castle households (WHO_LOOK): `hat` is the mark's own colour (the cowl, the plume, the kerchief).
    | 'jester' | 'cook' | 'wizard' | 'cowl' | 'helm' | 'circlet' | 'kerchief' | 'plume' | 'rags' | 'keys';
  /** The mark's own colour in a town (a hood, a pointed or tall hat, a bandana). */
  tone?: string;
  /** A child (an urchin, a page, a prince): drawn smaller. */
  small?: boolean;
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
  // More town people (town-gen.ts places them; looks by town-life). Bodies keep to jobs 0, 2 and 3: the walk
  // test's sprite cache holds every facing of three jobs and no more.
  barkeep: { job: 0, hat: '#7a4a2a', mark: 'apron' }, bard: { job: 3, hat: '#b8483c', mark: 'feather' }, weaponsmith: { job: 0, mark: 'bandana', tone: '#4a3a2a' },
  wizard: { job: 2, mark: 'pointy', tone: '#4a3a9a' }, alchemist: { job: 2, mark: 'bandana', tone: '#4a8a4c' }, baker: { job: 0, mark: 'toque' },
  guildmaster: { job: 3, hat: '#c8a03c', mark: 'feather' }, banker: { job: 3, mark: 'tall', tone: '#2a2438' }, stablehand: { job: 0, mark: 'straw' },
  'fortune-teller': { job: 2, mark: 'hood', tone: '#8a4aa8' }, jeweler: { job: 3, hat: '#3c6cb8', mark: 'keeper' }, tailor: { job: 3, hat: '#e86a8a', mark: 'keeper' },
  actor: { job: 3, hat: '#e8a040', mark: 'feather' }, gravedigger: { job: 0, mark: 'hood', tone: '#3a3a40' }, beggar: { job: 0, mark: 'hood', tone: '#7a6a58' },
  urchin: { job: 0, hat: '#8a6a4a', small: true }, watchman: { job: 0, mark: 'helmet' }, fisher: { job: 0, mark: 'straw' }, sailor: { job: 0, mark: 'bandana', tone: '#2c4cb0' },
  farmer: { job: 0, mark: 'straw' }, child: { job: 0, mark: 'villager', small: true }, elder: { job: 2, hat: '#a8a4b4' }, pilgrim: { job: 2, mark: 'hood', tone: '#8a7858' },
  mystery: { job: 2, mark: 'hood', tone: '#1c1a26' }, vendor: { job: 3, hat: '#3c8a4c', mark: 'keeper' }, noble: { job: 3, mark: 'tall', tone: '#6a1a2a' },
  curator: { job: 2, hat: '#8a6040' }, postmaster: { job: 3, hat: '#3c6cb8', mark: 'feather' }, herbalist: { job: 2, hat: '#4a8a4c', mark: 'apron' },
  fishmonger: { job: 0, hat: '#3c8a9a', mark: 'apron' }, shipwright: { job: 0, mark: 'bandana', tone: '#8a6040' }, miller: { job: 0, mark: 'toque' },
  teacher: { job: 2, hat: '#5a3c26' }, attendant: { job: 0, hat: '#9fe0ff', mark: 'apron' }, mapmaker: { job: 3, hat: '#c8a03c', mark: 'keeper' },
  mayor: { job: 3, mark: 'tall', tone: '#2a2438' }, butcher: { job: 0, hat: '#b8483c', mark: 'apron' }, carpenter: { job: 0, hat: '#c8a03c', mark: 'apron' },
  pawnbroker: { job: 3, hat: '#5a4a8a', mark: 'keeper' }, prisoner: { job: 0, mark: 'bandana', tone: '#7a6a58' }, patron: { job: 0, mark: 'villager' },
};

/**
 * Castle households (castle-plan.ts gives everyone a `who`): Record, so a new Who fails to compile until it
 * has a look. Several looks for one who (guests, knights, maids): the person's own number picks one.
 */
export const WHO_LOOK: Record<Who, TownLook | TownLook[]> = {
  ruler: { job: 2, mark: 'crown' },
  'throne-guard': { job: 7, hat: '#ffd24a', mark: 'helm' },
  'gate-guard': { job: 1, hat: '#d8343c', mark: 'helm' },
  knight: [{ job: 1, hat: '#3c6cb8', mark: 'helm' }, { job: 7, hat: '#f4f0e8', mark: 'helm' }, { job: 9, hat: '#3c8a4c', mark: 'helm' }],
  guard: { job: 1 },
  captain: { job: 9, hat: '#f4f0e8', mark: 'helm' },
  general: { job: 13, hat: '#8a2a2a', mark: 'plume' },
  lookout: { job: 8, hat: '#4f6a3c', mark: 'cowl' },
  squire: { job: 0, hat: '#7a5a3a' },
  page: { job: 11, hat: '#3c6cb8', mark: 'plume', small: true },
  herald: { job: 6, hat: '#c8a03c', mark: 'plume' },
  steward: { job: 15, hat: '#3a3448', mark: 'keys' },
  treasurer: { job: 3, hat: '#c8a03c', mark: 'keys' },
  jester: { job: 18, mark: 'jester' },
  minstrel: { job: 11, hat: '#6a4aa8', mark: 'plume' },
  guest: [{ job: 6, hat: '#6a4aa8', mark: 'plume' }, { job: 16, hat: '#ffe066', mark: 'circlet' }, { job: 4, hat: '#e03848', mark: 'circlet' }, { job: 15, hat: '#3c8a4c', mark: 'plume' }, { job: 18, hat: '#59c2e8', mark: 'circlet' }],
  dancer: [{ job: 18, hat: '#ffe066', mark: 'circlet' }, { job: 11, hat: '#f06a8a', mark: 'circlet' }],
  lady: { job: 4, hat: '#b07ef0', mark: 'circlet' },
  spy: { job: 12, hat: '#2a2438', mark: 'cowl' },
  prince: { job: 6, hat: '#e03848', mark: 'circlet', small: true },
  princess: { job: 4, hat: '#59c2e8', mark: 'circlet', small: true },
  nurse: { job: 4, hat: '#f4f0e8', mark: 'kerchief' },
  maid: [{ job: 0, hat: '#f4f0e8', mark: 'kerchief' }, { job: 5, hat: '#e8dcc0', mark: 'kerchief' }],
  laundress: { job: 5, hat: '#8ab4e0', mark: 'kerchief' },
  'bath-keeper': { job: 5, hat: '#f4f0e8', mark: 'kerchief' },
  cook: { job: 0, mark: 'cook' },
  scullion: { job: 0, mark: 'apron', small: true },
  cellarer: { job: 17, hat: '#6a3a2a', mark: 'keys' },
  armorer: { job: 19, hat: '#4a3a2a', mark: 'apron' },
  blacksmith: { job: 0, hat: '#4a3a2a', mark: 'apron' },
  merchant: { job: 3, hat: '#3c8a4c' },
  stablehand: { job: 0, mark: 'straw' },
  falconer: { job: 8, hat: '#7a5a3a', mark: 'plume' },
  'kennel-master': { job: 8, hat: '#7a5a3a' },
  'beast-keeper': { job: 17, mark: 'straw' },
  gardener: { job: 17, mark: 'straw' },
  librarian: { job: 20, mark: 'sage' },
  scribe: { job: 15, hat: '#2a2438' },
  cartographer: { job: 16, hat: '#3c6cb8', mark: 'plume' },
  astronomer: { job: 15, hat: '#2a3a7a', mark: 'wizard' },
  'court-wizard': { job: 3, hat: '#6a4aa8', mark: 'wizard' },
  alchemist: { job: 10, hat: '#3c8a6c', mark: 'apron' },
  chaplain: { job: 2, mark: 'veil' },
  hermit: { job: 5, hat: '#7a6a4a', mark: 'cowl' },
  'bell-ringer': { job: 5, hat: '#8a8f9c', mark: 'cowl' },
  'clock-keeper': { job: 15, hat: '#c8a03c', mark: 'keys' },
  'lamp-keeper': { job: 2, hat: '#ffd24a' },
  jailer: { job: 19, hat: '#3a3448', mark: 'keys' },
  prisoner: { job: 2, mark: 'rags' },
  spicer: { job: 3, hat: '#e8862a', mark: 'kerchief' },
  'sun-priest': { job: 7, hat: '#ffd24a', mark: 'cowl' },
  'ice-carver': { job: 16, hat: '#bfe8ff', mark: 'cowl' },
  'moon-singer': { job: 4, hat: '#c8d0ff', mark: 'circlet' },
  acolyte: { job: 14, hat: '#4a2a5a', mark: 'cowl' },
  smuggler: { job: 2, hat: '#2a3a5a', mark: 'kerchief' },
};
/** One who's look (`n`: the person's own number, for those with several). */
export function whoLook(who: Who, n = 0): TownLook {
  const l = WHO_LOOK[who];
  return Array.isArray(l) ? l[((n % l.length) + l.length) % l.length] : l;
}
/** A person's look: by who they are in a castle's household, else by role. */
export function npcLook(p: { role: NpcRole; who?: Who }, n = 0): TownLook {
  return p.who && WHO_LOOK[p.who] ? whoLook(p.who, n) : NPC_LOOK[p.role];
}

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
  ...Object.fromEntries(Object.entries(WHO_LOOK).flatMap(([r, l]) => Array.isArray(l) ? l.map((x, k) => [`who:${r}${k ? `:${k}` : ''}`, x]) : [[`who:${r}`, l]])),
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
  // Children are four fifths the height (the save pairs with the restore at the end).
  ctx.save();
  if (look.small) ctx.scale(0.8, 0.8);
  walker(ctx, look.job, face, phase, { clock: clock + tint * 0.37 });
  if (face === 'left') ctx.scale(-1, 1);
  // head marks sit on the crown of the head (hair top about -23 units), shifted forward a little in profile
  const hx = side ? 0.5 : 0;
  const cap = (c: string) => { box(ctx, c, hx - 6, -23, 12, 4); box(ctx, c, hx - 4, -25, 8, 2); if (side) box(ctx, c, hx + 4, -20, 3, 1); };
  const own = look.mark === 'cowl' || look.mark === 'helm' || look.mark === 'circlet' || look.mark === 'kerchief' || look.mark === 'wizard';   // (the mark is the headgear)
  if (look.hat && !own) cap(look.hat);
  const apron = (c: string) => {
    if (face === 'down') { box(ctx, c, -4, -12, 8, 8); box(ctx, '#2a2438', -4, -12, 8, 1); }
    else if (side) box(ctx, c, 1, -12, 3, 8);
    else { box(ctx, c, -4, -10, 8, 1); box(ctx, c, -1, -10, 2, 3); }
  };
  switch (look.mark) {
    // ---- castle households ----
    case 'jester':
      box(ctx, '#2a2438', hx - 7, -24, 14, 5);
      box(ctx, '#d8343c', hx - 6, -23, 6, 4); box(ctx, '#ffd24a', hx, -23, 6, 4);
      box(ctx, '#d8343c', hx - 9, -26, 3, 4); box(ctx, '#ffd24a', hx + 6, -26, 3, 4);   // the two points...
      box(ctx, '#fff6c8', hx - 9, -28, 2, 2); box(ctx, '#fff6c8', hx + 7, -28, 2, 2);   // ...and their bells
      if (face === 'down') { box(ctx, '#ffd24a', -4, -13, 4, 3); box(ctx, '#d8343c', 0, -13, 4, 3); }
      break;
    case 'cook':
      box(ctx, '#2a2438', hx - 7, -31, 14, 9); box(ctx, '#f4f0e8', hx - 6, -30, 12, 6); box(ctx, '#e0d8c8', hx - 5, -24, 10, 2);
      apron('#f4f0e8');
      break;
    case 'wizard': {
      const c = look.hat ?? '#6a4aa8';
      box(ctx, c, hx - 7, -22, 14, 2); box(ctx, c, hx - 5, -25, 10, 3); box(ctx, c, hx - 3, -28, 6, 3); box(ctx, c, hx - 1, -31, 3, 3);
      if (!back) box(ctx, '#ffe066', hx - 1, -26, 2, 2);
      break;
    }
    case 'cowl': {
      const c = look.hat ?? '#7a6a4a';
      box(ctx, c, hx - 7, -25, 14, 5);
      if (back) box(ctx, c, -6, -21, 12, 8);
      else if (side) box(ctx, c, hx - 7, -21, 4, 8);
      else { box(ctx, c, -7, -21, 2, 7); box(ctx, c, 5, -21, 2, 7); }
      break;
    }
    case 'helm': {
      box(ctx, '#2a2438', hx - 7, -25, 14, 6); box(ctx, '#aab4c4', hx - 6, -24, 12, 4); box(ctx, '#7c8698', hx - 6, -20, 12, 1);
      if (face === 'down') box(ctx, '#7c8698', -1, -20, 2, 3);
      box(ctx, look.hat ?? '#d8343c', hx - 1, -29, 3, 5);   // the plume
      break;
    }
    case 'circlet':
      box(ctx, '#ffe066', hx - 6, -22, 12, 1);
      if (!back) box(ctx, look.hat ?? '#e03848', hx - 1 + (side ? 4 : 0), -23, 2, 2);
      break;
    case 'kerchief': {
      const c = look.hat ?? '#f4f0e8';
      box(ctx, c, hx - 6, -24, 12, 4);
      if (back) box(ctx, c, -2, -20, 4, 3); else if (side) box(ctx, c, hx - 7, -21, 3, 3);
      apron('#f4f0e8');
      break;
    }
    case 'plume':
      box(ctx, '#f4f0e8', hx + 3, -29, 2, 5); box(ctx, '#e8c860', hx + 4, -30, 2, 2);
      break;
    case 'rags':
      if (face === 'down') { for (const y of [-13, -10, -7]) box(ctx, '#3a3448', -4, y, 8, 1); box(ctx, '#8a8f9c', -6, -8, 2, 2); box(ctx, '#8a8f9c', 4, -8, 2, 2); }
      else if (side) { for (const y of [-13, -10, -7]) box(ctx, '#3a3448', 0, y, 4, 1); box(ctx, '#8a8f9c', 3, -8, 2, 2); }
      else for (const y of [-13, -10, -7]) box(ctx, '#3a3448', -4, y, 8, 1);
      break;
    case 'keys':
      if (!back) { box(ctx, '#2a2438', side ? 1 : 2, -9, 4, 5); box(ctx, '#c8a050', side ? 2 : 3, -8, 2, 2); box(ctx, '#ffe066', side ? 2 : 3, -6, 2, 1); }
      break;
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
    // --- The bigger towns' people ---
    case 'hood': {
      const c = look.tone ?? '#5a5048';
      box(ctx, '#2a2438', hx - 7, -27, 14, 8); box(ctx, c, hx - 6, -26, 12, 6);
      if (back) box(ctx, c, -6, -20, 12, 6);
      else if (side) box(ctx, c, hx - 6, -20, 4, 6);
      else { box(ctx, c, -6, -20, 2, 6); box(ctx, c, 4, -20, 2, 6); }
      break;
    }
    case 'pointy': {
      const c = look.tone ?? '#4a3a9a';
      box(ctx, '#2a2438', hx - 8, -24, 16, 3); box(ctx, c, hx - 7, -23, 14, 1);
      box(ctx, c, hx - 4, -27, 8, 4); box(ctx, c, hx - 2, -30, 5, 3); box(ctx, c, hx, -33, 3, 3);
      box(ctx, '#ffe066', hx - 4, -25, 8, 1); if (!back) box(ctx, '#fff6c2', hx + 1, -29, 1, 1);
      break;
    }
    case 'tall': {
      const c = look.tone ?? '#2a2438';
      box(ctx, '#2a2438', hx - 7, -24, 14, 3); box(ctx, '#2a2438', hx - 5, -32, 10, 9); box(ctx, c, hx - 4, -31, 8, 7); box(ctx, c, hx - 6, -23, 12, 1);
      box(ctx, '#c8a050', hx - 4, -26, 8, 1);
      break;
    }
    case 'helmet':
      box(ctx, '#2a2438', hx - 7, -27, 14, 8); box(ctx, '#b8c0d0', hx - 6, -26, 12, 5); box(ctx, '#e8ecf4', hx - 4, -26, 4, 1); box(ctx, '#8a92a4', hx - 6, -22, 12, 1);
      if (face === 'down') box(ctx, '#b8c0d0', -1, -21, 2, 3);
      break;
    case 'feather':
      box(ctx, '#2a2438', hx + 2 - (side ? 4 : 0), -31, 4, 7); box(ctx, '#fff6c2', hx + 3 - (side ? 4 : 0), -30, 2, 5); box(ctx, '#ffe066', hx + 3 - (side ? 4 : 0), -27, 2, 2);
      break;
    case 'toque': {
      box(ctx, '#2a2438', hx - 7, -32, 14, 10); box(ctx, '#f4f0e8', hx - 6, -31, 12, 6); box(ctx, '#d8d4cc', hx - 5, -25, 10, 2);
      if (face === 'down') { box(ctx, '#f4f0e8', -4, -12, 8, 8); box(ctx, '#2a2438', -4, -12, 8, 1); }
      else if (side) box(ctx, '#f4f0e8', 1, -12, 3, 8);
      else { box(ctx, '#f4f0e8', -4, -10, 8, 1); box(ctx, '#f4f0e8', -1, -10, 2, 3); }
      break;
    }
    case 'bandana': {
      const c = look.tone ?? '#b8483c';
      box(ctx, c, hx - 6, -24, 12, 3);
      if (side) box(ctx, c, hx - 8, -22, 3, 3); else if (back) { box(ctx, c, -1, -21, 2, 3); box(ctx, c, 1, -20, 2, 3); }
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
