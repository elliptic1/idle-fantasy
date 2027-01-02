// Note to the developer (Todd 2026-12-28): internal testing only, a button under ⋯ that sends a note to his computer.
// The real thing in a browser: tools/dev-note-shot.mjs (run here when PLAYWRIGHT is set, as hud-tools.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { NoticeQueue } from '../src/notices';
import { createDevNote, parseAddress, ADDRESS_KEY, DRAFT_KEY, type NoteDeps } from '../src/ui/devNote';

type Post = Parameters<NoteDeps['post']>[0];
const context = { version: 'v1.2.3 (build 4)', platform: 'android', place: 'Hearthstead', level: 7 };

function rig(answer: () => Promise<{ status: number; data: unknown }> = async () => ({ status: 200, data: { ok: true } })) {
  const kept = new Map<string, string>(), posts: Post[] = [], notices: { title: string; detail: string }[] = [];
  const r = {
    kept, posts, notices, answer, up: true, down: new Error('offline') as unknown, offline: false, health: 200, seen: Promise.resolve(),
    deps: {
      ping: async (o: { url: string }) => { assert.equal(o.url, 'https://computer.example/health'); if (!r.up) throw r.down; return { status: r.health }; },
      post: (o: Post) => { posts.push(o); return r.answer(); },
      storage: () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }),
      notify: (n: { title: string; detail: string }) => void notices.push(n),
      context: () => context,
      visible: () => r.seen,
      offline: () => r.offline,
    } satisfies NoteDeps,
    note: () => createDevNote('https://computer.example', r.deps),
  };
  return r;
}
const idOf = (p: Post) => (p.data as { id: string }).id;

test('a sent note posts the text and where the party is, clears the draft and says so', async () => {
  const r = rig(), note = r.note();
  note.setText('the trees blink');
  assert.deepEqual(await note.send(), { ok: true });
  const [p] = r.posts;
  assert.equal(p.url, 'https://computer.example/note');
  assert.deepEqual(p.headers, { 'Content-Type': 'application/json', 'X-Idle-Fantasy-Note': '1' });
  assert.deepEqual(p.data, { id: idOf(p), text: 'the trees blink', context });
  assert.match(idOf(p), /^[0-9a-f-]{32,36}$/);
  assert.deepEqual([p.connectTimeout, p.readTimeout], [130000, 130000]);
  assert.equal(note.text, '');
  assert.equal(r.kept.has(DRAFT_KEY), false);
  assert.deepEqual(r.notices, [{ title: 'Note sent', detail: 'A new thread is working on it.', always: true }]);
});

test('a failed note keeps its words and id, through a restart; changed words get a new id', async () => {
  const r = rig(async () => ({ status: 502, data: { error: 'T3 is off.' } })), note = r.note(), heard: unknown[] = [];
  r.up = false;
  note.watch(x => heard.push(x));
  note.setText('draft');
  const offline = { ok: false, error: 'Your computer (computer) isn\u2019t answering. It may be off or asleep. Your note is kept: open it to send again.' };
  assert.deepEqual(await note.send(), offline);
  assert.deepEqual(heard, [offline]);
  assert.equal(r.notices.length, 0, 'the open window shows it');
  assert.equal(r.posts.length, 0, 'nothing was sent');
  r.up = true;
  await note.send();
  assert.equal(r.posts.length, 1);
  const again = r.note();
  assert.equal(again.text, 'draft');
  r.answer = async () => ({ status: 503, data: { error: 'No agent is free.' } });
  assert.deepEqual(await again.send(), { ok: false, error: 'No agent is free.' });
  assert.equal(idOf(r.posts[1]), idOf(r.posts[0]), 'a retry is the same note');
  assert.deepEqual(r.notices, [{ title: 'Note not sent', detail: 'No agent is free.', tone: 'boss', always: true }], 'no window open');
  again.setText('draft, and more');
  r.answer = async () => ({ status: 403, data: '<html>' });
  assert.deepEqual(await again.send(), { ok: false, error: 'Your computer refused the note (403).' });
  assert.notEqual(idOf(r.posts[2]), idOf(r.posts[0]));
  r.answer = async () => ({ status: 200, data: {} });
  assert.deepEqual(await again.send(), { ok: false, error: 'Your computer refused the note (200).' });
  assert.equal(again.text, 'draft, and more');
});

test('the error tells Tailscale off, phone offline and a silent computer apart; the words stay each time', async () => {
  const r = rig(), note = r.note();
  r.up = false;
  const says = async (down: unknown, pattern: RegExp) => {
    r.down = down;
    note.setText('keep me');
    const got = await note.send();
    assert.ok(got && !got.ok);
    assert.match(got.error, pattern);
    assert.equal(r.note().text, 'keep me');
  };
  await says({ code: 'UnknownHostException', message: 'x' }, /Tailscale is off on this phone/);
  await says({ message: 'A server with the specified hostname could not be found.' }, /Tailscale is off on this phone/);
  await says({ code: 'SocketTimeoutException', message: 'timeout' }, /\(computer\) isn\u2019t answering/);
  await says({ code: 'ConnectException', message: 'refused' }, /\(computer\) isn\u2019t answering/);
  r.offline = true;
  await says({ code: 'UnknownHostException' }, /^This phone is offline/);
  assert.equal(r.posts.length, 0);
});

test('the computer can be changed in the app, until a build brings a new address', async () => {
  const kept = new Map<string, string>(), pinged: string[] = [];
  const deps = { ...rig().deps, ping: async (o: { url: string }) => { pinged.push(o.url); return { status: 200 }; },
    storage: () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }) };
  const built = 'https://old.tail1.ts.net:8444', note = createDevNote(built, deps);
  assert.equal(note.setAddress('http://evil.com'), false);
  assert.equal(note.address, built);
  assert.ok(note.setAddress(' newbox '));
  const again = createDevNote(built, deps);
  assert.deepEqual([again.computer, again.address], ['newbox', 'https://newbox.tail1.ts.net:8444']);
  again.setText('hi');
  await again.send();
  assert.deepEqual(pinged, ['https://newbox.tail1.ts.net:8444/health']);
  assert.equal(createDevNote('https://third.tail1.ts.net:8444', deps).computer, 'third');
  assert.ok(again.setAddress(''));
  assert.equal(again.address, built);
  assert.equal(kept.has(ADDRESS_KEY), false);
  assert.equal(parseAddress('https://a.b.ts.net:9/x?y', built), 'https://a.b.ts.net:9');
  for (const bad of ['a b', 'box.example.com', '100.102.4.87', 'http://a.b.ts.net', 'https://u:p@a.b.ts.net']) assert.equal(parseAddress(bad, built), null, bad);
});

type Answer = { status: number; data: unknown };
const OK: Answer = { status: 200, data: { ok: true } };
/** A computer that answers when told to. */
function slow() {
  const answers: ((a: Answer) => void)[] = [];
  return { answers, r: rig(() => new Promise<Answer>(res => void answers.push(res))) };
}
const stored = (r: ReturnType<typeof rig>) => JSON.parse(r.kept.get(DRAFT_KEY)!);
const tick = () => new Promise(res => setImmediate(res));

test('send empties the draft at once and keeps the note until the answer; nothing empty is sent', async () => {
  const { r, answers } = slow(), note = r.note();
  note.setText('  ');
  assert.equal(await note.send(), null);
  note.setText('first');
  const sending = note.send();
  assert.equal(note.text, '');
  assert.deepEqual(stored(r).out.map((o: { text: string; context: unknown }) => [o.text, o.context]), [['first', context]]);
  assert.equal(await note.send(), null, 'a second tap sends nothing');
  await tick();
  note.setText('second, half written');
  answers[0](OK);
  await sending;
  assert.equal(r.posts.length, 1);
  assert.equal(note.text, 'second, half written');
  assert.deepEqual(stored(r).out, []);
});

test('two notes can be on their way at once', async () => {
  const { r, answers } = slow(), note = r.note();
  note.setText('same');
  const one = note.send();
  note.setText('same');
  const two = note.send();
  await tick();
  assert.equal(r.posts.length, 2);
  assert.notEqual(idOf(r.posts[0]), idOf(r.posts[1]));
  answers[1](OK);
  await two;
  assert.deepEqual(stored(r).out.map((o: { id: string }) => o.id), [idOf(r.posts[0])]);
  answers[0](OK);
  await one;
  assert.equal(r.kept.has(DRAFT_KEY), false);
});

test('a failure while the next note is being written keeps both', async () => {
  const { r, answers } = slow(), note = r.note();
  note.setText('first');
  const sending = note.send();
  await tick();
  note.setText('second');
  answers[0]({ status: 502, data: { error: 'T3 is off.' } });
  await sending;
  assert.equal(note.text, 'second\n\nfirst');
  assert.equal(r.note().text, 'second\n\nfirst');
  void note.send();
  await tick();
  assert.notEqual(idOf(r.posts[1]), idOf(r.posts[0]), 'different words are a new note');
});

test('a note cut off by the app closing goes again with the same id, words and place', async () => {
  const { r } = slow();
  const first = r.note();
  first.setText('hi');
  void first.send();
  await tick();
  r.answer = async () => OK;
  r.deps.context = () => ({ ...context, place: 'Elsewhere' });
  const next = r.note();
  assert.equal(next.text, '');
  await next.resume();
  assert.equal(r.posts.length, 2);
  assert.deepEqual(r.posts[1].data, r.posts[0].data);
  assert.equal(r.kept.has(DRAFT_KEY), false);
  assert.deepEqual(r.notices, [{ title: 'Note sent', detail: 'A new thread is working on it.', always: true }]);
  await next.resume();
  assert.equal(r.posts.length, 2);
});

test('a cut off note that cannot go puts its words back', async () => {
  const { r } = slow(), first = r.note();
  first.setText('hi');
  void first.send();
  await tick();
  r.up = false;
  const next = r.note();
  await next.resume();
  assert.equal(next.text, 'hi');
  assert.equal(stored(r).id, idOf(r.posts[0]));
  assert.deepEqual(stored(r).out, []);
  assert.equal(r.notices[0].title, 'Was the note sent?', 'the computer may have it from the first time');
  assert.match(r.notices[0].detail, /may have gone through/);
  await next.send();
  assert.match(r.notices[1].detail, /may have gone through/, 'still so when he tries again');
  const later = r.note();
  r.up = true;
  r.answer = async () => ({ status: 403, data: { error: 'No.' } });
  await later.send();
  assert.match(r.notices[2].detail, /may have gone through/, 'refused at the door says nothing about the first time');
  r.answer = async () => ({ status: 502, data: { error: 'T3 is off.' } });
  await later.send();
  assert.deepEqual([r.notices[3].title, r.notices[3].detail], ['Note not sent', 'T3 is off.'], 'the computer looked it up');
  assert.equal(new Set(r.posts.map(idOf)).size, 1);
});

test('a failure while he is in another app waits for him, through a restart too', async () => {
  const r = rig(async () => ({ status: 502, data: { error: 'T3 is off.' } })), note = r.note();
  let look = () => {};
  r.seen = new Promise<void>(res => { look = res; });
  note.setText('hi');
  const sending = note.send();
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(r.notices.length, 0);
  assert.equal(note.text, 'hi');
  const killed = new Map(r.kept);
  look();
  await sending;
  assert.equal(r.notices.length, 1);
  assert.equal(stored(r).unseen, null);
  r.kept.clear();
  for (const [k, v] of killed) r.kept.set(k, v);
  const next = r.note();
  await next.resume();
  assert.deepEqual(r.notices[1], r.notices[0]);
  assert.equal(r.posts.length, 1, 'told, not sent again');
  await r.note().resume();
  assert.equal(r.notices.length, 2, 'once');
});

test('a 502 from Tailscale, not from the note service, does not claim the note failed', async () => {
  const r = rig(async () => ({ status: 502, data: '' })), note = r.note();
  r.health = 502;
  note.setText('hi');
  const down = await note.send();
  assert.ok(down && !down.ok && /is on, but its note service/.test(down.error));
  assert.equal(r.posts.length, 0);
  r.health = 200;
  await note.send();
  assert.equal(r.notices[1].title, 'Was the note sent?');
  await note.send();
  assert.equal(r.notices[2].title, 'Was the note sent?');
  assert.equal(idOf(r.posts[1]), idOf(r.posts[0]));
});

test('a notice that comes after a long time frozen does not stay for that long', () => {
  const q = new NoticeQueue();
  q.freeze(0);
  q.push({ title: 'Note sent', detail: 'x' }, 600_000);
  q.freeze(600_250);
  assert.equal(q.tick(600_250 + 2500), 'hide');
});

test('the same failure twice in a row shows twice', () => {
  const q = new NoticeQueue(), n = { title: 'Note not sent', detail: 'x', always: true };
  assert.ok(q.push(n, 0));
  q.dismiss(1500);
  assert.ok(q.push(n, 1600));
  assert.ok(q.push(n, 1700), 'also while the first is up');
  assert.equal(q.until, 1700 + 2500);
});

test('a stored draft without an outbox, or with a broken one, still loads', async () => {
  for (const out of [undefined, 'no', [null, 3, { id: 'x' }]]) {
    const r = rig();
    r.kept.set(DRAFT_KEY, JSON.stringify({ text: 'kept', out }));
    const note = r.note();
    assert.equal(note.text, 'kept');
    await note.resume();
    assert.equal(r.posts.length, 0);
  }
});

test('after "it may have gone through" the same words sent again are a new note', async () => {
  const r = rig(async () => ({ status: 504, data: { ok: false, error: 'Check T3.' } })), note = r.note();
  note.setText('hi');
  assert.deepEqual(await note.send(), { ok: false, error: 'Check T3.' });
  await r.note().send();
  assert.equal(r.posts[1] && (r.posts[1].data as { text: string }).text, 'hi');
  assert.notEqual(idOf(r.posts[1]), idOf(r.posts[0]));
});

test('a connection lost while sending does not claim the note failed', async () => {
  const r = rig(async () => { throw new Error('timeout'); }), note = r.note();
  note.setText('hi');
  const result = await note.send();
  assert.ok(result && !result.ok && /may have gone through/.test(result.error));
  await note.send();
  assert.equal(idOf(r.posts[1]), idOf(r.posts[0]), 'the computer answers for that id instead of starting it twice');
});

test('storage that throws does not stop a note', async () => {
  const r = rig();
  const note = createDevNote('https://computer.example/', { ...r.deps, storage: () => { throw new Error('blocked'); } });
  note.setText('hi');
  assert.deepEqual(await note.send(), { ok: true });
  assert.equal(r.posts[0].url, 'https://computer.example/note');
});

test('only an internal testing build gets the URL, and the page itself has no button', () => {
  const yml = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
  const set = yml.split('\n').filter(l => /VITE_DEV_NOTES_URL|DEV_NOTES_URL/.test(l)).map(l => l.trim());
  const line = "VITE_DEV_NOTES_URL: ${{ needs.version.outputs.channel == 'internal' && secrets.DEV_NOTES_URL || '' }}";
  assert.deepEqual(set, [line, line], 'the Android and iOS web builds');
  for (const step of yml.split('- name: Web build and Capacitor sync').slice(1)) assert.ok(step.split('run: |')[0].includes(line));
  assert.doesNotMatch(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /dev-note/);
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(main, /if \(DEV_NOTES_URL\) void import\('\.\/ui\/devNote'\)/);
  assert.doesNotMatch(main, /^import .*devNote/m);
});

const playwright = process.env.PLAYWRIGHT;
test('in the real game, at two phone sizes', { skip: !playwright && 'set PLAYWRIGHT=/path/to/playwright to run the browser check', timeout: 6 * 60_000 }, () => {
  const r = spawnSync(process.execPath, ['tools/dev-note-shot.mjs', '--check'], { encoding: 'utf8', env: process.env, timeout: 5 * 60_000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
