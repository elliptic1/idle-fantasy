#!/usr/bin/env node
// Play "What's new" release notes from the commits since the previous Play build.
//
//   node scripts/whatsnew.mjs [--base <sha>] [--head <ref>] [--out <dir>] [--locale en-US]
//
// Writes <out>/whatsnew-<locale> (the file name r0adkll/upload-google-play's whatsNewDirectory wants)
// and prints the notes. Notes are "• line" bullets, at most 500 characters (the Play limit).
// A commit line "Player-note: <text>" wins; "Player-note: none" (or "-") hides the commit. When any
// commit in the range has a Player-note line, only Player-note lines are used. Otherwise subjects are
// shortened into lines, skipping chores/tests/CI/refactors/docs/merges, commits that touch no game
// path (src/, android/, public/, assets/, index.html) and subjects that name code ("HeldCounter: ...").
// Never fails: on any error it writes "Bug fixes and polish." and exits 0.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FALLBACK = 'Bug fixes and polish.';
export const PLAY_LIMIT = 500;
export const MAX_LINE = 90;
const BULLET = '• ';
const AND_MORE = BULLET + 'And more.';

// Conventional prefixes / leading topic words of commits players never see.
const SKIP_PREFIX =
  /^(?:test|tests|testing|ci|chore|chores|refactor|docs?|build|lint|style|types?|typing|tooling|tools?|workflows?|scripts?|deps?|dependencies|release|wip|debug|dev|infra|agents?|meta|revert)(?:\([^)]*\))?!?\s*:/i;
const SKIP_START =
  /^(?:merge (?:branch|pull request|remote|tag|commit)\b|merge ['"]|revert\b|bump\b|wip\b|agents\.md\b|claude\.md\b|readme\b|ci\b|tests?\b|refactor\b|lint\b|typecheck\b|chore\b)/i;
const CONVENTIONAL_PREFIX = /^(?:feat|feature|fix|fixes|bugfix|hotfix|perf|ux|ui|content|game|gameplay)(?:\([^)]*\))?!?\s*:\s*/i;
const FIX_PREFIX = /^(?:fix|fixes|bugfix|hotfix)(?:\([^)]*\))?!?\s*:\s*/i;
const NOTE_LINE = /^\s*player[- ]notes?\s*:\s*(.*)$/i;

/**
 * Split `git log --format=%x1e%H%x1f%B%x1f --name-only` output into {sha, subject, body, files}
 * commits (files: the paths the commit changed). Without the trailing %x1f (no --name-only)
 * `files` is undefined: unknown, so the commit is not judged by its paths.
 */
export function parseGitLog(raw) {
  return String(raw || '')
    .split('\x1e')
    .map((rec) => rec.replace(/^\s+/, ''))
    .filter((rec) => rec.includes('\x1f'))
    .map((rec) => {
      const [sha, msg = '', fileList] = rec.split('\x1f');
      const lines = msg.replace(/\r/g, '').split('\n');
      const commit = { sha: sha.trim(), subject: (lines[0] || '').trim(), body: lines.slice(1).join('\n').trim() };
      if (fileList !== undefined) commit.files = fileList.split('\n').map((f) => f.trim()).filter(Boolean);
      return commit;
    });
}

// Paths whose changes players can see: the game itself and the Android shell around it.
// Anything else (tools/, tests/, screenshots/, scripts/, .github/, docs/, *.md, icon-options/,
// play-assets/, design/, package files...) is invisible in the game.
const PLAYER_PATH = /^(?:src|android|ios|public|assets|res)\/|^index\.html$|^capacitor\.config\.[a-z]+$/i;

/** True when we know the commit's files and none of them is a player-visible path. */
export function onlyNonPlayerPaths(files) {
  if (!Array.isArray(files)) return false;
  return !files.some((f) => PLAYER_PATH.test(f) && !/\.md$/i.test(f));
}

/**
 * Subjects that name code rather than the game: a leading CamelCase/camelCase identifier
 * ("HeldCounter: ...", "updateBridge: ..."), a path or file ("Tools/: ...", "tools/x.mjs: ...",
 * "src/world: ..."), "<name> test: ...", snake_case, or screenshot/QA tooling.
 * Plain topic words ("Launcher icon: ...", "Chest gold: ...", "Pop-ups: ...") are fine.
 */
export function looksInternal(subject) {
  const s = String(subject || '').trim();
  const colon = s.indexOf(':');
  const head = colon > 0 ? s.slice(0, colon).trim() : '';
  if (head) {
    if (/^[A-Za-z]*[a-z][A-Z]\w*$/.test(head)) return true; // HeldCounter, updateBridge, appUpdate
    if (!/\s/.test(head) && (/\/$/.test(head) || /^\.?[a-z0-9_.-]+\//.test(head) || /\.[a-z]{1,5}$/i.test(head))) return true; // Tools/, src/x, a.ts
    if (/\w_\w/.test(head) && !/\s/.test(head)) return true; // snake_case
    if (/\btests?$/i.test(head)) return true; // "steer-hold test: ...", "Chest gold tests: ..."
  }
  // Tooling named anywhere, or test/screenshot words in the part that would become the bullet
  // (a feature subject may end with "; headless render tools").
  if (/\b(?:screenshot|shot|qa) tools?\b|\bqa hook\b|\?qa\b|\btest (?:helper|fixture|harness)s?\b/i.test(s)) return true;
  const lead = s.split(/;\s|\.\s|\s\(/)[0];
  if (/\bscreenshots?\b|\bheadless\b|\blogcat\b/i.test(lead)) return true;
  if (/^release notes?\b|^player[- ]notes?\b/i.test(s)) return true; // notes-only commits
  return false;
}

/** Player-note lines of a commit message: [] when absent, ['none'] style values are kept for the caller. */
export function playerNotes(message) {
  const out = [];
  for (const line of String(message || '').split('\n')) {
    const m = NOTE_LINE.exec(line);
    if (m) out.push(m[1].trim());
  }
  return out;
}

const isNone = (s) => /^(?:none|-|n\/a|no|nothing)?\.?$/i.test(s.trim());

/** Remove every (...) group, nested ones included, then tidy spaces and punctuation. */
function dropParentheticals(s) {
  let out = '';
  let depth = 0;
  for (const ch of s) {
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    else if (depth === 0) out += ch;
  }
  return out;
}

function tidy(s) {
  return s
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/[\s,;:.-]+$/, '')
    .trim();
}

function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Fit a line into MAX_LINE: whole clauses first, then words with an ellipsis. */
function shorten(s, max = MAX_LINE) {
  if (s.length <= max) return s;
  // A "Topic: details" subject whose topic is itself a sentence ("Lava fields have lava: ...").
  const colon = s.indexOf(': ');
  if (colon > 0) {
    const head = s.slice(0, colon).trim();
    if (head.split(/\s+/).length >= 3 && head.length <= max) return head;
  }
  // Drop trailing clauses at ", " / " and " / " so ".
  for (let cut = s.length; cut > 0; ) {
    const i = Math.max(s.lastIndexOf(', ', cut - 1), s.lastIndexOf(' and ', cut - 1), s.lastIndexOf(' so ', cut - 1));
    if (i <= 0) break;
    if (i <= max && i >= max * 0.45) return tidy(s.slice(0, i));
    cut = i;
  }
  const words = s.slice(0, max - 1).replace(/\s+\S*$/, '');
  return tidy(words) + '…';
}

/** A short player-facing line for a commit subject, or null when the commit is not player-facing. */
export function friendlyLine(subject) {
  let s = String(subject || '').trim();
  if (!s) return null;
  if (SKIP_PREFIX.test(s) || SKIP_START.test(s)) return null;
  const fixed = FIX_PREFIX.test(s);
  s = s.replace(CONVENTIONAL_PREFIX, '');
  s = s.replace(/\s*\[[^\]]*\]\s*/g, ' '); // [task tags]
  s = dropParentheticals(s); // (Todd 2026-12-12: ...), (0.0.11-0.0.15), (haul.ts)
  s = s.replace(/\s+on branch\s+\S+$/i, '').replace(/\s+\b[\w.-]+\/[\w.-]+\b$/, ''); // trailing branch names
  s = s.replace(/\b[\w-]+\.(?:ts|tsx|js|mjs|py|json|yml|yaml|kts|gradle|md)\b/g, ''); // file names
  // Keep the first sentence / clause: ";" and ". " start the technical explanation.
  s = s.split(/;\s|\.\s/)[0];
  s = tidy(s);
  if (!s) return null;
  if (fixed && !/^fix(?:ed|es)?\b/i.test(s)) s = 'Fixed ' + s[0].toLowerCase() + s.slice(1);
  s = s.replace(/^fix(?:es)?\b/i, 'Fixed');
  return capitalize(shorten(tidy(s)));
}

const noteLines = (notes) => notes.filter((n) => !isNone(n)).map((n) => capitalize(tidy(n.replace(/^[•*-]\s*/, ''))));
const commitNotes = (commit) => playerNotes(commit.subject + '\n' + (commit.body || ''));

/** Player lines for one commit: explicit Player-note lines win, else a guess from the subject. */
export function linesForCommit(commit) {
  const notes = commitNotes(commit);
  if (notes.length) return noteLines(notes);
  return guessedLines(commit);
}

/** A guessed line from the subject, for commits that touch the game and do not name code. */
export function guessedLines(commit) {
  if (onlyNonPlayerPaths(commit.files)) return []; // tools, tests, screenshots, CI, docs only
  if (looksInternal(commit.subject)) return [];
  const line = friendlyLine(commit.subject);
  return line ? [line] : [];
}

/**
 * Lines for a range of commits. When any commit in the range has a Player-note line (even
 * "Player-note: none"), only Player-note lines are used: the authors are writing notes, and the
 * guessed subjects of their sibling commits would leak technical text. Otherwise every commit's
 * subject is guessed from, after the path and identifier filters.
 */
export function linesForRange(commits) {
  if (commits.some((c) => commitNotes(c).length)) return commits.flatMap((c) => noteLines(commitNotes(c)));
  return commits.flatMap(guessedLines);
}

/**
 * Bullets joined by newlines, whole bullets only, at most `limit` characters.
 * A batch build covers many merges, so: duplicates (same words, any case/punctuation) are dropped,
 * a bullet longer than MAX_NOTE is shortened at a clause or word boundary, and the bullets are filled
 * in order (newest first) skipping any that would overflow, so one long note never hides the shorter
 * notes after it. Anything left out is summed up as a last "• And more." bullet.
 */
export const MAX_NOTE = 140;
export function formatNotes(lines, limit = PLAY_LIMIT) {
  const seen = new Set();
  const uniq = [];
  for (const l of lines) {
    const key = String(l || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniq.push(String(l).trim());
  }
  if (!uniq.length) return FALLBACK;
  const bullets = uniq.map((l) => BULLET + (l.length > MAX_NOTE ? shorten(l, MAX_NOTE) : l));
  const total = (arr) => arr.reduce((n, b) => n + b.length, 0) + Math.max(0, arr.length - 1); // + newlines
  if (total(bullets) <= limit) return bullets.join('\n');
  const room = limit - AND_MORE.length - 1; // something is dropped: keep room for "And more."
  const kept = [];
  for (const b of bullets) if (total([...kept, b]) <= room) kept.push(b);
  if (!kept.length) return FALLBACK;
  kept.push(AND_MORE);
  return kept.join('\n');
}

/** Notes for a list of commits (newest first, as git log prints them). */
export function buildNotes(commits, limit = PLAY_LIMIT) {
  try {
    // Newest first (git log order): when space runs out, the oldest changes are the ones dropped.
    return formatNotes(linesForRange(commits), limit);
  } catch {
    return FALLBACK;
  }
}

export function writeNotes(dir, notes, locale = 'en-US') {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'whatsnew-' + locale);
  writeFileSync(file, notes); // no trailing newline: Play stores the text as given
  return file;
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 });
}

/** The commit range to describe: base..head when base is a real ancestor of head, else head's own commit. */
export function resolveRange(base, head = 'HEAD') {
  const headSha = git(['rev-parse', '--verify', head + '^{commit}']).trim();
  if (base) {
    try {
      const baseSha = git(['rev-parse', '--verify', base + '^{commit}']).trim();
      if (baseSha === headSha) return { range: null, why: 'base is head: nothing new' };
      execFileSync('git', ['merge-base', '--is-ancestor', baseSha, headSha], { stdio: 'ignore' });
      return { range: baseSha + '..' + headSha, why: 'previous Play build ' + baseSha.slice(0, 7) };
    } catch {
      // unknown sha (shallow clone, force-push) or not an ancestor (rebased history): fall through
    }
  }
  try {
    const parent = git(['rev-parse', '--verify', headSha + '^1']).trim();
    return { range: parent + '..' + headSha, why: (base ? 'base ' + base.slice(0, 7) + ' unusable' : 'no base') + ': head commit only' };
  } catch {
    return { range: headSha, why: 'root commit', single: true };
  }
}

export function commitsInRange(range, single = false) {
  if (!range) return [];
  const args = ['log', '--no-merges', '--name-only', '--format=%x1e%H%x1f%B%x1f'];
  if (single) args.push('-1');
  args.push(range);
  return parseGitLog(git(args));
}

function parseArgs(argv) {
  const opts = { base: '', head: 'HEAD', out: 'whatsnew', locale: 'en-US' };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (k in opts && i + 1 < argv.length) opts[k] = argv[++i];
  }
  return opts;
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  let notes = FALLBACK;
  let why = 'error';
  try {
    const r = resolveRange(opts.base.trim(), opts.head);
    why = r.why;
    const commits = commitsInRange(r.range, r.single);
    why += ', ' + commits.length + ' commit(s)';
    notes = buildNotes(commits);
  } catch (e) {
    why = 'error: ' + (e && e.message ? e.message.split('\n')[0] : String(e));
    notes = FALLBACK;
  }
  try {
    const file = writeNotes(opts.out, notes, opts.locale);
    console.error(`whatsnew: ${why} -> ${file} (${notes.length} chars)`);
  } catch (e) {
    console.error('whatsnew: could not write notes: ' + (e && e.message));
  }
  console.log(notes);
  return notes;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch {
    console.log(FALLBACK);
  }
  process.exitCode = 0;
}
