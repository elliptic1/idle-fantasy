// The quest story scroll's flow (Todd 2026-12-13: the bigger, ornate story reader). src/quests/reader.ts
// decides what a tap, Next, Skip and Back do; these drive it against the real quest system and check that
// the quest state changes are the ones the old dialogue box made (sys.readBeat + save per scene).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/economy';
import { EventBus } from '../src/bigworld/events';
import { norm, type V3 } from '../src/bigworld/sphere';
import type { QuestWorld } from '../src/quests/adapter';
import { QuestSystem } from '../src/quests/engine';
import { beat, beatQuest, type Beat } from '../src/quests/story';
import { roman, StoryReader, type ReaderView } from '../src/quests/reader';

const P = (x: number, y: number, z: number) => norm([x, y, z]);
function world(): QuestWorld {
  const at: V3 = P(1, 0, 0.2);
  let bias: V3 | null = null;
  return {
    seed: 42, regions: [{ id: 0, p: at, level: 0, sea: false, palette: 0, name: 'Land', guardian: 'G' }],
    pos: () => at, region: () => 0, levelAt: () => 1, poisNear: () => [], journal: () => [], events: new EventBus(),
    getBias: () => bias, setBias: p => { bias = p; },
  };
}
function setup(pending = ['m4:s2', 'm1:intro']) {
  const sys = new QuestSystem(E.newGame(0, 42), world(), { now: () => Date.UTC(2026, 11, 13, 15) });
  sys.start();
  sys.st.pendingBeats = [...pending];
  sys.st.story.beats = sys.st.story.beats.filter(b => !pending.includes(b));
  const log: string[] = [];
  let saves = 0;
  const view: ReaderView = {
    show: (b, line, fresh) => log.push(`show ${b.id}#${line}${fresh ? ' fresh' : ''}`),
    finish: () => log.push('finish'),
    close: read => log.push(`close ${read}`),
    save: () => { saves++; },
  };
  const reader = new StoryReader(sys, view);
  return { sys, reader, log, saves: () => saves };
}
const forge = beat('m4:s2')!, intro = beat('m1:intro')!;

test('the scenes used here exist (2 and 4 pages) and know their quest', () => {
  assert.equal(forge.lines.length, 2);
  assert.match(forge.lines[0].text, /forge-iron/);
  assert.equal(intro.lines.length, 4);
  assert.equal(beatQuest('m4:s2')?.title, 'The First Long Road');
  assert.equal(beatQuest('m4:s2')?.chapter, 2);
  assert.equal(beatQuest('m1:intro')?.title, 'Word from Brookmere');
  assert.equal(beatQuest('side:x'), undefined);
  assert.deepEqual([1, 2, 3, 4, 5, 7, 9, 12].map(roman), ['I', 'II', 'III', 'IV', 'V', 'VII', 'IX', 'XII']);
});

test('a tap while the page types shows it all; the next tap turns the page', () => {
  const { sys, reader, log } = setup();
  reader.start(sys.nextBeat()!);
  assert.deepEqual(log, ['show m4:s2#0 fresh']);
  assert.equal(reader.typing, true);
  assert.equal(reader.tap(), 'reveal');
  assert.deepEqual(log.slice(1), ['finish'], 'the first tap only finishes the reveal');
  assert.equal(reader.line, 0);
  assert.equal(reader.tap(), 'page');
  assert.equal(reader.line, 1);
  assert.equal(log.at(-1), 'show m4:s2#1');
  assert.equal(reader.typing, true, 'the new page types again');
  // A page that finished typing by itself turns on the first tap.
  reader.revealed();
  assert.equal(reader.last, true);
  assert.deepEqual(sys.st.pendingBeats, ['m4:s2', 'm1:intro'], 'nothing is read before the last page');
});

test('Done on the last page reads the scene, saves, and opens the next waiting scene; the last one closes', () => {
  const { sys, reader, log, saves } = setup();
  reader.start(sys.nextBeat()!);
  reader.revealed(); assert.equal(reader.tap(), 'page');
  reader.revealed(); assert.equal(reader.tap(), 'scene');
  assert.deepEqual(sys.st.pendingBeats, ['m1:intro']);
  assert.ok(sys.st.story.beats.includes('m4:s2'));
  assert.equal(saves(), 1);
  assert.equal(log.at(-1), 'show m1:intro#0 fresh');
  for (let i = 0; i < 3; i++) { reader.revealed(); assert.equal(reader.tap(), 'page'); }
  reader.revealed();
  assert.equal(reader.tap(), 'done');
  assert.equal(log.at(-1), 'close true');
  assert.equal(reader.open, false);
  assert.deepEqual(sys.st.pendingBeats, []);
  assert.ok(sys.st.story.beats.includes('m1:intro'));
  assert.equal(saves(), 2);
  assert.equal(sys.unreadBeats, 0);
  assert.equal(reader.tap(), 'idle', 'taps after closing do nothing');
});

test('Skip marks only this scene read, saves and closes; later scenes stay waiting', () => {
  const { sys, reader, log, saves } = setup();
  reader.start(sys.nextBeat()!);
  assert.equal(reader.skip(), 'skip');
  assert.equal(log.at(-1), 'close true');
  assert.deepEqual(sys.st.pendingBeats, ['m1:intro']);
  assert.ok(sys.st.story.beats.includes('m4:s2'));
  assert.equal(saves(), 1);
  assert.equal(reader.open, false);
  assert.equal(reader.skip(), 'idle');
});

test('Back (or the panel closing) reads nothing: the scene stays in the Quests tab', () => {
  const { sys, reader, log, saves } = setup();
  reader.start(sys.nextBeat()!);
  reader.tap(); reader.tap();
  assert.equal(reader.dismiss(), 'closed');
  assert.equal(log.at(-1), 'close false');
  assert.deepEqual(sys.st.pendingBeats, ['m4:s2', 'm1:intro']);
  assert.ok(!sys.st.story.beats.includes('m4:s2'));
  assert.equal(saves(), 0);
  assert.equal(sys.nextBeat()?.id, 'm4:s2');
});

test('the quest state after reading matches the old dialogue box (readBeat per scene, then the next scene)', () => {
  // The old flow (ui.ts before the scroll): on the last line, sys.readBeat(id); save; nextBeat() or close.
  const old = setup();
  const seen: string[] = [];
  let b: Beat | null = old.sys.nextBeat();
  while (b) { seen.push(b.id); old.sys.readBeat(b.id); b = old.sys.nextBeat(); }
  const now = setup();
  now.reader.start(now.sys.nextBeat()!);
  while (now.reader.open) now.reader.tap();
  assert.deepEqual(now.sys.st.story.beats, old.sys.st.story.beats);
  assert.deepEqual(now.sys.st.pendingBeats, old.sys.st.pendingBeats);
  assert.deepEqual(seen, ['m4:s2', 'm1:intro']);
  assert.equal(now.sys.badge, old.sys.badge);
  // Skip the old way vs the scroll's Skip.
  const os = setup(), ns = setup();
  os.sys.readBeat(os.sys.nextBeat()!.id);
  ns.reader.start(ns.sys.nextBeat()!); ns.reader.tap(); ns.reader.skip();
  assert.deepEqual(ns.sys.st.story.beats, os.sys.st.story.beats);
  assert.deepEqual(ns.sys.st.pendingBeats, os.sys.st.pendingBeats);
});

test('replaying a completed quest includes all stops and never consumes new story', () => {
  const { sys, reader, saves } = setup();
  const q = beatQuest('m9:intro')!;
  const before = JSON.stringify(sys.st);
  reader.replay(q);
  assert.equal(beatQuest(reader.beat!.id), q);
  const lines = [...q.intro, ...q.steps.flatMap(step => step.beat ?? []), ...q.outro];
  assert.deepEqual(reader.beat!.lines, lines);
  for (let i = 0; i < lines.length; i++) {
    reader.revealed();
    assert.equal(reader.tap(), i === lines.length - 1 ? 'done' : 'page');
  }
  assert.equal(reader.open, false);
  reader.replay(q);
  assert.equal(reader.skip(), 'skip');
  reader.replay(q);
  assert.equal(reader.dismiss(), 'closed');
  assert.equal(JSON.stringify(sys.st), before);
  assert.equal(saves(), 0);
  reader.start(sys.nextBeat()!);
  reader.skip();
  assert.equal(saves(), 1);
  assert.equal(sys.nextBeat()?.id, 'm1:intro');
});
