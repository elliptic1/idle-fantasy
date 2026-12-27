// Procedural landmarks (t396u). Every chunk 'landmark' place gets a look of its own, generated from
// its id: an archetype that fits its biome and its name (a "Sky Arch" is an arch, a "Glass Tree" a
// tree), then height, parts, palette, wear, moss and glow. Pure and deterministic: the same landmark
// looks the same in every session, on every device. Drawing is pixel boxes around the ground contact
// point (origin at the base centre, drawing upward), like the other place sprites (sprites.ts).
import { BIOMES } from '../palettes';
import { ihash, u01 } from './noise';
import { placesInRegion } from './places';
import { landmarksOf, planet, type Poi } from './gen';
import type { V3 } from './sphere';
import type { LmKit } from './landmark3d';

export type Archetype =
  | 'ruined-tower' | 'stone-arch' | 'ancient-tree' | 'forest-shrine' | 'crystal-spire' | 'dwarven-gate'
  | 'lighthouse' | 'sunken-shrine' | 'obelisk' | 'statue' | 'ice-monolith' | 'smoking-altar';
export const ARCHETYPES: Archetype[] = ['ruined-tower', 'stone-arch', 'ancient-tree', 'forest-shrine', 'crystal-spire', 'dwarven-gate',
  'lighthouse', 'sunken-shrine', 'obelisk', 'statue', 'ice-monolith', 'smoking-altar'];

/** Biome family per region palette (Sunpetal … Veilward, palettes.ts). */
export type Family = 'plains' | 'forest' | 'mountains' | 'coast' | 'desert' | 'snow' | 'volcanic';
export const FAMILY_BY_PAL: Family[] = ['plains', 'forest', 'desert', 'forest', 'snow', 'volcanic', 'coast', 'mountains', 'mountains', 'mountains',
  'forest', 'desert', 'desert', 'mountains', 'coast'];   // climates (2026-12-14): jungle, red rock, canyons, peaks, cold coast
/** The archetypes each biome family picks from (Todd's spec). */
export const BY_FAMILY: Record<Family, Archetype[]> = {
  plains: ['ruined-tower', 'stone-arch'],
  forest: ['ancient-tree', 'forest-shrine'],
  mountains: ['crystal-spire', 'dwarven-gate'],
  coast: ['lighthouse', 'sunken-shrine'],
  desert: ['obelisk', 'statue'],
  snow: ['ice-monolith'],
  volcanic: ['smoking-altar'],
};

/** What a name promises about the shape (tags); "strong" tags override the biome so the name stays true. */
const TAGS: Record<Archetype, string[]> = {
  'ruined-tower': ['tall', 'bell', 'stone', 'spire'],
  'stone-arch': ['arch', 'stone'],
  'ancient-tree': ['tree'],
  'forest-shrine': ['shrine', 'well', 'stone'],
  'crystal-spire': ['tall', 'glass', 'pillar', 'spire', 'stone'],
  'dwarven-gate': ['stone', 'gate'],
  'lighthouse': ['tall', 'bell', 'light'],
  'sunken-shrine': ['shrine', 'well'],
  'obelisk': ['tall', 'pillar', 'stone', 'spire'],
  'statue': ['statue'],
  'ice-monolith': ['stone', 'pillar', 'glass', 'tall'],
  'smoking-altar': ['shrine', 'ember', 'stone'],
};
const STRONG = new Set(['arch', 'tree', 'statue', 'gate', 'shrine', 'well']);
/** Archetypes that make sense in any biome (the fallback when a name and its biome disagree). */
const ANYWHERE: Archetype[] = ['ruined-tower', 'stone-arch', 'ancient-tree', 'forest-shrine', 'obelisk', 'statue', 'crystal-spire'];

/** Shape tags read from a landmark's name. */
export function nameTags(name: string): string[] {
  const n = name.toLowerCase(), t: string[] = [];
  const has = (...w: string[]) => w.some(x => n.includes(x));
  if (has('arch')) t.push('arch');
  if (has('tree', 'oak', 'elm', 'willow', 'ash')) t.push('tree');
  if (has('colossus', 'statue', 'chair', 'throne', 'king', 'queen')) t.push('statue');
  if (has('gate', 'door', 'hall')) t.push('gate');
  if (has('shrine', 'altar', 'temple')) t.push('shrine');
  if (has('well', 'spring', 'pool')) t.push('well');
  if (has('ember', 'cinder', 'ash', 'flame')) t.push('ember');
  if (has('bell')) t.push('bell');
  if (has('lighthouse', 'lantern', 'beacon')) t.push('light');
  if (has('spire', 'needle', 'tower')) t.push('spire', 'tall');
  if (has('pillar', 'column')) t.push('pillar');
  if (has('glass', 'crystal', 'prism')) t.push('glass');
  if (has('stone', 'cairn', 'rock')) t.push('stone');
  return t;
}

/** Archetype for a landmark: the biome's choice when it fits the name, else the closest fit for the name. */
export function pickArchetype(family: Family, name: string, h: number): Archetype {
  const tags = nameTags(name);
  const own = BY_FAMILY[family];
  const all = [...own, ...ANYWHERE.filter(a => !own.includes(a))];
  const strong = tags.filter(t => STRONG.has(t));
  const has = (a: Archetype, t: string) => TAGS[a].includes(t);
  let cands: Archetype[] = [];
  if (strong.length) {
    // An arch, a tree, a statue, a gate, a shrine or a well must look like one.
    cands = own.filter(a => strong.every(t => has(a, t)));
    if (!cands.length) cands = all.filter(a => strong.every(t => has(a, t)));
  } else {
    // A bell, a pillar, a spire or glass: the biome's fitting shape, else the closest shape anywhere.
    const specific = tags.filter(t => t !== 'stone' && t !== 'tall');
    if (specific.length) {
      cands = own.filter(a => specific.some(t => has(a, t)));
      if (!cands.length) cands = all.filter(a => specific.some(t => has(a, t)));
    }
  }
  if (!cands.length) cands = own;
  return cands[h % cands.length];
}

export interface LandmarkSpec {
  id: string; name: string; archetype: Archetype; family: Family; palette: number;
  /** Sprite height in pixels (before the view's scale). */
  h: number;
  /** Count of repeated parts (floors, shards, branches, pillars, runes) and a second shape choice. */
  parts: number; variant: number;
  /** Twin structures ("Twin Spires"). */
  twin: boolean;
  /** 0..1 wear (cracks, broken tops) and moss. */
  wear: number; moss: number;
  /** Glow colour (rgb) and strength 0..1 (0: none). */
  glow: number[]; glowK: number;
  /** Main and accent material colours. */
  stone: number[]; accent: number[];
  flip: boolean;
  /** One line of lore for the arrival title card. */
  lore: string;
  /** Raw hash for per-pixel detail. */
  hash: number;
  /** A sculpture with a builder of its own (sea3d.ts, formations.ts): which one, its own colours per colour slot (structures.ts C_*) and its builder (sea3d.ts). */
  sea?: string; tint?: Record<number, number[]>; build?: (k: LmKit, s: LandmarkSpec) => void;
}

const STONES: number[][] = [[206, 198, 178], [176, 170, 188], [196, 168, 140], [150, 156, 150], [214, 206, 196], [168, 140, 120]];
const GLOWS: number[][] = [[122, 216, 255], [160, 255, 200], [255, 214, 110], [214, 150, 255], [255, 140, 110], [240, 246, 255]];
const CRYSTALS: number[][] = [[140, 226, 255], [190, 150, 255], [255, 160, 210], [255, 210, 120], [150, 255, 210]];
const ROOFS: number[][] = [[184, 72, 60], [60, 140, 150], [90, 130, 70], [120, 80, 150], [200, 150, 60]];
const STRIPES: number[][] = [[200, 60, 56], [56, 90, 180], [40, 40, 52], [70, 130, 80]];
const LEAVES: number[][] = [[60, 140, 70], [190, 110, 50], [200, 70, 90], [150, 200, 230], [90, 160, 60]];

const LORE: Record<Archetype, string[]> = {
  'ruined-tower': ['Its bell fell silent the night {region} lost its king.', 'Watchmen once lit fires here to warn of raiders.', 'A wizard built it in a single night, they say. It shows.', 'Swallows nest where the archers stood.'],
  'stone-arch': ['Walk under it at dawn and you will never lose your way.', 'No one remembers the road that once ran through it.', 'Giants raised it as a gate to nowhere.', 'The wind sings through it before a storm.'],
  'ancient-tree': ['Older than {region}. Its roots drink from the deep places.', 'Travellers tie ribbons to its branches for luck.', 'The dryads say it dreams, and the forest grows its dreams.', 'Its leaves never fall, even in the hardest winter.'],
  'forest-shrine': ['Pilgrims leave a coin and take a blessing.', 'The stone inside glows when someone kind is near.', 'Moss covers the names of the ones who built it.', 'A quiet place. Even the monsters keep their distance.'],
  'crystal-spire': ['It hums at night, a note only dwarves can hear.', 'A shard of a fallen star, still cooling after an age.', 'Miners swear it grows a finger every year.', 'Light bends strangely around it.'],
  'dwarven-gate': ['Long sealed from within. The runes said "not yet", until now.', 'The dwarves left, but their door still waits.', 'Knock three times, the old song goes, and walk in.', 'Carved in one piece from the mountain itself.'],
  'lighthouse': ['Its keeper vanished, but the light still burns.', 'Ships of {region} steer home by its beam.', 'It has stood through a hundred storms and lost no ship.', 'Gulls guard it more fiercely than any soldier.'],
  'sunken-shrine': ['The tide gave it back after a hundred years.', 'At low water you can hear chanting below.', 'Fishermen pray here before the long voyages.', 'Half drowned, half holy, wholly strange.'],
  'obelisk': ['Its shadow points to buried treasure, they say, at noon.', 'The carvings list kings no one remembers.', 'Sand never settles on it. Something keeps it clean.', 'Raised to count the years of a forgotten empire.'],
  'statue': ['A hero of {region}, or a warning. Opinions differ.', 'Its eyes follow travellers who do not bow.', 'The sculptor carved for forty years and never signed it.', 'Pilgrims rub its foot for luck. It shines.'],
  'ice-monolith': ['It never melts, not even under a summer sun.', 'Something dark is frozen deep inside.', 'Frost giants carved it as a grave marker.', 'Breathe on it and it whispers back.'],
  'smoking-altar': ['The fire on it was lit before the first dawn.', 'Offerings vanish here, and the mountain rumbles thanks.', 'Fire cultists still sneak up to feed the flames.', 'The smoke spells out words, if you watch long enough.'],
};

const cache = new Map<string, LandmarkSpec>();

/**
 * The look of landmark `id` (named `name`) standing in a region of palette `palette`. Same input,
 * same landmark, forever (the world seed is folded into the id hash).
 */
export function landmarkSpec(seed: number, id: string, name: string, palette: number, regionName = ''): LandmarkSpec {
  const key = `${seed}|${id}|${palette}`;
  const hit = cache.get(key);
  if (hit && hit.name === name) return hit;
  let hid = 0;
  for (let i = 0; i < id.length; i++) hid = Math.imul(hid ^ id.charCodeAt(i), 0x01000193) >>> 0;
  const h = ihash(seed ^ 0x1a2d3a4c, hid, 396);
  const r = (k: number) => u01(ihash(h, k, 0x51ed));
  const ri = (k: number, n: number) => Math.floor(r(k) * n);
  const family = FAMILY_BY_PAL[palette] ?? 'plains';
  const archetype = pickArchetype(family, name, ihash(h, 1, 2));
  const tags = nameTags(name);
  const dry = family === 'desert' || family === 'snow' || family === 'volcanic';
  const wet = family === 'forest' || family === 'coast';
  const fallen = /fallen|broken|weeping|old/i.test(name);
  const glass = tags.includes('glass');
  const base = STONES[ri(3, STONES.length)];
  const tint = BIOMES[palette]?.path ?? [180, 170, 150];
  const stone = base.map((v, i) => Math.round(v * 0.8 + tint[i] * 0.2));
  let accent: number[];
  switch (archetype) {
    case 'crystal-spire': accent = glass ? [170, 240, 255] : CRYSTALS[ri(4, CRYSTALS.length)]; break;
    case 'ancient-tree': accent = glass ? [170, 236, 255] : family === 'forest' && r(4) < 0.6 ? LEAVES[0] : LEAVES[ri(4, LEAVES.length)]; break;
    case 'lighthouse': accent = STRIPES[ri(4, STRIPES.length)]; break;
    case 'forest-shrine': case 'sunken-shrine': accent = ROOFS[ri(4, ROOFS.length)]; break;
    case 'ice-monolith': accent = [196, 232, 255]; break;
    case 'smoking-altar': accent = [255, 122, 46]; break;
    default: accent = [214, 178, 70];
  }
  const glowK = archetype === 'smoking-altar' || archetype === 'lighthouse' ? 0.7 + r(6) * 0.3
    : r(5) < 0.55 || glass || tags.includes('ember') ? 0.4 + r(6) * 0.6 : 0;
  const glow = archetype === 'smoking-altar' || tags.includes('ember') ? [255, 150, 70]
    : archetype === 'lighthouse' ? [255, 236, 150]
      : archetype === 'crystal-spire' || archetype === 'ice-monolith' ? accent
        : /moon/i.test(name) ? [214, 226, 255] : GLOWS[ri(7, GLOWS.length)];
  const lines = LORE[archetype];
  const lore = lines[ri(8, lines.length)].replace('{region}', regionName || 'the old realm');
  const spec: LandmarkSpec = {
    id, name, archetype, family, palette,
    h: Math.round(HEIGHT[archetype] * (0.82 + r(9) * 0.36)),
    parts: 2 + ri(10, 3), variant: ri(11, 4),
    twin: /twin/i.test(name),
    wear: Math.min(1, (fallen ? 0.45 : 0) + r(12) * 0.7),
    moss: dry ? 0 : Math.min(1, (wet ? 0.35 : 0.1) + r(13) * 0.65),
    glow, glowK, stone, accent, flip: r(14) < 0.5, lore, hash: h,
  };
  if (cache.size > 512) cache.clear();
  cache.set(key, spec);
  return spec;
}

/** Spec for a chunk landmark place (or any Poi), with its region's palette and name. */
export function specOfPoi(seed: number, q: Pick<Poi, 'id' | 'name' | 'region'>): LandmarkSpec {
  const reg = planet(seed).regions[q.region];
  return landmarkSpec(seed, q.id, q.name, reg?.palette ?? 0, reg?.name ?? '');
}

/** Base height (px) per archetype. */
const HEIGHT: Record<Archetype, number> = {
  'ruined-tower': 46, 'stone-arch': 34, 'ancient-tree': 50, 'forest-shrine': 30, 'crystal-spire': 46, 'dwarven-gate': 38,
  'lighthouse': 54, 'sunken-shrine': 30, 'obelisk': 48, 'statue': 42, 'ice-monolith': 44, 'smoking-altar': 30,
};

// ---- region API (for the monsters thread: region bosses live at landmarks) ----------------------

export interface RegionLandmark { id: string; name: string; p: V3; region: number; kind: string; spec: LandmarkSpec }
/**
 * The fixed, named landmarks of a region (stable ids and positions from the place catalog: castles,
 * towers, volcanoes, ruins, shrines, walled cities), each with a procedural look. Chunk 'landmark'
 * places are too many to list per region; use `specOfPoi` for those as they stream in.
 */
export function regionLandmarks(seed: number, region: number): RegionLandmark[] {
  const reg = planet(seed).regions[region];
  const out: RegionLandmark[] = [];
  const seen = new Set<string>();
  for (const lm of landmarksOf(seed, region)) {
    seen.add(lm.id);
    out.push({ id: lm.id, name: lm.name, p: lm.p, region, kind: lm.kind, spec: landmarkSpec(seed, lm.id, lm.name, reg?.palette ?? 0, reg?.name) });
  }
  for (const q of placesInRegion(seed, region)) {
    if (seen.has(q.id) || (q.kind !== 'shrine' && q.kind !== 'ruins')) continue;
    out.push({ id: q.id, name: q.name, p: q.p, region, kind: q.kind, spec: landmarkSpec(seed, q.id, q.name, reg?.palette ?? 0, reg?.name) });
  }
  return out;
}

// ---- drawing --------------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;
const INK = '#1c1830';
const cl = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const rgb = (c: number[], k = 0) => `rgb(${cl(c[0] + k)},${cl(c[1] + k)},${cl(c[2] + k)})`;
const rgba = (c: number[], a: number) => `rgba(${cl(c[0])},${cl(c[1])},${cl(c[2])},${a.toFixed(3)})`;

/** Draw landmark `s` with its base centre at the origin. `clock` animates glow, smoke and beams. */
/**
 * The solid base of a landmark as drawn (Todd: the party walked straight through a broken pillar in
 * Soltir Meadows): circles [x, r] in sprite pixels across the picture (x mirrored with the art), read
 * off the painters below. Wide bases are one circle; twin towers and obelisks, and an arch's two
 * pillars, are one each (so the party may walk under an arch). Low steps count as solid too.
 */
export function landmarkFeet(s: LandmarkSpec): [number, number][] {
  let out: [number, number][];
  switch (s.archetype) {
    case 'ruined-tower': { const r = (12 + (s.variant % 2) * 2) / 2 + 1; out = s.twin ? [[-8, r], [8, r]] : [[0, r]]; break; }
    case 'stone-arch': { const span = 22 + s.parts * 2; out = [[-span / 2 + 3, 4], [span / 2 - 3, 4]]; break; }
    case 'ancient-tree': { const tw = 6 + (s.variant % 2) * 2; out = [[0, tw * 0.65 + 2]]; break; }
    case 'forest-shrine': out = [[0, 14]]; break;
    case 'crystal-spire': out = [[0, 14]]; break;
    case 'dwarven-gate': out = [[0, 22]]; break;
    case 'lighthouse': out = [[0, 14]]; break;
    case 'sunken-shrine': out = [[-2, 13]]; break;
    case 'obelisk': out = s.twin ? [[-6, 8], [6, 8]] : [[0, 9]]; break;
    case 'statue': out = /fallen/i.test(s.name) ? [[-4, 13]] : [[0, 11]]; break;
    case 'ice-monolith': out = s.parts - 1 > 1 ? [[0, 12]] : [[0, 8]]; break;
    case 'smoking-altar': out = [[0, 16]]; break;
    default: out = [[0, 8]];
  }
  return s.flip && s.archetype !== 'lighthouse' ? out.map(([x, r]) => [-x, r]) : out;
}

/** Tiles per sprite pixel of a place as drawn on the map (world.ts: 1.24 x PROP_K / PX_REF; wonders 2x). */
export const PLACE_PX = 1.24 * 1.25 / 18;
/** Largest solid circle under a place (tiles): heroes still fit at the arrival spots round it (arrival.ts). */
export const PLACE_MAX_R = 1.25;

/**
 * Solid base circles [x, r] (sprite pixels) of a place the party walks past, or null for places it
 * walks into (towns, ports, castles, dungeons, lairs) or over (shards, islands).
 */
export function placeFeet(kind: string, spec: LandmarkSpec | undefined): [number, number][] | null {
  switch (kind) {
    case 'landmark': return spec ? landmarkFeet(spec) : [[0, 8]];
    case 'wonder': return [[0, 16]];
    case 'wreck': return [[-2, 17]];
    case 'marvel': return [[0, 14]];
    default: return null;
  }
}

/**
 * Push the footprints of a place standing at chart (cx, cy) onto `out` (chart tiles), for the heroes
 * to walk round (sidestep.ts). The sprite faces the camera, so its width runs along the camera's
 * right (rx, ry).
 */
export function placeObstacles(kind: string, spec: LandmarkSpec | undefined, cx: number, cy: number, rx: number, ry: number, out: { x: number; y: number; r: number }[]) {
  const feet = placeFeet(kind, spec);
  if (!feet) return out;
  const k = PLACE_PX * (kind === 'wonder' ? 2 / 1.24 : 1);
  for (const [x, r] of feet) out.push({ x: cx + rx * x * k, y: cy + ry * x * k, r: Math.min(PLACE_MAX_R, r * k) });
  return out;
}

export function drawProcLandmark(ctx: Ctx, s: LandmarkSpec, clock: number) {
  const P = new Painter(ctx, s);
  ctx.save();
  if (s.flip && s.archetype !== 'lighthouse') ctx.scale(-1, 1);
  P.shadow();
  switch (s.archetype) {
    case 'ruined-tower': if (s.twin) { P.tower(-8, 0.82); P.tower(8, 1); } else P.tower(0, 1); break;
    case 'stone-arch': P.arch(); break;
    case 'ancient-tree': P.tree(clock); break;
    case 'forest-shrine': P.shrine(clock); break;
    case 'crystal-spire': P.crystals(clock); break;
    case 'dwarven-gate': P.gate(clock); break;
    case 'lighthouse': P.lighthouse(clock); break;
    case 'sunken-shrine': P.sunken(clock); break;
    case 'obelisk': if (s.twin) { P.obelisk(-6, 0.85, clock); P.obelisk(6, 1, clock); } else P.obelisk(0, 1, clock); break;
    case 'statue': P.statue(clock); break;
    case 'ice-monolith': P.ice(clock); break;
    case 'smoking-altar': P.altar(clock); break;
  }
  ctx.restore();
}

class Painter {
  private n = 0;
  constructor(private ctx: Ctx, private s: LandmarkSpec) {}
  /** Deterministic per-sprite randoms. */
  r() { return u01(ihash(this.s.hash, this.n++, 77)); }
  box(c: string, x: number, y: number, w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    this.ctx.fillStyle = c; this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  /** An outlined, side-lit block from (x, y-h) to (x+w, y). */
  slab(x: number, y: number, w: number, h: number, c: number[]) {
    this.box(INK, x - 1, y - h - 1, w + 2, h + 1);
    this.box(rgb(c), x, y - h, w, h);
    this.box(rgb(c, 26), x, y - h, Math.max(1, Math.round(w * 0.25)), h);
    this.box(rgb(c, -30), x + w - Math.max(1, Math.round(w * 0.25)), y - h, Math.max(1, Math.round(w * 0.25)), h);
  }
  /** Cracks and moss over a block. */
  weather(x: number, y: number, w: number, h: number) {
    const s = this.s;
    const cracks = Math.round(s.wear * h / 10);
    for (let i = 0; i < cracks; i++) {
      const cx = x + 1 + Math.floor(this.r() * Math.max(1, w - 2)), cy = y - 2 - Math.floor(this.r() * (h - 3));
      this.box(rgb(s.stone, -70), cx, cy, 1, 2 + Math.floor(this.r() * 3));
      this.box(rgb(s.stone, -70), cx + 1, cy + 2, 1, 1);
    }
    const moss = Math.round(s.moss * (w + h) / 3);
    for (let i = 0; i < moss; i++) {
      const low = Math.pow(this.r(), 1.6);   // moss gathers low
      const mx = x + Math.floor(this.r() * w), my = y - 1 - Math.floor(low * h);
      this.box(i % 3 ? '#4f8a3a' : '#6aa84a', mx, my, 1 + Math.floor(this.r() * 2), 1);
    }
  }
  glowDot(x: number, y: number, w: number, h: number, clock: number, ph = 0) {
    const s = this.s;
    if (!s.glowK) { this.box('#14101c', x, y, w, h); return; }
    const k = 0.6 + 0.4 * Math.sin(clock * 2.6 + ph);
    this.box(rgba(s.glow, 0.25 * s.glowK * k), x - 2, y - 2, w + 4, h + 4);
    this.box(rgb(s.glow, -30 + 30 * k), x, y, w, h);
  }
  shadow() { this.box('#00000038', -16, -2, 32, 4); }

  tower(x0: number, sc: number, ) {
    const s = this.s, H = Math.round(s.h * sc), w = 12 + (s.variant % 2) * 2, x = x0 - w / 2;
    // Broken top: the right side is lower the more worn it is.
    const drop = Math.round(s.wear * 10);
    this.slab(x, 0, w, H - drop, s.stone);
    // The standing half rises above the break, with a jagged edge stepping down.
    const hw = Math.ceil(w / 2);
    this.box(INK, x - 1, -H - 1, hw + 2, drop + 1);
    this.box(rgb(s.stone), x, -H, hw, drop);
    this.box(rgb(s.stone, 26), x, -H, Math.max(1, Math.round(w * 0.25)), drop);
    for (let k = 0; k < 3 && drop > 2; k++) { const sh = Math.max(1, Math.round(drop * (0.7 - k * 0.25))); this.box(INK, x + hw + k * 2, -H + drop - sh - 1, 2, sh + 1); this.box(rgb(s.stone, -12), x + hw + k * 2, -H + drop - sh, 1, sh); }
    // Battlements on the standing half.
    for (let k = 0; k < w / 2; k += 3) { this.box(INK, x + k - 1, -H - 3, 3, 3); this.box(rgb(s.stone, 16), x + k, -H - 2, 2, 2); }
    // Floors with windows.
    for (let f = 0; f < s.parts; f++) {
      const y = -Math.round((f + 0.6) * (H - drop - 4) / (s.parts + 0.4));
      this.box(rgb(s.stone, -40), x, y + 3, w, 1);
      this.glowDot(x + w / 2 - 1, y - 2, 2, 3, 0, f);
    }
    this.weather(x, 0, w, H - drop);
    this.box('#2a2438', x + w / 2 - 2, -7, 4, 7);
    // Rubble.
    for (let i = 0; i < 3 + s.parts; i++) this.box(rgb(s.stone, -15 - i * 4), x0 + 7 + Math.floor(this.r() * 8) - (i % 2) * 22, -2 - (i % 2), 3, 2);
  }

  arch() {
    const s = this.s, H = s.h, span = 22 + s.parts * 2, pw = 6, x0 = -span / 2;
    const broken = s.wear > 0.6;
    this.slab(x0, 0, pw, H - 6, s.stone);
    this.slab(span / 2 - pw, 0, pw, broken ? Math.round(H * 0.55) : H - 6, s.stone);
    // The curve: voussoir blocks on a half ellipse.
    const segs = 9;
    for (let i = 0; i <= segs; i++) {
      if (broken && i > segs * 0.6) break;
      const a = Math.PI - (i / segs) * Math.PI;
      const cx = Math.cos(a) * (span / 2 - pw / 2), cy = -H + 6 - Math.sin(a) * 6;
      this.box(INK, cx - 3, cy - 4, 7, 6);
      this.box(rgb(s.stone, i % 2 ? 8 : -6), cx - 2, cy - 3, 5, 4);
    }
    // Keystone rune.
    if (!broken) { this.box(INK, -3, -H - 2, 6, 6); this.box(rgb(s.accent), -2, -H - 1, 4, 4); }
    else for (let i = 0; i < 3; i++) this.box(rgb(s.stone, -10 * i), span / 2 + 2 + i * 3, -3 - (i % 2) * 2, 4, 3);
    this.glowDot(-1, -H + 2, 2, 2, 0);
    this.weather(x0, 0, pw, H - 6);
    this.weather(span / 2 - pw, 0, pw, H - 6);
  }

  tree(clock: number) {
    const s = this.s, H = s.h, bark = [96 + s.variant * 6, 66, 44], tw = 6 + (s.variant % 2) * 2;
    // Roots.
    this.box(INK, -tw - 4, -4, tw * 2 + 8, 4);
    this.box(rgb(bark, -10), -tw - 3, -3, tw * 2 + 6, 3);
    // Trunk, a little twisted.
    const th = Math.round(H * 0.55);
    for (let y = 0; y < th; y++) {
      const sway = Math.round(Math.sin(y * 0.18 + s.variant) * 1.5);
      const w = tw - Math.floor(y / th * 2);
      this.box(INK, -w / 2 - 1 + sway, -y - 1, w + 2, 1);
      this.box(rgb(bark, y % 5 === 0 ? -18 : 0), -w / 2 + sway, -y - 1, w, 1);
      this.box(rgb(bark, 20), -w / 2 + sway, -y - 1, 1, 1);
    }
    // Branches and canopy blobs.
    const leaf = s.accent, blobs: [number, number, number][] = [[0, -th - 8, 12]];
    for (let i = 0; i < s.parts + 1; i++) {
      const side = i % 2 ? 1 : -1, by = -th + 4 + i * 3;
      this.box(INK, side < 0 ? -12 : 2, by - 1, 11, 3); this.box(rgb(bark), side < 0 ? -11 : 3, by, 9, 1);
      blobs.push([side * (9 + this.r() * 5), by - 4 - this.r() * 5, 6 + this.r() * 4]);
    }
    for (const [bx, by, br] of blobs) this.blob(bx, by, br, leaf);
    // Glowing fruit or lanterns.
    if (s.glowK) for (let i = 0; i < s.parts + 2; i++) this.glowDot(blobs[i % blobs.length][0] - 3 + this.r() * 6, blobs[i % blobs.length][1] + 2 + this.r() * 3, 2, 2, clock, i);
    this.weather(-tw / 2, 0, tw, th);
  }
  blob(cx: number, cy: number, r: number, c: number[]) {
    for (let y = -r; y <= r; y++) {
      const half = Math.round(Math.sqrt(Math.max(0, r * r - y * y)) * (1 + 0.12 * Math.sin(y * 1.7)));
      if (!half) continue;
      this.box(INK, cx - half - 1, cy + y, half * 2 + 2, 1);
      this.box(rgb(c, y < -r / 3 ? 24 : y > r / 3 ? -26 : 0), cx - half, cy + y, half * 2, 1);
    }
  }

  shrine(clock: number) {
    const s = this.s, H = s.h, well = s.variant === 3 || /well|spring/i.test(s.name);
    this.slab(-14, 0, 28, 3, s.stone);
    if (well) {
      this.slab(-9, -3, 18, 7, s.stone);
      this.box('#2a4a7a', -7, -9, 14, 2);
      this.glowDot(-3, -10, 6, 2, clock);
    } else {
      this.slab(-3, -3, 6, 8, s.stone);
      this.glowDot(-2, -14, 4, 4, clock);
    }
    const n = s.parts >= 3 && !well ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const x = -12 + i * (20 / (n - 1));
      this.slab(x, -3, 4, H - 9, s.stone);
    }
    // Roof: stepped (variant) or curved eaves.
    const ry = -H - 6;
    for (let k = 0; k < 5; k++) { const w = 32 - k * 5; this.box(INK, -w / 2 - 1, ry + 6 - k * 2 - 1, w + 2, 3); this.box(rgb(s.accent, k === 0 ? 20 : 0), -w / 2, ry + 6 - k * 2, w, 2); }
    if (s.variant % 2) { this.box(INK, -18, ry + 6, 3, 3); this.box(INK, 15, ry + 6, 3, 3); }
    this.weather(-14, 0, 28, H - 3);
  }

  crystals(clock: number) {
    const s = this.s, H = s.h;
    // A rocky base.
    const rock = BIOMES[s.palette].path.map(v => Math.round(v * 0.45 + 60));
    this.box(INK, -14, -7, 28, 7); this.box(rgb(rock), -13, -6, 26, 6); this.box(rgb(rock, 20), -13, -6, 26, 1);
    const n = Math.min(4, s.parts + (s.variant % 2));
    const shards: [number, number, number, number][] = [[0, H, 5, 0]];
    for (let i = 1; i < n; i++) shards.push([(i % 2 ? -1 : 1) * (5 + i * 2), H * (0.4 + this.r() * 0.3), 3 + this.r() * 2, (i % 2 ? -1 : 1) * (0.1 + this.r() * 0.15)]);
    for (const [x, h, w, lean] of shards.sort((a, b) => a[1] - b[1])) this.shard(x, -5, h, w, lean, s.accent);
    if (s.glowK) this.glowDot(-1, -H * 0.5, 2, 4, clock);
  }
  shard(x: number, y0: number, h: number, w: number, lean: number, c: number[]) {
    for (let y = 0; y < h; y++) {
      const k = y / h, half = Math.max(0.5, w * (k < 0.8 ? 1 : (1 - k) / 0.2));
      const cx = x + lean * y;
      this.box(INK, cx - half - 1, y0 - y - 1, half * 2 + 2, 1);
      this.box(rgb(c, -30), cx - half, y0 - y - 1, half, 1);
      this.box(rgb(c, 20), cx, y0 - y - 1, half, 1);
      if (y % 7 === 3) this.box('#ffffff', cx - 1, y0 - y - 1, 1, 1);
    }
  }

  gate(clock: number) {
    const s = this.s, H = s.h;
    const rock = BIOMES[s.palette].path.map(v => Math.round(v * 0.45 + 62));
    // The mountain face it is cut into.
    for (let y = 0; y < H + 8; y++) {
      const half = Math.round(24 * (1 - y / (H + 10)) + 4 + Math.sin(y * 0.7) * 1.2);
      this.box(INK, -half - 1, -y - 1, half * 2 + 2, 1);
      this.box(rgb(rock, -16), -half, -y - 1, half, 1);
      this.box(rgb(rock, 8), 0, -y - 1, half, 1);
    }
    const dw = 14 + (s.variant % 2) * 2, dh = Math.round(H * 0.62);
    // Pillars, lintel with runes, the doors.
    this.slab(-dw / 2 - 5, 0, 4, dh + 2, s.stone);
    this.slab(dw / 2 + 1, 0, 4, dh + 2, s.stone);
    this.slab(-dw / 2 - 6, -dh - 2, dw + 12, 4, s.stone);
    for (let i = 0; i < s.parts + 1; i++) this.glowDot(-dw / 2 - 3 + (i + 0.5) * (dw + 6) / (s.parts + 1), -dh - 5, 2, 2, clock, i);
    this.box(INK, -dw / 2, -dh, dw, dh);
    this.box('#3a2c24', -dw / 2 + 1, -dh + 1, dw / 2 - 1, dh - 1);
    this.box('#4a3a2e', 0, -dh + 1, dw / 2 - 1, dh - 1);
    this.box(rgb(s.accent), -2, -dh / 2, 1, 3); this.box(rgb(s.accent), 1, -dh / 2, 1, 3);
    for (let y = -dh + 4; y < -2; y += 5) this.box(rgb(s.accent, -60), -dw / 2 + 1, y, dw - 2, 1);
    // Steps.
    this.box(INK, -dw / 2 - 7, -2, dw + 14, 2); this.box(rgb(s.stone, -10), -dw / 2 - 6, -2, dw + 12, 2);
    this.weather(-dw / 2 - 6, 0, dw + 12, dh);
  }

  lighthouse(clock: number) {
    const s = this.s, H = s.h, stripes = s.variant !== 3;
    // Rocks at the foot.
    this.box(INK, -14, -5, 28, 5); this.box('#6a6670', -13, -4, 26, 4); this.box('#8a8690', -13, -4, 26, 1);
    const body = H - 12;
    for (let y = 0; y < body; y++) {
      const half = Math.round(7 - 3 * y / body);
      const band = stripes && Math.floor(y / (body / (s.parts * 2))) % 2 === 1;
      const c = band ? s.accent : [236, 230, 218];
      this.box(INK, -half - 1, -4 - y - 1, half * 2 + 2, 1);
      this.box(rgb(c, -24), -half, -4 - y - 1, half, 1);
      this.box(rgb(c, 6), 0, -4 - y - 1, half, 1);
    }
    const top = -4 - body;
    this.box(INK, -7, top - 2, 14, 3); this.box('#3a3a48', -6, top - 1, 12, 1);
    // Lantern room and cap.
    this.box(INK, -4, top - 9, 8, 7);
    const on = 0.7 + 0.3 * Math.sin(clock * 3);
    this.box(rgb(s.glow, -40 + 40 * on), -3, top - 8, 6, 5);
    for (let k = 0; k < 3; k++) { const w = 10 - k * 3; this.box(INK, -w / 2, top - 11 - k, w, 2); this.box(rgb(s.accent, -20), -w / 2 + 1, top - 11 - k, w - 2, 1); }
    // The sweeping beam.
    const a = Math.sin(clock * 0.9);
    this.ctx.fillStyle = rgba(s.glow, 0.28 * s.glowK);
    this.ctx.beginPath();
    this.ctx.moveTo(0, top - 6);
    this.ctx.lineTo(a * 40, top - 12);
    this.ctx.lineTo(a * 40, top + 0);
    this.ctx.fill();
    this.box('#2a2438', -2, -10, 4, 6);
    this.weather(-6, -4, 12, body);
  }

  sunken(clock: number) {
    const s = this.s, H = s.h, water = BIOMES[s.palette].water ?? [60, 120, 180];
    // Leaning pillars and a cracked dome, half under water.
    const n = s.parts >= 3 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const x = -12 + i * (20 / (n - 1)), tilt = (i - (n - 1) / 2) * (0.15 + s.wear * 0.2);
      for (let y = 0; y < H - 8; y++) { this.box(INK, x - 1 + tilt * y, -y - 1, 6, 1); this.box(rgb(s.stone, y % 6 === 0 ? -20 : 0), x + tilt * y, -y - 1, 4, 1); }
    }
    for (let y = 0; y < 8; y++) {
      const half = Math.round(Math.sqrt(64 - y * y) * 1.8);
      this.box(INK, -half - 1, -H + 8 - y - 1, half * 2 + 2, 1);
      this.box(rgb(s.accent, y > 5 ? 20 : -8), -half, -H + 8 - y - 1, half * 2, 1);
    }
    if (s.wear > 0.5) this.box(INK, 4, -H + 2, 3, 4);
    this.glowDot(-2, -H * 0.5, 4, 4, clock);
    // Seaweed and the waterline.
    for (let i = 0; i < 3 + s.parts; i++) this.box('#3c8a5a', -14 + i * 6, -4 - Math.floor(this.r() * 8), 1, 4);
    const wv = Math.round(Math.sin(clock * 2) * 1);
    this.box(rgba(water, 0.85), -20, -5 + wv, 40, 6);
    this.box('#ffffffaa', -16 + wv * 2, -5 + wv, 8, 1); this.box('#ffffffaa', 6 - wv * 2, -5 + wv, 6, 1);
  }

  obelisk(x: number, sc: number, clock: number) {
    const s = this.s, H = Math.round(s.h * sc);
    this.slab(x - 8, 0, 16, 4, s.stone);
    const body = H - 10;
    for (let y = 0; y < body; y++) {
      const half = Math.max(1, Math.round(4.5 - 1.5 * y / body));
      this.box(INK, x - half - 1, -4 - y - 1, half * 2 + 2, 1);
      this.box(rgb(s.stone, -22), x - half, -4 - y - 1, half, 1);
      this.box(rgb(s.stone, 10), x, -4 - y - 1, half, 1);
      if (y % 6 === 3 && y < body - 4) this.box(rgb(s.stone, -60), x - 1 + (y % 12 === 3 ? 0 : 1), -4 - y - 1, 1, 1);
    }
    // Pyramidion: gold (or bare if worn).
    for (let k = 0; k < 6; k++) { const half = Math.max(0, 3 - Math.floor(k / 2)); this.box(INK, x - half - 1, -4 - body - k - 1, half * 2 + 2, 1); this.box(rgb(s.wear > 0.7 ? s.stone : s.accent, k < 2 ? -10 : 20), x - half, -4 - body - k - 1, half * 2, 1); }
    if (s.glowK) this.glowDot(x - 1, -4 - body * 0.6, 2, 3, clock);
    this.weather(x - 4, -4, 8, body);
  }

  statue(clock: number) {
    const s = this.s, H = s.h, fallen = /fallen/i.test(s.name), chair = /chair|throne/i.test(s.name);
    this.slab(-10, 0, 20, 8, s.stone);
    this.box(rgb(s.stone, -40), -8, -5, 16, 1);
    const fig = s.stone.map((v, i) => Math.round(v * 0.85 + [150, 140, 110][i] * 0.15));
    if (fallen) {
      // The body lies across the plinth; the head rolled away.
      this.slab(-16, -8, 24, 7, fig);
      this.blob(14, -6, 4, fig);
      this.slab(-6, -15, 4, 7, fig);
      this.weather(-16, -8, 24, 7);
      return;
    }
    if (chair) {
      this.slab(-9, -8, 18, 20, s.stone);              // the throne back
      this.slab(-7, -8, 14, 8, fig);                   // lap
      this.slab(-5, -16, 10, 12, fig);                 // body
      this.blob(0, -32, 4, fig);
      this.slab(-12, -8, 3, 12, s.stone); this.slab(9, -8, 3, 12, s.stone);
      this.glowDot(-2, -33, 1, 1, clock); this.glowDot(1, -33, 1, 1, clock);
      this.weather(-9, -8, 18, 20);
      return;
    }
    const body = H - 8;
    this.slab(-4, -8, 3, body * 0.42, fig); this.slab(1, -8, 3, body * 0.42, fig);   // legs
    this.slab(-5, -8 - body * 0.4, 10, body * 0.38, fig);                            // torso
    this.blob(0, -8 - body * 0.86, 3.5, fig);                                        // head
    // Arms: raised, a sword or a staff.
    const top = -8 - body * 0.78;
    if (s.variant === 0) { this.slab(-8, top + 2, 2, 10, fig); this.slab(6, top + 2, 2, 10, fig); this.box(INK, 5, top - 9, 4, 3); }
    else if (s.variant === 1) { this.slab(5, top + 8, 2, 8, fig); this.box(INK, 6, top - 14, 3, 22); this.box(rgb(s.accent), 7, top - 13, 1, 20); }
    else { this.slab(-8, top + 10, 2, 8, fig); this.box(INK, -9, top - 6, 3, body * 0.8); this.box(rgb([120, 90, 60]), -8, top - 5, 1, body * 0.8 - 2); this.glowDot(-9, top - 8, 3, 3, clock); }
    this.weather(-5, -8, 10, body * 0.8);
  }

  ice(clock: number) {
    const s = this.s, H = s.h;
    const n = Math.max(1, s.parts - 1);
    for (let i = n - 1; i >= 0; i--) {
      const x = i === 0 ? 0 : (i % 2 ? -8 : 8), h = i === 0 ? H : H * (0.45 + this.r() * 0.2), w = i === 0 ? 7 : 4;
      for (let y = 0; y < h; y++) {
        const k = y / h, half = Math.max(1, Math.round(w * (k < 0.85 ? 1 - k * 0.25 : (1 - k) / 0.15 * 0.75)));
        this.box(INK, x - half - 1, -y - 1, half * 2 + 2, 1);
        this.box(rgb(s.accent, -34), x - half, -y - 1, half, 1);
        this.box(rgb(s.accent, 18), x, -y - 1, half, 1);
        if ((y + i * 3) % 9 === 0) this.box('#ffffff', x - half + 1, -y - 1, 2, 1);
      }
    }
    // The dark thing frozen inside (some monoliths) or an inner glow.
    if (s.variant === 0) this.box('#3a3a5a', -2, -H * 0.5, 3, 5);
    if (s.glowK) this.glowDot(-1, -H * 0.62, 3, 3, clock);
    // Snowdrift.
    this.box(INK, -14, -4, 28, 4); this.box('#f0f4ff', -13, -3, 26, 3); this.box('#ffffff', -10, -4, 12, 1);
  }

  altar(clock: number) {
    const s = this.s, H = s.h, basalt = [58, 48, 56];
    for (let k = 0; k < 3; k++) this.slab(-16 + k * 4, -k * 5, 32 - k * 8, 5, basalt);
    // Horns or pillars at the corners.
    if (s.variant % 2) { this.slab(-14, -15, 3, 10, basalt); this.slab(11, -15, 3, 10, basalt); }
    else { this.box(INK, -14, -24, 3, 9); this.box(rgb(s.stone, -40), -13, -23, 1, 8); this.box(INK, 11, -24, 3, 9); this.box(rgb(s.stone, -40), 12, -23, 1, 8); }
    // The brazier and its fire.
    this.slab(-6, -15, 12, 4, [80, 64, 60]);
    const f = Math.sin(clock * 9), fh = 6 + Math.round(f * 2);
    this.box(rgb([255, 122, 46]), -4, -19 - fh / 2, 8, fh / 2 + 1);
    this.box(rgb([255, 214, 110]), -2, -19 - fh, 4, fh);
    // Lava cracks down the steps.
    for (let i = 0; i < s.parts; i++) this.box(rgb([255, 122, 46], -20 + 20 * Math.sin(clock * 2 + i)), -10 + i * 7, -9 + (i % 2) * 4, 1, 4);
    // Smoke rising above the altar.
    for (let i = 0; i < 4; i++) {
      const t = (clock * 0.3 + i / 4) % 1, r = 2 + t * 4;
      this.box(`rgba(150,140,146,${(0.7 * (1 - t)).toFixed(3)})`, t * 8 - r + Math.sin(t * 6) * 2, -24 - t * H * 1.1 - r, r * 2, r * 2);
    }
  }
}

// ---- map glyphs (9x9, same palette letters as glyphs.ts) -------------------------------------

const GLYPH: Record<Archetype, string[]> = {
  'ruined-tower': ['...k.k...', '..kgkgk..', '..kgggk..', '..kgygk..', '..kgggk..', '..kgygk..', '..kgggk..', '.kkgggkk.', '.kkkkkkk.'],
  'stone-arch': ['.........', '..kkkkk..', '.kgggggk.', 'kggkkkggk', 'kgk...kgk', 'kgk...kgk', 'kgk...kgk', 'kgk...kgk', 'kkk...kkk'],
  'ancient-tree': ['..kkkkk..', '.kfgffgk.', 'kffgfgffk', 'kfgffffgk', '.kkfnfkk.', '...knk...', '...knk...', '..knnnk..', '.kkkkkkk.'],
  'forest-shrine': ['...kkk...', '.krrrrrk.', 'krrrrrrrk', '.kgkkkgk.', '.kgkykgk.', '.kgkykgk.', '.kgkkkgk.', 'kgggggggk', 'kkkkkkkkk'],
  'crystal-spire': ['....k....', '...kck...', '...kck...', '.k.kck...', 'kck.kck.k', 'kckkcckck', '.kcckckck', 'kgggggggk', 'kkkkkkkkk'],
  'dwarven-gate': ['...kkk...', '..kgggk..', '.kgggggk.', 'kkkyyykkk', 'kgkdddkgk', 'kgkdydkgk', 'kgkdddkgk', 'kgkdddkgk', 'kkkkkkkkk'],
  'lighthouse': ['...kyk...', '..kyyyk..', '...kkk...', '...krk...', '..kwwwk..', '..krrrk..', '..kwwwk..', '.krrrrrk.', 'kkkkkkkkk'],
  'sunken-shrine': ['..kkkkk..', '.kpppppk.', 'kpppppppk', '.kgk.kgk.', '.kgkykgk.', '.kgk.kgk.', 'bbbbbbbbb', 'blbbbblbb', 'bbbbbbbbb'],
  'obelisk': ['....f....', '...kfk...', '...kgk...', '...kgk...', '...kgk...', '..kgggk..', '..kgggk..', '.kgggggk.', 'kkkkkkkkk'],
  'statue': ['...kkk...', '...kgk...', '.kkkgkkk.', 'kgkgggkgk', '...kgk...', '...kgk...', '..kg.gk..', '.kgggggk.', 'kkkkkkkkk'],
  'ice-monolith': ['...kk....', '..klck...', '..kllck..', '..klcck..', 'k.klcck..', 'kckllcck.', 'kckllcck.', 'lllllllll', 'kkkkkkkkk'],
  'smoking-altar': ['...g.g...', '....g....', '...kok...', '..kfofk..', '.kkkkkkk.', '.kdddddk.', 'kdddddddk', 'kdddddddk', 'kkkkkkkkk'],
};
const GC: Record<string, string> = {
  k: '#10121e', w: '#f2e6c8', r: '#d0483c', n: '#7a4a2a', g: '#a8a8b8', d: '#2a2436', y: '#ffe066',
  b: '#5aa8e8', l: '#e8f0ff', o: '#ff8a2a', f: '#ffd040', c: '#7af0e0', p: '#a070e0',
};

/** 9x9 map glyph rows for a landmark's archetype (letters as in glyphs.ts). */
export const landmarkGlyph = (a: Archetype) => GLYPH[a];

/** Draw a landmark's map glyph centred on (x, y); the tree's leaves and the shrine roof take its colours. */
export function drawLandmarkGlyph(ctx: Ctx, s: LandmarkSpec, x: number, y: number) {
  const g = GLYPH[s.archetype];
  const x0 = Math.round(x) - 4, y0 = Math.round(y) - 4;
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const ch = g[r][c];
    if (ch === '.') continue;
    ctx.fillStyle = ch === 'f' && s.archetype === 'ancient-tree' ? rgb(s.accent) : ch === 'r' && (s.archetype === 'forest-shrine' || s.archetype === 'lighthouse') ? rgb(s.accent)
      : ch === 'p' ? rgb(s.accent) : ch === 'c' && s.archetype === 'crystal-spire' ? rgb(s.accent) : GC[ch];
    ctx.fillRect(x0 + c, y0 + r, 1, 1);
  }
}

/**
 * Castle walls on the ground (Todd 2026-12-12: the party walks in through the gate, not through the
 * walls). The huge near castle (horizon.ts CASTLE_NEAR_K) spans about 15 tiles across its curtain wall;
 * two solid stretches either side of the gate, along the camera right like the sprite, leave the
 * gate in the middle (about 4.8 tiles wide) open. Visual only, like every footprint (sidestep.ts).
 */
export const CASTLE_WALL_HALF = 7.6, CASTLE_GATE_HALF = 2.4;
export function castleWalls(cx: number, cy: number, rx: number, ry: number, out: { x: number; y: number; r: number }[]) {
  const len = CASTLE_WALL_HALF - CASTLE_GATE_HALF, r = len / 2;
  for (const s of [-1, 1]) {
    const m = s * (CASTLE_GATE_HALF + r);
    out.push({ x: cx + rx * m, y: cy + ry * m, r });
  }
  return out;
}
