import { simulate } from './engine';
import type { Experiment } from './config';

self.onmessage = ({ data }: MessageEvent<Experiment>) => {
  try {
    const result = simulate(data, done => self.postMessage({ done }));
    self.postMessage({ result });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
