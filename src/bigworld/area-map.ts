// The map found inside a landmark (Todd 2026-12-29: "the map could give them all the locations in a certain area
// of the globe so that they know the names of all the landmarks in that little area, just like a normal map").
// It names every landmark and spring within AREA_TILES of where it is found (saved in WorldSave.mapped, on the Map
// close up) and the nearest towns, castles, dungeons and other places of the globe within FAR_ANGLE (heard of from then on).
import { CHUNK, landmarkOfChunk, offset, type PoiKind } from './gen';
import { placesOf, type Place } from './places';
import { angle, RADIUS, tileOf, type V3 } from './sphere';
import { springsInChunk } from './springs';

/** A small place a map has named: enough to draw and name it without making its land again. */
export interface MappedPlace { id: string; kind: PoiKind; name: string; region: number; p: V3 }

/** How far around it a map names the landmarks (tiles): about 28 of them, some minutes' walk. */
export const AREA_TILES = 384;
/** How far the places of the globe reach on it (radians): about five of them, a few days' walk... */
export const FAR_ANGLE = 0.3;
/** ...and at most this many, the nearest: around home they lie far closer together. */
export const FAR_MOST = 8;
/** Mapped places a save keeps (the oldest go first): about eight maps. */
export const MAPPED_CAP = 240;
/** Maps read while away that wait to be put on the Map, at most (the newest): as many as the save has room for. */
export const DUE_CAP = 8;

/** Finds the small places around `from`, a chunk at a time: a landmark's spot costs some milliseconds of terrain. */
export class AreaScan {
  readonly places: MappedPlace[] = [];
  private readonly chunks: [number, number, number][] = [];
  constructor(private readonly seed: number, private readonly from: V3) {
    const seen = new Set<string>(), half = CHUNK / 2, n = Math.ceil(AREA_TILES / half);
    // Half a chunk at a time, so none is missed where the globe's faces meet.
    for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) {
      const t = tileOf(offset(from, x * half, y * half)), c: [number, number, number] = [t.face, Math.floor(t.i / CHUNK), Math.floor(t.j / CHUNK)], k = c.join();
      if (!seen.has(k)) { seen.add(k); this.chunks.push(c); }
    }
  }
  get done() { return !this.chunks.length; }
  /** On to the next landmark or spring (most chunks have none and cost next to nothing). */
  step() {
    for (let c = this.chunks.pop(); c; c = this.chunks.pop()) {
      const lm = landmarkOfChunk(this.seed, ...c), found = [...(lm ? [lm] : []), ...springsInChunk(this.seed, ...c).map(s => ({ ...s, kind: 'spring' as const }))];
      for (const q of found) if (angle(q.p, this.from) * RADIUS <= AREA_TILES) this.places.push({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p.map(v => Math.round(v * 1e7) / 1e7) as V3 });
      if (found.length) return;
    }
  }
  /** All of them, nearest first. */
  finish() {
    while (!this.done) this.step();
    return this.places.sort((a, b) => angle(a.p, this.from) - angle(b.p, this.from));
  }
}

/** The places of the globe on a map found at `from`, nearest first (the story's own are the story's to tell). */
export const farPlaces = (seed: number, from: V3): Place[] => placesOf(seed).filter(q => !q.story && angle(q.p, from) <= FAR_ANGLE)
  .sort((a, b) => angle(a.p, from) - angle(b.p, from)).slice(0, FAR_MOST);

/** Put places on the party's map. Returns those that were not on it yet. */
export function addMapped(w: { mapped?: MappedPlace[] }, places: MappedPlace[]): MappedPlace[] {
  const list = w.mapped ??= [], have = new Set(list.map(q => q.id)), fresh = places.filter(q => !have.has(q.id));
  list.push(...fresh);
  if (list.length > MAPPED_CAP) list.splice(0, list.length - MAPPED_CAP);
  return fresh;
}

/** "A, B, C and 25 more" */
export function nameList(names: string[], most: number): string {
  const some = [...new Set(names)], shown = some.slice(0, most), more = names.length - shown.length;
  if (more > 0) return `${shown.join(', ')} and ${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0] ?? '';
}
