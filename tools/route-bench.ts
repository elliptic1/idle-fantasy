// Usage: npx tsx tools/route-bench.ts <seed>:<name> ... with CACHE=<dir of cliff-hunt.ts>: CPU time of the long route's stages (route.ts), and its slowest single step.
import * as fs from 'node:fs';
import { LongRoute } from '../src/bigworld/route';
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
for (const a of process.argv.slice(2)) {
  const [seed, n] = a.split(':').map(Number), c = JSON.parse(fs.readFileSync(`${process.env.CACHE}/${seed}-140.json`, 'utf8'))[n];
  const L = new LongRoute(seed), R = L as any;
  L.request(c.from, c.q.p, 0, true, [], null, true);
  let t = cpu(), coarse = 0, fine = 0, steps = 0;
  while (!R.refining && L.state === 'building') L.step(1e9, 200);
  coarse = cpu() - t; t = cpu();
  // One search step at a time: the slowest is what a frame can go over its budget by.
  const slow: number[] = [];
  for (let end = false; !end; steps++) { const t1 = cpu(); end = L.step(1e9, 1); slow.push(cpu() - t1); }
  const last = slow.at(-1)!; slow.sort((x, y) => y - x);
  fine = cpu() - t; t = cpu();
  L.restart(c.from); while (!L.step(1e9, 1000));
  console.log(`${a} ${c.q.name}: ${L.plan!.kind}, coarse ${coarse.toFixed(0)} ms, tiles ${fine.toFixed(0)} ms (${steps} steps; slowest ${slow.slice(0, 3).map(x => x.toFixed(1))} ms, 50th ${slow[49]?.toFixed(1)} ms, last ${last.toFixed(1)} ms), again ${(cpu() - t).toFixed(0)} ms`);
}
