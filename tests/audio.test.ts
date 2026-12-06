import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  initAudio, setMuted, setMusicEnabled, setMusic, sfx, suspendAudio, resumeAudio,
  _trackInfo, _TRACK_NAMES, type Sfx,
} from '../src/audio.ts';

test('API is a safe no-op without AudioContext', () => {
  assert.equal(typeof (globalThis as { AudioContext?: unknown }).AudioContext, 'undefined');
  setMusic('overworld');
  initAudio();
  initAudio();
  setMusic('battle');
  setMusic(null);
  setMuted(true);
  setMuted(false);
  setMusicEnabled(false);
  setMusicEnabled(true);
  const all: Sfx[] = ['hit', 'crit', 'spell', 'heal', 'coin', 'xp', 'levelup', 'loot', 'chest', 'select', 'upgrade', 'region', 'victory'];
  for (const s of all) sfx(s);
  suspendAudio();
  resumeAudio();
});

test('every track parses, loops in 15-45 s and stays within polyphony budget', () => {
  for (const t of _TRACK_NAMES) {
    const info = _trackInfo(t);
    assert.ok(info.loopSeconds >= 15 && info.loopSeconds <= 45, `${t}: ${info.loopSeconds}s`);
    assert.ok(info.maxPolyphony <= 6, `${t}: polyphony ${info.maxPolyphony}`);
  }
});
