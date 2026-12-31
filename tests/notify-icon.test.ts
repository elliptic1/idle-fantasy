// Release builds strip resources that are only looked up by name; the notification icon then falls back to
// Android's "i" (Todd 2026-12-31). The configured icon must exist and be on a keep list.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the notification icon exists and survives resource shrinking', () => {
  const icon = JSON.parse(readFileSync('capacitor.config.json', 'utf8')).plugins.LocalNotifications.smallIcon;
  const res = 'android/app/src/main/res';
  assert.ok(existsSync(`${res}/drawable/${icon}.xml`));
  assert.ok(readFileSync(`${res}/raw/notification_icon_keep.xml`, 'utf8').includes(`@drawable/${icon}"`));
});
