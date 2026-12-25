// The story reader's flow (Todd 2026-12-13: the quest story scroll), kept free of the DOM so it is unit
// tested (tests/quest-reader.test.ts). The view (scroll.ts) shows a page and types it out; this decides
// what a tap, Next, Skip or Back does and makes the quest system changes the old dialogue box made:
//   - a tap (or Next) while a page types shows the whole page; once it is out, it turns the page;
//   - past the last page the scene is read (sys.readBeat + save) and the next unread scene opens,
//     or the reader closes;
//   - Skip marks the scene read (sys.readBeat + save) and closes;
//   - Back (dismiss) closes without reading: the scene stays waiting in the Quests tab.
import type { Beat, MainQuest } from './story';

export interface ReaderQuests { nextBeat(): Beat | null; readBeat(id: string): void }
export interface ReaderView {
  /** Show page `line` of `beat` and start typing it; `fresh` when this scene was just opened. */
  show(beat: Beat, line: number, fresh: boolean): void;
  /** Show the rest of the page now. */
  finish(): void;
  /** The reader is done (`read`: the scene was finished or skipped; false for Back). */
  close(read: boolean): void;
  save(): void;
}
export type ReaderStep = 'reveal' | 'page' | 'scene' | 'done' | 'skip' | 'closed' | 'idle';

export class StoryReader {
  beat: Beat | null = null;
  line = 0;
  private replaying = false;
  /** True while the page is still typing. */
  typing = false;
  constructor(private sys: ReaderQuests, private view: ReaderView) {}

  get open() { return this.beat !== null; }
  get last() { return !!this.beat && this.line >= this.beat.lines.length - 1; }

  /** Rebuild the whole quest from current text, including scenes added since an older save. */
  replay(q: MainQuest) {
    this.start({ id: `m${q.n}:replay`, lines: [...q.intro, ...q.steps.flatMap(s => s.beat ?? []), ...q.outro] }, true);
  }

  start(b: Beat, replaying = false) {
    this.replaying = replaying;
    this.beat = b; this.line = 0; this.typing = true;
    this.view.show(b, 0, true);
  }
  /** The view finished typing the page by itself. */
  revealed() { this.typing = false; }

  /** A tap on the page, or Next / Done. */
  tap(): ReaderStep {
    if (!this.beat) return 'idle';
    if (this.typing) { this.typing = false; this.view.finish(); return 'reveal'; }
    return this.advance();
  }

  private advance(): ReaderStep {
    const b = this.beat!;
    if (this.line < b.lines.length - 1) {
      this.line++; this.typing = true;
      this.view.show(b, this.line, false);
      return 'page';
    }
    if (this.replaying) {
      this.beat = null;
      this.view.close(false);
      return 'done';
    }
    this.sys.readBeat(b.id);
    this.view.save();
    const more = this.sys.nextBeat();
    if (more) { this.start(more); return 'scene'; }
    this.beat = null;
    this.view.close(true);
    return 'done';
  }

  skip(): ReaderStep {
    if (!this.beat) return 'idle';
    if (!this.replaying) {
      this.sys.readBeat(this.beat.id);
      this.view.save();
    }
    this.beat = null;
    this.view.close(!this.replaying);
    return 'skip';
  }

  /** Back, or the Quests panel closed under the reader: nothing is marked read. */
  dismiss(): ReaderStep {
    if (!this.beat) return 'idle';
    this.beat = null;
    this.view.close(false);
    return 'closed';
  }
}

/** Roman numerals for chapter numbers (1..39 is plenty). */
export function roman(n: number) {
  let s = '';
  for (const [v, r] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) while (n >= v) { s += r; n -= v; }
  return s;
}
