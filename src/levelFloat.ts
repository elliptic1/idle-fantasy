// A level-up, shown on the heroes themselves while they do their victory dance (Todd 2026-12-27: "you
// would just see that appear on the character ... quick and automatic", never a message to wait for or
// tap away). Each hero who levelled gets a gold "Lv 6" and rising sparks over the head; one "Level up!"
// and what was learned stand above them. main.ts noteLevelUps() feeds it, world.ts draws it.

/** One hero's gain since the last look. */
export interface LevelUp {
  hero: number;
  who: string;
  level: number;
  /** New abilities and spells (a spell's new rank by its new name). */
  learned: string[];
}

/** How long it shows. The dance after a won fight lasts as long. */
export const LEVEL_SECS = 1.6;

/** Later gains join the ones waiting: one entry per hero, its newest level, everything it learned. */
export function mergeLevelUps(a: readonly LevelUp[], b: readonly LevelUp[]): LevelUp[] {
  const by = new Map<number, LevelUp>();
  for (const u of [...a, ...b]) by.set(u.hero, { ...u, learned: [...by.get(u.hero)?.learned ?? [], ...u.learned] });
  return [...by.values()].sort((x, y) => x.hero - y.hero);
}

/** What was learned, in at most two short lines ("Mira: Sunder"). */
export function learnedLines(ups: readonly LevelUp[]): string[] {
  const all = ups.flatMap(u => u.learned.map(l => `${u.who}: ${l}`));
  return all.length > 2 ? [all[0], `+${all.length - 1} more learned`] : all;
}

/** The top of the "Level up!" text: the rewards rising at the same moment go above it. */
export const levelTop = (ups: readonly LevelUp[], heads: readonly { y: number }[]) => Math.max(24, Math.min(...heads.map(h => h.y)) - 27 - learnedLines(ups).length * 9) - 10;

/** `at` is where a hero's head is, in canvas pixels (180 wide). */
export function drawLevelUps(ctx: CanvasRenderingContext2D, font: string, ups: readonly LevelUp[], age: number, at: (hero: number) => { x: number; y: number }) {
  if (!ups.length || age >= LEVEL_SECS) return;
  const heads = ups.map(u => at(u.hero)), rise = Math.round(Math.min(1, age * 5) * 5);
  const text = (t: string, x: number, y: number, size: number, color: string) => {
    ctx.font = `bold ${size}px ${font}`;
    const half = ctx.measureText(t).width / 2 + 2, cx = Math.round(Math.max(half, Math.min(180 - half, x)));
    ctx.strokeText(t, cx, Math.round(y));
    ctx.fillStyle = color;
    ctx.fillText(t, cx, Math.round(y));
  };
  ctx.save();
  ctx.globalAlpha = Math.min(1, (LEVEL_SECS - age) * 4);
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#141020';
  ups.forEach((u, k) => {
    const h = heads[k];
    ctx.fillStyle = '#ffe066';
    for (let s = 0; s < 6; s++) {
      const t = (age * 1.4 + s / 6) % 1;
      ctx.fillRect(Math.round(h.x + (s * 7 % 17) - 8), Math.round(h.y + 30 - t * 34), 1, 2);
    }
    // Neighbours stand close: every other tag sits a line higher.
    text(`Lv ${u.level}`, h.x, h.y - rise - (u.hero % 2) * 9, 8, '#ffe066');
  });
  const x = heads.reduce((n, h) => n + h.x, 0) / heads.length;
  const lines = learnedLines(ups);
  let y = levelTop(ups, heads) + 10;
  text('Level up!', x, y, 10, '#fff6c2');
  for (const l of lines) text(l, x, y += 9, 7, '#9ff0c8');
  ctx.restore();
}
