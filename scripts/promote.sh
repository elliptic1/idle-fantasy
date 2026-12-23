#!/bin/bash
# Promote tested commits from origin/develop to main (Google Play production + App Store Connect daily batch).
# Usage: scripts/promote.sh [worktree]   (default: the current directory).
# Only run when Todd explicitly asks to release tested develop changes to the app stores.
set -euo pipefail
cd "${1:-.}"
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "promote: uncommitted changes; clean or use a clean worktree" >&2; exit 1; }
busy() { gh run list --workflow release.yml --branch main -L 10 --json status,event \
  -q '[.[] | select(.event != "schedule" and .status != "completed")] | length'; }
git fetch -q origin main develop
if git merge-base --is-ancestor origin/develop origin/main; then
  echo "promote: origin/main already has everything on origin/develop" >&2
  exit 0
fi
# ship.sh only runs the tests a change can affect, so everything runs here, before the stores get it.
orig=$(git symbolic-ref -q --short HEAD || git rev-parse HEAD)
trap 'git checkout -q "$orig"' EXIT
if git merge-base --is-ancestor origin/main origin/develop; then
  git checkout --detach -q origin/develop
else
  # Diverged (e.g., hotfix on main): merge origin/develop into origin/main in a temporary detached checkout.
  git checkout --detach -q origin/main
  git merge --no-ff -m "Merge develop into main for store release" origin/develop
fi
sha=$(git rev-parse HEAD)
npx tsc --noEmit
npm test --silent -- --all
while [ "$(busy)" != 0 ]; do echo "promote: a main Release is running; waiting so this release gets its own version"; sleep 30; done
git push origin "$sha:refs/heads/main"
for _ in $(seq 30); do
  id=$(gh run list --workflow release.yml --branch main -L 10 --json databaseId,headSha -q ".[] | select(.headSha == \"$sha\") | .databaseId" | head -1)
  [ -n "$id" ] && { echo "promote: pushed $sha to main; Release run $id"; exit 0; }
  sleep 10
done
echo "promote: pushed $sha to main, but no Release run appeared; check GitHub Actions" >&2; exit 1
