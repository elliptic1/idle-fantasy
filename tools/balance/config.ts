import { JOB_IDS, NEW_PARTY, type JobId } from '../../src/jobs/data';

export const schedules = {
  brief: { label: 'Quick visit', sessions: 1, minutes: 10 },
  casual: { label: 'Casual', sessions: 2, minutes: 30 },
  active: { label: 'Active', sessions: 4, minutes: 30 },
};
export type Schedule = keyof typeof schedules;
export interface Tuning {
  hp: number;
  bossDamage: number;
  xp: number;
  gold: number;
  jobs: JobId[];
}
export interface Experiment {
  seed: number;
  parties: number;
  days: number;
  schedule: Schedule;
  bossLevel: number; // 0 matches each pair to the baseline's final power
  variant: Tuning;
}

export const baseline: Tuning = { hp: 100, bossDamage: 100, xp: 100, gold: 100, jobs: [...NEW_PARTY] };
export const example: Experiment = {
  seed: 7, parties: 50, days: 14, schedule: 'casual', bossLevel: 0,
  variant: { ...baseline, hp: 125, jobs: [...NEW_PARTY] },
};

function check(name: string, n: number, min: number, max: number) {
  if (!Number.isInteger(n) || n < min || n > max) throw Error(name + ' must be an integer from ' + min + ' to ' + max);
}

export function validate(c: Experiment) {
  check('Seed', c.seed, 0, 0xffffffff);
  check('Parties', c.parties, 1, 1000);
  check('Days', c.days, 1, 365);
  check('Boss level', c.bossLevel, 0, 60);
  if (!Object.hasOwn(schedules, c.schedule)) throw Error('Unknown play schedule');
  const v = c.variant;
  check('Enemy HP', v.hp, 10, 300);
  check('Boss damage', v.bossDamage, 0, 300);
  check('XP', v.xp, 0, 300);
  check('Gold', v.gold, 0, 300);
  if (!Array.isArray(v.jobs) || v.jobs.length !== 4 || !v.jobs.every(id => JOB_IDS.includes(id))) {
    throw Error('Choose four valid jobs');
  }
}
