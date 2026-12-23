// Pixel icons for the UI shell (tabs, HUD counters, shop rows, the menu hand cursor).
// Each icon is a 16x16 (or smaller) character grid drawn with the shared UI palette and turned
// into a crisp SVG data URI (one <rect> per run of pixels, shape-rendering crispEdges), so it
// scales to any integer size without blur and needs no image files or network.
// Pure: tests import it to check every grid is rectangular and uses known palette keys.

/** Palette keys used by the grids ('.' is transparent). Kept close to the overworld art. */
export const ICON_PALETTE: Record<string, string> = {
  k: '#10102a',   // outline
  w: '#f8f8f8',   // white
  l: '#c8cce0',   // light steel
  g: '#7c8098',   // steel shadow
  y: '#f8d058',   // gold
  o: '#b87830',   // gold shadow
  b: '#4c84e8',   // sea
  B: '#2a46a8',   // deep sea
  c: '#a8e0ff',   // sky / glass
  G: '#5cc05c',   // land
  D: '#2c7a34',   // dark land
  r: '#e04838',   // red
  R: '#8c2430',   // dark red
  n: '#b07040',   // leather / wood
  N: '#5c3418',   // dark wood
  s: '#f0d8a8',   // parchment
  S: '#c09860',   // parchment shadow
  m: '#78e0a0',   // XP gem
  M: '#2c8a58',   // XP gem shadow
  p: '#b080f0',   // magic
  P: '#5c3ca0',   // magic shadow
};

export const ICONS = {
  world: [
    '.....kkkkkk.....',
    '...kkbbbbGGkk...',
    '..kbbbbbGGGDbk..',
    '.kbbGGbbbGDbbbk.',
    '.kbGGGGbbbbbbbk.',
    'kbbGGGGDbbbbbbbk',
    'kbbbGGDbbbbGGbbk',
    'kbbbbDbbbbGGGGbk',
    'kbbbbbbbbbGGGDbk',
    'kbbbbbbbbbbGDbbk',
    'kBbbbbbGGbbbbbBk',
    '.kBbbbGGGDbbbBk.',
    '.kBBbbbGDbbbBBk.',
    '..kBBBbbbbBBBk..',
    '...kkBBBBBBkk...',
    '.....kkkkkk.....',
  ],
  heroes: [
    '.......kk.......',
    '......krrk......',
    '.....krrRk......',
    '.....kkRkkk.....',
    '....kllllllk....',
    '...kllwlllllk...',
    '..kllwllllllgk..',
    '..klwlllllllgk..',
    '..klllllllllgk..',
    '..kkkkkkkkkkkk..',
    '..klk.kllk.klk..',
    '..klkkkllkkklk..',
    '..klllllllllgk..',
    '..kgllllllllgk..',
    '...kgggkkgggk...',
    '....kkk..kkk....',
  ],
  gear: [
    '...........kkk..',
    '..........kwlk..',
    '.........kwlgk..',
    '........kwlgk...',
    '.......kwlgk....',
    '......kwlgk.....',
    '..k..kwlgk......',
    '..kk.klgk.......',
    '..kokklk........',
    '...kookk........',
    '...kyok.........',
    '..kyokok........',
    '.kyok.kok.......',
    'kyok...kk.......',
    'kok.............',
    '.k..............',
  ],
  map: [
    '................',
    '.kkkkkkkkkkkkkk.',
    'kSssssssssssssSk',
    'kSkkkSssssssssSk',
    '.ksssSsskssrssk.',
    '.ksssSsssksrRsk.',
    '.ksssSsssskrrsk.',
    '.kssssSsssssssk.',
    '.ksssssSSSsssSk.',
    '.kssskssssSsssk.',
    '.ksssskssssSssk.',
    '.kssskskssssSsk.',
    'kSssssssssssssSk',
    'kSkkkkkkkkkkkkSk',
    '.kkkkkkkkkkkkkk.',
    '................',
  ],
  quests: [
    '..kk............',
    '..kwkkkkkk......',
    '..kwkrrrrrkkkk..',
    '..kwkrrrrrrrrrk.',
    '..kwkrrwwrrrrrk.',
    '..kwkrrwwrrrrRk.',
    '..kwkrrwwrrrRRk.',
    '..kwkrrrrrrRRk..',
    '..kwkrrwwrRRk...',
    '..kwkkkkkkkk....',
    '..kwk...........',
    '..kwk...........',
    '..kwk...........',
    '.kkkkk..........',
    'knnnnnk.........',
    'kkkkkkk.........',
  ],
  shop: [
    '................',
    '......kkkk......',
    '.....knnnnk.....',
    '......kkkk......',
    '.....kNnnNk.....',
    '...kknnnnnnkk...',
    '..knnnnnnnnnnk..',
    '.knnnnkkkknnnnk.',
    '.knnnkyyyyknnnk.',
    'knnnkywyyyoknnNk',
    'knnnkyyyyyoknnNk',
    'knnnkyyyooknnnNk',
    '.knnnkkkkkknnNk.',
    '.kNnnnnnnnnnNNk.',
    '..kkNNNNNNNNkk..',
    '....kkkkkkkk....',
  ],
  settings: [
    '.......kk.......',
    '...kk.kllk.kk...',
    '..kllkkllkkllk..',
    '..kllllllllllk..',
    '...kllggggllk...',
    '.kkllgkkkkgllkk.',
    'kllllgk..kglllk.',
    'kllllgk..kgllllk',
    '.kllgk....kgllk.',
    '.kkllgkkkkgllkk.',
    '...kllggggllk...',
    '..kllllllllllk..',
    '..kllkkllkkllk..',
    '...kk.kllk.kk...',
    '.......kk.......',
    '................',
  ],
  coin: [
    '..kkkk..',
    '.kyyyok.',
    'kyywyyok',
    'kywyyyok',
    'kyyyyyok',
    'kyyyyook',
    '.kooook.',
    '..kkkk..',
  ],
  gem: [
    '...kk...',
    '..kwmk..',
    '.kwmmMk.',
    'kwmmmmMk',
    'kmmmmMMk',
    '.kmmMMk.',
    '..kMMk..',
    '...kk...',
  ],
  hourglass: [
    'kkkkkkkk',
    '.knnnnk.',
    '.kcyyck.',
    '..kcyk..',
    '..kcck..',
    '.kcyyck.',
    '.knnnnk.',
    'kkkkkkkk',
  ],
  chest: [
    '.kkkkkk.',
    'knnynnNk',
    'kkkkkkkk',
    'knnyynNk',
    'knnkknNk',
    'knnnnnNk',
    'kNNNNNNk',
    'kkkkkkkk',
  ],
  close: [
    'kkk....kkk',
    'kRrk..kRrk',
    'kRrrkkRrrk',
    '.kRrrrrrk.',
    '..kRrrrk..',
    '..kRrrrk..',
    '.kRrrrrrk.',
    'kRrrkkRrrk',
    'kRrk..kRrk',
    'kkk....kkk',
  ],
  /** The menu hand cursor (a white glove pointing right), like the classic RPG menus. */
  hand: [
    '....kkkkk.......',
    '...kwwwwwkkkkk..',
    '..kwwwwwwwwwwwk.',
    '.kwwlwwkkkkkkk..',
    'kwwlwwwwwwwwk...',
    'kwlwwwkkkkkk....',
    'kwlwwwwwwwk.....',
    'kwglwwkkkk......',
    '.kgllwwwwk......',
    '..kkggggk.......',
    '....kkkk........',
  ],
  /** The journal button (talk log, finds, trips while away; Todd 2026-12-15): a leather book with a gold title plate and a red ribbon. */
  journal: [
    '.kkkkkkkkkk.',
    'kNnnnnnnnnnk',
    'kNnyyyyyyynk',
    'kNnysssssynk',
    'kNnysSSSsynk',
    'kNnysssssynk',
    'kNnyyyyyyynk',
    'kNnnnnnnnnnk',
    'kNnnnnnnnnnk',
    'kNnnnnnnnnnk',
    'kNkkkkkkkkkk',
    'kNwwwwwwwwlk',
    '.kkkkkkkrkk.',
    '........rr..',
  ],
  /** [talk-zoom] The one-thumb zoom (drag up or down): a magnifying glass. */
  zoom: [
    '...kkkk.....',
    '.kkllllkk...',
    '.klccccgk...',
    'klcwcccbgk..',
    'klwccccbgk..',
    'klccccbbgk..',
    'klcccbbbgk..',
    '.kgbbbbgk...',
    '.kkggggnnk..',
    '...kkkknnnk.',
    '.......knnNk',
    '........kNNk',
    '.........kk.',
  ],
  /** Dialogue "more" caret. */
  more: [
    'kkkkkkk',
    'kwwwwwk',
    '.kwwwk.',
    '..kwk..',
    '...k...',
  ],
  sparkle: [
    '...k...',
    '..kwk..',
    '.kkwkk.',
    'kwwwwwk',
    '.kkwkk.',
    '..kwk..',
    '...k...',
  ],
  /** Purple Gems (t378u): the premium currency, a cut violet stone. */
  pgem: [
    '..kkkk..',
    '.kwpppk.',
    'kwwpppPk',
    'kppppPPk',
    '.kpppPk.',
    '..kpPk..',
    '...kk...',
    '........',
  ],
  /** Warp (fast travel to a visited town): a warp crystal. */
  crystal: [
    '...kk...',
    '..kwck..',
    '.kwccbk.',
    'kwccbbBk',
    'kccbbBBk',
    '.kcbBBk.',
    '..kbBk..',
    '...kk...',
  ],
  /** Gem travel (gemtravel.ts): there at once, a lightning bolt. */
  bolt: [
    '....kkkk',
    '...kyyk.',
    '..kyyk..',
    '.kyyykkk',
    'kkkyyyok',
    '..kyyok.',
    '.kyok...',
    '.kkk....',
  ],
  /** Walk there (set the party's heading): a travelling boot. */
  boot: [
    '..kkkk..',
    '..knnk..',
    '..knnk..',
    '..knnk..',
    '.kknnkk.',
    'knnnnnNk',
    'kNNNNNNk',
    'kkkkkkkk',
  ],
  /** HP (t387u hero cards): a heart. */
  heart: [
    '.kk..kk.',
    'krrkkwrk',
    'krrrrwrk',
    'krrrrrrk',
    '.krrrRk.',
    '..krRk..',
    '...kk...',
    '........',
  ],
  /** DEF (t387u hero cards, t397u shield slot): a kite shield. */
  shield: [
    'kkkkkkkk',
    'klwllllk',
    'klwyylgk',
    'klyyyygk',
    'klllllgk',
    '.klllgk.',
    '..kggk..',
    '...kk...',
  ],
  /** Upgrade / level up: a pixel up arrow. */
  up: [
    '...kk...',
    '..kwyk..',
    '.kwyyok.',
    'kwyyyyok',
    'kkkyykkk',
    '..kyok..',
    '..kyok..',
    '..kkkk..',
  ],
  /** Job abilities (hero cards: the next job ability): a star. */
  star: [
    '...kk...',
    '...kyk..',
    'kkkwyokk',
    'kyyyyyok',
    '.kyyyok.',
    '.kyokyk.',
    'kyok.kok',
    'kkk...kk',
  ],
} satisfies Record<string, string[]>;

export type IconName = keyof typeof ICONS;

/** Crisp SVG for one grid: horizontal runs of the same colour become one rect each. */
export function iconSvg(grid: readonly string[], palette = ICON_PALETTE): string {
  const h = grid.length, w = grid[0].length;
  let rects = '';
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const ch = row[x];
      let n = 1;
      while (x + n < row.length && row[x + n] === ch) n++;
      if (ch !== '.' && palette[ch]) rects += `<rect x="${x}" y="${y}" width="${n}" height="1" fill="${palette[ch]}"/>`;
      x += n;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" shape-rendering="crispEdges">${rects}</svg>`;
}

export const iconUrl = (name: IconName) => `url("data:image/svg+xml,${encodeURIComponent(iconSvg(ICONS[name]))}")`;

/**
 * 9-slice window frames (border-image, slice 3): dark outline, light edge, soft inner edge, with
 * a one-pixel notch at each corner like the classic menu windows. The centre is left empty so
 * the window's own fill shows through.
 */
const FRAME = ['.kkkkk.', 'kwwwwwk', 'kwlllwk', 'kwl.lwk', 'kwlllwk', 'kwwwwwk', '.kkkkk.'];
export const FRAMES = {
  light: { k: '#10102a', w: '#f4f4ff', l: '#a8acc8' },
  gold: { k: '#10102a', w: '#fff0a0', l: '#d8a040' },
  green: { k: '#10102a', w: '#d8ffe8', l: '#58b880' },
  red: { k: '#10102a', w: '#ffd8c8', l: '#d06048' },
  dim: { k: '#10102a', w: '#9094b0', l: '#5c6080' },
} satisfies Record<string, Record<string, string>>;
export const frameUrl = (name: keyof typeof FRAMES) => `url("data:image/svg+xml,${encodeURIComponent(iconSvg(FRAME, FRAMES[name]))}")`;
