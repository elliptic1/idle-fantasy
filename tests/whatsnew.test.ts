// Play "What's new" notes from commits (scripts/whatsnew.mjs), Todd 2026-12-12:
// "can you start filling out the what's new section every time you make an update?"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-ignore plain ESM script, no types
import * as wn from '../scripts/whatsnew.mjs';

const { FALLBACK, PLAY_LIMIT, buildNotes, formatNotes, friendlyLine, linesForCommit, parseGitLog, writeNotes, main } = wn as any;
const c = (subject: string, body = '') => ({ sha: 'x', subject, body });
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('a Player-note trailer wins over the subject', () => {
  assert.deepEqual(
    linesForCommit(c('Haul: rigid sled lane (haul.ts) (Todd 2026-12-12)', 'Long technical body.\n\nPlayer-note: Knocked-out heroes are pulled on a sled that steers round trees')),
    ['Knocked-out heroes are pulled on a sled that steers round trees'],
  );
  // Even on a commit whose subject would be filtered as a chore.
  assert.deepEqual(linesForCommit(c('chore: tune numbers', 'Player-note: Monsters hit a little softer early on')), ['Monsters hit a little softer early on']);
  // Several notes in one commit are several bullets.
  assert.deepEqual(linesForCommit(c('feat: stuff', 'Player-note: One\nPlayer-note: Two')), ['One', 'Two']);
});

test('"Player-note: none" (or "-") hides a commit', () => {
  assert.deepEqual(linesForCommit(c('Lava fields have lava', 'Player-note: none')), []);
  assert.deepEqual(linesForCommit(c('Big new feature', 'Player-note: -')), []);
  assert.deepEqual(linesForCommit(c('Big new feature', 'player-note: None.')), []);
});

test('chores, tests, CI, refactors, docs and merges are not player-facing', () => {
  for (const s of [
    'chore: bump deps',
    'chore(deps): update vite',
    'test: cover chest loop',
    'tests: flaky fixture',
    'CI: trigger only on big-world',
    'ci: compute version in a step',
    'refactor: split world.ts',
    'refactor(world)!: new chunk store',
    'docs: AGENTS.md integration notes',
    'build: gradle 9',
    'lint: fix warnings',
    'types: stricter Hero',
    'tooling: headless renderer',
    'workflow: cache npm',
    'scripts: install-dev tweaks',
    "Merge branch 'monsters' into big-world",
    'Merge pull request #12 from elliptic1/x',
    'Revert "Lava fields have lava"',
  ]) assert.equal(friendlyLine(s), null, s);
});

test('real-style subjects map to short friendly lines', () => {
  assert.equal(
    friendlyLine('Launcher icon: a big, magical sword corner to corner (Todd 2026-12-12: S1\'s sword was small in a lot of dark space)'),
    'Launcher icon: a big, magical sword corner to corner',
  );
  assert.equal(friendlyLine('Launcher icon: a big, magical sword corner to corner (Todd 2026-12-12)'), 'Launcher icon: a big, magical sword corner to corner');
  // Fixes read as player wording.
  assert.equal(friendlyLine('fix: chests no longer block the road'), 'Fixed chests no longer block the road');
  assert.equal(friendlyLine('fix(ui): the gold counter overlapping the quest line [task-42]'), 'Fixed the gold counter overlapping the quest line');
  assert.equal(friendlyLine('feat: boat quests'), 'Boat quests');
  // Technical explanation after ";" / ". " and file names are dropped; long lines fit.
  const lava = friendlyLine(
    'Lava fields have lava: glowing, animated lava pools and lava rivers in the lava biome, volcanic ground with glowing fissures, embers and a night glow; lava is impassable and never near roads, places, camps or springs (Todd 2026-12-12: "I\'m in the lava fields but there\'s no lava")',
  );
  assert.equal(lava, 'Lava fields have lava');
  assert.equal(friendlyLine('KO sled crew steers round trunks (haul.ts)'), 'KO sled crew steers round trunks');
  const update = friendlyLine(
    "Update pill finally works: updateBridge returned the Capacitor plugin proxy from an async function, whose 'then' hangs the promise forever, so Play was never asked (0.0.11-0.0.15). Hand out a plain wrapper object instead (Todd 2026-12-12: Play Store shows Update, the game does not)",
  );
  assert.equal(update, 'Update pill finally works');
  for (const l of [lava, update]) assert.ok(l.length <= 90);
});

test('duplicates collapse and nothing player-facing falls back', () => {
  assert.equal(buildNotes([c('Boat quests'), c('feat: boat quests')]), '• Boat quests');
  assert.equal(buildNotes([]), FALLBACK);
  assert.equal(buildNotes([c('CI: x'), c('test: y'), c('Real thing', 'Player-note: none')]), FALLBACK);
  assert.equal(FALLBACK, 'Bug fixes and polish.');
});

test('notes stay within 500 characters, dropping whole bullets', () => {
  const lines = Array.from({ length: 30 }, (_, i) => `Feature number ${i} makes the world a little bit more wonderful to explore`);
  const notes = formatNotes(lines);
  assert.ok(notes.length <= PLAY_LIMIT, String(notes.length));
  assert.equal(PLAY_LIMIT, 500);
  const bullets = notes.split('\n');
  assert.equal(bullets.at(-1), '• And more.');
  for (const b of bullets.slice(0, -1)) assert.ok(lines.includes(b.slice(2)), 'whole bullet: ' + b);
  assert.equal(bullets[0], '• ' + lines[0]);
  // Everything fits: no "And more."
  const short = formatNotes(['One', 'Two', 'Three']);
  assert.equal(short, '• One\n• Two\n• Three');
});

test('notes go to whatsNew/whatsnew-en-US, and git history end to end', () => {
  const dir = mkdtempSync(join(tmpdir(), 'whatsnew-'));
  try {
    const file = writeNotes(join(dir, 'out'), '• Hello');
    assert.equal(file, join(dir, 'out', 'whatsnew-en-US'));
    assert.deepEqual(readdirSync(join(dir, 'out')), ['whatsnew-en-US']);
    assert.equal(readFileSync(file, 'utf8').trim(), '• Hello');

    const repo = join(dir, 'repo');
    const g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
    execFileSync('git', ['init', '-q', repo]);
    g('config', 'user.email', 't@example.com');
    g('config', 'user.name', 'T');
    const commit = (msg: string) => {
      writeFileSync(join(repo, 'f'), msg);
      g('add', 'f');
      g('commit', '-q', '-m', msg);
      return g('rev-parse', 'HEAD');
    };
    const base = commit('Initial');
    commit('Chests sparkle (Todd 2026-12-12)');
    commit('test: chest sparkle');
    commit('Airship docks at towers\n\nPlayer-note: The airship can land on town towers');
    const cwd = process.cwd();
    const log = console.log, err = console.error;
    console.log = () => {};
    console.error = () => {};
    try {
      process.chdir(repo);
      const out = join(dir, 'wn');
      assert.equal(main(['--base', base, '--out', out]), '• The airship can land on town towers\n• Chests sparkle');
      assert.equal(readFileSync(join(out, 'whatsnew-en-US'), 'utf8'), '• The airship can land on town towers\n• Chests sparkle\n');
      // Unknown or non-ancestor base: just the head commit, never a failure.
      assert.equal(main(['--base', 'deadbeef', '--out', out]), '• The airship can land on town towers');
      assert.equal(main(['--out', out]), '• The airship can land on town towers');
    } finally {
      process.chdir(cwd);
      console.log = log;
      console.error = err;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseGitLog reads the %H%x1f%B%x1e format', () => {
  const raw = 'abc\x1fSubject one\n\nBody line\nPlayer-note: X\n\x1e\ndef\x1fSubject two\n\x1e\n';
  assert.deepEqual(parseGitLog(raw), [
    { sha: 'abc', subject: 'Subject one', body: 'Body line\nPlayer-note: X' },
    { sha: 'def', subject: 'Subject two', body: '' },
  ]);
});

test('the Play workflow generates the notes before the upload and passes whatsNewDirectory', () => {
  const yml = read('.github/workflows/play-internal.yml');
  const gen = yml.indexOf('scripts/whatsnew.mjs');
  const upload = yml.indexOf('r0adkll/upload-google-play');
  assert.ok(gen > 0 && upload > gen, 'notes step before upload');
  assert.match(yml, /whatsNewDirectory:\s*whatsnew\b/);
  assert.match(yml, /fetch-depth:\s*0/);
  assert.match(yml, /actions:\s*read/);
  assert.match(yml, /contents:\s*read/);
  assert.match(read('scripts/play-track-report.py'), /releaseNotes/);
});
