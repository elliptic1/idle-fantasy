#!/bin/bash
# Ship the committed work in a worktree to develop (internal testing: Play internal track + TestFlight).
# Usage: scripts/ship.sh [worktree]   (default: the current directory). Works on Mac and Linux.
# Waits its turn (two ships or test runs at a time per machine), rebases onto origin/develop, typechecks,
# runs the tests the change can affect (scripts/related-tests.mjs), pushes HEAD to develop, and verifies the internal
# testing Release run starts. To release tested develop commits to Play production & the App Store, run
# scripts/promote.sh when Todd asks.
# Exit 0 = pushed and internal testing run started; anything else = NOT shipped.
set -euo pipefail
cd "${1:-.}"
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "ship: uncommitted changes; commit your own hunks first" >&2; exit 1; }
. scripts/test-lock.sh
for try in 1 2 3 4 5; do
  git fetch -q origin develop
  git rebase -q origin/develop
  npx tsc --noEmit
  npm test --silent
  if git push origin HEAD:refs/heads/develop; then
    exec 9>&- # pushed: let the next ship start
    sha=$(git rev-parse HEAD)
    for _ in $(seq 30); do
      id=$(gh run list --workflow release.yml --branch develop -L 10 --json databaseId,headSha -q ".[] | select(.headSha == \"$sha\") | .databaseId" | head -1)
      [ -n "$id" ] && { echo "ship: pushed $(git log -1 --format='%h %s') to develop; internal testing run $id"; exit 0; }
      sleep 10
    done
    echo "ship: pushed $sha to develop, but no Release run appeared; check GitHub Actions" >&2; exit 1
  fi
  echo "ship: develop moved during checks; retrying ($try)"
done
echo "ship: could not push to develop after 5 tries" >&2; exit 1
