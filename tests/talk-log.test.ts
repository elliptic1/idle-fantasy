// talk-zoom (Todd 2026-12-13): the talk log keeps who said what, where and when, newest first, the last
// TALK_LOG_MAX, in the save; lines from the same person in the same place soon after join one entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, readSave } from '../src/economy';
import { logNote, logTalk, notesInPaces, talkAgo, talkLog, TALK_JOIN_MS, TALK_LOG_MAX } from '../src/bigworld/talk-log';
import { ICONS } from '../src/ui/icons';

const say = (name: string, text: string, where = 'Sunpetal Downs') => ({ name, kind: 'Farmer', where, lines: [{ who: name, text }] });

test('newest first, capped, kept in the save', () => {
  const g = newGame(0, 3);
  for (let i = 0; i < TALK_LOG_MAX + 7; i++) logTalk(g, say(`P${i}`, `line ${i}`), 1000 + i * TALK_JOIN_MS * 2);
  const list = talkLog(g);
  assert.equal(list.length, TALK_LOG_MAX);
  assert.equal(list[0].name, `P${TALK_LOG_MAX + 6}`);
  const back = readSave(JSON.stringify(g), 0);
  assert.deepEqual(talkLog(back), list);
});

test('an exchange with one person joins one entry; another person or place starts a new one; blanks are dropped', () => {
  const g = newGame(0, 4);
  logTalk(g, say('Mira', 'Welcome!', 'Lanternfall'), 0);
  logTalk(g, say('Mira', 'Stew is on.', 'Lanternfall'), 5000);
  logTalk(g, say('Mira', 'Stew is on.', 'Lanternfall'), 6000);
  assert.equal(talkLog(g).length, 1);
  assert.deepEqual(talkLog(g)[0].lines.map(l => l.text), ['Welcome!', 'Stew is on.']);
  logTalk(g, say('Mira', 'Hello again.', 'Lanternfall'), 6000 + TALK_JOIN_MS + 1);
  logTalk(g, say('Ivo', '  '), 7000 + TALK_JOIN_MS);
  assert.equal(talkLog(g).length, 2);
});

test('when: readable ages; the HUD icons are well-formed grids', () => {
  const now = 10 * 86400_000;
  assert.equal(talkAgo(now - 5000, now), 'just now');
  assert.equal(talkAgo(now - 5 * 60_000, now), '5 min ago');
  assert.equal(talkAgo(now - 3 * 3600_000, now), '3 h ago');
  assert.equal(talkAgo(now - 86400_000, now), 'yesterday');
  for (const k of ['journal', 'zoom'] as const) assert.ok(ICONS[k].every(r => r.length === ICONS[k][0].length), k);
});

test('journal notes are their own entries, never joined to a conversation, and survive a save', () => {
  const g = newGame(0, 3);
  logTalk(g, say('Mira', 'Welcome!', 'Lanternfall'), 0);
  logNote(g, { name: 'While you were away', kind: '', where: 'Lanternfall', lines: ['Away 2h.', '  ', 'Found  Brookmere.'] }, 1000);
  logNote(g, { name: 'While you were away', kind: '', where: 'Lanternfall', lines: ['Away 1h.'] }, 2000);
  const list = talkLog(g);
  assert.equal(list.length, 3);
  assert.deepEqual(list[1].lines, [{ who: '', text: 'Away 2h.' }, { who: '', text: 'Found Brookmere.' }]);
  assert.equal(list[2].name, 'Mira');
  assert.deepEqual(talkLog(readSave(JSON.stringify(g), 0)), list);
});

test('old saves: notes and rumours in "tiles" read "paces"; speech and malformed entries are left alone', () => {
  const g = newGame(0, 3) as any;
  logTalk(g, say('Ann', 'I laid 40 tiles today.'), 0);
  logNote(g, { name: 'While you were away', kind: '', where: 'x', lines: ['Walked 1,240 tiles.', 'Walked 1 tile.'] }, 1);
  g.modules.talkLog.list.push(null, {}, { lines: [null, { who: '' }] });
  g.world = { ...g.world, rumours: [null, { text: 'The armory at Oakham sells Tier 3 gear, about 40,120 tiles from here.' }] };
  g.pending = { journal: [{ text: 'The airship set down on clear ground; 12 tiles on foot from there.' }] };
  notesInPaces(g); notesInPaces(g);
  const [note, talk] = talkLog(g);
  assert.deepEqual(note.lines.map(l => l.text), ['Walked 1,240 paces.', 'Walked 1 pace.']);
  assert.equal(talk.lines[0].text, 'I laid 40 tiles today.');
  assert.match(g.world.rumours[1].text, /40,120 paces from here/);
  assert.match(g.pending.journal[0].text, /12 paces on foot/);
  notesInPaces(newGame(0, 4));
});
