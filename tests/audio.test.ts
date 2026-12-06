import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  initAudio, setMuted, setMusicEnabled, setMusic, setMusicContext, sfx, suspendAudio, resumeAudio,
  musicLab, musicLabAllowed, type Sfx,
} from '../src/audio.ts';

test('API is a safe no-op without AudioContext', async () => {
  assert.equal(typeof (globalThis as { AudioContext?: unknown }).AudioContext, 'undefined');
  setMusic('overworld');
  initAudio();
  initAudio();
  setMusic('battle');
  setMusic(null);
  setMusicContext({ area: 3, danger: 0.5, atSea: true, inBattle: true, battleKind: 'sea' });
  setMusicContext({ area: 'forest', inBattle: false });
  setMuted(true);
  setMuted(false);
  setMusicEnabled(false);
  setMusicEnabled(true);
  const all: Sfx[] = ['hit', 'crit', 'spell', 'heal', 'coin', 'xp', 'levelup', 'loot', 'chest', 'select', 'upgrade', 'region', 'victory'];
  for (const s of all) sfx(s);
  suspendAudio();
  resumeAudio();
  musicLab.audition('desert', 0.5);
  musicLab.transition('battle', 'stinger');
  musicLab.setEnergy(1);
  musicLab.release();
  assert.equal(musicLab.info(), null);
  assert.equal(await musicLabAllowed(), false);
});

test('setMusicContext merges partial updates', () => {
  setMusicContext({ area: 2, danger: 0.25 });
  setMusicContext({ atSea: true });
  const c = musicLab.context();
  assert.equal(c.area, 2);
  assert.equal(c.danger, 0.25);
  assert.equal(c.atSea, true);
  setMusicContext({ atSea: false, danger: 0 });
});
