// The native bridge (Android) and its resume-after-update answer, shared by the start-up art
// (src/start.ts) and boot (src/main.ts). takeResume removes the native flag, so it is asked once.
import { updateBridge, withTimeout, type UpdateBridge } from './appUpdate';

/** Null on the web and iOS. */
export const nativeBridge: Promise<UpdateBridge | null> = updateBridge();

export interface NativeResume { at: number; versionCode: number | null }
let asked: Promise<NativeResume | null> | null = null;

/** The native side of the resume flag (and the versionCode); null off Android, in an older APK, or if it hangs. */
export function takeNativeResume(): Promise<NativeResume | null> { return asked ??= take(); }

async function take(): Promise<NativeResume | null> {
  try {
    const b = await withTimeout(nativeBridge, 1500);
    if (!b?.takeResume) return null;
    const r = await withTimeout(b.takeResume(), 1500);
    if (!r?.ok) return null;
    const vc = Number(r.versionCode);
    return { at: Number(r.at) || 0, versionCode: Number.isFinite(vc) && vc > 0 ? vc : null };
  } catch { return null; }
}
