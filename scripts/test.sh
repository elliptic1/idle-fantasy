#!/bin/bash
# npm test                          the tests this branch's changes can affect (vs origin/develop, uncommitted edits included)
# npm test -- --all                 the full suite
# npm test -- tests/a.test.ts ...   just these (tsx --test flags work too)
# One run at a time per machine (scripts/test-lock.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/test-lock.sh
if [ $# = 0 ]; then
  related=$(node scripts/related-tests.mjs --base origin/develop --worktree)
  [ "$related" = ALL ] && related=--all
  set -- $related
fi
[ "$1" = --all ] && { shift; set -- "$@" tests/*.test.ts; }
exec node_modules/.bin/tsx --test "$@"
