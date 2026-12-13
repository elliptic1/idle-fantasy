// Android audio focus (native side: AudioFocusPlugin.java, "IdleAudioFocus"). The game asks for focus
// only while its music is on, so a muted game never pauses the player's podcast; losing focus (a
// phone call, another app's music) reports has=false and the caller silences the game until focus
// comes back. On the web, and in tests, it is a no-op that always reports focus.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface IdleAudioFocusPlugin {
  want(o: { want: boolean }): Promise<{ has: boolean }>;
  addListener(event: 'focus', cb: (d: { has: boolean }) => void): Promise<PluginListenerHandle>;
}

/** Returns `want(soundOn)`: call it at start and whenever the Sound/Music settings change. */
export function initAudioFocus(onFocus: (has: boolean) => void): (soundOn: boolean) => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  let plugin: IdleAudioFocusPlugin;
  try { plugin = registerPlugin<IdleAudioFocusPlugin>('IdleAudioFocus'); } catch { return () => {}; }
  let wanted = false;
  void plugin.addListener('focus', d => { if (wanted) onFocus(!!d.has); }).catch(() => {});
  return soundOn => {
    wanted = soundOn;
    if (!soundOn) onFocus(true);   // nothing to protect: never hold the game silent for focus
    void plugin.want({ want: soundOn })
      .then(r => { if (wanted) onFocus(!!r.has); })
      .catch(() => onFocus(true)); // an older APK without the plugin: behave as before
  };
}
