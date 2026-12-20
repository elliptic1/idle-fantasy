// 3D landmarks (landmark3d.ts): per archetype, how many landmarks near home, elements, size, solid reach, build time.
//   npx tsx tools/landmark3d-stats.ts [seed ...]
import { CHUNK, CHUNKS_PER_FACE, landmarkOfChunk, landmarkStructsOfChunk, planet } from '../src/bigworld/gen';
import { specOfPoi } from '../src/bigworld/landmarks';
import { homeOf } from '../src/bigworld/places';
import { peekStructure, CODE_SOLID } from '../src/bigworld/structures';
import { tileOf } from '../src/bigworld/sphere';

const seeds = process.argv.slice(2).map(Number);
for (const seed of seeds.length ? seeds : [7]) {
  const t = tileOf(homeOf(seed).p ?? planet(seed).spawn), cx0 = Math.floor(t.i / CHUNK), cy0 = Math.floor(t.j / CHUNK);
  const by = new Map<string, string[]>();
  let ms = 0, n = 0;
  for (let dy = -24; dy <= 24; dy++) for (let dx = -24; dx <= 24; dx++) {
    const cx = cx0 + dx, cy = cy0 + dy;
    if (cx < 0 || cy < 0 || cx >= CHUNKS_PER_FACE || cy >= CHUNKS_PER_FACE) continue;
    const q = landmarkOfChunk(seed, t.face, cx, cy);
    if (!q) continue;
    const a = performance.now();
    landmarkStructsOfChunk(seed, t.face, cx, cy);
    ms += performance.now() - a; n++;
    const s = peekStructure(seed, q.id), sp = specOfPoi(seed, q);
    if (!s) { console.log('NO STRUCTURE', q.id, q.name); continue; }
    const solid = s.code.filter(c => c === CODE_SOLID).length;
    const line = `${q.name.padEnd(26)} elems ${String(s.elems.length).padStart(3)} lifted ${String(s.elems.filter(e => e.z0 > 0).length).padStart(2)} top ${s.top.toFixed(1).padStart(5)} R ${s.R.toFixed(1)} solid ${solid}`;
    (by.get(sp.archetype) ?? by.set(sp.archetype, []).get(sp.archetype)!).push(line);
  }
  console.log(`seed ${seed}: ${n} landmarks, ${(ms / Math.max(1, n)).toFixed(1)} ms each (layout incl. terrain)`);
  for (const [a, l] of [...by].sort()) { console.log(` ${a} (${l.length})`); for (const x of l.slice(0, 3)) console.log('   ' + x); }
}
