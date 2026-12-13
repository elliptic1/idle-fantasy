// Decision log (Todd 2026-12-11: "the heroes keep walking, turning around and spinning ... I want a log
// I can send you next time it happens"). A small ring buffer of what the party AI decided while walking:
// where it is headed and why, path plans and replans, berths round groups it passes up, bumps, fights
// taken or skipped, healing trips, stall detection and how it escalated. One line per decision or change,
// never per frame: an entry identical to the one before it only bumps that entry's count.
//
// Pure and cheap (the headless sims run it too): no DOM, no timers. main.ts attaches a sink that mirrors
// new lines to logcat (tag IFDecide) and saves the buffer to files/decide-log.txt through the native
// IdleDecideLog plugin, and keeps a copy in localStorage so the last DECIDE_CAP entries survive restarts.
// Retrieval: docs/decision-log.md.

/** One decision. `t`: wall clock (ms) of the first occurrence, `last`: of the latest repeat. */
export interface DecideEntry {
  t: number;
  /** Where the party stood: "f<face>:<a>,<b>" in tiles on the cube face (sphere.ts faceCoords). */
  at: string;
  /** Short category: dest, plan, berth, bump, fight, skip, heal, stall, escalate, ... */
  kind: string;
  msg: string;
  /** How many times in a row it happened (1 = once). */
  n: number;
  last: number;
}

export const DECIDE_CAP = 2000;

export class DecideLog {
  private buf: (DecideEntry | undefined)[];
  private head = 0;      // next slot to write
  private size = 0;
  /** Last message per key (note()), so a decision re-made every second is logged only when it changes. */
  private readonly byKey = new Map<string, string>();
  /** Bumped on every change (new entry or repeat): sinks save when it moved. */
  version = 0;
  /** Called with each NEW entry (not on repeats). */
  onAdd: ((e: DecideEntry) => void) | null = null;

  constructor(readonly cap = DECIDE_CAP, private readonly now: () => number = () => Date.now()) {
    this.buf = new Array(cap);
  }

  get length() { return this.size; }

  /** The newest entry, or undefined. */
  latest(): DecideEntry | undefined {
    return this.size ? this.buf[(this.head - 1 + this.cap) % this.cap] : undefined;
  }

  /** Log a decision. The same kind and message as the newest entry only counts a repeat. */
  add(kind: string, msg: string, at = ''): DecideEntry {
    const t = this.now(), top = this.latest();
    this.version++;
    if (top && top.kind === kind && top.msg === msg) {
      top.n++; top.last = t; if (at) top.at = at;
      return top;
    }
    const e: DecideEntry = { t, at, kind, msg, n: 1, last: t };
    this.buf[this.head] = e;
    this.head = (this.head + 1) % this.cap;
    if (this.size < this.cap) this.size++;
    this.onAdd?.(e);
    return e;
  }

  /**
   * Log only when the message for `key` differs from the last one logged under it (a state that is
   * re-evaluated every second, like the current destination). Returns whether it was logged.
   */
  note(key: string, kind: string, msg: string, at = ''): boolean {
    if (this.byKey.get(key) === msg) return false;
    this.byKey.set(key, msg);
    this.add(kind, msg, at);
    return true;
  }

  /** Forget the last message under `key` (the next note() for it logs again). */
  forget(key: string) { this.byKey.delete(key); }

  /** Oldest first. */
  entries(): DecideEntry[] {
    const out: DecideEntry[] = [];
    const start = (this.head - this.size + this.cap) % this.cap;
    for (let k = 0; k < this.size; k++) out.push(this.buf[(start + k) % this.cap]!);
    return out;
  }

  clear() { this.buf = new Array(this.cap); this.head = 0; this.size = 0; this.byKey.clear(); this.version++; }

  /** Compact JSON for storage (oldest first). */
  serialize(): string {
    return JSON.stringify(this.entries().map(e => [e.t, e.at, e.kind, e.msg, e.n, e.last]));
  }

  /** Put back what serialize() wrote (older entries first; anything malformed is skipped). */
  restore(json: string | null | undefined) {
    if (!json) return;
    let rows: unknown;
    try { rows = JSON.parse(json); } catch { return; }
    if (!Array.isArray(rows)) return;
    const keep = this.entries();
    this.buf = new Array(this.cap); this.head = 0; this.size = 0;
    const push = (e: DecideEntry) => { this.buf[this.head] = e; this.head = (this.head + 1) % this.cap; if (this.size < this.cap) this.size++; };
    for (const r of rows) {
      if (!Array.isArray(r) || typeof r[0] !== 'number' || typeof r[2] !== 'string' || typeof r[3] !== 'string') continue;
      push({ t: r[0], at: String(r[1] ?? ''), kind: r[2], msg: r[3], n: Number(r[4]) || 1, last: Number(r[5]) || r[0] });
    }
    for (const e of keep) push(e);
    this.version++;
  }

  /** Human-readable, oldest first: one line per entry (formatLine). */
  toText(): string {
    return this.entries().map(formatLine).join('\n') + (this.size ? '\n' : '');
  }
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
/** Local wall-clock time hh:mm:ss.mmm (the log is read next to the phone's clock). */
export function clockText(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** "2026-12-11 20:01:02.123 f2:123.4,56.7 berth   Rock Golem x3: pass on the left (x4 until 20:01:09)" */
export function formatLine(e: DecideEntry): string {
  const rep = e.n > 1 ? ` (x${e.n} until ${clockText(e.last).slice(11, 19)})` : '';
  return `${clockText(e.t)} ${e.at || '-'} ${e.kind.padEnd(8)} ${e.msg}${rep}`;
}

/** The one log the game writes to (World and main.ts share it; tests may make their own). */
export const decideLog = new DecideLog();
