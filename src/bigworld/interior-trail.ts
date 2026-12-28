import type { Cell } from './interior';

const FOLLOWERS = 3;
type TrailPoint = Cell & { distance: number };

/** Followers stay one tile apart along the leader's actual path. */
export class InteriorTrail {
  private readonly points: TrailPoint[];

  constructor(start: Cell) {
    this.points = [{ ...start, distance: 0 }];
  }

  walk(x: number, y: number, moved: number) {
    if (moved <= 0) return;
    const distance = this.points[this.points.length - 1].distance + moved;
    this.points.push({ x, y, distance });
    // Keep the point just before the last follower so it can interpolate across this segment.
    while (this.points[1].distance <= distance - FOLLOWERS) this.points.shift();
  }

  party(): Cell[] {
    const points = this.points;
    let index = points.length - 1;
    const leader = points[index];
    const party: Cell[] = [leader];
    for (let i = 1; i <= FOLLOWERS; i++) {
      const distance = leader.distance - i;
      while (index > 0 && points[index - 1].distance >= distance) index--;
      const end = points[index];
      if (index === 0) {
        party.push(end);
      } else {
        const start = points[index - 1];
        const t = (distance - start.distance) / (end.distance - start.distance);
        party.push({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t });
      }
    }
    return party;
  }
}
