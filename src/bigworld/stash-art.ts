// The small props a wild stash stands beside (chestSites.ts, Todd 2026-12-13: a chest out in the wilds
// only with a reason to be there): an abandoned cart, a cold campfire, an old grave, a fallen adventurer.
// Pixel art in the chest's scale, drawn at the feet (origin = ground point, y up is negative), like
// art.chest(). Pure canvas drawing; no state.
import { box, ink } from '../art';

type Ctx = CanvasRenderingContext2D;

const WOOD = '#7a5230', WOOD_D = '#4e321c', WOOD_L = '#a2744a';
const IRON = '#5c5c68', IRON_L = '#8c8c9a';
const STONE = '#7c808c', STONE_D = '#4c505c', STONE_L = '#a8acb6';

/** An abandoned cart, tipped on a broken wheel, a torn canvas cover. */
function cart(ctx: Ctx) {
  // Shadow.
  ctx.globalAlpha *= 0.35; box(ctx, ink, -15, -2, 30, 3); ctx.globalAlpha /= 0.35;
  // Bed, tilted down to the left (a broken wheel on that side).
  for (let x = -13; x <= 11; x++) {
    const y = -11 + Math.round((x + 13) * -0.12);
    box(ctx, ink, x, y - 1, 1, 7);
    box(ctx, x % 4 === 0 ? WOOD_D : WOOD, x, y, 1, 5);
    box(ctx, WOOD_L, x, y, 1, 1);
  }
  // Canvas cover, torn.
  box(ctx, ink, -9, -21, 17, 1);
  box(ctx, '#d8ccaa', -8, -20, 15, 6);
  box(ctx, '#b4a682', -8, -15, 15, 1);
  box(ctx, '#3a2a20', -2, -19, 3, 4);   // the tear
  // Shafts lying on the ground.
  box(ctx, ink, 11, -6, 9, 2); box(ctx, WOOD_D, 12, -6, 8, 1);
  // Good wheel (right), broken wheel flat on the ground (left).
  box(ctx, ink, 4, -9, 8, 8); box(ctx, WOOD_D, 5, -8, 6, 6); box(ctx, WOOD_L, 7, -6, 2, 2);
  box(ctx, IRON, 4, -9, 8, 1); box(ctx, IRON, 4, -2, 8, 1);
  box(ctx, ink, -17, -3, 8, 2); box(ctx, WOOD_D, -16, -3, 6, 1);
  // A spilt sack.
  box(ctx, ink, -6, -4, 6, 4); box(ctx, '#c8b080', -5, -4, 4, 3); box(ctx, '#e8d8a8', -1, -2, 3, 1);
}

/** A cold campfire: a ring of stones, charred logs, a wisp of smoke, a bedroll. */
function campfire(ctx: Ctx, clock: number) {
  ctx.globalAlpha *= 0.3; box(ctx, ink, -12, -2, 24, 3); ctx.globalAlpha /= 0.3;
  // Bedroll beside it.
  box(ctx, ink, 4, -5, 12, 5); box(ctx, '#7a3a3a', 5, -4, 10, 3); box(ctx, '#a85a4a', 5, -4, 3, 3);
  // Ring of stones.
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (k / 7) * 2;
    const x = Math.round(-4 + Math.cos(a) * 6), y = Math.round(-3 + Math.sin(a) * 2);
    box(ctx, ink, x - 1, y - 1, 4, 3); box(ctx, STONE, x, y - 1, 2, 2); box(ctx, STONE_L, x, y - 1, 1, 1);
  }
  // Charred logs and ash.
  box(ctx, '#3a3a3a', -8, -4, 8, 2);
  box(ctx, '#2a1c14', -9, -5, 9, 1); box(ctx, '#2a1c14', -7, -3, 7, 1);
  box(ctx, '#c86a2a', -5, -4, 1, 1);   // a last ember
  // A thin wisp of smoke, drifting.
  for (let k = 0; k < 4; k++) {
    const t = (clock * 0.4 + k * 0.25) % 1;
    ctx.globalAlpha *= 0.5 * (1 - t);
    box(ctx, '#c8c8d0', -5 + Math.round(Math.sin(t * 6 + k) * 2), -6 - Math.round(t * 16), 2, 2);
    ctx.globalAlpha /= Math.max(0.01, 0.5 * (1 - t));
  }
}

/** An old grave: a mossy headstone, a mound and a shovel left in it. */
function grave(ctx: Ctx) {
  ctx.globalAlpha *= 0.3; box(ctx, ink, -10, -2, 22, 3); ctx.globalAlpha /= 0.3;
  // Mound.
  box(ctx, ink, -9, -5, 16, 5); box(ctx, '#6a4e34', -8, -4, 14, 4); box(ctx, '#86664a', -7, -4, 10, 1);
  // Headstone.
  box(ctx, ink, -4, -20, 9, 16);
  box(ctx, STONE, -3, -19, 7, 15); box(ctx, STONE_L, -3, -19, 7, 1); box(ctx, STONE_D, 3, -18, 1, 14);
  box(ctx, ink, -3, -20, 7, 1); box(ctx, STONE, -2, -21, 5, 1);   // rounded top
  box(ctx, STONE_D, -1, -16, 3, 1); box(ctx, STONE_D, 0, -17, 1, 4);   // a cross cut in it
  box(ctx, '#5a8a4a', -3, -7, 3, 2); box(ctx, '#5a8a4a', 2, -9, 2, 2);   // moss
  // A shovel stuck in the mound.
  box(ctx, ink, 8, -18, 3, 15); box(ctx, WOOD, 9, -17, 1, 10);
  box(ctx, ink, 7, -8, 5, 5); box(ctx, IRON_L, 8, -7, 3, 3);
}

/** A fallen adventurer: bones, a dented helm, a broken sword and a shield on the ground. */
function fallen(ctx: Ctx) {
  ctx.globalAlpha *= 0.3; box(ctx, ink, -13, -2, 26, 3); ctx.globalAlpha /= 0.3;
  // Shield, propped on its rim.
  box(ctx, ink, -13, -12, 9, 11); box(ctx, '#3a5a9a', -12, -11, 7, 9); box(ctx, '#e8c860', -9, -11, 1, 9); box(ctx, '#e8c860', -12, -7, 7, 1);
  // Skull and bones.
  box(ctx, ink, -3, -7, 6, 6); box(ctx, '#e8e0cc', -2, -6, 4, 4); box(ctx, ink, -1, -5, 1, 1); box(ctx, ink, 1, -5, 1, 1);
  box(ctx, ink, 2, -3, 9, 3); box(ctx, '#e8e0cc', 3, -2, 7, 1);
  box(ctx, '#e8e0cc', 4, -4, 1, 1); box(ctx, '#e8e0cc', 9, -4, 1, 1);
  // Dented helm beside the skull.
  box(ctx, ink, -4, -11, 7, 4); box(ctx, IRON_L, -3, -10, 5, 2); box(ctx, IRON, -3, -8, 5, 1);
  // Broken sword, point down in the ground.
  box(ctx, ink, 10, -16, 3, 15); box(ctx, '#d0d4dc', 11, -11, 1, 9); box(ctx, ink, 8, -12, 7, 2); box(ctx, '#c8a040', 9, -12, 5, 1);
  box(ctx, WOOD_D, 11, -15, 1, 3);
}

/** Draw a stash prop at the current origin (its foot). `clock`: seconds, for the campfire's smoke. */
export function stashProp(ctx: Ctx, prop: 'cart' | 'campfire' | 'grave' | 'fallen', clock = 0) {
  const a = ctx.globalAlpha;
  if (prop === 'cart') cart(ctx);
  else if (prop === 'campfire') campfire(ctx, clock);
  else if (prop === 'grave') grave(ctx);
  else fallen(ctx);
  ctx.globalAlpha = a;
}
