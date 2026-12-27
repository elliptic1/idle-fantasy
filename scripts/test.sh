#!/bin/bash
# npm test                          the tests this branch's changes can affect (vs origin/develop, uncommitted edits included)
# npm test -- --all                 the full suite
# npm test -- tests/a.test.ts ...   just these (tsx --test flags work too)
# Two runs at a time per machine, each on half its cores (scripts/test-lock.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/test-lock.sh
if [ $# = 0 ]; then
  related=$(node scripts/related-tests.mjs --base origin/develop --worktree)
  [ "$related" = ALL ] && related=--all
  set -- $related
fi
[ "$1" = --all ] && { shift; set -- "$@" tests/*.test.ts; }
workers=()
command -v flock >/dev/null && { n=$(($(nproc) / 2)); workers=(--test-concurrency=$((n > 0 ? n : 1))); }
exec node_modules/.bin/tsx --test ${workers[@]+"${workers[@]}"} "$@"
