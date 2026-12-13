// Cold start (Todd: "If you force quit the app and open it again from scratch, you see this screen
// for half a second before you see the splash screen"). The HUD is static markup in index.html while
// the title splash is built by JS, so until boot() runs the page showed an empty HUD. index.html now
// starts with html.booting: the HUD is invisible and the page wears the splash's night colour until
// the title is left; the Android launch screen and WebView background use that colour too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const html = read('index.html');
const head = html.slice(0, html.indexOf('</head>'));
const NIGHT = /\.intro-layer\s*\{[^}]*background:\s*(#[0-9a-f]{6})/i.exec(read('src/intro.css'))![1].toLowerCase();

test('the page boots in the booting state', () => {
  assert.match(html, /<html[^>]*class="[^"]*\bbooting\b/);
});

test('while booting, an inline style in <head> hides the HUD and paints the splash colour', () => {
  const style = /<style>([\s\S]*?)<\/style>/.exec(head)?.[1] ?? '';
  assert.ok(style, 'inline <style> in <head> (applies on the first frame, before any CSS/JS loads)');
  assert.match(style, /html\.booting #game > :not\(\.intro-layer\)[^{]*\{\s*visibility:\s*hidden/);
  const bg = /html\.booting, html\.booting body, html\.booting #game \{ background: (#[0-9a-f]{6})/i.exec(style)?.[1];
  assert.equal(bg?.toLowerCase(), NIGHT, 'boot colour = the title splash background');
});

test('the HUD markup comes after the boot guard (nothing paints before it)', () => {
  assert.ok(html.indexOf('</style>') < html.indexOf('class="hud"'));
  assert.ok(html.indexOf('class="hud"') > html.indexOf('</head>'));
});

test('boot() lifts the guard only once the title is left', () => {
  const main = read('src/main.ts');
  const boot = main.slice(main.indexOf('function boot()'), main.indexOf('function startAudio'));
  const onStart = boot.slice(boot.indexOf('onStart:'));
  assert.match(onStart, /document\.documentElement\.classList\.remove\('booting'\)/);
  assert.equal(main.split("classList.remove('booting')").length - 1, 1, 'removed in exactly one place');
  assert.ok(boot.indexOf('showTitle(') < boot.indexOf("remove('booting')"), 'inside the title callback');
});

test('Android launch screen, window and WebView backgrounds match the splash colour', () => {
  const cap = JSON.parse(read('capacitor.config.json'));
  assert.equal(cap.android.backgroundColor.toLowerCase(), NIGHT);
  const colors = read('android/app/src/main/res/values/colors.xml');
  assert.equal(/name="splashNight">(#[0-9a-f]{6})</i.exec(colors)?.[1].toLowerCase(), NIGHT);
  const styles = read('android/app/src/main/res/values/styles.xml');
  assert.match(styles, /windowSplashScreenBackground">@color\/splashNight/);
  assert.match(styles, /android:windowBackground">@color\/splashNight/);
});
