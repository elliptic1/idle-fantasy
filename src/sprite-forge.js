// Procedural gear icons and names, grown from design/sprite-forge.html.
//
// Every level of every item has its own look and name, forever:
// - Looks: seeded by item line (save seed + slot) + type + rarity tier + level, so the same
//   item at the same level always draws the same pixels, and every level rerolls the
//   silhouette parts (blade/head/guard/pommel, staff tops, shield shapes, armor style and
//   pauldrons, cloak length/hem/clasp, ring band and stone) within its tier's pools. Palettes
//   mix fixed ramps with generated ones (any hue), engraved runes grow with level, and from
//   level 1000 every item gets a glow. A safety net guarantees a level never draws exactly
//   like the level before it. No level cap (1.0 froze at 999 and changed every 5 levels).
// - Names: see makeName(): a permutation over tiered word pools guarantees one item line
//   never repeats a name for over a million levels, and a Mk numeral covers the rest.
// The design page's reference pixels are no longer reproduced (Todd asked for this change).
// ---------- constants ----------
const N = 24, C = N - 1, CX = 11;
const LEVEL_TIERS = [1, 5, 10, 25, 50, 100, 200, 500];
const LOOK_EVERY = 5;
const TYPES = ['sword', 'dagger', 'axe', 'spear', 'staff', 'shield', 'helmet', 'armor', 'ring', 'cloak'];
const OUTLINE = '#140e1e';

// palettes: [dark, mid, light, shine]
const PAL = {
  bronze: ['#4a2610', '#8f5224', '#c98a3e', '#f2c47c'],
  iron: ['#33363f', '#636976', '#959dab', '#cdd3dc'],
  steel: ['#2c3c52', '#58738f', '#97b2ca', '#e2eef8'],
  silver: ['#4e5872', '#949fb8', '#cbd4e6', '#ffffff'],
  gold: ['#6e4006', '#b8820e', '#eec22c', '#fff2a0'],
  azure: ['#16306e', '#2a64c8', '#5ca8f6', '#c8f0ff'],
  crimson: ['#4e0816', '#981630', '#dc3c4e', '#ffb4b0'],
  obsidian: ['#100a1c', '#2a2042', '#56467c', '#a492d4'],
  crystal: ['#2a6488', '#56bcd6', '#a6eef0', '#ffffff'],
  flint: ['#2e2c34', '#5c5a66', '#8e8c98', '#c6c4cc'],
  wood: ['#3a210e', '#6a401e', '#966432', '#c48e56'],
  leather: ['#36190e', '#66321e', '#924e2c', '#bc7848'],
  bone: ['#5e5038', '#a8946c', '#dcceA6', '#fffaf0'],
  feather: ['#5c6280', '#a6aecb', '#e2e7f6', '#ffffff'],
  leaf: ['#123a14', '#246e22', '#46a836', '#9ee070'],
  cloth_red: ['#4e0c0c', '#9a1e1e', '#d63e3e', '#f88a7a'],
  cloth_blue: ['#0e1856', '#1e3e9e', '#3e70de', '#92b8ff'],
  cloth_green: ['#0c3618', '#1c6c2e', '#36a44c', '#92de8a'],
  cloth_purple: ['#280c48', '#56208c', '#8e4ecc', '#d0a2ff'],
  ruby: ['#5a0010', '#bc0e2e', '#ff4060', '#ffd6dc'],
  sapphire: ['#081868', '#1846d0', '#4a90ff', '#d6eaff'],
  emerald: ['#044420', '#0e9c3e', '#3ee070', '#d4ffe0'],
  amethyst: ['#360856', '#7c1ebe', '#c060ff', '#f2d6ff'],
  topaz: ['#663600', '#dc8600', '#ffc830', '#fff2b4'],
  diamond: ['#56789a', '#a6cef0', '#e6f8ff', '#ffffff'],
  el_fire: ['#7a1600', '#e04600', '#ffa020', '#fff27a'],
  el_ice: ['#184688', '#56a6e8', '#a8e8ff', '#ffffff'],
  el_storm: ['#584600', '#ccae00', '#fff040', '#ffffff'],
  el_shadow: ['#1a0830', '#481a80', '#9050e0', '#e4c6ff'],
  el_holy: ['#7c5c1c', '#e4c45c', '#fff4b0', '#ffffff'],
  el_venom: ['#183808', '#3e9e16', '#8ee03e', '#e8ffb0'],
  copper: ['#4a1e12', '#94442a', '#d07a4a', '#f6b88a'],
  darkiron: ['#1e1e26', '#3e404c', '#666a7a', '#a0a4b4'],
  brass: ['#4c3812', '#8e6e22', '#c8a444', '#f2dc8e'],
  mithril: ['#3a5a6a', '#78a8b8', '#b8e2ea', '#f4ffff'],
  rosegold: ['#5a2a2a', '#a8605a', '#e09c8c', '#ffe0d4'],
};
const ELEMENTS = {
  fire:   { glow: '#ff6a1a', gem: 'ruby',     adj: ['Blazing', 'Infernal', 'Cinderborn'], first: ['Ember', 'Cinder', 'Pyre', 'Ash', 'Sunfire'] },
  ice:    { glow: '#7fe4ff', gem: 'sapphire', adj: ['Frostbound', 'Glacial', 'Rimeforged'], first: ['Frost', 'Rime', 'Winter', 'Glacier', 'Hoar'] },
  storm:  { glow: '#fff35a', gem: 'topaz',    adj: ['Thundering', 'Stormforged', 'Crackling'], first: ['Storm', 'Thunder', 'Gale', 'Spark', 'Tempest'] },
  shadow: { glow: '#b46bff', gem: 'amethyst', adj: ['Umbral', 'Nightborn', 'Hollow'], first: ['Dusk', 'Night', 'Void', 'Grave', 'Shade'] },
  holy:   { glow: '#fff6b8', gem: 'diamond',  adj: ['Radiant', 'Hallowed', 'Dawnlit'], first: ['Dawn', 'Halo', 'Bright', 'Star', 'Lumen'] },
  venom:  { glow: '#9dff3a', gem: 'emerald',  adj: ['Venomous', 'Blighted', 'Thorned'], first: ['Thorn', 'Viper', 'Blight', 'Moss', 'Bile'] },
};
const ELEMENT_KEYS = Object.keys(ELEMENTS);
const GEM_KEYS = ['ruby', 'sapphire', 'emerald', 'amethyst', 'topaz'];
const CLOTH_KEYS = ['cloth_red', 'cloth_blue', 'cloth_green', 'cloth_purple'];
const METAL_BY_TIER = [['wood', 'bronze', 'iron', 'copper', 'darkiron'], ['iron', 'bronze', 'copper', 'darkiron', 'brass'], ['steel', 'iron', 'brass', 'darkiron', 'copper'], ['silver', 'steel', 'brass', 'mithril'], ['silver', 'steel', 'mithril', 'rosegold'], ['azure', 'crimson', 'mithril', 'rosegold'], ['obsidian', 'crimson', 'azure', 'mithril'], ['crystal', 'azure', 'obsidian', 'mithril']];
const FIT_BY_TIER = [['iron'], ['bronze', 'iron'], ['iron', 'bronze'], ['gold', 'bronze', 'silver'], ['gold'], ['gold', 'silver'], ['gold', 'obsidian'], ['gold', 'diamond']];
const MAT_WORD = { bronze: 'Bronze', iron: 'Iron', steel: 'Steel', silver: 'Silver', gold: 'Golden', azure: 'Azurite', crimson: 'Crimson', obsidian: 'Obsidian', crystal: 'Crystal', flint: 'Flint', wood: 'Oaken', leather: 'Leather', copper: 'Copper', darkiron: 'Blackiron', brass: 'Brass', mithril: 'Mithril', rosegold: 'Rosegold' };

// ---------- generated palettes: any hue, so colours never run out ----------
const PROC_WORDS = ['Cinnabar', 'Emberite', 'Amberine', 'Sunsteel', 'Verdite', 'Jadeite', 'Tidesteel', 'Azurine', 'Cobaltite', 'Duskite', 'Violium', 'Rosine'];
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 100) / 100; l = clamp(l, 0, 100) / 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
/** A 4-tone ramp (dark, mid, light, shine) for a seeded hue; registered as a material key. */
function procMat(R, kind) {
  const h = R.int(0, 359);
  const sat = kind === 'metal' ? R.int(22, 62) : kind === 'gem' ? R.int(60, 90) : R.int(40, 78);
  const l = kind === 'metal' ? R.int(40, 54) : kind === 'gem' ? R.int(44, 56) : R.int(32, 46);
  const key = `p_${kind}_${h}_${sat}_${l}`;
  if (!PAL[key]) {
    PAL[key] = [hsl(h - 12, sat, l - 27), hsl(h, sat, l), hsl(h + 8, sat - 6, l + 19), hsl(h + 14, sat - 30, Math.min(96, l + 40))];
    RGB[key] = PAL[key].map(hexRgb);
    MAT_WORD[key] = PROC_WORDS[Math.floor(h / 30)];
  }
  return key;
}

// ---------- seeded RNG ----------
function hashStr(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry32(a) { return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function makeRng(key) {
  const f = mulberry32(hashStr(key));
  return { f, int: (a, b) => a + Math.floor(f() * (b - a + 1)), pick: (arr) => arr[Math.floor(f() * arr.length)], chance: (p) => f() < p };
}

// ---------- helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = (x) => Math.round(x * 2) / 2;
function tierOf(level) { let t = 0; LEVEL_TIERS.forEach((L, i) => { if (level >= L) t = i; }); return t; }
function lookIndex(level) { return Math.floor(level / LOOK_EVERY); }

function Grid() { this.m = new Array(N * N).fill(null); this.t = new Int8Array(N * N).fill(-1); this.p = new Int16Array(N * N).fill(-1); this.part = 0; }
Grid.prototype.newPart = function () { return ++this.part; };
Grid.prototype.set = function (x, y, mat, tone) {
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  const i = y * N + x; this.m[i] = mat; this.t[i] = tone == null ? -1 : tone; this.p[i] = this.part;
};
Grid.prototype.clear = function (x, y) { if (x < 0 || y < 0 || x >= N || y >= N) return; const i = y * N + x; this.m[i] = null; this.p[i] = -1; };
Grid.prototype.has = function (x, y) { return x >= 0 && y >= 0 && x < N && y < N && this.m[y * N + x] !== null; };

// Diagonal space: weapons run from bottom-left to top-right.
// s = position along the axis (half steps), v = across (negative = upper-left, the lit side).
function diag(fn) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) fn(x, y, (x - y) / 2, x + y - C); }
function d2p(s, v) { return [Math.round((2 * s + v + C) / 2), Math.round((v + C - 2 * s) / 2)]; }
function disc(g, cx, cy, r, mat, toneFn) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) g.set(x, y, mat, toneFn ? toneFn(x, y) : null);
}
function grad(x, y, cx, cy, rx, ry) { const d = (x - cx) / rx * 0.8 + (y - cy) / ry * 0.6; return d < -0.5 ? 3 : d < 0.15 ? 2 : d < 0.65 ? 1 : 0; }
// Gem centered on (x,y): size 1 = dot, 2 = 2x2, 3 = 3x3 cut gem.
function gem(g, x, y, size, mat) {
  g.newPart();
  if (size <= 1) { g.set(x, y, mat, 2); return; }
  if (size === 2) { g.set(x, y, mat, 3); g.set(x + 1, y, mat, 2); g.set(x, y + 1, mat, 2); g.set(x + 1, y + 1, mat, 0); return; }
  const T = [[1, 3, 1], [3, 2, 1], [1, 1, 0]];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) g.set(x - 1 + i, y - 1 + j, mat, T[j][i]);
}

// ---------- item builders ----------
function buildSword(g, c, dagger) {
  const R = c.R, t = c.tier, f = c.f;
  const blade = c.elMat || c.metal;
  const bladeLen = dagger ? 4.5 + r2(f * 3) + R.int(0, 1) * 0.5 : 7 + r2(f * 4) + R.int(0, 2) * 0.5;
  const grip = dagger ? 2.5 : 2.5 + R.int(0, 1) * 0.5;
  const pomLen = t >= 4 ? 1.5 : 1;
  const guardT = t >= 4 && !dagger ? 1.5 : 1;
  const total = pomLen + grip + guardT + bladeLen;
  const s0 = r2(-total / 2), p1 = s0 + pomLen, g0 = p1 + grip, b0 = g0 + guardT;
  let b1 = b0 + bladeLen; if ((2 * b1 + C) % 2 !== 0) b1 -= 0.5;

  let shapes = t === 0 ? ['straight'] : t < 3 ? ['straight', 'taper', 'leaf'] : t < 5 ? ['straight', 'taper', 'leaf', 'broad', 'saber'] : ['broad', 'leaf', 'saber', 'flame', 'taper'];
  if (dagger) shapes = t < 3 ? ['straight', 'taper'] : ['taper', 'leaf', 'saber', 'straight'];
  const shape = R.pick(shapes);
  const baseW = shape === 'broad' ? 2 : (shape === 'straight' && t >= 3 && R.chance(0.5)) ? 2 : 1;
  const fuller = t >= 1 && R.chance(t >= 5 ? 1 : 0.5);
  const serrate = t >= 3 && shape !== 'flame' && R.chance(0.3);
  const wAt = (rel) => shape === 'taper' ? (rel < 0.5 ? 2 : 1) : shape === 'leaf' ? (rel > 0.4 && rel < 0.85 ? 2 : 1) : shape === 'flame' ? 2 : baseW;
  const offAt = (rel) => shape === 'saber' ? -Math.round(2.4 * rel * rel) : shape === 'flame' ? Math.round(Math.sin(rel * Math.PI * 4) * 0.9) * (rel < 0.85 ? 1 : 0) : 0;

  // blade
  g.newPart();
  diag((x, y, s, v) => {
    if (s < b0 || s > b1) return;
    const rel = (s - b0) / (b1 - b0), w = wAt(rel), vv = v - offAt(rel);
    const tipLen = w >= 2 ? 2 : 1.25;
    let allowed = w;
    if (s > b1 - tipLen) allowed = Math.min(w, Math.floor((b1 - s) / tipLen * (w + 1)));
    if (Math.abs(vv) > allowed) return;
    if (serrate && vv === w && rel < 0.8 && ((x - y) % 4 === 0)) return;
    let tone = null;
    if (fuller && w >= 2 && vv === 0 && rel > 0.04 && rel < 0.7) tone = 1;
    if (fuller && w >= 2 && vv === 0 && rel > 0.04 && rel < 0.7 && t >= 7 && (x - y) % 4 === 0) tone = 3;
    g.set(x, y, blade, tone);
  });
  // grip
  g.newPart();
  diag((x, y, s, v) => {
    if (s < p1 || s >= g0 || (v !== -1 && v !== 0)) return;
    if (t === 0) g.set(x, y, 'wood');
    else { const band = (x - y) % 2 === 0; g.set(x, y, c.wrap, v < 0 ? (band ? 3 : 2) : (band ? 1 : 0)); }
  });
  // pommel
  g.newPart();
  const pc = s0 + pomLen / 2 - 0.25; const [px, py] = d2p(pc, 0);
  if (t < 2) diag((x, y, s, v) => { if (s >= s0 && s < p1 && Math.abs(v) <= 1) g.set(x, y, c.fit); });
  else {
    disc(g, px, py, t >= 4 ? 1.9 : 1.5, c.fit);
    if (t >= 3 && t < 4) { g.set(px - 2, py + 2, c.fit); }
  }
  // guard
  g.newPart();
  const gh = dagger ? 2 + (t >= 4 ? 1 : 0) : 2 + Math.round(f * 2) + R.int(0, 1);
  const guards = t === 0 ? ['bar'] : t < 3 ? ['bar', 'up', 'down', 'knob'] : t < 4 ? ['up', 'down', 'knob'] : ['up', 'knob', 'wing', 'wing'];
  const gs = R.pick(guards);
  diag((x, y, s, v) => {
    const av = Math.abs(v); if (av > gh + (gs === 'wing' ? 1 : 0)) return;
    let sh = 0;
    if (gs === 'up' && av >= gh - 1) sh = 0.5;
    if (gs === 'down' && av >= gh - 1) sh = -0.5;
    if (gs === 'wing') sh = Math.floor(av / 2) * 0.5;
    if (s >= g0 + sh && s < g0 + guardT + sh) g.set(x, y, c.fit);
    if (gs === 'knob' && av >= gh - 1 && av <= gh && (s === g0 - 0.5 || s === g0 + guardT)) g.set(x, y, c.fit);
  });
  // gems
  const guardGem = t >= 4 || (t === 3 && R.chance(0.5));
  if (guardGem) {
    const [gx, gy] = d2p(g0 + (guardT - 0.5) / 2, 0);
    gem(g, gx, gy - (t >= 6 && !dagger ? 0 : 1), t >= 6 && !dagger ? 3 : 2, c.gem);
  }
  if (t >= 4) gem(g, px, py - 1, 2, c.gem);
  c.parts = { shape, guard: gs };
  c.hd = { s0, p1, g0, b0, b1, shape, baseW, fuller, serrate, gh, gs, guardT, pomLen, blade, pommel: [px, py], guardGem, dagger };
}

function buildAxe(g, c) {
  const R = c.R, t = c.tier, f = c.f;
  const head = c.elMat || (t === 0 ? 'flint' : c.metal);
  const hb = -9, ht = r2(4.5 + f * 2);
  const hc = ht - 2;
  const L = 4 + Math.round(f * 2.5) + R.int(0, 1);
  const H = 2.5 + r2(f * 1.5) + R.int(0, 1) * 0.5;
  const p = R.pick([1.5, 2, 2.5]);
  const curv = t >= 2 ? R.pick([1, 1.5]) : 1;
  const double = t >= 6 || (t >= 4 && R.chance(0.5));
  const topSpike = t >= 3 && R.chance(0.7);
  // haft
  g.newPart();
  const haftMat = t >= 5 ? 'iron' : 'wood';
  diag((x, y, s, v) => { if (s >= hb && s <= ht && (v === -1 || v === 0)) g.set(x, y, haftMat); });
  if (t >= 1) { g.newPart(); diag((x, y, s, v) => { if (s >= hb + 0.5 && s < hb + 3 && (v === -1 || v === 0)) g.set(x, y, c.wrap, v < 0 ? ((x - y) % 2 ? 3 : 2) : ((x - y) % 2 ? 1 : 0)); }); }
  if (t >= 2) { g.newPart(); diag((x, y, s, v) => { if (s >= hb && s < hb + 0.5 && Math.abs(v) <= 1) g.set(x, y, c.fit); }); }
  // head
  g.newPart();
  // returns 0 = outside, 1 = body, 2 = cutting edge
  const bit = (d, s, LL) => {
    if (d < 1 || d > LL) return 0;
    const hs = 0.5 + (H - 0.5) * Math.pow(d / LL, p);
    const ds = s - hc, dmax = LL - curv * (ds / H) * (ds / H) + 0.3;
    if (Math.abs(ds) > hs || d > dmax) return 0;
    return d > dmax - 1 ? 2 : 1;
  };
  diag((x, y, s, v) => {
    const a = v <= -2 ? bit(-v - 1, s, L) : 0, b = double && v >= 1 ? bit(v, s, L - 1) : 0;
    if (a) g.set(x, y, head, a === 2 ? 3 : null);
    if (b) g.set(x, y, head, b === 2 ? 1 : null);
  });
  g.newPart();
  diag((x, y, s, v) => {
    if (s >= hc - 0.5 && s <= hc + 0.5 && v >= -2 && v <= 1) g.set(x, y, t === 0 ? 'leather' : c.fit);
    if (!double && t < 3 && v >= 1 && v <= 2 && Math.abs(s - hc) <= 0.5) g.set(x, y, c.fit);
    if (!double && t >= 3 && v >= 1 && v <= 3 && Math.abs(s - hc) <= 0.75 - (v - 1) * 0.3) g.set(x, y, head);
  });
  if (topSpike) { g.newPart(); diag((x, y, s, v) => { if (s > ht && s <= ht + 1.5 && (v === 0 || (v === -1 && s <= ht + 1))) g.set(x, y, head); }); }
  if (t >= 4) { const [gx, gy] = d2p(hc, -Math.round(L / 2) - 2); gem(g, gx, gy, t >= 6 ? 3 : 2, c.gem); }
  c.parts = { double, topSpike };
  c.hd = { hb, ht, hc, L, H, p, curv, double, topSpike, head, haftMat };
}

function buildSpear(g, c) {
  const R = c.R, t = c.tier, f = c.f;
  const head = c.elMat || c.metal;
  const tip = 9.5, hl = r2(3 + f * 3) + R.int(0, 1) * 0.5, sh = tip - hl;
  const wmax = t >= 3 && R.chance(0.6) ? 2 : 1;
  const style = t < 2 ? 'leaf' : R.pick(['leaf', 'leaf', 'blade', 'barb']);
  g.newPart();
  diag((x, y, s, v) => { if (s >= -9.5 && s < sh && (v === -1 || v === 0)) g.set(x, y, t >= 5 ? 'obsidian' : 'wood'); });
  g.newPart();
  diag((x, y, s, v) => {
    if (s < sh || s > tip) return;
    const rel = (s - sh) / hl;
    let hw = style === 'blade' ? (rel < 0.7 ? wmax : wmax * (1 - rel) / 0.3) : wmax * 1.4 * (rel < 0.35 ? rel / 0.35 : (1 - rel) / 0.65);
    if (style === 'barb' && rel < 0.25) hw = wmax + 1 - rel * 4;
    if (Math.abs(v) <= Math.round(hw)) g.set(x, y, head);
  });
  g.newPart();
  diag((x, y, s, v) => { if (s >= sh - 1 && s < sh && Math.abs(v) <= 1) g.set(x, y, c.fit); });
  if (t >= 3) { g.newPart(); const wl = 2 + (t >= 5 ? 1 : 0); diag((x, y, s, v) => { if (s >= sh - 1.5 && s < sh - 1 + (Math.abs(v) >= wl ? 0.5 : 0) && Math.abs(v) <= wl) g.set(x, y, c.fit); }); }
  if (t >= 2) { g.newPart(); const [qx, qy] = d2p(sh - 1, 0); [[1, 1], [1, 2], [2, 2], [1, 3], [2, 3], [2, 4]].forEach(([dx, dy]) => g.set(qx + dx, qy + dy, c.cloth)); }
  if (t >= 4) { g.newPart(); diag((x, y, s, v) => { if (s >= -10 && s < -9 && v === 0) g.set(x, y, c.fit); }); const [gx, gy] = d2p(sh - 0.75, 0); gem(g, gx, gy, 2, c.gem); }
  c.parts = { style };
  c.hd = { tip, hl, sh, wmax, style, head };
}

function buildStaff(g, c) {
  const R = c.R, t = c.tier, f = c.f;
  const st = t < 2 ? 5 : t < 5 ? 3.5 : 3;
  g.newPart();
  const shaft = t >= 5 ? c.fit : 'wood';
  const sb = t >= 2 ? -8.5 : -9.5;
  diag((x, y, s, v) => { if (s >= sb && s <= st && (v === -1 || v === 0)) g.set(x, y, shaft); });
  if (t === 0) { g.newPart(); diag((x, y, s, v) => { if ((s === -3 && v === 1) || (s === 1.5 && v === -2)) g.set(x, y, 'wood'); }); }
  if (t >= 2) { g.newPart(); diag((x, y, s, v) => { if ((Math.abs(s + 3) < 0.6 || (s >= sb && s <= sb + 0.5)) && Math.abs(v) <= 1) g.set(x, y, c.fit); }); }
  const orbMat = c.elMat || c.gem;
  let kind = t === 0 ? 'knob' : t === 1 ? 'rod' : t < 4 ? R.pick(['orb', 'crystal']) : R.pick(['orb', 'ring', 'crystal']);
  c.hd = { st, sb, shaft, kind, orbMat, f };
  if (kind === 'knob') {
    g.newPart(); const [hx, hy] = d2p(st + 1, 0); disc(g, hx, hy, 1.6, 'wood');
    g.newPart(); g.set(hx + 2, hy - 1, 'leaf', 2); g.set(hx + 3, hy - 2, 'leaf', 3); g.set(hx + 2, hy - 2, 'leaf', 1);
  } else if (kind === 'rod') {
    g.newPart(); diag((x, y, s, v) => { if (s >= st - 0.5 && s <= st + 0.5 && Math.abs(v) <= 1) g.set(x, y, c.fit); });
    const [hx, hy] = d2p(st + 1.5, 0); gem(g, hx - 1, hy, 2, orbMat);
  } else if (kind === 'orb') {
    const r = 1.6 + f * 1.4; const [hx, hy] = d2p(st + r + 0.75, 0);
    g.newPart();
    for (let y = hy - 5; y <= hy + 5; y++) for (let x = hx - 5; x <= hx + 5; x++) {
      const dx = x - hx, dy = y - hy, d = Math.hypot(dx, dy);
      if (d > r + 0.4 && d <= r + 1.4 && (dy - dx) >= -r * (t >= 5 ? 1.2 : 0.4)) g.set(x, y, c.fit);
    }
    g.newPart(); disc(g, hx, hy, r, orbMat, (x, y) => (x === Math.round(hx - r / 2) && y === Math.round(hy - r / 2)) ? 3 : grad(x, y, hx, hy, r, r));
  } else if (kind === 'crystal') {
    g.newPart(); diag((x, y, s, v) => { if (s >= st - 0.5 && s <= st + 0.5 && Math.abs(v) <= 2) g.set(x, y, c.fit); });
    g.newPart(); const len = 2.5 + f * 2.5, w = t >= 5 ? 3 : 2, mid = st + 0.5 + len / 2;
    diag((x, y, s, v) => { if (s > st + 0.5 && s <= st + 0.5 + len && Math.abs(v) <= Math.round(w * (1 - Math.abs(s - mid) / (len / 2 + 0.3)))) g.set(x, y, orbMat); });
  } else { // ring
    const [hx, hy] = d2p(st + 2.8, 0);
    g.newPart();
    for (let y = hy - 5; y <= hy + 5; y++) for (let x = hx - 5; x <= hx + 5; x++) { const d = Math.hypot(x - hx, y - hy); if (d >= 2.2 && d <= 3.4) g.set(x, y, c.fit); }
    gem(g, hx, hy, 3, orbMat);
    if (t >= 5) { g.newPart(); [[-4, -4], [4, 4]].forEach(([dx, dy]) => g.set(hx + Math.sign(dx) * 3 + Math.sign(dx), hy + Math.sign(dy) * 3 + Math.sign(dy), c.fit)); }
  }
  c.parts = { kind };
}

function buildShield(g, c) {
  const R = c.R, t = c.tier, f = c.f;
  const shape = R.pick(t === 0 ? ['round'] : t < 3 ? ['round', 'heater', 'kite'] : ['heater', 'kite', 'tower', 'round']);
  const hw = 6 + Math.round(f * 2) + (shape === 'tower' ? 0 : R.int(0, 1));
  let top = 3, bot = 20, prof;
  if (shape === 'round') { const r = 6 + Math.round(f * 2.5); top = 11 - r; bot = 11 + r; prof = (y) => Math.sqrt(Math.max(0, r * r - (y - 11) * (y - 11))) + 0.35; }
  else if (shape === 'heater') { top = 2; bot = 21; prof = (y) => { const k = (y - top) / (bot - top); if (k < 0.42) return hw - (y === top ? 1 : 0); const q = (k - 0.42) / 0.58; return hw * Math.sqrt(1 - q * q) + 0.2; }; }
  else if (shape === 'kite') { top = 1; bot = 22; prof = (y) => { const k = (y - top) / (bot - top); if (k < 0.2) { const q = (0.2 - k) / 0.2; return hw * Math.sqrt(1 - q * q) + 0.3; } return hw * Math.pow(1 - (k - 0.2) / 0.8, 0.85) + 0.2; }; }
  else { top = 2; bot = 21; prof = (y) => hw - ((y === top || y === bot) ? 1 : 0); }
  const inside = (x, y) => y >= top && y <= bot && Math.abs(x - CX) <= prof(y);
  const rimW = t >= 4 ? 2 : 1;
  const isRim = (x, y) => { for (let d = 1; d <= rimW; d++) if (!inside(x - d, y) || !inside(x + d, y) || !inside(x, y - d) || !inside(x, y + d)) return true; return false; };
  const field = t <= 1 ? 'wood' : t === 2 ? c.metal : t >= 6 ? c.elMat : t === 5 && R.chance(0.5) ? c.metal : c.cloth;
  const rim = t === 0 ? 'iron' : c.fit;
  const cy = Math.round((top + bot) / 2) - (shape === 'round' ? 0 : 1);
  g.newPart();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!inside(x, y) || isRim(x, y)) continue;
    const lx = (x - CX) / hw;
    let tone = lx < -0.45 ? 3 : lx < 0.15 ? 2 : 1;
    if (field === 'wood') tone = Math.abs(x - CX) % 3 === 2 ? 0 : (lx < -0.3 ? 2 : 1);
    if (y > bot - 3 && tone > 1) tone--;
    if (t >= 6 && tone > 0 && (c.el === 'holy' || c.el === 'storm' || c.el === 'ice')) tone--;
    g.set(x, y, field, tone);
  }
  g.newPart();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!inside(x, y) || !isRim(x, y)) continue;
    const stud = t >= 5 && (x + y) % 3 === 0 && (Math.abs(x - CX) > 1);
    g.set(x, y, rim, stud ? 3 : null);
  }
  // emblem
  const emblem = t >= 3 ? R.pick(['cross', 'chevron', 'pale', 'roundel', 'bend', 'saltire']) : 'none';
  if (emblem !== 'none') {
    g.newPart();
    const em = c.fit === 'gold' || t >= 5 ? 'gold' : 'silver';
    for (let y = top + rimW + 1; y <= bot - rimW - 1; y++) for (let x = CX - hw; x <= CX + hw; x++) {
      if (!inside(x, y) || isRim(x, y)) continue;
      const ax = Math.abs(x - CX), dy = y - cy;
      let on = false;
      if (emblem === 'cross') on = ax === 0 || (dy === -2 && ax <= hw - 2);
      if (emblem === 'pale') on = ax <= 1;
      if (emblem === 'chevron') on = (dy + ax === 1 || dy + ax === 2) && ax <= hw - 2;
      if (emblem === 'roundel') on = ax * ax + dy * dy <= 8;
      if (emblem === 'bend') on = Math.abs((x - CX) - dy) <= 1;
      if (emblem === 'saltire') on = Math.abs(ax - Math.abs(dy)) === 0 && ax <= 4;
      if (on) g.set(x, y, em, x < CX ? 3 : 2);
    }
  }
  // boss
  if (t >= 4) { g.newPart(); disc(g, CX, cy, 2.3, c.fit); gem(g, CX, cy, 3, c.gem); }
  else if (t <= 2 || emblem === 'pale') { g.newPart(); disc(g, CX, cy, 1.5, rim, (x, y) => grad(x, y, CX, cy, 1.5, 1.5)); }
  c.parts = { shape, emblem };
  c.hd = { shape, hw, top, bot, rimW, field, rim, cy, emblem, inside, prof };
}

function buildHelmet(g, c) {
  const R = c.R, t = c.tier, f = c.f;
  const mat = t === 0 ? R.pick(['leather', 'bronze']) : (c.elMat && R.chance(0.5)) ? c.elMat : c.metal;
  const style = t === 0 ? 'cap' : t === 1 ? R.pick(['nasal', 'cap']) : t === 2 ? R.pick(['nasal', 'barbute']) : R.pick(['barbute', 'visor', 'nasal']);
  const deco = t < 2 ? 'none' : t < 3 ? R.pick(['none', 'plume', 'ridge']) : t < 5 ? R.pick(['plume', 'horns', 'ridge', 'horns']) : t < 7 ? R.pick(['wings', 'crown', 'horns']) : R.pick(['wings', 'crown']);
  let rx = 6 + Math.round(f * 1.5); if (deco === 'horns' || deco === 'wings') rx = Math.min(rx, 6);
  const ry = 5 + R.int(0, 1) + Math.round(f), dy = 11;
  g.newPart();
  for (let y = dy - ry - 1; y <= dy; y++) for (let x = CX - rx - 1; x <= CX + rx + 1; x++) {
    const ex = (x - CX) / (rx + 0.45), ey = (y - dy) / (ry + 0.45);
    if (ex * ex + ey * ey <= 1) g.set(x, y, mat, grad(x, y, CX, dy - ry / 2, rx, ry));
  }
  const face = style === 'cap' ? 3 : style === 'nasal' ? 5 : 7;
  for (let y = dy + 1; y <= dy + face; y++) for (let x = CX - rx; x <= CX + rx; x++) {
    const ax = Math.abs(x - CX), k = y - dy;
    let on = false;
    if (style === 'cap') on = ax >= rx - 2 && k <= 3 - (ax === rx - 2 ? 1 : 0);
    if (style === 'nasal') on = (ax >= rx - 2 - (k < 3 ? 1 : 0) && k <= 5 - (ax === rx ? 1 : 0)) || (ax === 0 && k <= 4);
    if (style === 'barbute') on = ax <= rx - (k >= face - 1 ? 1 : 0) && !(k >= 2 && k <= face - 1 && ax === 0) && !(k === 2 && ax <= rx - 2);
    if (style === 'visor') on = ax <= rx - (k >= face - 1 ? 1 : 0) && !(k === 2 && ax >= 1 && ax <= rx - 2) && !(k === 4 && ax >= 2 && ax <= rx - 3 && ax % 2 === 0);
    if (on) g.set(x, y, mat, ax === 0 ? 3 : grad(x, y, CX, dy - ry / 2, rx, ry + 4));
  }
  // brow band
  g.newPart();
  const band = t === 0 ? (mat === 'leather' ? 'bronze' : 'leather') : c.fit;
  for (let x = CX - rx; x <= CX + rx; x++) if (g.has(x, dy)) g.set(x, dy, band, x < CX - 2 ? 3 : x > CX + 2 ? 1 : 2);
  // crest / plume / horns / wings / crown
  const topY = dy - ry - 1;
  if (deco === 'ridge') { g.newPart(); for (let y = topY - 1; y <= dy - 2; y++) g.set(CX, y, c.fit, 3); g.set(CX, topY - 2, c.fit, 3); }
  if (deco === 'plume') {
    g.newPart();
    const pts = [[0, -1], [0, -2], [1, -2], [1, -3], [2, -3], [2, -4], [3, -4], [3, -3], [4, -3], [4, -2], [5, -2], [5, -1], [-1, -1], [-1, -2], [0, -3], [1, -4]];
    pts.forEach(([dx, dyy]) => g.set(CX + dx, topY + 1 + dyy, c.cloth, dx < 2 ? 3 : dx < 4 ? 2 : 1));
  }
  if (deco === 'horns') {
    g.newPart();
    const hm = t >= 5 ? c.fit : 'bone';
    const pts = [[0, 0], [1, 0], [1, -1], [2, -1], [2, -2], [3, -2], [3, -3], [3, -4], [3, -5]];
    pts.forEach(([dx, dyy]) => { const yy = dy - 2 + dyy; g.set(CX - rx - dx, yy, hm, 3 - (dx > 2 ? 1 : 0)); g.set(CX + rx + dx, yy, hm, 1); });
  }
  if (deco === 'wings') {
    g.newPart();
    for (let i = 0; i < 4; i++) for (let j = 0; j <= 4 - i; j++) {
      const yy = dy - 1 - i - j, xo = rx + 1 + i;
      const tone = j === 4 - i ? 3 : (i % 2 ? 1 : 2);
      g.set(CX - xo, yy, 'feather', tone); g.set(CX + xo, yy, 'feather', tone === 3 ? 2 : tone);
    }
  }
  if (deco === 'crown') {
    g.newPart();
    [-4, -2, 0, 2, 4].forEach((dx) => { const ys = topY + 2 + Math.round(Math.abs(dx) * 0.5), hgt = dx === 0 ? 4 : Math.abs(dx) === 2 ? 2 : 3; for (let k = 0; k < hgt; k++) g.set(CX + dx, ys - k, c.fit, dx < 0 ? 3 : 2); });
    for (let x = CX - 4; x <= CX + 4; x++) g.set(x, topY + 3, c.fit, x < CX ? 3 : 1);
  }
  if (t >= 4) gem(g, CX, dy, t >= 6 ? 3 : 1, c.gem);
  c.parts = { style, deco };
}

function buildArmor(g, c) {
  const R = c.R, t = c.tier, f = c.f;
  const style = t === 0 ? 'padded' : t === 1 ? 'chain' : t === 2 ? R.pick(['scale', 'chain']) : 'plate';
  const mat = t === 0 ? 'leather' : t >= 6 && R.chance(0.5) ? c.elMat : c.metal;
  const top = 4, bot = 20, sw = 5 + Math.round(f) ;
  const hwAt = (y) => y < 7 ? sw : y < 14 ? sw - (y - 7) * 0.2 : y < 16 ? sw - 1.4 : sw - 1.4 + (y - 15) * 0.5;
  g.newPart();
  for (let y = top; y <= bot; y++) for (let x = 0; x < N; x++) {
    const ax = Math.abs(x - CX);
    if (ax > hwAt(y)) continue;
    if (y <= top + 2 && ax <= 2 - (y - top === 2 ? 1 : 0)) continue; // neck opening
    if (y >= 17 && ax === 0) continue; // split skirt
    let tone = grad(x, y, CX, 10, sw, 8);
    if (style === 'chain') tone = (x + y) % 2 ? Math.max(0, tone - 1) : tone;
    if (style === 'scale') tone = (y % 2 === 0) ? Math.max(0, tone - 1) : ((x + (y >> 1)) % 2 ? tone : Math.min(3, tone + 1) );
    if (style === 'padded') tone = (ax % 3 === 1 && y < 15) ? 1 : tone;
    if (style === 'plate' && ax === 0 && y < 15) tone = 3;
    g.set(x, y, mat, tone);
  }
  // belt
  g.newPart();
  for (let x = 0; x < N; x++) if (g.has(x, 15)) g.set(x, 15, 'leather', x < CX ? 2 : 1);
  g.set(CX, 15, c.fit, 3); g.set(CX - 1, 15, c.fit, 2); g.set(CX + 1, 15, c.fit, 1);
  // pauldrons
  g.newPart();
  const pm = t >= 3 ? c.fit === 'gold' && t < 5 ? c.metal : c.fit : t === 0 ? 'leather' : c.metal;
  [-1, 1].forEach((sgn) => {
    const pcx = CX + sgn * (sw + 1), pcy = 6;
    for (let y = pcy - 3; y <= pcy + 3; y++) for (let x = pcx - 4; x <= pcx + 4; x++) {
      const ex = (x - pcx) / 3.2, ey = (y - pcy) / 2.4;
      if (ex * ex + ey * ey <= 1) g.set(x, y, pm, grad(x, y, pcx, pcy, 3, 2.4));
    }
    if (t >= 5) { g.set(pcx + sgn, pcy - 3, pm, 3); g.set(pcx + sgn * 2, pcy - 4, pm, 3); }
  });
  // trim + gem
  if (t >= 4) {
    g.newPart();
    for (let y = top; y < 15; y++) for (let x = 0; x < N; x++) {
      if (!g.has(x, y) || g.m[y * N + x] !== mat) continue;
      const edge = !g.has(x - 1, y) || !g.has(x + 1, y) || !g.has(x, y - 1);
      if (edge) g.set(x, y, 'gold', x < CX ? 3 : 1);
    }
    gem(g, CX, 10, t >= 6 ? 3 : 2, c.gem);
  }
  c.parts = { style, spikes: t >= 5, jewelled: t >= 4, mats: { body: mat, pads: pm } };
}

function buildRing(g, c) {
  const R = c.R, t = c.tier, f = c.f;
  const band = t === 0 ? 'bronze' : t === 1 ? 'iron' : t === 2 ? 'silver' : c.fit === 'diamond' ? 'gold' : c.fit === 'obsidian' ? 'silver' : t >= 4 ? 'gold' : R.pick(['silver', 'gold']);
  const ro = 5 + (t >= 4 ? 0.6 : 0), ri = 3.3, cy = 14;
  g.newPart();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.hypot(x - CX, y - cy);
    if (d <= ro && d >= ri) {
      let tone = grad(x, y, CX, cy, ro, ro);
      if (t >= 3 && (x + y) % 3 === 0) tone = Math.min(3, tone + 1); // engraving
      g.set(x, y, band, tone);
    }
  }
  const stone = c.elMat || c.gem;
  const sy = Math.round(cy - ro) - (t >= 4 ? 1 : 0);
  if (t >= 1) {
    g.newPart();
    const br = t >= 4 ? 2.6 : t >= 2 ? 2 : 1.4;
    disc(g, CX, sy, br, band, (x, y) => grad(x, y, CX, sy, br, br));
    if (t >= 5) { [[-3, -1], [3, -1], [-2, -3], [2, -3]].forEach(([dx, dy]) => g.set(CX + dx, sy + dy, band, 3)); }
    gem(g, CX, sy, t >= 4 ? 3 : t >= 2 ? 2 : 1, stone);
    if (t >= 4) { gem(g, CX - 4, sy + 2, 1, stone); gem(g, CX + 4, sy + 2, 1, stone); }
  }
  c.parts = { band };
}

function buildCloak(g, c) {
  const R = c.R, t = c.tier, f = c.f;
  const style = R.pick(t === 0 ? ['short', 'half', 'half'] : t < 3 ? ['short', 'half', 'long'] : ['half', 'long', 'long', 'mantle']);
  const len = style === 'short' ? 10 : style === 'half' ? 13 : style === 'mantle' ? 8 : 16 + Math.round(f * 2);
  const flare = style === 'mantle' ? 4 : R.int(1, 3) + (t >= 4 ? 1 : 0);
  const main = c.wrap === 'leather' ? R.pick(CLOTH_KEYS) : c.wrap;
  const lining = t >= 2 && R.chance(0.6) ? procMat(R, 'cloth') : R.pick(CLOTH_KEYS);
  const top = Math.max(2, Math.round((N - len - 4) / 2)), bot = top + 2 + len;
  const pattern = R.pick(t === 0 ? ['plain', 'tatter', 'stripe'] : t < 4 ? ['plain', 'stripe', 'hem', 'zigzag', 'diamonds'] : ['hem', 'zigzag', 'diamonds', 'runes', 'stripe']);
  const hwAt = (y) => 3 + (y - top) / (bot - top) * (flare + 2.5);
  g.newPart();
  for (let y = top + 2; y <= bot; y++) for (let x = 0; x < N; x++) {
    const ax = Math.abs(x - CX), hw = hwAt(y);
    if (ax > hw) continue;
    if (pattern === 'tatter' && y >= bot - 1 && (x + y) % 3 === 0) continue;
    let tone = grad(x, y, CX - 1, top + 6, hw + 2, len);
    if (ax >= hw - 0.8 && x > CX) tone = 0;                     // inner fold shadow
    let mat = main;
    if (pattern === 'stripe' && ax % 4 === 1) tone = Math.max(0, tone - 1);
    if (pattern === 'hem' && y >= bot - 1) mat = c.fit;
    if (pattern === 'zigzag' && y >= bot - 3 && (y - (bot - 3)) === Math.abs(((x + 1) % 4) - 2)) mat = c.fit;
    if (pattern === 'diamonds' && y > top + 4 && y < bot - 1 && (Math.abs(x - CX) + y) % 5 === 0 && (x - CX + y) % 2 === 0) mat = lining;
    if (pattern === 'runes' && y > top + 4 && y < bot - 2 && (x * 7 + y * 3 + c.level) % 11 === 0) { mat = c.gem; tone = 3; }
    g.set(x, y, mat, tone);
  }
  // collar / hood rim in the lining colour
  g.newPart();
  for (let y = top; y < top + 3; y++) for (let x = CX - 5; x <= CX + 5; x++) {
    if (y === top && Math.abs(x - CX) > 3) continue;
    g.set(x, y, lining, y === top ? 3 : 2);
  }
  // clasps (and a chain between them from tier 3)
  g.newPart();
  const cs = t >= 4 ? 3 : t >= 1 ? 2 : 1;
  if (t >= 3) for (let x = CX - 2; x <= CX + 2; x++) g.set(x, top + 2, c.fit, 2);
  gem(g, CX - 4, top + 1, cs, t >= 2 ? c.gem : c.fit);
  gem(g, CX + 3, top + 1, cs, t >= 2 ? c.gem : c.fit);
  c.parts = { style, pattern, lining };
}

const BUILDERS = { sword: (g, c) => buildSword(g, c, false), dagger: (g, c) => buildSword(g, c, true), axe: buildAxe, spear: buildSpear, staff: buildStaff, shield: buildShield, helmet: buildHelmet, armor: buildArmor, ring: buildRing, cloak: buildCloak };

// ---------- names ----------
/** Every base item nounFor can name, by type (the item catalog; ui/itemBlurbs.ts describes each). */
const ITEM_NOUNS = {
  sword: ['Sword', 'Blade', 'Longsword', 'Saber', 'Broadsword', 'Flamberge'], dagger: ['Dagger', 'Knife', 'Dirk'],
  axe: ['Axe', 'Hatchet', 'Cleaver', 'Battleaxe'], spear: ['Spear', 'Pike', 'Lance'], staff: ['Staff', 'Rod', 'Scepter', 'Walking Staff'],
  shield: ['Shield', 'Buckler', 'Tower Shield', 'Kite Shield'], helmet: ['Helm', 'Cap', 'Horned Helm', 'Winged Helm', 'Barbute'],
  armor: ['Jerkin', 'Chainmail', 'Scale Mail', 'Breastplate', 'Cuirass', 'Mail', 'Hauberk'], ring: ['Ring', 'Band', 'Signet'],
  cloak: ['Cloak', 'Cape', 'Mantle', 'Capelet'],
};
// The noun follows the look (a saber is called a Saber); the rest comes from tiered pools.
// Name form by level band:
//   1-9      "Rough Bronze Saber"                 quality (by tier) + material + noun
//   10-49    "Copper Saber of Embers"             material + noun + of <virtue>
//   50-199   "Gleaming Wyrmfang"                  adjective + compound
//   200-999  "Wyrmfang of Seven Winters"          compound + epithet
//   1000+    "Wyrmfang of the Hallowed Crown"     compound + of the <adjective> <thing>
// Within a band, the words are picked by a permutation of the level (index * prime + line
// offset, mod the band's combination count), so one item line never repeats a name inside a
// band, and bands have different shapes so they can't collide either. Band 1000+ has ~1.2M
// combinations per line; past that a Mk numeral is appended, so names never repeat at all.
const NOUNS = {
  sword: ['Sword', 'Blade', 'Longsword'], dagger: ['Dagger', 'Knife', 'Dirk'], axe: ['Axe', 'Hatchet', 'Cleaver'], spear: ['Spear', 'Pike', 'Lance'],
  staff: ['Staff', 'Rod', 'Scepter'], shield: ['Shield', 'Buckler', 'Kite'], helmet: ['Helm', 'Cap', 'Casque'], armor: ['Mail', 'Cuirass', 'Hauberk'], ring: ['Ring', 'Band', 'Signet'],
  cloak: ['Cloak', 'Cape', 'Mantle'],
};
const SUFFIX = {
  sword: ['fang', 'brand', 'edge', 'bane', 'song', 'reaver', 'oath', 'gleam'], dagger: ['tooth', 'sting', 'whisper', 'needle', 'kiss', 'thorn'], axe: ['cleaver', 'splitter', 'maw', 'bite', 'hewer', 'rend'],
  spear: ['lance', 'spire', 'talon', 'reach', 'pike', 'strike'], staff: ['call', 'spire', 'root', 'heart', 'bloom', 'wake'], shield: ['ward', 'wall', 'bulwark', 'guard', 'aegis', 'hold'],
  helmet: ['crown', 'crest', 'visage', 'brow', 'helm', 'halo'], armor: ['mantle', 'plate', 'shell', 'heart', 'hide', 'scale'], ring: ['loop', 'eye', 'seal', 'coil', 'band', 'stone'],
  cloak: ['shroud', 'veil', 'wing', 'drift', 'shade', 'wrap'],
};
const QUALITY = [
  ['Plain', 'Crude', 'Simple', 'Rough', 'Worn', 'Rustic', 'Homespun'], ['Sturdy', 'Forged', 'Trusty', 'Solid', 'Hardy', 'Stout', 'Reliable'],
  ['Tempered', 'Honed', 'Keen', 'Balanced', 'Seasoned', 'Hardened', 'Trued'], ['Fine', 'Polished', 'Engraved', 'Burnished', 'Etched', 'Inlaid', 'Chased'],
  ['Gilded', 'Jeweled', 'Ornate', 'Regal', 'Lustrous', 'Filigreed', 'Noble'], ['Runed', 'Exalted', 'Masterwork', 'Storied', 'Peerless', 'Fabled', 'Sigiled'],
  ['Mythic', 'Ascendant', 'Starforged', 'Eternal', 'Sovereign', 'Hallowed', 'Primal'], ['Godforged', 'Worldborn', 'Celestial', 'Undying', 'Paragon', 'Empyreal', 'Timeless'],
];
const VIRTUE = ['Valor', 'Embers', 'Tides', 'Thorns', 'Echoes', 'the Wolf', 'the Hearth', 'Dawn', 'Ashes', 'Storms', 'the Oak', 'Mercy', 'Ruin', 'Frost', 'the Lantern',
  'Whispers', 'the Wild', 'Resolve', 'Rivers', 'the Vow', 'Sparks', 'the Fox', 'Cinders', 'the Moon', 'Gales', 'Stone', 'the Owl', 'Mists', 'the Bear', 'Lightning',
  'Ivy', 'the Tower', 'Thunder', 'the Serpent', 'Starlight', 'Harvest', 'the Hawk', 'Courage', 'Twilight', 'the Deep', 'Brambles', 'Cobalt', 'the Pilgrim', 'Hope',
  'the Forge', 'Silence', 'Daybreak', 'the Stag', 'Rain', 'Wonder'];
const FIRST = ['Wyrm', 'Dawn', 'Dusk', 'Star', 'Moon', 'Raven', 'Lion', 'Rune', 'Oath', 'Gale', 'Iron', 'Wolf', 'Ember', 'Cinder', 'Pyre', 'Ash', 'Sun', 'Frost', 'Rime',
  'Winter', 'Storm', 'Thunder', 'Spark', 'Night', 'Void', 'Grave', 'Shade', 'Halo', 'Bright', 'Lumen', 'Thorn', 'Viper', 'Blight', 'Moss', 'Storm', 'Hollow', 'Gold',
  'Blood', 'Bone', 'Sky', 'Sea', 'Tide', 'Mist', 'Stone', 'Oak', 'Hawk', 'Bear', 'Fox', 'Stag', 'Owl', 'Drake', 'Glimmer', 'Soul', 'Doom', 'Hope', 'Wild', 'Echo',
  'Sorrow', 'Glory', 'Crown', 'Dream', 'Fate', 'Wraith', 'Comet'].filter((w, i, a) => a.indexOf(w) === i);
const ADJ = ['Gleaming', 'Ancient', 'Fabled', 'Hallowed', 'Sundered', 'Wrathful', 'Blazing', 'Glacial', 'Umbral', 'Radiant', 'Stormy', 'Venomous', 'Silent', 'Restless',
  'Burning', 'Frozen', 'Hidden', 'Wandering', 'Sleeping', 'Shattered', 'Golden', 'Crimson', 'Azure', 'Verdant', 'Ashen', 'Starlit', 'Moonlit', 'Sunlit', 'Hollow',
  'Endless', 'Forgotten', 'Howling', 'Weeping', 'Thorned', 'Gilded', 'Iron', 'Lost', 'Last', 'First', 'Eternal', 'Fallen', 'Rising', 'Drowned', 'Broken', 'Bright',
  'Dread', 'Quiet', 'Wild'];
const EPITHET = ['of the Last Dawn', 'of Seven Winters', 'the Unbroken', 'of the Hollow King', 'the Oathkeeper', 'of the Drowned Sun', 'the Worldsplitter', 'of Falling Stars',
  'the Lightbringer', 'of Nine Rivers', 'the Unyielding', 'of the Ember Throne', 'the Stormcaller', 'of the Endless Sea', 'the Wanderer', 'of the First Flame',
  'the Mournful', 'of the Silver Moon', 'the Dawnseeker', 'of Old Kings', 'the Merciless', 'of the Quiet Wood', 'the Shieldbreaker', 'of the Burning Sky',
  'the Steadfast', 'of a Thousand Oaths', 'the Starborn', 'of the Frozen Peak', 'the Nightwalker', 'of the Lost Choir', 'the Truebound', 'of the Western Wind',
  'the Kingmaker', 'of the Deep Roots', 'the Ever-Bright', 'of the Pale Rider', 'the Wyrmslayer', 'of the Gilded Age', 'the Fearless', 'of the Twin Suns',
  'the Faithful', 'of the Ninth Gate', 'the Dreamer', 'of Ashen Fields', 'the Vigilant', 'of the Sunken City', 'the Radiant', 'of the Long Night'];
const THING = ['Crown', 'Tide', 'Ember', 'Gale', 'Throne', 'Veil', 'Star', 'Wyrm', 'Dawn', 'Choir', 'Abyss', 'Forge', 'Tower', 'Grove', 'Storm', 'Moon', 'Sun', 'Flame',
  'Gate', 'Peak', 'Vale', 'Sea', 'Sky', 'Oath', 'Wolf', 'Lion', 'Raven', 'Serpent', 'Hearth', 'Spire', 'Comet', 'Hollow', 'Rose', 'Mire', 'Dune', 'Glade', 'Rift',
  'Keep', 'Harbor', 'Lantern', 'Bell', 'Song', 'Night', 'Frost', 'Cinder', 'Thorn', 'Echo', 'Isle'];
const PRIME = 1000003;   // coprime with every band's combination count (all small factors)

function roman(n) {
  const R = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = ''; for (const [v, r] of R) while (n >= v) { s += r; n -= v; } return s;
}
/** Decode `index` in a band with combination count M into digits of the given radices (a permutation of the level). */
function pickDigits(level, base, line, radices) {
  const M = radices.reduce((a, b) => a * b, 1);
  let idx = ((level - base) % M * PRIME + line) % M;
  return radices.map((r) => { const d = idx % r; idx = Math.floor(idx / r); return d; });
}
function nounFor(c) {
  const R = c.R, t = c.tier, type = c.type, p = c.parts || {};
  let noun = NOUNS[type][hashStr(`${c.seed}|${type}|noun`) % NOUNS[type].length];
  if (type === 'shield') noun = p.shape === 'round' ? 'Buckler' : p.shape === 'tower' ? 'Tower Shield' : p.shape === 'kite' ? 'Kite Shield' : 'Shield';
  if (type === 'sword' && p.shape === 'saber') noun = 'Saber';
  if (type === 'sword' && p.shape === 'broad') noun = 'Broadsword';
  if (type === 'sword' && p.shape === 'flame') noun = 'Flamberge';
  if (type === 'axe' && p.double) noun = 'Battleaxe';
  if (type === 'armor') noun = { padded: 'Jerkin', chain: 'Chainmail', scale: 'Scale Mail', plate: R.chance(0.5) ? 'Breastplate' : 'Cuirass' }[p.style];
  if (type === 'helmet') noun = p.deco === 'horns' ? 'Horned Helm' : p.deco === 'wings' ? 'Winged Helm' : p.style === 'cap' ? 'Cap' : p.style === 'barbute' ? 'Barbute' : 'Helm';
  if (type === 'cloak') noun = p.style === 'short' ? 'Capelet' : p.style === 'mantle' ? 'Mantle' : p.style === 'half' ? 'Cape' : 'Cloak';
  if (type === 'staff' && t === 0) noun = 'Walking Staff';
  return noun;
}
function makeName(c) {
  const t = c.tier, type = c.type, p = c.parts || {}, L = c.level;
  let matKey = c.metal;
  if (type === 'shield' && t <= 1) matKey = 'wood';
  if ((type === 'helmet' || type === 'armor') && t === 0) matKey = 'leather';
  if (type === 'staff' && t < 5) matKey = 'wood';
  if (type === 'ring') matKey = p.band;
  if (type === 'cloak') matKey = null;
  const word = matKey ? (MAT_WORD[matKey] || 'Iron') : '';
  const noun = nounFor(c);
  c.noun = noun;
  const line = hashStr(`${c.seed}|${type}|${c.rarity}|names`);
  const SUF = SUFFIX[type];
  const lead = (s) => (word ? `${word} ` : '') + s;
  if (L < 10) {
    const Q = QUALITY[Math.min(t, QUALITY.length - 1)];
    const [q] = pickDigits(L, 1, line, [Q.length]);
    return `${Q[q]} ${lead(noun)}`;
  }
  if (L < 50) {
    const [v] = pickDigits(L, 10, line, [VIRTUE.length]);
    return `${lead(noun)} of ${VIRTUE[v]}`;
  }
  if (L < 200) {
    const [a, f, x] = pickDigits(L, 50, line, [ADJ.length, FIRST.length, SUF.length]);
    return `${ADJ[a]} ${FIRST[f]}${SUF[x]}`;
  }
  if (L < 1000) {
    const [f, x, e] = pickDigits(L, 200, line, [FIRST.length, SUF.length, EPITHET.length]);
    return `${FIRST[f]}${SUF[x]} ${EPITHET[e]}`;
  }
  const radices = [FIRST.length, SUF.length, ADJ.length, THING.length];
  const M = radices.reduce((a, b) => a * b, 1);
  const [f, x, a, th] = pickDigits(L, 1000, line, radices);
  const cycle = Math.floor((L - 1000) / M);
  return `${FIRST[f]}${SUF[x]} of the ${ADJ[a]} ${THING[th]}${cycle ? ` Mk ${roman(cycle + 1)}` : ''}`;
}

// ---------- finishing: center, shade, outline, glow ----------
function hexRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
const RGB = {}; for (const k in PAL) RGB[k] = PAL[k].map(hexRgb);
const OUT_RGB = hexRgb(OUTLINE);

function finish(g, c) {
  // center the bounding box
  let x0 = N, y0 = N, x1 = -1, y1 = -1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (g.has(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const dx = Math.floor((N - (x0 + x1 + 1)) / 2), dy = Math.floor((N - (y0 + y1 + 1)) / 2);
  c.shift = [dx, dy];
  if (dx || dy) {
    const m = g.m.slice(), t = g.t.slice(), p = g.p.slice();
    g.m.fill(null); g.t.fill(-1); g.p.fill(-1);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, nx = x + dx, ny = y + dy;
      if (m[i] === null || nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx; g.m[j] = m[i]; g.t[j] = t[i]; g.p[j] = p[i];
    }
  }
  // optional re-dye of the most-used material (a lighter / darker / shifted shade)
  if (c.dye) {
    const count = {};
    for (let i = 0; i < N * N; i++) if (g.m[i] !== null) count[g.m[i]] = (count[g.m[i]] || 0) + 1;
    const from = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    if (from) {
      const key = `v_${from}_${c.dye}`;
      if (!PAL[key]) {
        const [r, gg, b] = RGB[from][1].map((v) => v / 255);
        const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (mx + mn) / 2, d = mx - mn;
        const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
        const h = !d ? 0 : mx === r ? 60 * (((gg - b) / d) % 6) : mx === gg ? 60 * ((b - r) / d + 2) : 60 * ((r - gg) / d + 4);
        const dl = [10, -10, 18, -16, 6][(c.dye - 1) % 5] + Math.floor((c.dye - 1) / 5) * 4, dh = [0, 0, 14, -14, 28][(c.dye - 1) % 5];
        const L0 = l * 100 + dl, S0 = sat * 100;
        PAL[key] = [hsl(h + dh - 10, S0, L0 - 26), hsl(h + dh, S0, L0), hsl(h + dh + 6, S0 - 6, L0 + 18), hsl(h + dh + 10, S0 - 25, Math.min(96, L0 + 38))];
        RGB[key] = PAL[key].map(hexRgb);
        MAT_WORD[key] = MAT_WORD[from];
      }
      for (let i = 0; i < N * N; i++) if (g.m[i] === from) g.m[i] = key;
      c.dyed = [from, key];
    }
  }
  // auto-shade: light comes from the upper-left
  const tone = new Int8Array(N * N);
  const diff = (x, y, part) => (x < 0 || y < 0 || x >= N || y >= N || g.p[y * N + x] !== part) ? 1 : 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; if (g.m[i] === null) continue;
    if (g.t[i] >= 0) { tone[i] = g.t[i]; continue; }
    const part = g.p[i];
    const sc = diff(x - 1, y, part) + diff(x, y - 1, part) - diff(x + 1, y, part) - diff(x, y + 1, part);
    tone[i] = sc >= 1 ? 3 : sc === 0 ? 2 : sc === -1 ? 1 : 0;
  }
  // rgba
  const px = new Uint8ClampedArray(N * N * 4);
  const put = (i, rgb, a) => { px[i * 4] = rgb[0]; px[i * 4 + 1] = rgb[1]; px[i * 4 + 2] = rgb[2]; px[i * 4 + 3] = a; };
  const kind = new Uint8Array(N * N); // 0 empty, 1 body, 2 outline, 3 glow
  for (let i = 0; i < N * N; i++) if (g.m[i] !== null) { put(i, RGB[g.m[i]][tone[i]], 255); kind[i] = 1; }
  // metal glints at high tiers
  if (c.tier >= 5) { let n = 0; for (let i = 0; i < N * N && n < 2; i++) if (kind[i] === 1 && tone[i] === 3 && (i * 7 + c.look) % 11 === 0) { put(i, [255, 255, 255], 255); n++; } }
  // outline (4-neighbour)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; if (kind[i]) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const xx = x + a, yy = y + b; return xx >= 0 && yy >= 0 && xx < N && yy < N && kind[yy * N + xx] === 1; })) { put(i, OUT_RGB, 255); kind[i] = 2; }
  }
  // engraved runes: a few bright marks on the body that multiply with level (2 at 10, 6 by ~640)
  const runes = c.level >= 10 ? Math.min(8, Math.floor(Math.log2(c.level / 5))) : 0;
  if (runes) {
    const RR = makeRng(`${c.seed}|${c.type}|rune|${c.level}`);
    const rc = RGB[c.gem][3];
    for (let k = 0, tries = 0; k < runes && tries < 300; tries++) {
      const i = RR.int(0, N * N - 1);
      if (kind[i] !== 1 || tone[i] < 1) continue;
      put(i, rc, 255); k++;
    }
  }
  // elemental glow + sparkles (every item glows from level 1000, in its stone's colour)
  const glowHex = c.el ? ELEMENTS[c.el].glow : c.level >= 1000 ? PAL[c.gem][2] : null;
  if (glowHex) {
    const glow = hexRgb(glowHex);
    const ring = (from, alpha, dither) => {
      const add = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x; if (kind[i]) continue;
        if (dither && (x + y) % 2) continue;
        let near = false;
        for (let b = -1; b <= 1 && !near; b++) for (let a = -1; a <= 1; a++) { const xx = x + a, yy = y + b; if (xx >= 0 && yy >= 0 && xx < N && yy < N && kind[yy * N + xx] === from) { near = true; break; } }
        if (near) add.push(i);
      }
      add.forEach((i) => { put(i, glow, alpha); kind[i] = 3; });
    };
    ring(2, 150, false);
    if (c.tier >= 7) ring(3, 90, true);
    const S = makeRng(`${c.seed}|${c.type}|spark|${c.look}`);
    const count = (c.tier >= 7 ? 3 : 2) + (c.level >= 1000 ? Math.min(3, Math.floor(Math.log10(c.level / 1000)) + 1) : 0);
    for (let k = 0, tries = 0; k < count && tries < 200; tries++) {
      const x = S.int(1, N - 2), y = S.int(1, N - 2);
      let free = true;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (kind[(y + b) * N + x + a] === 1 || kind[(y + b) * N + x + a] === 2) free = false;
      if (!free) continue;
      put(y * N + x, [255, 255, 255], 255);
      if (c.tier >= 7) [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => put((y + b) * N + x + a, glow, 255));
      k++;
    }
  }
  return { px, kind };
}

// ---------- public API ----------
function build(seed, type, level, rarity, salt) {
  const tier = tierOf(level);
  const L = makeRng(`${seed}|${type}|line`);                                  // identity of this item line
  const R = makeRng(`${seed}|${type}|${rarity}|lv|${level}${salt ? `|${salt}` : ''}`);  // this level's look
  const element = L.pick(ELEMENT_KEYS);
  // Enchanted from tier 4 (level 50) now and then, always from tier 6 (level 200); top-tier
  // levels often roll another element so their glow keeps changing.
  const el = tier >= 6 ? (R.chance(0.45) ? element : R.pick(ELEMENT_KEYS)) : tier >= 4 && R.chance(0.2 + 0.15 * (tier - 4)) ? element : null;
  // Palettes: tier pools, plus generated ramps (any hue) more often as the level climbs.
  const procChance = level >= 1000 ? 1 : tier >= 2 ? Math.min(0.75, 0.12 + 0.09 * tier) : 0;
  const metal = R.chance(procChance) ? procMat(R, 'metal') : R.pick(METAL_BY_TIER[tier]);
  const cloth = tier >= 1 && R.chance(0.45) ? procMat(R, 'cloth') : R.pick(CLOTH_KEYS);
  const gemKey = tier >= 3 && R.chance(0.3) ? procMat(R, 'gem') : R.pick(GEM_KEYS);
  const c = {
    seed, type, level, tier, look: level, rarity, R, el, cloth,
    // Size/detail growth: as before up to 500, then keeps creeping up slowly.
    f: clamp(Math.log(level) / Math.log(500), 0, 1),
    metal, fit: R.pick(FIT_BY_TIER[tier]),
    elMat: el ? 'el_' + el : null, gem: el ? ELEMENTS[el].gem : gemKey,
  };
  c.wrap = tier <= 1 && R.chance(0.6) ? 'leather' : cloth;
  // Reroll (the previous level drew the same): also re-dye the main material. Even and odd
  // levels use disjoint dye shades and undyed builds never use them, so a rerolled level can't
  // match its neighbour whether or not that neighbour was rerolled too.
  if (salt >= 1) c.dye = 2 * (salt - 1) + 1 + (level % 2);
  const g = new Grid();
  BUILDERS[type](g, c);
  const name = makeName(c);
  const out = finish(g, c);
  // Design parameters for hi-res re-rasters (art.ts / gear-hd.ts): the builder's geometry, its
  // material keys (re-dyed like the icon) and the recentring shift. Not part of the icon.
  const mat = (k) => (k && c.dyed && k === c.dyed[0] ? c.dyed[1] : k);
  const hd = c.hd ? { ...c.hd, tier, level, mats: { metal: mat(c.metal), fit: mat(c.fit), wrap: mat(c.wrap), cloth: mat(cloth), gem: mat(c.gem), el: mat(c.elMat) }, dye: mat, shift: c.shift || [0, 0],
    glow: el ? ELEMENTS[el].glow : level >= 1000 ? PAL[c.gem][2] : null } : null;
  // The suit a hero wears (art.ts heroDress): the icon's own body and pauldron ramps, re-dye included.
  const suit = type === 'armor' ? { style: c.parts.style, spikes: c.parts.spikes, jewelled: c.parts.jewelled, body: PAL[mat(c.parts.mats.body)], pads: PAL[mat(c.parts.mats.pads)], gem: PAL[mat(c.gem)] } : null;
  return { size: N, suit, pixels: out.px, kind: out.kind, name, noun: c.noun, level, tier, look: level, element: el, material: c.metal, parts: c.parts, hd,
    palette: { metal: PAL[c.metal], fit: PAL[c.fit], cloth: PAL[c.wrap === 'leather' ? cloth : c.wrap], gem: PAL[c.gem] } };
}
function pixHash(px) { let h = 2166136261; for (let i = 0; i < px.length; i += 1) { h ^= px[i]; h = Math.imul(h, 16777619); } return h >>> 0; }
const memo = new Map();
/**
 * Icon (24x24 RGBA), name and palette for one item at one level. Deterministic: the same
 * (seed, type, level, rarity) always returns the same result. `rarity` is the loot tier
 * (1..8) if the item has one. Level has no cap.
 */
function generate(seed, type, level, rarity = 0) {
  level = clamp(Math.floor(level) || 1, 1, 1e9);
  const key = `${seed}|${type}|${level}|${rarity}`;
  const hit = memo.get(key);
  if (hit) return hit;
  let out = build(seed, type, level, rarity, 0);
  if (level > 1) {
    // Safety net: never draw exactly like the previous level (reroll with a salt if so).
    const prev = pixHash(build(seed, type, level - 1, rarity, 0).pixels);
    for (let salt = 1; salt < 8 && pixHash(out.pixels) === prev; salt++) out = { ...build(seed, type, level, rarity, salt), name: out.name, noun: out.noun };
  }
  if (memo.size > 400) memo.delete(memo.keys().next().value);
  memo.set(key, out);
  return out;
}
/** A forge material's 4-shade ramp [dark, mid, light, shine] by key (fixed or generated). */
function forgePalette(key) { return PAL[key] || null; }
export { generate, forgePalette, TYPES, LEVEL_TIERS, ITEM_NOUNS };
