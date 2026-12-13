// Render Play Games achievement + leaderboard icons (512x512 PNG, pixel art) from src/games/gamesConfig.ts.
//   npx tsx scripts/render-games-icons.ts        -> docs/play-games/icons/*.png and docs/play-games/*.csv
// Each icon: a 32x32 pixel-art badge (config colour, outline, bevel) with a 12x12 glyph, scaled 16x.
// No dependencies: PNGs are encoded with node:zlib.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ACHIEVEMENTS, LEADERBOARDS, achievementResource, leaderboardResource, type Glyph } from '../src/games/gamesConfig';

const DIR = fileURLToPath(new URL('../docs/play-games/', import.meta.url));
const ICONS = `${DIR}icons/`;

// 12x12 glyphs: '#' cream, '+' gold accent, '.' empty. An outline is added automatically.
const GLYPHS: Record<Glyph, string> = {
  sword: '..........##|.........###|........###.|.......###..|..+...###...|..++.###....|...+###.....|...###......|..+#++......|.++..++.....|.+....+.....|............',
  skull: '...######...|..########..|.##########.|.##..##..##.|.##..##..##.|.##########.|..####.###..|...######...|...#.##.#...|...######...|............|............',
  crown: '............|.+...+...+..|.++.+++.++..|.#########..|.##+##+###..|.#########..|.#########..|.#########..|............|.#########..|............|............',
  house: '.....##.....|....####....|...######...|..########..|.##########.|..##+##+##..|..########..|..###..###..|..###..###..|..###..###..|..##########|............',
  star: '.....++.....|.....++.....|....+##+....|....####....|############|.##########.|..########..|...######...|..###..###..|..##....##..|.##......##.|............',
  chevron: '.....##.....|....####....|...##..##...|..##....##..|.##..##..##.|....####....|...##..##...|..##....##..|.##......##.|............|............|............',
  boat: '.....#......|.....##.....|.....###....|.....####...|.....#####..|.....#......|+++++#++++++|.##########.|..########..|...######...|............|............',
  fish: '............|.....####...|...########.|#.####.##.#.|######.####.|#.#########.|...########.|.....####...|............|............|............|............',
  tentacle: '..#.....#...|.##....##...|.#.....#....|.##...##..#.|..##.##..##.|...####.##..|...######...|..##+##+##..|.##########.|.##.##.##.#.|............|............',
  tree: '.....##.....|....####....|...######...|..########..|...######...|..########..|.##########.|...######...|.....++.....|.....++.....|....++++....|............',
  dune: '............|.........++.|........++++|.........++.|............|.....###....|...#######..|.###########|############|############|............|............',
  lantern: '.....++.....|....+..+....|....####....|...######...|...#++++#...|...#++++#...|...#++++#...|...######...|....####....|............|............|............',
  snow: '.....##.....|..#..##..#..|...#.##.#...|....####....|.##########.|.##########.|....####....|...#.##.#...|..#..##..#..|.....##.....|............|............',
  flame: '.....#......|....##......|....###..#..|...####.##..|..########..|..###++###..|.###++++###.|.###++++###.|..###++###..|...######...|............|............',
  shell: '............|....####....|..##.##.##..|.#.#.##.#.#.|.#.#.##.#.#.|.#.#.##.#.#.|..########..|....####....|.....##.....|............|............|............',
  pillar: '.##########.|..########..|...##.###...|...##.###...|...##.###...|...##.###...|...##.###...|...##.###...|..########..|.##########.|............|............',
  crater: '......+.....|.....+++....|......+.....|............|..########..|.###....###.|##........##|.##########.|............|............|............|............',
  eye: '............|...######...|..##....##..|.##..++..##.|##..++++..##|.##..++..##.|..##....##..|...######...|............|............|............|............',
  coin: '....####....|..##++++##..|.#++####++#.|.#+#+#++#+#.|.#+##+#+#+#.|.#+#++++#+#.|.#++####++#.|..##++++##..|....####....|............|............|............',
  coins: '......####..|....##++++##|....#++++++#|..####++++##|.#++++####..|#++++++#....|#++++++#....|.#++++#.....|..####......|............|............|............',
  chest: '............|..########..|.##++++++##.|.##########.|.###+##+###.|.##########.|.#####+####.|.##########.|.##########.|............|............|............',
  anvil: '............|.##########.|..#########.|...######...|....####....|....####....|...######...|..########..|..########..|............|............|............',
  shield: '.##########.|.##++##++##.|.##+###+###.|.##########.|.##++##++##.|..########..|..###++###..|...######...|....####....|.....##.....|............|............',
  flag: '.#..........|.#######....|.#++++####..|.#++++####..|.#######....|.#..........|.#..........|.#..........|.#..........|###.........|............|............',
  moon: '....####....|...###......|..###.......|..##.....+..|..##....+++.|..##.....+..|..###.......|...###......|....####....|............|............|............',
  shard: '.....++.....|....+##+....|....####....|...######...|...##++##...|..###++###..|...######...|....####....|.....##.....|............|............|............',
  spark: '.....++.....|.....##.....|.+...##...+.|..#..##..#..|...######...|++###++###++|...######...|..#..##..#..|.+...##...+.|.....##.....|.....++.....|............',
  sun: '.....++.....|.+...++...+.|..+.####.+..|...######...|..###++###..|++##++++##++|..###++###..|...######...|..+.####.+..|.+...++...+.|.....++.....|............',
  calendar: '..+.....+...|.##########.|.##########.|.#........#.|.#.++.++.+#.|.#........#.|.#.++.++.+#.|.#........#.|.##########.|............|............|............',
  banner: '.##########.|..#++++++#..|..#+####+#..|..#++##++#..|..#+####+#..|..#++++++#..|..########..|..###..###..|..##....##..|..#......#..|............|............',
  globe: '....####....|..##+##+##..|.#+#.##.#+#.|.##.####.##.|#+########+#|.##.####.##.|.#+#.##.#+#.|..##+##+##..|....####....|............|............|............',
  rank: '............|............|.....##.....|....####....|...##..##...|..##....##..|.##......##.|............|..++++++++..|............|............|............',
  swords: '##........##|###......###|.###....###.|..###..###..|...######...|....####....|...######...|..###..###..|.++#....#++.|.++......++.|++........++|............',
  trophy: '.##########.|##+######+##|#.########.#|.#.######.#.|...######...|....####....|.....##.....|....####....|...######...|............|............|............',
};

function hex(c: string) { return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); }
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function badge(glyph: Glyph, color: string, round: boolean): Uint8Array {
  const N = 32;
  const px = new Uint8Array(N * N * 4);
  const set = (x: number, y: number, c: number[], a = 255) => { const i = (y * N + x) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = a; };
  const base = hex(color);
  const dark = mix(base, [20, 18, 28], 0.65);
  const light = mix(base, [255, 255, 255], 0.35);
  const ink = [30, 27, 40];
  const cream = [255, 242, 214];
  const gold = [255, 210, 90];
  // Badge: pixel circle (achievements) or chamfered square (leaderboards).
  const inside = (x: number, y: number, r: number) => round
    ? (x - 15.5) ** 2 + (y - 15.5) ** 2 <= r * r
    : Math.abs(x - 15.5) <= r && Math.abs(y - 15.5) <= r && Math.abs(x - 15.5) + Math.abs(y - 15.5) <= r * 1.55;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!inside(x, y, 15)) continue;
    if (!inside(x, y, 14)) set(x, y, ink);
    else if (!inside(x, y, 12.6)) set(x, y, y + x < 31 ? light : dark);
    else set(x, y, (x + y) % 2 === 0 && y > 20 ? mix(base, dark, 0.25) : base);
  }
  const rows = GLYPHS[glyph].split('|');
  const ox = 10, oy = 10;
  const at = (x: number, y: number) => rows[y]?.[x] ?? '.';
  for (let y = -1; y <= 12; y++) for (let x = -1; x <= 12; x++) {
    const ch = at(x, y);
    if (ch === '#') set(ox + x, oy + y, cream);
    else if (ch === '+') set(ox + x, oy + y, gold);
    else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) !== '.')) set(ox + x, oy + y, ink);
  }
  return px;
}

function crc32(buf: Uint8Array) {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
function chunk(type: string, data: Uint8Array) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function png(px: Uint8Array, n: number, scale: number) {
  const S = n * scale;
  const raw = Buffer.alloc(S * (S * 4 + 1));
  for (let y = 0; y < S; y++) {
    raw[y * (S * 4 + 1)] = 0;
    for (let x = 0; x < S; x++) {
      const si = (Math.floor(y / scale) * n + Math.floor(x / scale)) * 4;
      px.subarray(si, si + 4).forEach((v, k) => { raw[y * (S * 4 + 1) + 1 + x * 4 + k] = v; });
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())]);
}

mkdirSync(ICONS, { recursive: true });
for (const a of ACHIEVEMENTS) writeFileSync(ICONS + a.icon, png(badge(a.glyph, a.color, true), 32, 16));
for (const l of LEADERBOARDS) writeFileSync(ICONS + l.icon, png(badge(l.glyph, l.color, false), 32, 16));

// Contact sheet for review (8 per row at 128px).
const all = [...ACHIEVEMENTS.map(a => badge(a.glyph, a.color, true)), ...LEADERBOARDS.map(l => badge(l.glyph, l.color, false))];
const cols = 8, cell = 32, rowsN = Math.ceil(all.length / cols);
const sheet = new Uint8Array(cols * cell * rowsN * cell * 4);
all.forEach((b, k) => {
  const cx = (k % cols) * cell, cy = Math.floor(k / cols) * cell;
  for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
    const si = (y * cell + x) * 4, di = ((cy + y) * cols * cell + cx + x) * 4;
    sheet.set(b.subarray(si, si + 4), di);
  }
});
{
  // png() expects a square; pad the sheet into a square canvas.
  const W = cols * cell, H = rowsN * cell, S = Math.max(W, H);
  const sq = new Uint8Array(S * S * 4);
  for (let y = 0; y < H; y++) sq.set(sheet.subarray(y * W * 4, (y + 1) * W * 4), y * S * 4);
  writeFileSync(`${DIR}contact-sheet.png`, png(sq, S, 4));
}

// CSV tables for the browser agent (one row per item; Play Console has no official bulk-import format,
// so these mirror the Console form fields in order).
const csv = (rows: (string | number)[][]) => rows.map(r => r.map(v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v)).join(',')).join('\n') + '\n';
writeFileSync(`${DIR}achievements.csv`, csv([
  ['key', 'resource_name', 'name', 'description', 'points', 'hidden', 'incremental', 'steps', 'icon', 'order'],
  ...ACHIEVEMENTS.map((a, i) => [a.key, achievementResource(a.key), a.name, a.description, a.points, a.hidden ? 'yes' : 'no', a.type === 'incremental' ? 'yes' : 'no', a.steps ?? '', `icons/${a.icon}`, i + 1]),
]));
writeFileSync(`${DIR}leaderboards.csv`, csv([
  ['key', 'resource_name', 'name', 'description', 'score_format', 'ordering', 'icon'],
  ...LEADERBOARDS.map(l => [l.key, leaderboardResource(l.key), l.name, l.description, 'Numeric (no decimals)', 'Larger is better', `icons/${l.icon}`]),
]));
console.log(`wrote ${ACHIEVEMENTS.length + LEADERBOARDS.length} icons, contact sheet and CSVs to ${DIR}`);
