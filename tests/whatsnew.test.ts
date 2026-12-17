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

const { FALLBACK, PLAY_LIMIT, buildNotes, formatNotes, friendlyLine, linesForCommit, looksInternal, onlyNonPlayerPaths, parseGitLog, writeNotes, main } = wn as any;
const c = (subject: string, body = '', files?: string[]) => ({ sha: 'x', subject, body, files });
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
    assert.equal(readFileSync(file, 'utf8'), '• Hello'); // no trailing newline for Play

    const repo = join(dir, 'repo');
    const g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
    execFileSync('git', ['init', '-q', repo]);
    g('config', 'user.email', 't@example.com');
    g('config', 'user.name', 'T');
    execFileSync('mkdir', ['-p', join(repo, 'src'), join(repo, 'tools')]);
    const commit = (msg: string, path = 'src/game.ts') => {
      writeFileSync(join(repo, path), msg);
      g('add', path);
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
      // A Player-note in the range: only Player-note lines ("Chests sparkle" has none).
      assert.equal(main(['--base', base, '--out', out]), '• The airship can land on town towers');
      assert.equal(readFileSync(join(out, 'whatsnew-en-US'), 'utf8'), '• The airship can land on town towers');
      // No Player-note: guessed from subjects, tools-only commits skipped by their paths.
      const mid = g('rev-parse', 'HEAD');
      commit('Rivers sparkle at dawn');
      commit('Sparkle checker: compare two dawns', 'tools/sparkle.mjs');
      assert.equal(main(['--base', mid, '--out', out]), '• Rivers sparkle at dawn');
      // Unknown or non-ancestor base: just the head commit, never a failure.
      assert.equal(main(['--base', 'deadbeef', '--out', out]), FALLBACK); // head commit is tools-only
      assert.equal(main(['--out', out]), FALLBACK);
    } finally {
      process.chdir(cwd);
      console.log = log;
      console.error = err;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseGitLog reads the %x1e%H%x1f%B%x1f --name-only format', () => {
  const raw = '\x1eabc\x1fSubject one\n\nBody line\nPlayer-note: X\n\x1f\n\nsrc/a.ts\ntools/b.mjs\n\x1edef\x1fSubject two\n\x1f\n';
  assert.deepEqual(parseGitLog(raw), [
    { sha: 'abc', subject: 'Subject one', body: 'Body line\nPlayer-note: X', files: ['src/a.ts', 'tools/b.mjs'] },
    { sha: 'def', subject: 'Subject two', body: '', files: [] },
  ]);
  // Without file lists the files are unknown.
  assert.deepEqual(parseGitLog('abc\x1fOnly subject\n\x1e'), [{ sha: 'abc', subject: 'Only subject', body: '' }]);
});

test('commits that only touch tools, tests, screenshots, scripts, CI or docs are skipped', () => {
  for (const files of [
    ['tools/chest-gold-shot.mjs'],
    ['tests/steer-hold.test.ts'],
    ['screenshots/chest.png', 'design/shots/a.png'],
    ['scripts/whatsnew.mjs'],
    ['.github/workflows/play-internal.yml'],
    ['docs/analytics-plan.md'],
    ['AGENTS.md', 'README.md'],
    ['icon-options/big-sword.png'],
    ['play-assets/feature.png'],
    [], // an empty commit with no Player-note
  ]) {
    assert.equal(onlyNonPlayerPaths(files), true, files.join(' '));
    assert.deepEqual(linesForCommit(c('Rivers sparkle at dawn', '', files)), [], files.join(' '));
  }
  // Touching the game keeps a commit eligible, even alongside tools and tests.
  for (const files of [['src/world.ts', 'tools/x.mjs', 'tests/x.test.ts'], ['android/app/src/main/res/mipmap/ic.png'], ['public/music.ogg'], ['index.html'], ['assets/sword.png']]) {
    assert.equal(onlyNonPlayerPaths(files), false, files.join(' '));
    assert.deepEqual(linesForCommit(c('Rivers sparkle at dawn', '', files)), ['Rivers sparkle at dawn']);
  }
  assert.equal(onlyNonPlayerPaths(undefined), false); // unknown: judged by subject only
});

test('subjects that name code or tooling are skipped, plain topic subjects kept', () => {
  for (const s of [
    'HeldCounter: HUD number that holds chest gold until its coins land (real total unchanged)',
    'updateBridge: hand out a plain wrapper',
    'Tools/: screenshots and checks of a normal launch and an update relaunch',
    'tools/resume-update-shot.mjs: screenshots and checks of a normal launch',
    'src/world: chunk cache',
    'world.ts: split helpers',
    'save_state: version 3',
    'steer-hold test: two obstacle runs are enough',
    'Chest gold tests: cover the pulse',
    'Chest-gold screenshot tool: step the world clock to each reveal beat; expose hudGold in the ?qa hook',
    'Chest gold: keep holds alive while reveals play (slow frames never time out early); chest-gold screenshot tool',
    'Screenshots of the hometown at dusk',
    'Release notes for the update relaunch change',
  ]) {
    assert.equal(looksInternal(s), true, s);
    assert.deepEqual(linesForCommit(c(s, '', ['src/main.ts'])), [], s);
  }
  for (const [s, line] of [
    ['Launcher icon: a big, magical sword corner to corner (Todd 2026-12-12)', 'Launcher icon: a big, magical sword corner to corner'],
    ['Lava fields have lava: glowing, animated lava pools; lava is impassable', 'Lava fields have lava: glowing, animated lava pools'],
    ['Pop-ups: windows never overlap', 'Pop-ups: windows never overlap'],
    ['Chest gold: the HUD gold box goes up when the coins land and it pulses', 'Chest gold: the HUD gold box goes up when the coins land and it pulses'],
    ['KO sled crew steers round trunks (haul.ts)', 'KO sled crew steers round trunks'],
    ['Merge the quest tracker and travel pin into one line', 'Merge the quest tracker and travel pin into one line'],
    ["World Map detail: close up the Map draws the generator's own fields; headless render tools", "World Map detail: close up the Map draws the generator's own fields"],
  ]) {
    assert.equal(looksInternal(s), false, s);
    assert.deepEqual(linesForCommit(c(s, '', ['src/main.ts'])), [line], s);
  }
});

test('a range with any Player-note uses only Player-note lines', () => {
  const range = [
    c('Release notes', 'Player-note: Boats can carry the party across lakes', []),
    c('Boat hull art', '', ['src/boat.ts']),
    c('Boat steering', '', ['src/boat.ts']),
  ];
  assert.equal(buildNotes(range), '• Boats can carry the party across lakes');
  // "Player-note: none" counts as writing notes: the siblings stay out, and nothing left falls back.
  assert.equal(buildNotes([c('Tidy boat code', 'Player-note: none', ['src/boat.ts']), c('Boat steering', '', ['src/boat.ts'])]), FALLBACK);
  // Without any Player-note the filtered guesses are used.
  assert.equal(buildNotes([c('Boat steering', '', ['src/boat.ts']), c('BoatHull: art', '', ['src/boat.ts'])]), '• Boat steering');
});

// The commits of Play builds 0.0.28 (deb3b64..ed3e64f) and 0.0.29 (ed3e64f..dc66ee6), newest first.
const CO = 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>';
test('real range 0.0.28: only the chest-gold Player-note', () => {
  const range = [
    c('Chest-gold screenshot tool: step the world clock to each reveal beat; expose hudGold in the ?qa hook', CO + '\nPlayer-note: Treasure chest gold now counts up in your gold total when the coins fly into it and it pulses.', ['src/main.ts', 'tools/chest-gold-shot.mjs']),
    c('Chest gold: keep holds alive while reveals play (slow frames never time out early); chest-gold screenshot tool', CO, ['src/world.ts', 'tests/chest-gold-hud.test.ts', 'tools/chest-gold-shot.mjs']),
    c('Chest gold: the HUD gold box goes up when the coins land and it pulses, not when the chest opens', 'World holds each gold reveal\'s amount via signals.hold (token per chest).\n' + CO, ['src/heldCounter.ts', 'src/main.ts', 'src/world.ts', 'tests/chest-gold-hud.test.ts']),
    c('HeldCounter: HUD number that holds chest gold until its coins land (real total unchanged)', CO, ['src/heldCounter.ts', 'tests/held-counter.test.ts']),
  ];
  assert.equal(buildNotes(range), '• Treasure chest gold now counts up in your gold total when the coins fly into it and it pulses');
});

test('real range 0.0.29: only the update-relaunch Player-note', () => {
  const range = [
    c('Release notes for the update relaunch change', 'Player-note: After you tap Update while playing, the game comes straight back with no tap-to-start screen.', []),
    c('tools/resume-update-shot.mjs: screenshots and checks of a normal launch (splash) and an update relaunch (straight into the game)', CO, ['tools/resume-update-shot.mjs']),
    c('Update relaunch skips the splash: tapping Update while playing saves, sets a one-shot resume flag', CO, ['src/appUpdate.ts', 'src/main.ts', 'src/resumeAfterUpdate.ts', 'tests/resume-after-update.test.ts']),
  ];
  assert.equal(buildNotes(range), '• After you tap Update while playing, the game comes straight back with no tap-to-start screen');
});

test('the release workflow generates the notes before the submit step and passes them on', () => {
  const yml = read('.github/workflows/release.yml');
  const gen = yml.indexOf('scripts/whatsnew.mjs');
  const submit = yml.indexOf('store-submit.py prepare --version');
  assert.ok(gen > 0 && submit > gen, 'notes step before submit');
  assert.match(yml, /whatsNewDirectory:\s*whatsnew\b/);
  assert.match(yml, /fetch-depth:\s*0/);
  assert.match(read('scripts/play-track-report.py'), /releaseNotes/);
});

test('a batch build with many Player-notes: deduped, newest first, long notes shortened, whole bullets, <= 500', () => {
  const { MAX_NOTE } = wn as any;
  const long = 'The airship can now land on any flat ground near the Starforge and ' + 'it waits for the party while they explore the island and the lava sea around it'.repeat(2);
  const range = [ // git log order: newest first
    c('Moon lower', 'Player-note: The moon now rises lower so you can see it under the top bar at night', ['src/bigworld/celestial.ts']),
    c('Tidy', 'Player-note: none', ['src/x.ts']),
    c('Airship landing', 'Player-note: ' + long, ['src/bigworld/airship.ts']),
    c('Boat quest', 'Player-note: A new quest asks you to find a boat when the sea blocks your way', ['src/q.ts']),
    c('Boat quest again', 'Player-note: a new quest asks you to find a boat, when the sea blocks your way.', ['src/q.ts']),
    ...Array.from({ length: 8 }, (_, i) => c('Feature ' + i, `Player-note: Feature number ${i} makes the world a little more wonderful`, ['src/f.ts'])),
  ];
  const notes = buildNotes(range);
  assert.ok(notes.length <= PLAY_LIMIT, String(notes.length));
  const bullets = notes.split('\n');
  assert.equal(bullets[0], '• The moon now rises lower so you can see it under the top bar at night');
  assert.ok(bullets.every((b) => b.startsWith('• ')), 'every line is a bullet');
  assert.ok(bullets.every((b) => b.length <= MAX_NOTE + 2), 'no bullet longer than MAX_NOTE');
  assert.equal(bullets.filter((b) => /find a boat/i.test(b)).length, 1, 'duplicate note once');
  assert.ok(!bullets.some((b) => /none/i.test(b)));
  assert.equal(bullets.at(-1), '• And more.');
  assert.ok(bullets.some((b) => /^• Feature number 0\b/.test(b)), 'shorter notes after a long one still fit');
  // Older notes are the ones left out
  assert.ok(!bullets.includes('• Feature number 7 makes the world a little more wonderful'));
});

test('a long bullet that does not fit is skipped, the shorter ones after it still fit', () => {
  const lines = ['A'.repeat(60), 'B b '.repeat(34).trim(), 'C'.repeat(60), 'D'.repeat(70)];
  const notes = formatNotes(lines, 200);
  assert.ok(notes.length <= 200);
  assert.deepEqual(notes.split('\n'), ['• ' + 'A'.repeat(60), '• ' + 'C'.repeat(60), '• And more.']);
});

test('develop goes to internal testing; main goes to Google Play and the App Store daily batch, no test gate', () => {
  const yml = read('.github/workflows/release.yml');
  const on = yml.slice(yml.indexOf('\non:'), yml.indexOf('\nconcurrency:'));
  assert.match(on, /push:\s*\n\s*branches: \[main, develop\]/);
  assert.match(yml, /cancel-in-progress:\s*false/);
  assert.doesNotMatch(yml, /--test-shard=|npm test|tsx --test/, 'no test gate');
  // Internal testing: develop uploads Android to Play internal track and sets TestFlight notes/groups.
  const internalSub = yml.slice(yml.indexOf('\n  submit_internal:'), yml.indexOf('\n  # Production:'));
  assert.match(internalSub, /channel == 'internal'/);
  assert.match(internalSub, /track: internal/);
  // Play production gets a version only after both builds succeeded, after the canonical check.
  assert.match(yml, /submit:\n\s*needs: \[version, android, ios\]/);
  const sub = yml.slice(yml.indexOf('\n  submit:'), yml.indexOf('\n  sync:'));
  assert.match(sub, /channel == 'production'/);
  const [prep, play] = ['store-submit.py prepare', 'r0adkll/upload-google-play'].map((x) => sub.indexOf(x));
  assert.ok(prep > 0 && play > prep, 'canonical check, then the Play upload');
  assert.match(sub, /track: production/);
  assert.equal((yml.match(/uses: r0adkll\/upload-google-play/g) || []).length, 2, 'one internal and one production Play upload');
  // The App Store: only the hourly queue sends for review (Todd 2026-12-16: once a day, after the last batch was approved).
  const sync = yml.slice(yml.indexOf('\n  sync:'));
  assert.match(sync, /scripts\/store-sync\.py/);
  assert.match(sync, /python3 scripts\/apple-queue\.py/);
  assert.equal((yml.match(/apple-queue\.py/g) || []).length, 2, 'the App Store is submitted in one place');
  assert.equal((yml.match(/node scripts\/next-version\.mjs/g) || []).length, 1, 'one place decides the version');
});
