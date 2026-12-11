// Analytics adapter for job events (docs/jobs-design.md §8). The analytics thread (GB-43) wires a
// real sink (Firebase) with setJobsAnalytics(); until then events go nowhere (console.debug in dev).

export interface JobEvents {
  job_change: { hero: number; from_job: string; to_job: string; hero_level: number; town: string };
  /** A job ability learned at its milestone hero level (job levels are gone, 2026-12-10). */
  job_ability: { hero: number; job: string; ability: string; hero_level: number };
  job_unlock: { job: string; source: 'attune' | 'quest' | 'rule' | 'migration' };
  class_change: { hero: number; job: string; to_class: string; hero_level: number; trigger: 'quest' | 'renown' | 'api' };
}
export type JobEvent = keyof JobEvents;
export type JobsSink = <K extends JobEvent>(name: K, params: JobEvents[K]) => void;

const dev = (() => { try { return !!(import.meta as any).env?.DEV; } catch { return false; } })();
let sink: JobsSink = (name, params) => { if (dev) console.debug('[jobs analytics]', name, params); };

/** Replace the analytics sink (pass null to restore the no-op default). */
export function setJobsAnalytics(fn: JobsSink | null) {
  sink = fn ?? ((name, params) => { if (dev) console.debug('[jobs analytics]', name, params); });
}

export function trackJob<K extends JobEvent>(name: K, params: JobEvents[K]) {
  try { sink(name, params); } catch (err) { console.error('jobs analytics sink failed', err); }
}
