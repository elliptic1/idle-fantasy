// Chest placement sim (Todd 2026-12-13: "way too many treasure chests just out in the world"): the headless
// World explores on its own for a while on several seeds; every overworld chest it opens is counted with its
// gold, where it stood (beside a place / beside a stash prop / out in the open) and the ground it stood on.
// Prints chests and gold per minute and per 100 tiles walked, so the income before and after a change to
// chest spawning can be compared.
//   npx tsx tools/chest-sim.ts [minutes=10] [seeds=1,2,3,5,7,11]      (SRC=<dir with src/> to sim another tree)
import { pathToFileURL } from 'node:url';
const SRC = process.env.SRC ?? new URL('..', import.meta.url).pathname;
const mod = (p: string) => import(pathToFileURL(`${SRC}/src/${p}`).href);
const noop = () => {};
const stub: any = new Proxy(function () {}, {
  get: (_t, k) => k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
    : k === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    : k === 'measureText' ? (t: string) => ({ width: String(t).length * 4 })
    : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h })
    : k === Symbol.toPrimitive ? () => 0 : stub,
  apply: () => stub, set: () => true,
});
const g0 = globalThis as any;
g0.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => stub }) };
g0.ImageData ??= class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
g0.DOMMatrix ??= class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; };
g0.OffscreenCanvas ??= class { constructor(public width: number, public height: number) {} getContext() { return stub; } };

const E = await mod('economy.ts');
const S = await mod('bigworld/sphere.ts');
const G = await mod('bigworld/gen.ts');
const { World } = await mod('world.ts');
const TILE_NAME: Record<number, string> = {};
for (const [k, v] of Object.entries(G.Tile ?? {})) if (typeof v === 'number') TILE_NAME[v] = k;

export interface SimRow { seed: number; secs: number; walked: number; chests: number; gold: number; unit: number; site: number; stash: number; open: number; ground: Record<string, number> }

export async function simulate(seed: number, minutes: number): Promise<SimRow> {
  const g = E.newGame(0, seed);
  g.heroes.forEach((h: { level: number }) => { h.level = 8; });
  g.totalKills = 40;
  const w = new World({ width: 0, height: 0, getContext: () => stub } as never, g, new Proxy({}, { get: () => noop }) as never);
  const W = w as unknown as Record<string, any>;
  for (const q of W.chart.pois) if (q.kind === 'lair') W.lairBlock.set(q.id, 1e12);
  const row: SimRow = { seed, secs: minutes * 60, walked: 0, chests: 0, gold: 0, unit: E.chestGold(g, 1), site: 0, stash: 0, open: 0, ground: {} };
  const open = W.openChest.bind(w);
  W.openChest = (tier: number, at: unknown, ...rest: unknown[]) => {
    const site = rest[0] as { kind?: string } | undefined;   // the chest's site (chestSites.ts); none before them
    const before = g.goldTotal;
    const r = open(tier, at, ...rest);
    row.chests++; row.gold += g.goldTotal - before;
    const kind = site?.kind ?? 'open';
    if (kind === 'poi') row.site++; else if (kind === 'stash') row.stash++; else row.open++;
    if (at) { const tn = TILE_NAME[W.chart.tileAt(at)] ?? String(W.chart.tileAt(at)); row.ground[tn] = (row.ground[tn] ?? 0) + 1; }
    return r;
  };
  let last = W.pos;
  for (let f = 0; f < minutes * 60 * 30; f++) {
    g.hp = Math.max(g.hp, 0.5);
    w.update(1 / 30, 0);
    row.walked += S.angle(last, W.pos) * S.RADIUS; last = W.pos;
  }
  return row;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const minutes = Number(process.argv[2] ?? 10);
  const seeds = (process.argv[3] ?? '1,2,3,5,7,11').split(',').map(Number);
  const tot = { secs: 0, walked: 0, chests: 0, gold: 0, units: 0, site: 0, stash: 0, open: 0 };
  const ground: Record<string, number> = {};
  for (const seed of seeds) {
    const r = await simulate(seed, minutes);
    console.log(`seed ${seed}: ${r.chests} chests (${r.site} at places, ${r.stash} stashes, ${r.open} in the open), ${(r.gold / r.unit).toFixed(1)} chest-units of gold, ${r.walked.toFixed(0)} tiles in ${minutes} min · ground ${JSON.stringify(r.ground)}`);
    tot.secs += r.secs; tot.walked += r.walked; tot.chests += r.chests; tot.units += r.gold / r.unit; tot.site += r.site; tot.stash += r.stash; tot.open += r.open;
    for (const [k, v] of Object.entries(r.ground)) ground[k] = (ground[k] ?? 0) + v;
  }
  const min = tot.secs / 60;
  console.log(`TOTAL ${tot.chests} chests in ${min} min, ${tot.walked.toFixed(0)} tiles: ${(tot.chests / min).toFixed(3)} chests/min, ${(100 * tot.chests / tot.walked).toFixed(3)} chests/100 tiles; gold ${(tot.units / min).toFixed(3)} chest-units/min, ${(100 * tot.units / tot.walked).toFixed(3)} units/100 tiles; at places ${tot.site}, stashes ${tot.stash}, in the open ${tot.open}; ground ${JSON.stringify(ground)}`);
}
