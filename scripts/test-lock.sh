# Source this to take one of the machine's two test slots: at most two suites from different worktrees run at once,
# so one long (or stuck) run no longer holds up everybody (Todd 2026-12-27).
# Four at once put the 8-core Linux box at load 60 and each took over 30 minutes (Todd 2026-12-22); test.sh gives
# each run half the cores. A slot is released when this shell and everything it started have exited.
# No flock (Mac): no queue. Slot 1 is the lock older checkouts know: they wait for that one only, so slot 2 is tried first.
if [ -z "${IF_TEST_LOCK_HELD:-}" ] && command -v flock >/dev/null; then
  _slots="/tmp/idle-fantasy-tests.2.lock /tmp/idle-fantasy-tests.lock" _said=
  while :; do
    for _slot in $_slots; do
      exec 9>>"$_slot"
      flock -n 9 && break 2
    done
    exec 9>&-
    [ -n "$_said" ] || { echo "tests: waiting for my turn; running now: $(cat $_slots | paste -sd';')" >&2; _said=1; }
    sleep 3
  done
  echo "$PWD (pid $$, since $(date +%T))" > "$_slot"
  export IF_TEST_LOCK_HELD=1
fi
