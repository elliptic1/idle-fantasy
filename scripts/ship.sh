#!/bin/bash
# Ship the committed work in a worktree to main: one change, one patch version, both stores (Todd 2026-12-16).
# Usage: scripts/ship.sh [worktree]   (default: the current directory). Works on the Mac and on Linux.
# Rebases onto origin/main, typechecks, runs the tests, waits for any running Release so this change gets
# its own version (pushes made while a release runs are folded into one), then pushes HEAD to main.
# Exit 0 = pushed and its Release run started; anything else = NOT shipped.
set -euo pipefail
cd "${1:-.}"
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "ship: uncommitted changes; commit your own hunks first" >&2; exit 1; }
busy() { gh run list --workflow release.yml --branch main -L 10 --json status,event \
  -q '[.[] | select(.event != "schedule" and .status != "completed")] | length'; }
for try in 1 2 3 4 5; do
  git fetch -q origin main
  git rebase -q origin/main
  npx tsc --noEmit
  npm test --silent
  while [ "$(busy)" != 0 ]; do echo "ship: a Release is running; waiting so this change gets its own version"; sleep 30; done
  if git push origin HEAD:refs/heads/main; then
    sha=$(git rev-parse HEAD)
    for _ in $(seq 30); do
      id=$(gh run list --workflow release.yml -L 10 --json databaseId,headSha -q ".[] | select(.headSha == \"$sha\") | .databaseId" | head -1)
      [ -n "$id" ] && { echo "ship: pushed $(git log -1 --format='%h %s'); Release run $id"; exit 0; }
      sleep 10
    done
    echo "ship: pushed $sha but no Release run appeared; check GitHub Actions" >&2; exit 1
  fi
  echo "ship: main moved during checks; retrying ($try)"
done
echo "ship: could not push after 5 tries" >&2; exit 1
