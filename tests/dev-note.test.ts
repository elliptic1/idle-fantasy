// Note to the developer (Todd 2026-12-28): internal testing only, a button under ⋯ that sends a note to his computer.
// The real thing in a browser: tools/dev-note-shot.mjs (run here when PLAYWRIGHT is set, as hud-tools.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createDevNote, DRAFT_KEY, type NoteDeps } from '../src/ui/devNote';

type Post = Parameters<NoteDeps['post']>[0];
const context = { version: 'v1.2.3 (build 4)', platform: 'android', place: 'Hearthstead', level: 7 };

function rig(answer: () => Promise<{ status: number; data: unknown }> = async () => ({ status: 200, data: { ok: true } })) {
  const kept = new Map<string, string>(), posts: Post[] = [], notices: { title: string; detail: string }[] = [];
  const r = {
    kept, posts, notices, answer, up: true,
    deps: {
      ping: async (o: { url: string }) => { assert.equal(o.url, 'https://computer.example/health'); if (!r.up) throw new Error('offline'); },
      post: (o: Post) => { posts.push(o); return r.answer(); },
      storage: () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }),
      notify: (n: { title: string; detail: string }) => void notices.push(n),
      context: () => context,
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
  assert.deepEqual(r.notices, [{ title: 'Note sent', detail: 'A new thread is working on it.' }]);
});

test('a failed note keeps its words and id, through a restart; changed words get a new id', async () => {
  const r = rig(async () => ({ status: 502, data: { error: 'T3 is off.' } })), note = r.note(), heard: unknown[] = [];
  r.up = false;
  note.watch(x => heard.push(x));
  note.setText('draft');
  const offline = { ok: false, error: 'Couldn\u2019t reach your computer. Is Tailscale on?' };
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
  assert.deepEqual(r.notices, [{ title: 'Note not sent', detail: 'No agent is free.', tone: 'boss' }], 'no window open');
  again.setText('draft, and more');
  r.answer = async () => ({ status: 403, data: '<html>' });
  assert.deepEqual(await again.send(), { ok: false, error: 'Your computer refused the note (403).' });
  assert.notEqual(idOf(r.posts[2]), idOf(r.posts[0]));
  r.answer = async () => ({ status: 200, data: {} });
  assert.deepEqual(await again.send(), { ok: false, error: 'Your computer refused the note (200).' });
  assert.equal(again.text, 'draft, and more');
});

test('one at a time, nothing empty, and words typed while it goes are not lost', async () => {
  let done = (_: { status: number; data: unknown }) => {};
  const r = rig(() => new Promise(res => { done = res; })), note = r.note();
  note.setText('  ');
  assert.equal(await note.send(), null);
  note.setText('first');
  const sending = note.send();
  assert.equal(note.sending, true);
  assert.equal(await note.send(), null);
  assert.equal(r.posts.length, 1);
  note.setText('first, then second');
  done({ status: 200, data: { ok: true } });
  await sending;
  assert.equal(note.sending, false);
  assert.equal(note.text, 'first, then second');
});

test('after "it may have gone through" the same words sent again are a new note', async () => {
  const r = rig(async () => ({ status: 504, data: { ok: false, error: 'Check T3.' } })), note = r.note();
  note.setText('hi');
  assert.deepEqual(await note.send(), { ok: false, error: 'Check T3.' });
  await r.note().send();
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
