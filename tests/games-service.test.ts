import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GamesServices } from '../src/games/service';
import { PlayGames } from '../src/games/plugin';
import { newGame, SAVE_KEY } from '../src/economy';
import { encodeEnvelope } from '../src/games/cloud';

function fixture(t: import('node:test').TestContext) {
  const data = new Map<string, string>();
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  const game = newGame(100, 123);
  const service = new GamesServices();
  // Drive authentication and sync explicitly without native listeners or intervals.
  service['host'] = { game, save: () => { data.set(SAVE_KEY, JSON.stringify(game)); return true; }, toast() {} };
  const auth = (id: string) => service['onAuth']({ signedIn: true, available: true, player: { name: id, id } });
  return { service, data, game, auth };
}

test('an account switch pauses uploads and keeps the previous achievement queue separate', async t => {
  const { service, auth, data } = fixture(t);
  const load = t.mock.method(PlayGames, 'loadGame', async () => ({ ok: false }));
  await auth('one');
  service.onGameEvent('ocean_crossed');
  await auth('two');
  assert.equal(service.status.accountChanged, true);
  await service.syncNow();
  service.confirmAccount('one');
  assert.equal(load.mock.callCount(), 1);
  service.confirmAccount('two');
  assert.equal(load.mock.callCount(), 2);
  assert.equal(service.status.accountChanged, false);
  assert.deepEqual(service['state'].pending, []);
  assert.equal(JSON.parse(data.get('idle-fantasy.games.player.one')!).counters.oceanCrossings, 1);
  await auth('one');
  service.confirmAccount('one');
  assert.equal(service['state'].counters.oceanCrossings, 1);
});

test('a delayed cloud response cannot change the next player’s status', async t => {
  const { service, auth } = fixture(t);
  const result = Promise.withResolvers<{ ok: boolean; found: boolean }>();
  t.mock.method(PlayGames, 'loadGame', () => result.promise);
  const save = t.mock.method(PlayGames, 'saveGame', async () => ({ ok: true }));
  await auth('one');
  await auth('two');
  result.resolve({ ok: true, found: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(save.mock.callCount(), 0);
  assert.equal(service.status.cloud.state, 'idle');
  assert.equal(service.status.cloud.lastSyncAt, 0);
});

test('failed uploads never advance the sync clock and a retry can succeed', async t => {
  const { service, game, data } = fixture(t);
  service.status.signedIn = true;
  service.status.player = { id: 'one', name: 'one' };
  t.mock.method(PlayGames, 'loadGame', async () => ({ ok: true, found: false }));
  let success = false;
  t.mock.method(PlayGames, 'saveGame', async () => ({ ok: success }));
  await service.syncNow();
  assert.equal(service.status.cloud.state, 'error');
  assert.equal(service.status.cloud.lastSyncAt, 0);
  success = true;
  await service.syncNow();
  assert.ok(service.status.cloud.lastSyncAt > 0);
  assert.equal(JSON.parse(data.get(SAVE_KEY)!).seed, game.seed);
});

test('failed restore preserves the active journey and its backup', async t => {
  const { service, game, data } = fixture(t);
  service.status.signedIn = true;
  service.status.player = { id: 'one', name: 'one' };
  const raw = JSON.stringify(game);
  data.set(SAVE_KEY, raw);
  service['host']!.save = () => false;
  const other = newGame(Date.now(), 456);
  other.renown = 20;
  const payload = await encodeEnvelope(JSON.stringify(other), 100, Date.now());
  t.mock.method(PlayGames, 'loadGame', async () => ({ ok: true, found: true, data: payload }));
  await service.syncNow();
  assert.equal(game.seed, 123);
  assert.equal(JSON.parse(data.get(SAVE_KEY + '.cloud-backup')!).save, raw);
});
