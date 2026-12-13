// Vehicle art (water traversal, 2026-12-11): the canoe, the ship, the airship, the wading water line
// and the makers' portraits. Same pixel language as party.ts boatBack/boatFront (box() rects, ink
// outline), drawn round the party's origin (feet / waterline at y = 0) at hero scale. The heroes sit
// at party.ts boatPose seats (13 px apart), so the fight staging on deck still lines up.
import { box, ink } from '../art';

type Ctx = CanvasRenderingContext2D;

/** Half widths (sprite px): the canoe is a little longer than four seats need; the ship is big. */
export const CANOE_HALF = 36;
export const SHIP_HALF = 60;

/** A filled pixel ellipse (row by row). */
function oval(ctx: Ctx, c: string, cx: number, cy: number, rx: number, ry: number) {
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    if (w > 0) box(ctx, c, cx - w, cy + y, w * 2, 1);
  }
}

// ---- canoe ---------------------------------------------------------------------------------------
/** Canoe back: the far gunwale and the stern/bow tips (drawn before the seated heroes). */
export function canoeBack(ctx: Ctx, clock: number) {
  const bob = Math.round(Math.sin(clock * 2.6) * 0.8);
  const h = CANOE_HALF;
  box(ctx, '#7a4c2a', -h + 6, -8 + bob, h * 2 - 12, 2);           // far gunwale
  box(ctx, ink, -h - 1, -12 + bob, 4, 5); box(ctx, '#b87a44', -h, -11 + bob, 3, 4);   // stern tip
  box(ctx, ink, h - 3, -12 + bob, 4, 5); box(ctx, '#b87a44', h - 3, -11 + bob, 3, 4); // bow tip
}

/** Canoe front: the near hull over the heroes' legs, paddles dipping in turn, and a wake while moving. */
export function canoeFront(ctx: Ctx, clock: number, moving: boolean, seats: number[]) {
  const bob = Math.round(Math.sin(clock * 2.6) * 0.8);
  const h = CANOE_HALF;
  // Hull: long and low, tapering to the tips (birch skin over cedar ribs).
  box(ctx, ink, -h + 2, -7 + bob, h * 2 - 4, 7);
  box(ctx, ink, -h, -9 + bob, 4, 4); box(ctx, ink, h - 4, -9 + bob, 4, 4);
  box(ctx, '#c98c50', -h + 3, -6 + bob, h * 2 - 6, 4);
  box(ctx, '#e0ae70', -h + 3, -6 + bob, h * 2 - 6, 1);
  box(ctx, '#8a5a34', -h + 5, -2 + bob, h * 2 - 10, 1);
  for (let x = -h + 8; x < h - 6; x += 9) box(ctx, '#a06a3a', x, -5 + bob, 1, 3);   // ribs showing through
  // Paddles: each hero strokes in turn, alternating sides (the blade dips in front of the hull).
  seats.forEach((sx, i) => {
    const ph = clock * (moving ? 4.2 : 1.2) + i * Math.PI / 2;
    const s = Math.sin(ph), side = i % 2 ? 1 : -1;
    const bx = sx + side * 4 + Math.round(s * 3), by = -10 + bob + Math.round(Math.max(0, s) * 4);
    box(ctx, '#5e3c22', bx, by - 6, 1, 9);
    box(ctx, ink, bx - 1, by + 2, 3, 4); box(ctx, '#d8a060', bx, by + 3, 1, 2);
    if (moving && s > 0.7) box(ctx, '#ffffffaa', bx - 2, 0, 5, 1);
  });
  if (moving) {
    const f = Math.floor(clock * 8) & 1;
    box(ctx, '#ffffffbb', h - 1 + f, -1, 4, 1);
    box(ctx, '#ffffff77', -h - 6 - f * 2, 0, 8, 1);
    box(ctx, '#ffffff55', -h - 14 - f * 3, 1, 6, 1);
  }
}

// ---- ship ----------------------------------------------------------------------------------------
/** Ship back: masts, sails, rigging, pennant and the far rail (drawn before the crew on deck). */
export function shipBack(ctx: Ctx, clock: number, moving: boolean) {
  const bob = Math.round(Math.sin(clock * 1.7) * 1.2);
  const h = SHIP_HALF;
  const billow = moving ? 2 : 0;
  // Rigging (thin lines from the mast tops to the bow and stern).
  ctx.save();
  ctx.strokeStyle = '#3a2a20aa'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-14, -78 + bob); ctx.lineTo(-h + 4, -14 + bob);
  ctx.moveTo(-14, -78 + bob); ctx.lineTo(18, -66 + bob);
  ctx.moveTo(18, -66 + bob); ctx.lineTo(h + 6, -16 + bob);
  ctx.stroke();
  ctx.restore();
  // Main mast (aft) and fore mast.
  for (const [mx, top] of [[-14, -80], [18, -68]] as const) {
    box(ctx, ink, mx - 2, top + bob, 4, -top - 8);
    box(ctx, '#7a5236', mx - 1, top + 1 + bob, 2, -top - 10);
  }
  // Sails: square sails stacked on each mast, cream with a crimson band, billowing when under way.
  const sail = (cx: number, y: number, w: number, hh: number) => {
    box(ctx, ink, cx - w / 2 - 1, y - 1 + bob, w + 2, hh + 2);
    box(ctx, '#f4ecd4', cx - w / 2, y + bob, w, hh);
    box(ctx, '#fffaf0', cx - w / 2 + 2, y + 1 + bob, w - 4 - billow, 2);
    box(ctx, '#d9ccab', cx - w / 2, y + hh - 2 + bob, w, 2);
    box(ctx, '#c03a34', cx - w / 2, y + Math.round(hh / 2) - 1 + bob, w, 3);
    box(ctx, '#6e4a2e', cx - w / 2 - 3, y - 2 + bob, w + 6, 2);   // yard
  };
  sail(-14, -74, 34 + billow, 20);
  sail(-14, -50, 40 + billow, 22);
  sail(18, -62, 28 + billow, 16);
  sail(18, -42, 34 + billow, 18);
  // Crow's nest and pennant.
  box(ctx, ink, -19, -84 + bob, 10, 5); box(ctx, '#8a5a34', -18, -83 + bob, 8, 3);
  const wave = Math.floor(clock * 6) % 3;
  box(ctx, '#3c6cb8', -13, -93 + bob, 10 - wave, 3); box(ctx, '#ffd34d', -13, -93 + bob, 3, 3);
  // Jib (triangle to the bowsprit).
  for (let k = 0; k < 14; k++) box(ctx, k === 0 ? ink : '#efe6c8', 22 + k * 2, -62 + k * 3 + bob, 2, Math.max(1, 46 - k * 3 - 34 + 10));
  // Far rail and stern castle.
  box(ctx, '#5e3c22', -h + 6, -14 + bob, h * 2 - 12, 2);
  box(ctx, ink, -h - 2, -26 + bob, 22, 14); box(ctx, '#8a5a34', -h - 1, -25 + bob, 20, 12);
  box(ctx, '#a8703f', -h - 1, -25 + bob, 20, 2);
  box(ctx, '#ffe9a6', -h + 3, -21 + bob, 3, 3); box(ctx, '#ffe9a6', -h + 9, -21 + bob, 3, 3);   // lit stern windows
  // Lantern on the stern post.
  box(ctx, ink, -h - 4, -32 + bob, 4, 6); box(ctx, '#ffd36a', -h - 3, -31 + bob, 2, 4);
}

/** Ship front: the near hull over the crew's legs, gold trim, portholes, bowsprit and bow wake. */
export function shipFront(ctx: Ctx, clock: number, moving: boolean) {
  const bob = Math.round(Math.sin(clock * 1.7) * 1.2);
  const h = SHIP_HALF;
  // Hull: deep and long, the bow lifting forward (right) and the stern squared off.
  box(ctx, ink, -h, -13 + bob, h * 2 + 4, 15);
  box(ctx, ink, h + 2, -17 + bob, 8, 8);
  box(ctx, '#7a4a28', -h + 1, -12 + bob, h * 2 + 2, 13);
  box(ctx, '#9a6236', -h + 1, -12 + bob, h * 2 + 2, 3);
  box(ctx, '#ffd34d', -h + 1, -9 + bob, h * 2 + 2, 1);   // gilt stripe
  box(ctx, '#5a341c', -h + 1, -4 + bob, h * 2 + 2, 1);
  box(ctx, '#4a2a16', -h + 4, -1 + bob, h * 2 - 4, 2);    // waterline shadow
  box(ctx, '#9a6236', h + 2, -16 + bob, 6, 6);
  for (let x = -h + 12; x < h - 6; x += 16) { box(ctx, ink, x, -7 + bob, 4, 3); box(ctx, '#2a3a50', x + 1, -6 + bob, 2, 1); }
  // Bowsprit and figurehead.
  box(ctx, ink, h + 6, -20 + bob, 16, 2); box(ctx, '#8a5a34', h + 7, -20 + bob, 14, 1);
  box(ctx, ink, h + 7, -18 + bob, 4, 5); box(ctx, '#ffd34d', h + 8, -17 + bob, 2, 3);
  // Near rail with posts.
  box(ctx, '#6e4a2e', -h + 2, -16 + bob, h * 2, 2);
  for (let x = -h + 4; x < h; x += 10) box(ctx, '#5e3c22', x, -15 + bob, 1, 3);
  // Bow wake and a long wake astern while under way; a gentle lap at rest.
  const f = Math.floor(clock * 7) & 1;
  if (moving) {
    box(ctx, '#ffffffdd', h + 4 + f, -2, 8, 2); box(ctx, '#ffffff99', h + 10 + f, 0, 6, 1);
    box(ctx, '#ffffffaa', h - 8, 1, 14, 1);
    for (let k = 0; k < 4; k++) box(ctx, '#ffffff66', -h - 8 - k * 9 - f * 2, 1 + (k & 1), 7, 1);
  } else {
    box(ctx, '#ffffff66', -h + 6 + f * 3, 1, 10, 1); box(ctx, '#ffffff66', h - 20 - f * 3, 1, 10, 1);
  }
}

// ---- airship -------------------------------------------------------------------------------------
/** Airship back: the balloon (envelope), its rigging, fins and the far propeller (behind the crew). */
export function airshipBack(ctx: Ctx, clock: number) {
  const bob = Math.round(Math.sin(clock * 1.3) * 1.5);
  const ey = -78 + bob;
  // Envelope: a long oiled-silk balloon with seams and a lit top.
  oval(ctx, ink, 0, ey, 62, 26);
  oval(ctx, '#b8433e', 0, ey, 60, 24);
  oval(ctx, '#d4584e', -4, ey - 6, 52, 14);
  oval(ctx, '#ec8a6e', -10, ey - 13, 30, 5);
  for (const sx of [-36, -12, 12, 36]) box(ctx, '#8e2e2c', sx, ey - Math.round(24 * Math.sqrt(1 - (sx / 60) ** 2)) + 1, 1, Math.round(48 * Math.sqrt(1 - (sx / 60) ** 2)) - 2);
  box(ctx, '#ffd34d', -60, ey - 1, 120, 2);    // gilt band round the middle
  // Tail fins (stern, left).
  box(ctx, ink, -70, ey - 18, 12, 14); box(ctx, '#3c6cb8', -69, ey - 17, 10, 12);
  box(ctx, ink, -70, ey + 6, 12, 12); box(ctx, '#3c6cb8', -69, ey + 7, 10, 10);
  // Rigging down to the deck.
  ctx.save();
  ctx.strokeStyle = '#2a2030'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (const [x0, x1] of [[-40, -30], [-14, -12], [14, 12], [40, 30]] as const) { ctx.moveTo(x0, ey + 20); ctx.lineTo(x1, -14 + bob); }
  ctx.stroke();
  ctx.restore();
  // Far propeller (behind the gondola, at the stern).
  prop(ctx, -44, -16 + bob, clock, true);
  // Far rail of the deck.
  box(ctx, '#5e3c22', -34, -14 + bob, 68, 2);
}

/** A propeller on a short boom: blades blur round. */
function prop(ctx: Ctx, x: number, y: number, clock: number, far = false) {
  box(ctx, ink, x, y - 1, 10, 3); box(ctx, '#8a8a96', x + 1, y, 8, 1);
  const f = Math.floor(clock * 24) % 3;
  const c = far ? '#c8c8d0aa' : '#e8e8f0cc';
  if (f === 0) box(ctx, c, x - 2, y - 9, 2, 19);
  else if (f === 1) { box(ctx, c, x - 3, y - 6, 4, 6); box(ctx, c, x - 1, y + 1, 4, 6); }
  else box(ctx, c, x - 4, y - 1, 6, 3);
  box(ctx, ink, x - 2, y - 1, 3, 3);
}

/** Airship front: the gondola hull over the crew's legs, the near propeller, and puffs of steam. */
export function airshipFront(ctx: Ctx, clock: number) {
  const bob = Math.round(Math.sin(clock * 1.3) * 1.5);
  box(ctx, ink, -38, -12 + bob, 78, 12);
  box(ctx, '#6e4a2e', -37, -11 + bob, 76, 10);
  box(ctx, '#9a6236', -37, -11 + bob, 76, 2);
  box(ctx, '#ffd34d', -37, -7 + bob, 76, 1);
  box(ctx, ink, -30, -2 + bob, 62, 4); box(ctx, '#4a2a16', -29, -2 + bob, 60, 3);   // keel
  for (let x = -30; x < 36; x += 12) { box(ctx, ink, x, -6 + bob, 4, 3); box(ctx, '#ffe9a6', x + 1, -5 + bob, 2, 1); }
  box(ctx, '#6e4a2e', -36, -15 + bob, 74, 2);   // near rail
  prop(ctx, 40, -8 + bob, clock);
  // Steam from the engine stack (stern).
  const t = (clock * 0.8) % 1;
  ctx.globalAlpha *= 1 - t;
  oval(ctx, '#f4f4f8', -46 - Math.round(t * 10), -26 + bob - Math.round(t * 12), 3 + Math.round(t * 3), 2 + Math.round(t * 2));
  ctx.globalAlpha /= Math.max(0.01, 1 - t);
}

/** The airship's shadow on the ground (drawn at the ground point under it; smaller and fainter up high). */
export function airshipShadow(ctx: Ctx, alt: number) {
  ctx.globalAlpha *= 0.35 * (1 - 0.5 * alt);
  oval(ctx, '#000000', 0, 0, Math.round(46 - 12 * alt), Math.round(8 - 2 * alt));
  ctx.globalAlpha /= Math.max(0.01, 0.35 * (1 - 0.5 * alt));
}

// ---- wading --------------------------------------------------------------------------------------
/** Height (sprite px above the feet) of the water line on a wading hero at depth 0..1 (knees to waist). */
export const waterLine = (depth: number) => Math.round(2 + depth * 11);

/** The water round a wading hero: a translucent band at the line, ripples, and a wake while walking. */
export function wadeRing(ctx: Ctx, clock: number, depth: number, moving: boolean, i: number) {
  const y = -waterLine(depth);
  const s = Math.sin(clock * 3 + i * 1.7);
  ctx.globalAlpha *= 0.85;
  oval(ctx, '#4f8fc0', 0, y + 1, 9, 2);
  box(ctx, '#bfe6ff', -7, y, 14, 1);
  const r = 9 + Math.round((clock * 6 + i * 3) % 5);
  box(ctx, '#ffffff88', -r, y + 1 + Math.round(s), 3, 1); box(ctx, '#ffffff88', r - 3, y + 1 - Math.round(s), 3, 1);
  if (moving) { const f = Math.floor(clock * 8 + i) & 1; box(ctx, '#ffffffaa', -12 - f * 2, y + 2, 5, 1); box(ctx, '#ffffffaa', 8 + f * 2, y + 2, 5, 1); }
  ctx.globalAlpha /= 0.85;
}

// ---- makers --------------------------------------------------------------------------------------
/** A 32x32 portrait of a vehicle maker (original designs). */
export function makerPortrait(ctx: Ctx, id: 'canoe' | 'ship' | 'airship') {
  const px = (c: string, r: number[][]) => { for (const [x, y, w, h] of r) box(ctx, c, x, y, w, h); };
  if (id === 'canoe') {
    px('#3e6a3a', [[7, 4, 18, 3], [9, 2, 14, 3]]);                        // reed hat
    px('#e8b890', [[10, 8, 12, 10]]);                                      // face
    px('#1c1830', [[12, 11, 2, 2], [18, 11, 2, 2]]);
    px('#b06a3a', [[8, 7, 3, 10], [21, 7, 3, 10]]);                        // braids
    px('#6a8a5a', [[8, 18, 16, 10]]);                                      // smock
    px('#c98c50', [[24, 6, 2, 22], [22, 24, 6, 5]]);                      // paddle
  } else if (id === 'ship') {
    px('#2a3a5a', [[7, 4, 18, 4], [10, 2, 12, 3]]);                        // captain's cap
    px('#ffd34d', [[14, 5, 4, 2]]);
    px('#d8a07a', [[10, 9, 12, 9]]);
    px('#1c1830', [[12, 12, 2, 2], [18, 12, 2, 2]]);
    px('#8a5a3a', [[9, 15, 14, 5], [11, 20, 10, 2]]);                      // big beard
    px('#2a3a5a', [[7, 21, 18, 9]]); px('#ffd34d', [[11, 23, 1, 1], [20, 23, 1, 1]]);
  } else {
    px('#6a4a2a', [[8, 5, 16, 5]]);                                        // flying cap
    px('#9ad0f0', [[9, 6, 5, 3], [18, 6, 5, 3]]); px('#1c1830', [[8, 6, 16, 1]]);   // goggles
    px('#f0c8a0', [[10, 10, 12, 9]]);
    px('#1c1830', [[12, 13, 2, 2], [18, 13, 2, 2]]);
    px('#d04060', [[14, 17, 4, 1]]);
    px('#b8433e', [[6, 20, 20, 9]]); px('#f4ecd4', [[14, 20, 4, 9]]);      // scarf and coat
  }
}
