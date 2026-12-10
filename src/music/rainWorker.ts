// Renders rain stems off the main thread (see rainLoops.ts). Bundled by Vite into the app, so it
// loads from the APK with no network.
import { renderStem, type StemId } from './rainLoops';

self.onmessage = (e: MessageEvent<{ id: StemId; sampleRate: number }>) => {
  const s = renderStem(e.data.id, e.data.sampleRate);
  (self as unknown as Worker).postMessage(s, [s.left.buffer, s.right.buffer]);
};
