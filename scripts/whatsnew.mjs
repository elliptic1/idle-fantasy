#!/usr/bin/env node
// Play "What's new" release notes from the commits since the previous Play build.
//
//   node scripts/whatsnew.mjs [--base <sha>] [--head <ref>] [--out <dir>] [--locale en-US]
//
// Writes <out>/whatsnew-<locale> (the file name r0adkll/upload-google-play's whatsNewDirectory wants)
// and prints the notes. Notes are "• line" bullets, at most 500 characters (the Play limit).
// A commit line "Player-note: <text>" wins; "Player-note: none" (or "-") hides the commit.
// Otherwise chores/tests/CI/refactors/docs/merges are skipped and the subject is shortened.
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
  /^(?:merge\b|revert\b|bump\b|wip\b|agents\.md\b|claude\.md\b|readme\b|ci\b|tests?\b|refactor\b|lint\b|typecheck\b|chore\b)/i;
const CONVENTIONAL_PREFIX = /^(?:feat|feature|fix|fixes|bugfix|hotfix|perf|ux|ui|content|game|gameplay)(?:\([^)]*\))?!?\s*:\s*/i;
const FIX_PREFIX = /^(?:fix|fixes|bugfix|hotfix)(?:\([^)]*\))?!?\s*:\s*/i;
const NOTE_LINE = /^\s*player[- ]notes?\s*:\s*(.*)$/i;

/** Split `git log --format=%H%x1f%B%x1e` output into {sha, subject, body} commits. */
export function parseGitLog(raw) {
  return String(raw || '')
    .split('\x1e')
    .map((rec) => rec.replace(/^\s+/, ''))
    .filter((rec) => rec.includes('\x1f'))
    .map((rec) => {
      const [sha, msg = ''] = rec.split('\x1f');
      const lines = msg.replace(/\r/g, '').split('\n');
      return { sha: sha.trim(), subject: (lines[0] || '').trim(), body: lines.slice(1).join('\n').trim() };
    });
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

/** Player lines for one commit: explicit Player-note lines win, else the friendly subject. */
export function linesForCommit(commit) {
  const notes = playerNotes(commit.subject + '\n' + (commit.body || ''));
  if (notes.length) {
    return notes.filter((n) => !isNone(n)).map((n) => capitalize(tidy(n.replace(/^[•*-]\s*/, ''))));
  }
  const line = friendlyLine(commit.subject);
  return line ? [line] : [];
}

/** Bullets joined by newlines, whole bullets only, at most `limit` characters. */
export function formatNotes(lines, limit = PLAY_LIMIT) {
  const seen = new Set();
  const uniq = [];
  for (const l of lines) {
    const key = l.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniq.push(l);
  }
  if (!uniq.length) return FALLBACK;
  const bullets = uniq.map((l) => BULLET + (l.length > limit - BULLET.length ? shorten(l, 120) : l));
  const kept = [];
  let dropped = false;
  for (let i = 0; i < bullets.length; i++) {
    const next = [...kept, bullets[i]].join('\n');
    const room = i < bullets.length - 1 ? AND_MORE.length + 1 : 0; // keep room for "And more."
    if (next.length + room <= limit) kept.push(bullets[i]);
    else {
      dropped = true;
      break;
    }
  }
  if (!kept.length) return FALLBACK;
  if (dropped) kept.push(AND_MORE);
  return kept.join('\n');
}

/** Notes for a list of commits (newest first, as git log prints them). */
export function buildNotes(commits, limit = PLAY_LIMIT) {
  try {
    // Newest first (git log order): when space runs out, the oldest changes are the ones dropped.
    const lines = [];
    for (const c of commits) lines.push(...linesForCommit(c));
    return formatNotes(lines, limit);
  } catch {
    return FALLBACK;
  }
}

export function writeNotes(dir, notes, locale = 'en-US') {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'whatsnew-' + locale);
  writeFileSync(file, notes + '\n');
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
  const args = ['log', '--no-merges', '--format=%H%x1f%B%x1e'];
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
