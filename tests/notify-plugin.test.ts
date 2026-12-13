// Phone logcat at launch (2026-12-10): `Uncaught (in promise) Error: "LocalNotifications.then()" is
// not implemented on android`. A Capacitor plugin is a proxy whose every property is a native
// call, `then` included; resolving a promise with it runs that call. The loader must box it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlugin } from '../src/notify';

/** A stand-in for a Capacitor plugin proxy: unknown methods (like `then`) reject, as on Android. */
function proxyPlugin(touched: string[]) {
  return new Proxy({} as Record<string, unknown>, {
    get(_t, prop) {
      if (typeof prop !== 'string') return undefined;
      touched.push(prop);
      if (prop === 'createChannel') return async () => {};
      return () => Promise.reject(new Error(`"LocalNotifications.${prop}()" is not implemented on android`));
    },
  });
}

test('notify: the plugin loader resolves without touching the proxy\'s then()', async () => {
  const touched: string[] = [];
  const proxy = proxyPlugin(touched);
  const box = await Promise.race([
    loadPlugin(async () => ({ LocalNotifications: proxy as never })),
    new Promise<'hung'>(r => setTimeout(() => r('hung'), 500)),
  ]);
  assert.notEqual(box, 'hung', 'the loader settles');
  assert.ok(box && box !== 'hung' && box.ln === proxy, 'the plugin comes back boxed');
  assert.ok(!touched.includes('then'), `then() never called (touched: ${touched.join(',')})`);
  assert.ok(touched.includes('createChannel'));
});

test('notify: a missing plugin gives null', async () => {
  assert.equal(await loadPlugin(() => Promise.reject(new Error('no plugin'))), null);
});
