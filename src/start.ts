// Entry point. Loading the game builds the world and blocks the page for a while, so the title
// picture is painted first and the game (src/main.ts) loads behind it.
import { showBootArt } from './bootArt';
import { takeNativeResume } from './nativeResume';
import { mayResume, readLastRun, RESUME_KEY, resumeFlagFresh, resumeReason } from './resumeAfterUpdate';

async function start() {
  let resuming = false;
  try {
    // An update relaunch goes straight back into the game: no title, so no picture either. Only
    // peeks at the flag: boot() in main.ts consumes it and decides.
    const now = Date.now(), prev = readLastRun(localStorage);
    const localFlag = resumeFlagFresh(Number(localStorage.getItem(RESUME_KEY)), now);
    if (mayResume(localFlag, prev, now)) {
      const nat = await takeNativeResume();
      resuming = resumeReason({ localFlag, nativeAt: nat?.at ?? null, prev, vc: nat?.versionCode ?? null, now }) !== null;
    }
  } catch { /* no storage: a normal start */ }
  if (!resuming) await showBootArt();
  await import('./main');
}
void start();
