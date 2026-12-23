// Share what just happened on X (Todd): the button under the peaceful-view moon opens a post already
// written about the latest notable event, with a picture of the world. This module remembers that
// event (in memory only), writes the post and sends it. Native side: SharePlugin.java /
// SharePlugin.swift ("IdleShare"), which can attach the picture; the web (and any failure there)
// opens X's intent page, which takes text and a link only. No DOM at import: main.ts passes in the
// picture and the window calls.
import { Capacitor, registerPlugin } from '@capacitor/core';

export const SHARE_URL = 'https://toddbsmith.com/idle-fantasy/';

// ---- the latest moment ---------------------------------------------------------------------------
/** minor: a common item, a level-up, a local monster. big: a boss, a cleared dungeon, a shard. */
export type Rank = 'minor' | 'normal' | 'big';
export interface Moment { text: string; at: number; rank: Rank; /** For analytics: never the text. */ kind: string }
/** After this a moment is old news: the post says what the party is doing now instead. */
export const STALE_MS = 3 * 60_000;
/** For this long a minor moment does not push a big one aside (the loot after a boss fight). */
export const BIG_HOLD_MS = 60_000;

export function createMoments() {
  let last: Moment | null = null;
  return {
    note(text: string, now: number, rank: Rank = 'normal', kind = 'other') {
      if (rank === 'minor' && last?.rank === 'big' && now - last.at < BIG_HOLD_MS) return;
      last = { text, at: now, rank, kind };
    },
    latest(now: number): Moment | null { return last && now - last.at < STALE_MS ? last : null; },
  };
}

// ---- wording: "My party ..." without the ending, which postText adds -------------------------------
/** A name in mid-sentence: "The Hollow Heart" -> "the Hollow Heart". */
const mid = (name: string) => name.replace(/^The /, 'the ');
const the = (name: string) => /^the /i.test(name) ? mid(name) : `the ${name}`;
const a = (name: string) => /^the /i.test(name) ? mid(name) : `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

export const say = {
  town: (name: string, port: boolean) => `My party just found the ${port ? 'port' : 'town'} of ${mid(name)}`,
  castle: (name: string) => `My party just visited ${mid(name)}`,
  reached: (name: string) => `My party just reached ${mid(name)}`,
  dungeon: (name: string) => `My party just cleared ${mid(name)}`,
  boss: (name: string) => `My party just defeated ${the(name)}`,
  shard: (name: string) => `My party just found ${the(name)}`,
  vehicle: (id: 'canoe' | 'ship' | 'airship') => `My party just got ${a(id)}`,
  item: (name: string, rarity: string) => rarity === 'Common'
    ? `My party just found some new gear: ${name}`
    : `My party just found ${a(rarity.toLowerCase())} item: ${name}`,
  items: (count: number) => `My party just brought back ${count} new item${count === 1 ? '' : 's'}`,
  levelUp: (who?: string, level?: number) => who ? `${who} from my party just reached level ${level}` : 'My party just leveled up',
  monster: (name: string, boss: boolean) => `My party just met ${boss ? the(name) : a(name)} for the first time`,
  quest: (title: string) => `My party just finished the quest "${title}"`,
};

/** Nothing recent: what is happening right now. */
export function nowText(foe: { name: string; count: number; boss: boolean } | null, place: string): string {
  if (foe) {
    const others = foe.count - 1;
    return `My party is fighting ${foe.boss ? the(foe.name) : a(foe.name)}${others > 0 ? ` and ${others} other${others === 1 ? '' : 's'}` : ''}`;
  }
  return place ? `My party is exploring ${mid(place)}` : 'My party is out adventuring';
}

// ---- the post ------------------------------------------------------------------------------------
/** X's limit, and what any link counts as. */
const X_LIMIT = 280, X_URL = 23;
const ENDING = ' in Idle Fantasy.';
/** Room for the text itself: the limit less the link and the space before it. */
export const TEXT_MAX = X_LIMIT - X_URL - 1;

/** X counts most Latin text as 1 per character and the rest (CJK, emoji) as 2. */
export function xLength(text: string): number {
  let n = 0;
  for (const ch of text) n += ch.codePointAt(0)! <= 0x10ff ? 1 : 2;
  return n;
}

export function postText(moment: Pick<Moment, 'text'> | null, fallback: string): string {
  const body = (moment?.text ?? fallback).trim();
  if (xLength(body + ENDING) <= TEXT_MAX) return body + ENDING;
  let cut = '';
  for (const ch of body) {   // by code point: never half a surrogate pair (encodeURIComponent throws)
    if (xLength(`${cut}${ch}...${ENDING}`) > TEXT_MAX) break;
    cut += ch;
  }
  return `${cut.trimEnd()}...${ENDING}`;
}

export function intentUrl(text: string, url: string): string {
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}

/** Whole-number upscale for the picture: the world canvas (360x640) goes to 1080x1920, never blurred. */
export function pictureScale(height: number): number {
  return Math.max(1, Math.floor(1920 / Math.max(1, height)));
}

// ---- sending it ----------------------------------------------------------------------------------
export interface ShareBridge {
  /** image: a PNG in base64, no "data:" prefix. */
  /** completed: false = the iOS share sheet was closed without sharing (Android cannot tell). */
  post(o: { text: string; url: string; image?: string }): Promise<{ completed?: boolean } | void>;
}

/** The native bridge, or null on the web. */
export function shareBridge(): ShareBridge | null {
  if (!Capacitor.isNativePlatform()) return null;
  try { return registerPlugin<ShareBridge>('IdleShare'); } catch { return null; }
}

export interface SharerDeps {
  bridge: ShareBridge | null;
  /** Open the intent page. Throwing means it failed; a null window does not (noopener returns null). */
  open: (url: string) => void;
  /** The world as base64 PNG (only asked for when there is a bridge). */
  picture: () => string | undefined;
  now?: () => number;
}
export type ShareOutcome = 'app' | 'cancelled' | 'intent' | 'failed' | 'busy';

/** A second tap this soon is the same tap. */
const REPEAT_MS = 1000;
/** A bridge call that never answers stops blocking the button after this. */
const STUCK_MS = 15_000;

export function createSharer({ bridge, open, picture, now = Date.now }: SharerDeps) {
  let started = -Infinity, sending = false;
  const intent = (text: string, url: string): ShareOutcome => {
    try { open(intentUrl(text, url)); return 'intent'; } catch { return 'failed'; }
  };
  // Async, but everything up to the first await runs inside the tap: the web page opens (no popup
  // blocker) and the canvas is read there.
  return async function share(text: string, url = SHARE_URL): Promise<ShareOutcome> {
    const t = now();
    if (t - started < (sending ? STUCK_MS : REPEAT_MS)) return 'busy';
    started = t;
    sending = true;
    try {
      if (!bridge) return intent(text, url);
      let image: string | undefined;
      try { image = picture(); } catch { /* share the words without it */ }
      try {
        const r = await bridge.post({ text, url, ...(image ? { image } : {}) });
        return r?.completed === false ? 'cancelled' : 'app';
      } catch { return intent(text, url); }   // no plugin (older app) or it failed
    } finally { sending = false; }
  };
}
