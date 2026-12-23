// The share button: what it remembers, what it writes and how it sends it (src/share.ts), and that
// both apps have the IdleShare plugin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BIG_HOLD_MS, createMoments, createSharer, intentUrl, nowText, pictureScale, postText, say, SHARE_URL, STALE_MS, TEXT_MAX, xLength,
  type ShareBridge,
} from '../src/share';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('a moment goes stale after about three minutes', () => {
  const m = createMoments();
  assert.equal(m.latest(0), null);
  m.note('a', 1000);
  assert.equal(m.latest(1000 + STALE_MS - 1)?.text, 'a');
  assert.equal(m.latest(1000 + STALE_MS), null);
});

test('a minor moment does not push aside a fresh big one; anything else does', () => {
  const m = createMoments();
  m.note('boss', 0, 'big');
  m.note('common item', 1000, 'minor');
  assert.equal(m.latest(1000)?.text, 'boss');
  m.note('town', 2000);
  assert.equal(m.latest(2000)?.text, 'town');
  m.note('boss', 3000, 'big');
  m.note('dungeon', 3001, 'big');
  assert.equal(m.latest(3001)?.text, 'dungeon');
  m.note('level up', 3001 + BIG_HOLD_MS, 'minor');
  assert.equal(m.latest(3001 + BIG_HOLD_MS)?.text, 'level up');
});

test('post text: the moment, else what is happening now', () => {
  assert.equal(postText({ text: say.boss('Thornhide Boar') }, 'x'), 'My party just defeated the Thornhide Boar in Idle Fantasy.');
  assert.equal(postText(null, nowText(null, 'The Veilward Rim')), 'My party is exploring the Veilward Rim in Idle Fantasy.');
  assert.equal(postText(null, nowText({ name: 'Ember Slime', count: 1, boss: false }, 'x')), 'My party is fighting an Ember Slime in Idle Fantasy.');
  assert.equal(nowText({ name: 'Bat', count: 3, boss: false }, 'x'), 'My party is fighting a Bat and 2 others');
  assert.equal(nowText(null, ''), 'My party is out adventuring');
  assert.equal(say.boss('The Hollow Heart'), 'My party just defeated the Hollow Heart');
  assert.equal(say.item('Rope Belt', 'Common'), 'My party just found some new gear: Rope Belt');
  assert.equal(say.item('Sun Blade', 'Epic'), 'My party just found an epic item: Sun Blade');
});

test('text plus link fits X: long names are cut, never mid surrogate pair', () => {
  for (const name of ['x'.repeat(400), '\u{1F409}'.repeat(300)]) {
    const text = postText({ text: say.dungeon(name) }, '');
    assert.ok(xLength(text) <= TEXT_MAX, `${xLength(text)}`);
    assert.ok(xLength(text) + 1 + 23 <= 280);
    assert.ok(text.endsWith('... in Idle Fantasy.'));
    assert.doesNotThrow(() => intentUrl(text, SHARE_URL));
  }
});

test('intent URL: text and link are encoded params', () => {
  const u = new URL(intentUrl('Tom & "Jerry" #1?', SHARE_URL));
  assert.equal(u.origin + u.pathname, 'https://x.com/intent/post');
  assert.equal(u.searchParams.get('text'), 'Tom & "Jerry" #1?');
  assert.equal(u.searchParams.get('url'), SHARE_URL);
});

test('picture: whole-number upscale only', () => {
  assert.equal(pictureScale(640), 3);
  assert.equal(pictureScale(4000), 1);
});

test('web: the intent page opens inside the tap, once for a double tap, and no picture is made', async () => {
  const opened: string[] = [];
  let t = 0;
  const share = createSharer({ bridge: null, open: u => { opened.push(u); }, picture: () => { throw new Error('not wanted'); }, now: () => t });
  const first = share('hi');
  assert.equal(opened.length, 1, 'synchronous');
  assert.equal(await share('hi'), 'busy');
  assert.equal(await first, 'intent');
  t = 2000;
  assert.equal(await share('hi'), 'intent');
});

test('app: picture goes to the bridge; in flight taps are ignored; the guard clears', async () => {
  const posts: Parameters<ShareBridge['post']>[0][] = [];
  let done = () => {};
  let t = 0;
  const share = createSharer({
    bridge: { post: o => { posts.push(o); return new Promise<void>(r => { done = r; }); } },
    open: () => assert.fail('no fallback'), picture: () => 'QUJD', now: () => t,
  });
  const first = share('hi');
  t = 5000;
  assert.equal(await share('hi'), 'busy');
  done();
  assert.equal(await first, 'app');
  assert.deepEqual(posts, [{ text: 'hi', url: SHARE_URL, image: 'QUJD' }]);
  void share('again');
  assert.equal(posts.length, 2);
});

test('app: a failed picture still shares; a failed bridge falls back; total failure says so', async () => {
  const opened: string[] = [];
  const posted: object[] = [];
  const noPicture = createSharer({ bridge: { post: async o => { posted.push(o); } }, open: () => {}, picture: () => { throw new Error('tainted'); } });
  assert.equal(await noPicture('hi'), 'app');
  assert.deepEqual(posted, [{ text: 'hi', url: SHARE_URL }]);
  const bridge = { post: () => Promise.reject(new Error('not implemented')) };
  assert.equal(await createSharer({ bridge, open: u => { opened.push(u); }, picture: () => undefined })('hi'), 'intent');
  assert.deepEqual(opened, [intentUrl('hi', SHARE_URL)]);
  assert.equal(await createSharer({ bridge, open: () => { throw new Error('no'); }, picture: () => undefined })('hi'), 'failed');
});

test('the button sits right after the peaceful-view moon', () => {
  assert.match(read('index.html'), /<button id="peaceful-view"(?:(?!<button)[\s\S])*<\/button>\s*<button id="share-x"/);
});

test('IdleShare is registered on Android and iOS', () => {
  const java = read('android/app/src/main/java/com/tbse/idlefantasy/SharePlugin.java');
  assert.match(java, /@CapacitorPlugin\(name = "IdleShare"\)/);
  assert.match(java, /public void post\(PluginCall call\)/);
  assert.match(read('android/app/src/main/java/com/tbse/idlefantasy/MainActivity.java'), /registerPlugin\(SharePlugin\.class\)/);
  assert.match(read('android/app/src/main/AndroidManifest.xml'), /<queries>\s*<package android:name="com\.twitter\.android" \/>/);
  assert.match(read('ios/App/App/SharePlugin.swift'), /jsName = "IdleShare"/);
  assert.match(read('ios/App/App/MainViewController.swift'), /registerPluginInstance\(SharePlugin\(\)\)/);
  assert.match(read('ios/App/App/Info.plist'), /NSPhotoLibraryAddUsageDescription/);
  const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
  assert.equal(pbx.split('\n').filter(l => l.includes('SharePlugin.swift')).length, 4);
});

test('closing the iOS share sheet without sharing is not counted as a share', async () => {
  const share = createSharer({ bridge: { post: async () => ({ completed: false }) }, open: () => assert.fail('no web page'), picture: () => undefined });
  assert.equal(await share('hi'), 'cancelled');
});
