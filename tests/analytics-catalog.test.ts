// The event catalog against what is registered in GA (property 567595571) and the GA4 limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  allParams, EVENT_CATALOG, EXTRA_DIMENSIONS, EXTRA_METRICS, EXTRA_USER_PROPERTIES, GA_STANDARD_PARAMS,
  REGISTERED_DIMENSIONS, REGISTERED_METRICS, REGISTERED_USER_PROPERTIES, type EventName,
} from '../src/analytics/catalog';
import { isValidEventName, isValidParamName, isValidUserPropertyName, LIMITS } from '../src/analytics/taxonomy';
import { userProperties } from '../src/analytics/metrics';

const names = Object.keys(EVENT_CATALOG) as EventName[];
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const RESERVED_PARAM = /^(firebase_|google_|ga_)|^(session_number|session_id|engagement_time_msec|previous_|app_|firebase)/;

test('the registered lists are exactly what was set up in GA', () => {
  assert.equal(REGISTERED_DIMENSIONS.length, 27);
  assert.equal(REGISTERED_METRICS.length, 20);
  assert.equal(REGISTERED_USER_PROPERTIES.length, 9);
  assert.ok(!(REGISTERED_METRICS as readonly string[]).includes('session_number'), 'session_number is GA-reserved: app_session_n');
});

test('event names: <= 40 chars, valid characters, not reserved, within 500', () => {
  assert.ok(names.length <= 500);
  for (const n of names) {
    assert.ok(n.length <= LIMITS.eventName, n);
    assert.ok(NAME_RE.test(n), n);
    assert.ok(isValidEventName(n), `${n} is reserved`);
  }
});

test('every param is registered (dimension / metric), GA standard, or a listed extra', () => {
  const known = new Set<string>([...REGISTERED_DIMENSIONS, ...REGISTERED_METRICS, ...GA_STANDARD_PARAMS, ...EXTRA_METRICS, ...EXTRA_DIMENSIONS]);
  for (const n of names) for (const p of allParams(n)) {
    assert.ok(known.has(p), `${n}.${p} is not registered nor listed as an extra`);
    assert.ok(p.length <= LIMITS.paramName && NAME_RE.test(p), `${n}.${p}`);
    // app_session_n is ours (session_number is reserved); everything else must avoid reserved prefixes.
    assert.ok(p === 'app_session_n' || !RESERVED_PARAM.test(p), `${n}.${p} uses a reserved name`);
    assert.ok(isValidParamName(p), `${n}.${p} looks like PII or is invalid`);
  }
});

test('no event has more than 25 params; required params are part of the list', () => {
  for (const n of names) {
    const ps = allParams(n);
    assert.ok(ps.length <= LIMITS.paramsPerEvent, `${n} has ${ps.length} params`);
    for (const r of EVENT_CATALOG[n].req) assert.ok(ps.includes(r), `${n}.${r}`);
  }
});

test('extras are not secretly registered names (the plan lists them for registration)', () => {
  const reg = new Set<string>([...REGISTERED_DIMENSIONS, ...REGISTERED_METRICS]);
  for (const e of [...EXTRA_METRICS, ...EXTRA_DIMENSIONS]) assert.ok(!reg.has(e), e);
  const plan = readFileSync(new URL('../docs/analytics-plan.md', import.meta.url), 'utf8');
  for (const e of [...EXTRA_METRICS, ...EXTRA_DIMENSIONS, ...EXTRA_USER_PROPERTIES]) assert.ok(plan.includes(`\`${e}\``), `plan must list extra ${e}`);
});

test('docs/analytics-plan.md documents every event and user property', () => {
  const plan = readFileSync(new URL('../docs/analytics-plan.md', import.meta.url), 'utf8');
  for (const n of names) assert.ok(plan.includes(`\`${n}\``), `plan is missing ${n}`);
  for (const p of REGISTERED_USER_PROPERTIES) assert.ok(plan.includes(`\`${p}\``), `plan is missing ${p}`);
});

test('user properties: registered names (plus listed extras), valid, values <= 36 chars', () => {
  const props = userProperties({
    heroLevels: [65, 65, 65, 65], jobNames: ['Black Mage', 'White Mage', 'Dark Knight', 'Time Mage'], gearRowLevels: Array(12).fill(400),
    installedAt: 0, now: 400 * 86_400_000, gemSpent: 99, maxZoneBand: 60, debugBuild: false, sessions: 9999, playtimeMin: 1e6, payer: true,
  });
  const allowed = new Set<string>([...REGISTERED_USER_PROPERTIES, ...EXTRA_USER_PROPERTIES]);
  assert.ok(Object.keys(props).length <= 25);
  for (const [k, v] of Object.entries(props)) {
    assert.ok(allowed.has(k), k);
    assert.ok(isValidUserPropertyName(k), k);
    assert.ok(v.length <= LIMITS.userPropValue, `${k}=${v}`);
  }
  for (const k of REGISTERED_USER_PROPERTIES) assert.ok(k in props, `missing ${k}`);
});
