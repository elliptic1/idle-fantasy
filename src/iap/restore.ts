// "Restore Purchases" (iOS only). App Review requires a visible restore control for the
// non-consumable Starter Bundle; on Android, Play restores owned purchases on every connect and
// this control is never shown, so Android behaviour is unchanged. Pure: no DOM, no Capacitor.
import { productById } from './catalog';

/** The restore control is shown only on the iOS app (Capacitor.getPlatform() === 'ios'). */
export const restoreAvailable = (platform: string) => platform === 'ios';

export const RESTORE_LABEL = 'Restore Purchases';
export const RESTORING_LABEL = 'Restoring…';

export type RestoreOutcome =
  | { kind: 'done'; synced: boolean; owned: string[]; restored: string[] }
  | { kind: 'unavailable' }
  | { kind: 'failed' }
  | { kind: 'busy' }
  | { kind: 'unsupported' };

const names = (ids: string[]) => ids.map(id => productById(id)?.name ?? id).join(', ');

/** The notice shown after a restore, or null when nothing should be said (already restoring). */
export function restoreMessage(r: RestoreOutcome): { title: string; detail: string } | null {
  const title = 'Restore Purchases';
  switch (r.kind) {
    case 'busy': case 'unsupported': return null;
    case 'unavailable': return { title, detail: 'The App Store is not available right now. Try again later.' };
    case 'failed': return { title, detail: 'Purchases could not be restored right now. Try again later.' };
    case 'done': {
      const offline = r.synced ? '' : ' The App Store could not be reached, so this used what this iPhone already knows.';
      if (r.restored.length) return { title, detail: `Restored: ${names(r.restored)}.${offline}` };
      if (r.owned.length) return { title, detail: `Your purchases are up to date: ${names(r.owned)}.${offline}` };
      return { title, detail: `No purchases to restore. Packs and gem packs are added when bought; only the Starter Bundle is kept and restored.${offline}` };
    }
  }
}
