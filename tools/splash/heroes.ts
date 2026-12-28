// The four heroes of the title splash, on a grid twice as fine as the 180x320 scene.
// Heroes stand at x = 0, feet on y = 0, up is negative; "left" and "right" are the viewer's.
import { Fig, hex, ramp, type Pt, type Ramp } from './pixelfig';

export const FW = 112, FH = 136, CX = 56, FEET = 134;
/** The horizon's glow behind the party. */
const RIM = hex('#ffc08a');

// ---- materials: contour, deep shadow, shadow, base, light, highlight
const SKIN = ramp('#6b2b3a #a8503f #d9855c #f6b98a #ffd3a8 #ffe9cc');
const SKIN_TAN = ramp('#5e2836 #934634 #c4744c #e6a274 #f7c194 #ffdfba');
const STEEL = ramp('#232b52 #3f4f86 #6f86b8 #a9bfdf #dbe8f7 #ffffff');
const GOLD = ramp('#5a2410 #94481a #cf7f24 #f4b83c #ffdf72 #fffbd0');
const LEATHER = ramp('#2c1420 #4c2526 #74402f #9c6040 #c48856 #e8b880');
const BOOT = ramp('#1f1020 #36202a #553434 #774c40 #9e6e52 #cc9c74');
const WOOD = ramp('#2e1622 #55291f #7e4428 #a86a38 #d0985a #f0c88c');
const RED = ramp('#3c0a26 #6e1230 #a81f34 #dc3b3a #f76a4c #ffa878');
const CRIMSON = ramp('#2a0824 #4d0d2e #7c1636 #aa2238 #d23f42 #f0705a');
const EMBER = ramp('#451022 #7a2220 #b43e1e #e4682a #fb9a40 #ffd07a');       // Mira's hair
const BLUE = ramp('#121a52 #1f3488 #2f5cc0 #4a8ae6 #7cbcfa #c4e8ff');
const GREEN = ramp('#0c2a30 #14493a #22743c #3fa548 #7ccf58 #c4f088');
const MOSS = ramp('#1a2a26 #2c4430 #45643a #68884a #92ac62 #c0d48a');
const TEAL = ramp('#08283e #0f4a5c #178082 #2cb8a6 #6ee4c4 #c6fbe4');
const VIOLET = ramp('#22104e #3c1f86 #6236bc #8c5ae2 #b78af8 #e4c8ff');
const INDIGO = ramp('#120e3a #201c5e #343088 #4f4eb6 #7a80de #b2bcfa');      // Iona's hair
const CREAM = ramp('#5a4058 #94748a #c8b0b4 #ecdccc #fbf3e2 #ffffff');
const BROWN = ramp('#24101e #40201f #623626 #885232 #b07a48 #d8a86c');
const CRYSTAL = ramp('#143a8c #1f6ad0 #3aa8f4 #7cdcff #c4f6ff #ffffff');
const INK = ramp('#1c0f2a #1c0f2a #2c1a3c #4a3050 #ffffff #ffffff');

// ---- faces
interface Iris { d: Ramp; dark: number; mid: number; light: number }
const eyeKey = (i: Iris, skin: Ramp): Record<string, [Ramp, number]> => ({
  k: [INK, 0], K: [INK, 2], w: [CREAM, 4], v: [CREAM, 2], W: [INK, 5],
  d: [i.d, i.dark], i: [i.d, i.mid], l: [i.d, i.light], s: [skin, 2], b: [skin, 1],
});
const GIRL_EYE = ['..kkkk.', '.kkkkkk', 'kkddddk', 'kwWWddw', '.wWWddw', '.wddddw', '.wdiidw', '.wiillw', '..illi.', '..ssss.'];
const BOY_EYE = ['.kkkkk.', '.kkkkkk', '.vWWddv', '.wWWddw', '.wddddw', '.wdiidw', '.wiillw', '..iil..', '..sss..'];
const SHUT = ['.......', '.......', '.......', '.......', '.......', 'k.....k', '.kkkkk.', '..sss..'];
const mirror = (rows: string[], keepShine = true) => rows.map(r => {
  const m = [...r].reverse().join('');
  return keepShine ? m.replace('ddWW', 'WWdd') : m;
});
interface Face { x: number; y: number; skin: Ramp; iris: Iris; girl: boolean; blink: boolean; brow: 'soft' | 'keen' | 'sly' | 'calm'; mouth: string[]; hair: Ramp }
/** Eyes, brows, nose, cheeks and mouth; (x, y) is the point between the eyes, at their top. */
function face(f: Fig, o: Face) {
  const key = eyeKey(o.iris, o.skin), open = o.girl ? GIRL_EYE : BOY_EYE, e = o.blink ? SHUT : open;
  f.map(o.x - 12, o.y, e, key); f.map(o.x + 5, o.y, mirror(e), key);
  const brow: Record<Face['brow'], [string[], string[]]> = {
    soft: [['..hhh.', 'hh....'], ['.hhh..', '....hh']],
    keen: [['hhh...', '..hhhh'], ['...hhh', 'hhhh..']],
    sly: [['......', 'hhhhhh'], ['..hhhh', 'hh....']],
    calm: [['.hhhh.', 'h.....'], ['.hhhh.', '.....h']],
  };
  const hk: Record<string, [Ramp, number]> = { h: [o.hair, 1] };
  f.map(o.x - 11, o.y - 4, brow[o.brow][0], hk); f.map(o.x + 6, o.y - 4, brow[o.brow][1], hk);
  const blush: Ramp = o.skin.map((c, i) => i ? [Math.min(255, c[0] + 4), Math.round(c[1] * 0.86), Math.round(c[2] * 0.88)] : c) as Ramp;
  f.map(o.x - 14, o.y + 10, ['bbbb', '.bb.'], { b: [blush, 3] }); f.map(o.x + 10, o.y + 10, ['bbbb', '.bb.'], { b: [blush, 3] });
  f.map(o.x - 1, o.y + 10, ['.s', 'ss'], { s: [o.skin, 2] });
  f.map(o.x - 4, o.y + 13, o.mouth, { k: [o.skin, 0], m: [CRIMSON, 3], w: [CREAM, 5], s: [o.skin, 2] });
}
const SMILE = ['k......k', '.kkkkkk.', '..ssss..'], GRIN = ['kkkkkkk.', '.kwwwwk.', '..kmmk..'], SMIRK = ['......kk', '.kkkkk..', '..sss...'], GENTLE = ['.k....k.', '..kkkk..'];
/** Head: a soft oval, chin a little narrower. (x, y) is its centre. */
function head(f: Fig, x: number, y: number, skin: Ramp, w = 18) {
  f.poly(skin, [[x, y - 18], [x + w - 4, y - 13], [x + w, y], [x + w - 2, y + 9], [x + 9, y + 16], [x, y + 18.5], [x - 9, y + 16], [x - w + 2, y + 9], [x - w, y], [x - w + 4, y - 13]], { round: 5, cast: 4, bias: (px, py) => 0.14 - (px > x + w - 4 ? 0.14 : 0) - (py > y + 15 ? 0.2 : 0) });
}
/** A closed hand round something held. */
function fist(f: Fig, r: Ramp, x: number, y: number, s = 4.6) {
  f.ell(r, x, y, s, s, { round: 4, cast: 1 });
  f.crease(-1, [[x - 2, y], [x + 2, y - 0.5]]); f.crease(-1, [[x - 2, y + 2], [x + 2, y + 2]]);
}
export interface Frame { breath: number; sway: number; blink: boolean }

// ---------------------------------------------------------------- Mira, the Warrior
function warrior(f: Fig, { breath: u, sway: s, blink }: Frame) {
  // crimson cape, blown to the right
  f.dy = -u;
  f.poly(CRIMSON, [[-15, -62, 1], [15, -62, 1], [24, -40], [31 + s, -18], [36 + s * 2, -5 + u, 1], [27 + s, -8 + u], [18 + s, -2 + u, 1], [6, -6 + u], [-8, -2 + u, 1], [-18, -7 + u], [-24, -3 + u, 1], [-21, -34]], { round: 9, bias: (x, y) => (x > 2 ? -0.06 : -0.18) + (y > -14 ? -0.12 : 0) });
  for (const [a, b, c] of [[16, 25, 31], [10, 15, 20], [-15, -18, -20]]) f.crease(-1, [[a, -54], [b, -28], [c + s, -8 + u]]);
  f.crease(1, [[19, -46], [28, -24], [33 + s, -10 + u]]);
  // long hair behind, to the waist
  f.poly(EMBER, [[-17, -92], [17, -92], [23, -72], [21 + s, -52], [25 + s, -36, 1], [16 + s, -41], [12, -34, 1], [0, -44], [-12, -34, 1], [-17, -41], [-25 + s, -37, 1], [-20, -54], [-23, -72]], { round: 8, bias: -0.24 });
  // legs: planted wide
  f.dy = 0;
  f.limb(LEATHER, [[-7, -36, 7], [-10, -20, 5.5], [-11, -12, 5]], { round: 6 });
  f.limb(LEATHER, [[7, -36, 7], [11, -20, 5.5], [13, -12, 5]], { round: 6, bias: -0.1 });
  boots(f, -11, 13, BOOT, RED);
  f.dy = -u;
  // red tunic with a skirt, white shirt at the neck
  f.poly(RED, [[-12, -40, 1], [12, -40, 1], [18, -25, 1], [10, -22], [5, -26, 1], [0, -21], [-6, -26, 1], [-10, -22], [-17, -25, 1]], { round: 6 });
  for (const x of [-9, 1, 10]) f.crease(-1, [[x, -37], [x * 1.25, -27]]);
  f.poly(RED, [[-13, -62], [0, -64], [13, -62], [13, -52], [11, -39, 1], [-11, -39, 1], [-13, -52]], { round: 8 });
  f.poly(CREAM, [[-6, -63, 1], [6, -63, 1], [0, -52, 1]], { round: 3, cast: 0 });
  // breastplate strap, belt and buckle
  f.poly(LEATHER, [[-12, -58, 1], [-8, -60, 1], [12, -44, 1], [11, -39, 1]], { round: 3, cast: 1 });
  f.poly(LEATHER, [[-12.5, -42, 1], [12.5, -42, 1], [13, -36.5, 1], [-13, -36.5, 1]], { round: 3, cast: 1 });
  f.poly(GOLD, [[-4, -43, 1], [4, -43, 1], [4, -35.5, 1], [-4, -35.5, 1]], { round: 3, cast: 0 }); f.map(-2, -41, ['kkk', 'kkk', 'kkk'], { k: [GOLD, 1] });
  // right arm on the hip
  f.limb(SKIN, [[14, -57, 5], [22, -47, 4.4], [14, -39, 3.8]], { round: 5 });
  f.limb(LEATHER, [[21, -45, 5], [16, -40.5, 4.6]], { round: 4 }); f.crease(1, [[17, -44], [20, -40]]);
  fist(f, SKIN, 12, -38, 4.2);
  // sword arm raised, the blade up and out
  f.limb(SKIN, [[-14, -57, 5], [-24, -48, 4.6], [-30, -58, 4]], { round: 5 });
  f.limb(LEATHER, [[-25.5, -50, 5], [-30, -58, 4.6]], { round: 4 }); f.crease(-1, [[-31, -52], [-24, -55]]);
  sword(f, -31, -62);
  fist(f, SKIN, -31, -62);
  // steel pauldrons with a gold edge
  for (const k of [-1, 1]) {
    f.poly(GOLD, [[k * 8, -65], [k * 15, -67], [k * 21, -61], [k * 20, -53], [k * 14, -51.5], [k * 8, -56]], { round: 5 });
    f.poly(STEEL, [[k * 8, -66], [k * 15, -68], [k * 21, -62], [k * 20, -56], [k * 14, -54], [k * 8, -58]], { round: 7, cast: 0 });
  }
  // head, then the front hair
  const hx = 1, hy = -80;
  head(f, hx, hy, SKIN);
  face(f, { x: hx, y: hy, skin: SKIN, iris: { d: ramp('#3a1014 #6a2414 #9a4a18 #d88a28 #ffc858 #fff0a8'), dark: 1, mid: 2, light: 4 }, girl: true, blink, brow: 'keen', mouth: GRIN, hair: EMBER });
  // swept mane: big clumps leaning right, the fringe cut into them
  f.poly(EMBER, [[17, -100, 1], [29, -101, 1], [25, -95], [34 + s, -90, 1], [26, -86], [31 + s, -78, 1], [22, -76], [17, -82]], { round: 5, bias: -0.14 });
  f.poly(EMBER, [[-20, -76, 1], [-23, -90], [-17, -103], [-6, -110], [4, -113], [14, -119, 1], [13, -112], [25, -114, 1], [21, -106], [25, -98], [24, -86], [22, -76, 1], [17, -86], [13, -79, 1], [8, -89], [1, -78, 1], [-1, -89], [-8, -78, 1], [-9, -88], [-15, -77, 1], [-16, -84]], { round: 6, bias: (x, y) => (x + y * 0.4 < -48 ? 0.12 : 0) - (x > 14 ? 0.1 : 0) });
  for (const [a, b, c, d, e, g] of [[-15, -84, -13, -98, 2, -109], [-8, -84, -4, -98, 12, -112], [1, -84, 4, -97, 20, -109], [9, -87, 13, -96, 22, -102]]) f.crease(-1, [[a, b], [c, d], [e, g]]);
  for (const [a, b, c, d, e, g] of [[-12, -86, -9, -98, 4, -107], [-4, -86, 0, -97, 13, -107], [5, -88, 9, -96, 19, -103]]) f.crease(1, [[a, b], [c, d], [e, g]]);
  // a lock over each shoulder
  for (const k of [-1, 1]) {
    f.poly(EMBER, [[k * 17 + 1, -90, 1], [k * 23 + 1, -84], [k * 24 + 1, -72], [k * 21 + s * 0.5, -60], [k * 24 + s, -44, 1], [k * 18 + s * 0.5, -48], [k * 15 + s * 0.5, -42, 1], [k * 12.5, -54], [k * 14.5 + 1, -66], [k * 15.5 + 1, -78]], { round: 5, bias: k > 0 ? -0.12 : 0.04 });
    f.crease(1, [[k * 19 + 1, -84], [k * 19 + 1, -70], [k * 17 + s * 0.5, -54]]); f.crease(-1, [[k * 21 + 1, -80], [k * 21 + 1, -68], [k * 19 + s * 0.5, -50]]);
  }
}
function sword(f: Fig, x: number, y: number) {
  // broad blade, one bright face and one shaded, leaning out a little
  const tip: Pt = [x - 9, y - 58, 1];
  f.poly(STEEL, [[x - 5.5, y - 7, 1], [x + 3.5, y - 8, 1], [x - 3, y - 49, 1], tip, [x - 12, y - 48, 1]], { round: 2, cast: 1, bias: (px, py) => (px - x + 1 + (y - 7 - py) * 0.165 < 0 ? 0.32 : -0.24) });
  f.crease(-2, [[x - 1, y - 9], [x - 7, y - 46]]);
  f.poly(GOLD, [[x - 11, y - 10, 1], [x - 7, y - 8], [x + 6, y - 10], [x + 11, y - 13, 1], [x + 9, y - 6], [x, y - 4], [x - 9, y - 4]], { round: 3 });
  f.ell(ramp('#4c0a30 #8c1038 #cc2048 #f4506a #ff90a0 #ffe0e4'), x - 0.5, y - 7, 2.4, 2.4, { round: 2, cast: 0 });
}
function boots(f: Fig, l: number, r: number, m: Ramp, cuff: Ramp, plate = false) {
  for (const [x, k] of [[l, -1], [r, 1]]) {
    f.poly(m, [[x - 5.5, -17, 1], [x + 5.5, -17, 1], [x + 6, -8], [x + 6 + (k > 0 ? 3 : 0), -3], [x + 6 + (k > 0 ? 3 : 0), 0, 1], [x - 6 - (k < 0 ? 3 : 0), 0, 1], [x - 6 - (k < 0 ? 3 : 0), -3], [x - 6, -8]], { round: 5 });
    f.crease(-1, [[x - 8, -2], [x + 8, -2]]);
    if (plate) { f.crease(-1, [[x - 6, -8], [x + 6, -8]]); f.crease(-1, [[x - 6, -5], [x + 6, -5]]); }
    f.poly(cuff, [[x - 6.5, -19, 1], [x + 6.5, -19, 1], [x + 6, -14, 1], [x, -12.5, 1], [x - 6, -14, 1]], { round: 3 });
  }
}

// ---------------------------------------------------------------- the Knight
function knight(f: Fig, { breath: u, sway: s, blink }: Frame) {
  f.dy = -u;
  // short blue cape
  f.poly(BLUE, [[-17, -62, 1], [17, -62, 1], [23, -36], [25 + s, -12 + u, 1], [12, -15 + u], [0, -11 + u], [-12, -15 + u], [-24 + s, -12 + u, 1], [-22, -38]], { round: 8, bias: -0.3 });
  f.dy = 0;
  f.limb(STEEL, [[-8, -36, 7.5], [-10, -22, 6], [-10, -12, 5.5]], { round: 6 });
  f.limb(STEEL, [[8, -36, 7.5], [10, -22, 6], [10, -12, 5.5]], { round: 6, bias: -0.12 });
  boots(f, -10, 10, STEEL, GOLD, true);
  for (const x of [-10, 10]) { f.ell(STEEL, x, -23, 6, 5, { round: 5 }); f.px(GOLD, 4, x - 1, -24); f.px(GOLD, 3, x, -24); f.px(GOLD, 3, x - 1, -23); f.px(GOLD, 2, x, -23); }
  f.dy = -u;
  // faulds, tabard, cuirass
  f.poly(STEEL, [[-14, -41, 1], [14, -41, 1], [19, -27, 1], [6, -25, 1], [-6, -25, 1], [-19, -27, 1]], { round: 6 });
  f.crease(-1, [[-17, -33], [17, -33]]);
  f.poly(BLUE, [[-7, -41, 1], [7, -41, 1], [8, -20, 1], [0, -15, 1], [-8, -20, 1]], { round: 5 });
  f.crease(4, [[-6, -21], [0, -18], [6, -21]]);
  f.poly(STEEL, [[-15, -62], [0, -65], [15, -62], [16, -52], [12, -40, 1], [-12, -40, 1], [-16, -52]], { round: 9 });
  f.crease(-1, [[0, -58], [0, -43]]); f.crease(1, [[-1, -58], [-1, -43]]);
  f.poly(BLUE, [[-9, -62, 1], [9, -62, 1], [7, -52], [0, -46, 1], [-7, -52]], { round: 5, cast: 1 });
  f.map(-3, -59, ['..gg..', '..gg..', 'gggggg', 'gggggg', '..gg..', '..gg..', '..gg..'], { g: [GOLD, 4] });
  f.poly(GOLD, [[-13, -42, 1], [13, -42, 1], [13.5, -37.5, 1], [-13.5, -37.5, 1]], { round: 3, cast: 1 });
  // spear planted beside him
  f.limb(STEEL, [[-17, -56, 5.4], [-23, -46, 5], [-28, -44, 4.6]], { round: 5 });
  for (const k of [-1, 1]) {
    f.poly(STEEL, [[k * 8, -66], [k * 17, -69], [k * 25, -62], [k * 25, -53], [k * 16, -50], [k * 9, -56]], { round: 7 });
    f.crease(-1, [[k * 24, -56], [k * 16, -54], [k * 9, -59]]);
    f.crease(1, [[k * 23, -58], [k * 16, -56]]);
  }
  // the heater shield, held in front
  f.limb(STEEL, [[19, -53, 5], [23, -42, 5]], { round: 5 });
  shield(f, 22, -39);
  spear(f, -29, s);
  fist(f, STEEL, -29, -44, 5);
  const hx = 0, hy = -80;
  head(f, hx, hy, SKIN, 17.5);
  face(f, { x: hx, y: hy - 1, skin: SKIN, iris: { d: BLUE, dark: 0, mid: 2, light: 4 }, girl: false, blink, brow: 'calm', mouth: SMILE, hair: WOOD });
  // straw-blond fringe under the open helm
  f.poly(ramp('#4c2418 #8a4a20 #c4822c #ecb84c #ffe084 #fff6c0'), [[-16, -94, 1], [16, -94, 1], [16, -82, 1], [12, -88], [9, -83, 1], [4, -89], [0, -83, 1], [-5, -89], [-9, -83, 1], [-12, -88], [-16, -82, 1]], { round: 4, bias: -0.1 });
  // helm: cheek guards, dome, gold brow
  for (const k of [-1, 1]) f.poly(STEEL, [[k * 13, -90, 1], [k * 21, -92], [k * 22, -78], [k * 18, -66], [k * 12, -62, 1], [k * 14, -72], [k * 15.5, -82]], { round: 5, bias: k > 0 ? -0.12 : 0 });
  f.poly(STEEL, [[-21, -88, 1], [-21, -97], [-13, -107], [0, -110], [13, -107], [21, -97], [21, -88, 1], [10, -91], [0, -92], [-10, -91]], { round: 12 });
  f.crease(1, [[-14, -97], [-10, -103], [-4, -106]]); f.crease(2, [[-15, -96], [-12, -101]]);
  f.poly(GOLD, [[-22, -91, 1], [-10, -95], [0, -96], [10, -95], [22, -91, 1], [22, -86, 1], [10, -90], [0, -91], [-10, -90], [-22, -86, 1]], { round: 3 });
  f.poly(GOLD, [[-3, -111, 1], [3, -111, 1], [4, -92, 1], [0, -87, 1], [-4, -92, 1]], { round: 3 });
  // plume, streaming right
  f.poly(RED, [[-3, -109, 1], [-5, -117], [2, -124], [13, -125], [24 + s, -119], [31 + s * 2, -108], [32 + s * 2, -97, 1], [27 + s, -103], [25 + s, -96, 1], [20, -105], [15, -102, 1], [11, -109], [3, -108, 1]], { round: 8, bias: 0.04 });
  for (const [a, b, c, d] of [[2, -114, 22, -110], [5, -118, 28, -106], [6, -121, 20, -117]]) f.crease(-1, [[a, b], [(a + c) / 2 + 2, (b + d) / 2 - 3], [c + s, d]]);
  f.crease(1, [[-1, -117], [6, -122], [16, -121]]);
}
function spear(f: Fig, x: number, s: number) {
  f.poly(WOOD, [[x - 1.5, -112, 1], [x + 1.5, -112, 1], [x + 1.5, f.dy * -1, 1], [x - 1.5, f.dy * -1, 1]], { round: 2 });
  f.poly(RED, [[x, -110, 1], [x + 8, -108 - s], [x + 21 + s, -110, 1], [x + 15 + s, -104], [x + 20 + s, -98, 1], [x + 8, -97 - s], [x, -96, 1]], { round: 5 });
  f.crease(-1, [[x + 2, -103], [x + 9, -102 - s], [x + 14, -104]]);
  f.poly(GOLD, [[x - 3, -114, 1], [x + 3, -114, 1], [x + 2.5, -109, 1], [x - 2.5, -109, 1]], { round: 2 });
  f.poly(STEEL, [[x, -131, 1], [x + 5.5, -121], [x + 2.5, -113, 1], [x - 2.5, -113, 1], [x - 5.5, -121]], { round: 2, bias: px => px < x ? 0.32 : -0.22 });
}
function shield(f: Fig, x: number, y: number) {
  const s = (k: number): Pt[] => [[x - 14 * k, y - 15 * k, 1], [x, y - 17.5 * k], [x + 14 * k, y - 15 * k, 1], [x + 13.5 * k, y + 2 * k], [x, y + 19 * k, 1], [x - 13.5 * k, y + 2 * k]];
  f.poly(GOLD, s(1), { round: 4, cast: 3 });
  f.poly(BLUE, s(0.8), { round: 9, cast: 0, bias: 0.04 });
  f.poly(STEEL, [[x - 2.5, y - 13, 1], [x + 2.5, y - 13, 1], [x + 2.5, y + 10, 1], [x, y + 14, 1], [x - 2.5, y + 10, 1]], { round: 3, cast: 1, contour: false });
  f.poly(STEEL, [[x - 10, y - 5, 1], [x + 10, y - 5, 1], [x + 10, y, 1], [x - 10, y, 1]], { round: 3, cast: 1, contour: false });
  f.ell(GOLD, x, y - 2.5, 4, 4, { round: 4, cast: 1 });
}

// ---------------------------------------------------------------- the Rogue
function rogue(f: Fig, { breath: u, sway: s, blink }: Frame) {
  f.dy = -u;
  f.poly(GREEN, [[-15, -60, 1], [15, -60, 1], [22, -40], [27 + s, -22 + u, 1], [19 + s, -24 + u], [14, -14 + u, 1], [4, -22 + u], [-6, -15 + u, 1], [-14, -24 + u], [-24 + s, -19 + u, 1], [-21, -40]], { round: 8, bias: -0.3 });
  f.dy = 0;
  // weight on one leg, the other out to the side
  f.limb(MOSS, [[-6, -35, 6.8], [-8, -21, 5.4], [-7, -11, 4.8]], { round: 6 });
  f.limb(MOSS, [[7, -35, 6.8], [14, -21, 5.4], [15, -11, 4.8]], { round: 6, bias: -0.1 });
  boots(f, -7, 15, BOOT, LEATHER);
  f.dy = -u;
  f.poly(BROWN, [[-12, -40, 1], [12, -40, 1], [16, -26, 1], [3, -29], [0, -34, 1], [-3, -28], [-15, -25, 1]], { round: 5 });
  f.poly(BROWN, [[-12, -61], [0, -62], [12, -61], [13, -51], [10, -39, 1], [-10, -39, 1], [-13, -51]], { round: 8 });
  f.crease(-1, [[0, -52], [0, -42]]);
  for (const y of [-51, -48, -45]) { f.px(GOLD, 4, -3, y); f.px(GOLD, 3, 2, y); }
  f.poly(LEATHER, [[-12, -42, 1], [11, -42, 1], [13, -36.5, 1], [-13, -36.5, 1]], { round: 3 });
  f.poly(LEATHER, [[3, -40, 1], [11, -40, 1], [12, -31], [7, -29], [3, -31]], { round: 4 }); f.px(GOLD, 4, 7, -36); f.px(GOLD, 3, 7, -35);
  f.poly(GOLD, [[-6, -42.5, 1], [0, -42.5, 1], [0, -36, 1], [-6, -36, 1]], { round: 2, cast: 0 }); f.map(-4, -41, ['kk', 'kk', 'kk'], { k: [GOLD, 1] });
  // left arm raised with a dagger, right one low and reversed
  f.limb(GREEN, [[-13, -56, 5], [-22, -47, 4.6]], { round: 5 });
  f.limb(LEATHER, [[-22, -47, 4.8], [-27, -58, 4.2]], { round: 4 }); f.crease(1, [[-26, -51], [-22, -53]]);
  dagger(f, -28, -61, -0.18, 1);
  fist(f, SKIN_TAN, -28, -61, 4.3);
  f.limb(GREEN, [[13, -56, 5], [20, -46, 4.6]], { round: 5, bias: -0.08 });
  f.limb(LEATHER, [[20, -46, 4.8], [25, -37, 4.2]], { round: 4 });
  dagger(f, 26, -34, 0.35, -1);
  fist(f, SKIN_TAN, 26, -34, 4.3);
  const hx = -1, hy = -78;
  // the hood's lining, the face, then the hood round it
  f.poly(GREEN, [[-20, -84], [-10, -100], [8, -100], [19, -84], [17, -64], [0, -58], [-18, -64]], { round: 6, bias: -0.7 });
  head(f, hx, hy, SKIN_TAN, 16.5);
  face(f, { x: hx, y: hy - 1, skin: SKIN_TAN, iris: { d: ramp('#0c2a24 #125038 #1f8a4c #54c860 #a4f080 #e4ffc4'), dark: 0, mid: 2, light: 4 }, girl: false, blink, brow: 'sly', mouth: SMIRK, hair: BROWN });
  f.poly(BROWN, [[-17, -92, 1], [-10, -99, 1], [8, -99, 1], [15, -92, 1], [16, -80, 1], [13, -86], [8, -80, 1], [3, -87], [-4, -77, 1], [-7, -86], [-12, -80, 1], [-14, -86], [-17, -78, 1]], { round: 4, bias: 0.05 });
  f.crease(1, [[-8, -88], [-5, -82]]); f.crease(1, [[4, -89], [7, -84]]);
  // teal scarf, tail blowing right
  f.poly(TEAL, [[10, -61, 1], [20, -58 - s], [28 + s, -61 - s], [38 + s, -56, 1], [32 + s, -53], [36 + s, -47, 1], [24, -50 - s], [12, -54, 1]], { round: 4 });
  f.crease(-1, [[13, -57], [22, -55 - s], [30 + s, -56]]);
  f.poly(GREEN, [[-1, -110], [12, -107], [21, -95], [23, -80], [20, -66], [14, -57, 1], [11, -63], [15, -74], [16, -84], [10, -94], [-1, -98], [-12, -94], [-18, -84], [-17, -74], [-13, -63], [-15, -57, 1], [-22, -66], [-25, -80], [-22, -96], [-13, -107]], { round: 9, cast: 3 });
  f.crease(-1, [[-20, -70], [-22, -82], [-17, -96], [-8, -104]]); f.crease(1, [[-21, -86], [-17, -98], [-9, -105]]);
  f.crease(-1, [[18, -68], [20, -82], [14, -97]]);
  f.poly(GREEN, [[-6, -108, 1], [3, -115], [14 + s, -118, 1], [13, -110], [8, -103], [0, -104]], { round: 5, bias: 0.05 });   // the peak
  f.poly(TEAL, [[-16, -63], [-7, -58], [0, -57], [7, -58], [15, -63], [17, -56], [8, -50], [0, -49], [-9, -50], [-18, -56]], { round: 5 });
  f.crease(-1, [[-15, -58], [-5, -54], [5, -53], [14, -57]]); f.crease(1, [[-14, -60], [-6, -56], [2, -56]]);
}
/** (x, y) the hand; lean per row; dir 1 blade up, -1 blade down. */
function dagger(f: Fig, x: number, y: number, lean: number, dir: 1 | -1) {
  const at = (dx: number, dy: number, c: 0 | 1 = 1): Pt => c ? [x + dx + lean * dy, y - dir * dy, 1] : [x + dx + lean * dy, y - dir * dy];
  f.poly(STEEL, [at(-3.4, 6), at(3.4, 6), at(3.2, 20, 0), at(0, 30), at(-3.2, 20, 0)], { round: 2, bias: (px, py) => px < x + lean * dir * (y - py) ? 0.32 : -0.22 });
  f.poly(GOLD, [at(-6, 4), at(6, 4), at(6, 7.5), at(-6, 7.5)], { round: 2 });
}

// ---------------------------------------------------------------- Iona, the Arcanist
function arcanist(f: Fig, { breath: u, sway: s, blink }: Frame) {
  f.dy = -u;
  // long hair down the back, past the waist
  f.poly(INDIGO, [[-17, -92], [17, -92], [23, -72], [23 + s, -50], [27 + s, -28, 1], [18 + s, -33], [13, -25, 1], [0, -36], [-13, -25, 1], [-18 + s, -33], [-26 + s, -28, 1], [-22, -50], [-23, -72]], { round: 8, bias: -0.2 });
  for (const x of [-19, 18]) f.crease(1, [[x, -68], [x * 1.05, -48], [x * 1.15 + s, -34]]);
  f.dy = 0;
  for (const x of [-7, 7]) f.poly(BOOT, [[x - 5, -8, 1], [x + 5, -8, 1], [x + 6, -2], [x + 5, 0, 1], [x - 5, 0, 1], [x - 6, -2]], { round: 4 });
  // robe to the ankles, cream underskirt showing through the split
  f.dy = -u;
  f.poly(CREAM, [[-9, -42, 1], [9, -42, 1], [14, -6 + u, 1], [0, -4 + u], [-14, -6 + u, 1]], { round: 6, bias: -0.12 });
  for (const x of [-5, 0, 5]) f.crease(-1, [[x * 0.6, -34], [x * 1.3, -7 + u]]);
  for (const k of [-1, 1]) {
    f.poly(VIOLET, [[k * 1, -43, 1], [k * 11, -43, 1], [k * 16, -26], [k * 23 + s, -5 + u, 1], [k * 15 + s * 0.5, -3 + u], [k * 8, -5 + u, 1], [k * 6, -24]], { round: 7, bias: k > 0 ? -0.1 : 0.03 });
    f.crease(-1, [[k * 9, -37], [k * 14, -20], [k * 17 + s, -6 + u]]);
    f.crease(9, [[k * 22 + s, -7 + u], [k * 15 + s * 0.5, -5 + u], [k * 8, -7 + u]]);
    const hem: Pt[] = [[k * 23 + s, -8 + u, 1], [k * 23.5 + s, -4 + u, 1], [k * 15 + s * 0.5, -2 + u], [k * 7.5, -4 + u, 1], [k * 7.3, -8 + u, 1], [k * 15 + s * 0.5, -6 + u]];
    f.poly(GOLD, hem, { round: 2, cast: 0 });
  }
  f.poly(VIOLET, [[-11, -61], [0, -63], [11, -61], [12, -52], [9, -41, 1], [-9, -41, 1], [-12, -52]], { round: 7 });
  f.poly(CREAM, [[-6, -62, 1], [6, -62, 1], [0, -53, 1]], { round: 3, cast: 1 });
  f.poly(GOLD, [[-10.5, -44, 1], [10.5, -44, 1], [11.5, -39, 1], [-11.5, -39, 1]], { round: 3 });
  f.ell(CRYSTAL, 0, -41.5, 3, 3, { round: 3, cast: 0 });
  // open hand, a spark of magic over it
  f.limb(VIOLET, [[12, -56, 4.6], [19, -46, 5.6], [24, -45, 7]], { round: 5, bias: -0.06 });
  f.poly(GOLD, [[26, -52, 1], [30, -50, 1], [30, -39, 1], [26, -38, 1]], { round: 2, cast: 0 });
  f.poly(SKIN, [[29, -49, 1], [33, -50], [40, -54, 1], [40, -50], [36, -45], [29, -42, 1]], { round: 3 }); f.crease(-1, [[33, -47], [37, -50]]);
  f.map(30, -63 - s, ['....w....', '....w....', '...cwc...', '..cwwwc..', 'wwwwwwwww', '..cwwwc..', '...cwc...', '....w....', '....w....'], { w: [CRYSTAL, 5], c: [CRYSTAL, 3] });
  // staff
  staff(f, -30);
  f.limb(VIOLET, [[-12, -56, 4.6], [-20, -47, 5.6], [-24, -48, 6.6]], { round: 5 });
  f.poly(GOLD, [[-25, -55, 1], [-28, -53, 1], [-28, -42, 1], [-25, -41, 1]], { round: 2, cast: 0 });
  fist(f, SKIN, -30, -48, 4.2);
  const hx = -1, hy = -78;
  head(f, hx, hy, SKIN);
  face(f, { x: hx, y: hy, skin: SKIN, iris: { d: VIOLET, dark: 1, mid: 3, light: 5 }, girl: true, blink, brow: 'soft', mouth: GENTLE, hair: INDIGO });
  // fringe and front locks
  f.poly(INDIGO, [[-21, -94, 1], [19, -94, 1], [18, -68, 1], [13.5, -80], [9, -77, 1], [3, -84], [-3, -77, 1], [-8, -84], [-12, -78, 1], [-14.5, -80], [-20, -68, 1]], { round: 5, bias: 0.04 });
  for (const x of [-10, 0, 10]) f.crease(1, [[x - 2, -90], [x, -84]]);
  for (const k of [-1, 1]) {
    f.poly(INDIGO, [[k * 16 - 1, -90], [k * 20 - 1, -82], [k * 20 - 1, -66], [k * 18 + s * 0.5, -52], [k * 19 + s, -36, 1], [k * 13 + s * 0.5, -46], [k * 12 - 1, -62], [k * 15 - 1, -78]], { round: 5, bias: k > 0 ? -0.1 : 0.06 });
    f.crease(1, [[k * 17 - 1, -80], [k * 16 - 1, -62], [k * 16 + s * 0.5, -48]]);
  }
  // hat: brim, bent cone, band and star
  f.poly(VIOLET, [[-3, -115], [4, -121], [11, -126], [22 + s, -129], [31 + s * 2, -122, 1], [23 + s, -121], [18, -117], [16, -108], [17, -95, 1], [-18, -95, 1], [-13, -106]], { round: 9 });
  f.crease(-1, [[4, -120], [12, -116], [15, -110]]); f.crease(-1, [[10, -125], [17, -121]]); f.crease(1, [[-9, -108], [-2, -115], [8, -122]]);
  f.poly(GOLD, [[-15.5, -104, 1], [0, -100], [15.5, -104, 1], [17, -97, 1], [0, -93], [-17.5, -97, 1]], { round: 3 });
  f.poly(VIOLET, [[-36, -93], [-20, -99], [-16, -98], [0, -94], [16, -98], [21, -99], [35, -92], [24, -88], [0, -86], [-24, -88]], { round: 4, cast: 3 });
  f.crease(1, [[-32, -93], [-19, -96], [-10, -94]]); f.crease(-1, [[-28, -90], [0, -88], [26, -90]]);
  f.map(-5, -105, ['....gg....', '....gg....', '...gwwg...', 'ggggwwgggg', '.ggwwwwgg.', '..gwwwwg..', '..gggggg..', '.ggg..ggg.', '.gg....gg.'], { g: [GOLD, 4], w: [GOLD, 5] });
}
function staff(f: Fig, x: number) {
  f.poly(WOOD, [[x - 1.7, -94, 1], [x + 1.7, -94, 1], [x + 1.7, 0, 1], [x - 1.7, 0, 1]], { round: 2 });
  // gold claws round a crystal
  f.poly(CRYSTAL, [[x, -119, 1], [x + 6.5, -108, 1], [x, -96, 1], [x - 6.5, -108, 1]], { round: 3, bias: (px, py) => px < x ? (py < -108 ? 0.35 : 0.1) : (py < -108 ? -0.05 : -0.3) });
  for (const k of [-1, 1]) f.poly(GOLD, [[x + k, -91, 1], [x + k * 7, -95], [x + k * 10, -103], [x + k * 8, -111, 1], [x + k * 7, -103], [x + k * 4, -98], [x + k, -96, 1]], { round: 2 });
  f.poly(GOLD, [[x - 3, -95, 1], [x + 3, -95, 1], [x + 2.5, -89, 1], [x - 2.5, -89, 1]], { round: 2 });
}

const PARTY = [warrior, knight, rogue, arcanist];
/** Breath frame 0-3 (up a pixel, two, and back down), hair and cloth trailing a frame behind. */
export function splashHero(who: number, frame: number, blink: boolean): Uint8ClampedArray {
  const f = new Fig(FW, FH, CX, FEET);
  PARTY[who](f, { breath: [0, 1, 2, 1][frame & 3], sway: [0, 0, 1, 1][frame & 3], blink });
  return f.finish(RIM);
}
