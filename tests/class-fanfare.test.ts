import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OfflineAudioContext } from 'node-web-audio-api';
import { ClassFanfare } from '../src/music/classFanfare';
import { makeRes } from '../src/music/synth';
import { buildOutput } from '../src/music/mixer';
import type { OfflineCtor } from '../src/music/offline';

const rate = 22050;
const Ctor = OfflineAudioContext as unknown as OfflineCtor;

test('class change has an audible opening, four reveals and a clean ending', async () => {
  const c = new Ctor(2, 14 * rate, rate);
  const output = buildOutput(c, true, false);
  const score = new ClassFanfare(makeRes(c), output.musicBus, c.createGain());
  score.cue('start', 0);
  const reveals = [1.9, 3.9, 5.9, 7.9];
  for (const t of reveals) score.cue('hero', t);
  score.cue('finale', 9.4);
  const samples = (await c.startRendering()).getChannelData(0);
  const peak = (from: number, to: number) => samples.subarray(from * rate, to * rate)
    .reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  for (const t of [0, ...reveals, 9.4]) assert.ok(peak(t, t + 1) > 0.02);
  assert.ok(peak(0, 14) < 0.95);
  assert.ok(peak(13, 14) < 0.001);
});

test('skipping ends the opening phrase and restores the area mix after the flourish', async () => {
  const c = new Ctor(1, 5 * rate, rate);
  const backing = c.createGain();
  const tone = c.createConstantSource();
  tone.connect(backing).connect(c.destination);
  tone.start();
  const score = new ClassFanfare(makeRes(c), c.createGain(), backing);
  score.cue('start', 0);
  score.cue('finale', 0.35);
  const samples = (await c.startRendering()).getChannelData(0);
  assert.ok(samples[rate] < 0.05);
  assert.ok(samples[4 * rate] > 0.99);
});
