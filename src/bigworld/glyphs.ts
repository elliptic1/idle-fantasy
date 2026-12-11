// Pixel-art map symbols (design §11.1, world rev 7): one 9x9 glyph per kind of place (towns by tier),
// a '?' for places only heard of, and a danger ring coloured against the party's power. Drawn with
// fillRect only, so they stay crisp at any canvas scale.
import type { PlaceTier } from './places';
import { displayLevel, levelOf } from './gen';

const C: Record<string, string> = {
  k: '#10121e', w: '#f2e6c8', r: '#d0483c', n: '#7a4a2a', g: '#a8a8b8', d: '#2a2436', y: '#ffe066',
  b: '#5aa8e8', l: '#e8f0ff', o: '#ff8a2a', f: '#ffd040', c: '#7af0e0', p: '#a070e0', s: '#e8d8a0',
};

const G: Record<string, string[]> = {
  hamlet: [
    '.........',
    '....k....',
    '...krk...',
    '..krrrk..',
    '.krrrrrk.',
    '..kwwwk..',
    '..kwnwk..',
    '..kkkkk..',
    '.........',
  ],
  town: [
    '.k.......',
    'kyk......',
    'kgk..k...',
    'kgk.krk..',
    'kgkkrrrk.',
    'kgkrrrrrk',
    'kgkkwwwk.',
    'kgkkwnwk.',
    'kkkkkkkk.',
  ],
  city: [
    'k.k...k.k',
    'kgk...kgk',
    'kgkkkkkgk',
    'kgkrrrkgk',
    'kggkrkggk',
    'kgggggggk',
    'kgggkgggk',
    'kgggngggk',
    'kkkkkkkkk',
  ],
  castle: [
    '....kr...',
    '....kkr..',
    '.k.kgk.k.',
    '.kgkgkgk.',
    '.kgggggk.',
    '.kgkgkgk.',
    '.kggnggk.',
    '.kggnggk.',
    '.kkkkkkk.',
  ],
  port: [
    '....k....',
    '...klk...',
    '....k....',
    '..kkkkk..',
    '....k....',
    '.k..k..k.',
    '.kl.k.lk.',
    '..kllllk.',
    '...kkkk..',
  ],
  dungeon: [
    '.........',
    '...kkk...',
    '..kgggk..',
    '.kggdggk.',
    '.kgdddgk.',
    '.kgdddgk.',
    '.kgdddgk.',
    'kkkkkkkkk',
    '.........',
  ],
  cave: [
    '.........',
    '...kkk...',
    '..knnnk..',
    '.knnnnnk.',
    'knnkkknnk',
    'knkdddknk',
    'kndddddnk',
    'kkkkkkkkk',
    '.........',
  ],
  tower: [
    '...kkk...',
    '...kpk...',
    '..kgggk..',
    '..kgkgk..',
    '..kgggk..',
    '..kgkgk..',
    '..kgggk..',
    '.kkgngkk.',
    '.kkkkkkk.',
  ],
  shrine: [
    '....c....',
    '...kck...',
    '..kkkkk..',
    '.kwwwwwk.',
    '..kw.wk..',
    '..kw.wk..',
    '..kw.wk..',
    '.kkkkkkk.',
    '.........',
  ],
  ruins: [
    '.........',
    '.k.......',
    'kgk...k..',
    'kgk..kgk.',
    'kgk..kgk.',
    'kgk.kkgk.',
    'kgkkggkgk',
    'kkkkkkkkk',
    '.........',
  ],
  volcano: [
    '...f.f...',
    '....o....',
    '...kok...',
    '..knonk..',
    '..knnnk..',
    '.knnonnk.',
    'knnnnnnnk',
    'kkkkkkkkk',
    '.........',
  ],
  // Fairy springs / oases (springs.ts): a pool with a fairy's sparkle over it.
  spring: [
    '....y....',
    '...yly...',
    '....y....',
    '.........',
    '..kkkkk..',
    '.kbbcbbk.',
    'kbcbbbcbk',
    '.kkkkkkk.',
    '.........',
  ],
  // Castle camps (camps.ts): a striped tent under a pennant.
  camp: [
    '....kr...',
    '....krr..',
    '....k....',
    '...kok...',
    '..kowok..',
    '.kowdwok.',
    'kowdddwok',
    'kkkkkkkkk',
    '.........',
  ],
  // t391u: a reason to go (the next armory, a quest, the chosen destination).
  goal: [
    '...kkk...',
    '..kyyyk..',
    '..kyyyk..',
    '..kyyyk..',
    '...kyk...',
    '...kyk...',
    '...kkk...',
    '...kyk...',
    '...kkk...',
  ],
  rumour: [
    '..kkkkk..',
    '.kyyyyyk.',
    '.kyk.kyk.',
    '..k.kyyk.',
    '...kyyk..',
    '...kyk...',
    '...kkk...',
    '...kyk...',
    '...kkk...',
  ],
  sight: [
    '.........',
    '.........',
    '....k....',
    '...kyk...',
    '..kyyyk..',
    '...kyk...',
    '....k....',
    '.........',
    '.........',
  ],
};

/** Glyph name for a kind of place (towns by tier). */
export function glyphName(kind: string, tier?: PlaceTier) {
  if (kind === 'town') return tier === 'city' ? 'city' : tier === 'hamlet' ? 'hamlet' : 'town';
  return G[kind] ? kind : 'sight';
}

/** Draw a glyph centred on (x, y). `tint` replaces the yellow of the minor-sight diamond. */
export function drawGlyph(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, tint?: string, scale = 1) {
  const g = G[name] ?? G.sight;
  if (scale !== 1) {
    // Whole-pixel blocks (t384u: close up, places grow with the zoom and stay crisp).
    const s = Math.max(1, Math.round(scale)), x1 = Math.round(x) - 4 * s - (s >> 1), y1 = Math.round(y) - 4 * s - (s >> 1);
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
      const ch = g[r][c];
      if (ch === '.') continue;
      ctx.fillStyle = ch === 'y' && tint && name === 'sight' ? tint : C[ch];
      ctx.fillRect(x1 + c * s, y1 + r * s, s, s);
    }
    return;
  }
  const x0 = Math.round(x) - 4, y0 = Math.round(y) - 4;
  for (let r = 0; r < 9; r++) {
    const row = g[r];
    for (let c = 0; c < 9; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      ctx.fillStyle = ch === 'y' && tint && name === 'sight' ? tint : C[ch];
      ctx.fillRect(x0 + c, y0 + r, 1, 1);
    }
  }
}

/** A glyph's shape in one colour (2026-12-10: places under the World Map's clouds show only this). */
export function drawSilhouette(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, color: string, scale = 1) {
  const g = G[name] ?? G.sight;
  const s = Math.max(1, Math.round(scale)), x1 = Math.round(x) - 4 * s - (s > 1 ? s >> 1 : 0), y1 = Math.round(y) - 4 * s - (s > 1 ? s >> 1 : 0);
  ctx.fillStyle = color;
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (g[r][c] !== '.') ctx.fillRect(x1 + c * s, y1 + r * s, s, s);
}

/** A 1-pixel ring (midpoint circle), for danger rings and the selection pulse. */
export function pixelRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  cx = Math.round(cx); cy = Math.round(cy);
  ctx.fillStyle = color;
  let x = r, y = 0, err = 1 - r;
  while (x >= y) {
    for (const [a, b] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]]) ctx.fillRect(cx + a, cy + b, 1, 1);
    y++;
    if (err < 0) err += 2 * y + 1;
    else { x--; err += 2 * (y - x) + 1; }
  }
}

/**
 * Threat tier (Todd, 2026-12-10): a shown level against the party's own level (levelOf(power)).
 * Easy: at or below the party; Fair: up to +4; Hard: +5 to +10; Deadly: more than +10.
 */
export function threatTier(level: number, partyLv: number) {
  const d = level - partyLv;
  return d <= 0 ? 0 : d <= 4 ? 1 : d <= 10 ? 2 : 3;
}
/** Tier of a danger value against the party's power (shown level vs the party's level). */
export const dangerTier = (placeDanger: number, power: number) => threatTier(displayLevel(placeDanger), levelOf(power));
/** One colour per tier, everywhere (list, card, globe rings, warnings). */
export const DANGER_COLOR = ['#6ad46a', '#e8e060', '#ff9a3a', '#ff4a4a'];
export const DANGER_LABEL = ['Easy', 'Fair', 'Hard', 'Deadly'];
